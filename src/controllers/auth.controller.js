const bcrypt = require('bcryptjs');
const prisma = require('../config/db');
const ApiError = require('../utils/apiError');
const ApiResponse = require('../utils/apiResponse');
const passwordVault = require('../utils/passwordVault');
const { ROLES, isAdmin } = require('../config/roles');
const twoFactor = require('../utils/twoFactor');
const mailer = require('../utils/mailer');
const emailVerifier = require('../utils/emailVerifier');
const googleAuth = require('../utils/googleAuth');
const { buildUploadUrl } = require('../middleware/upload.middleware');
const { isUserBlocked, validateFullName, validatePhone } = require('../validators/auth.validator');

// Khóa tuần tự theo userId trong process để chống race condition (TOCTOU) khi dùng mã 1 lần / rotate refresh token
const userLocks = new Map();
async function withUserLock(userId, fn) {
  const key = String(userId);
  const prev = userLocks.get(key) || Promise.resolve();
  let release;
  const current = new Promise((resolve) => {
    release = resolve;
  });
  const chained = prev.then(() => current);
  userLocks.set(key, chained);
  await prev;
  try {
    return await fn();
  } finally {
    release();
    if (userLocks.get(key) === chained) {
      userLocks.delete(key);
    }
  }
}

function sanitizeUser(user, extra = {}) {
  return {
    id: user.id,
    fullName: user.fullName,
    email: user.email,
    phone: user.phone,
    role: user.role ? user.role.name : ROLES.CUSTOMER,
    avatar: user.avatar,
    twoFactorEnabled: Boolean(user.twoFactorEnabled),
    ...extra,
  };
}

/**
 * Cấp cặp accessToken + refreshToken mới và lưu hash refreshToken xuống DB (hỗ trợ rotation/revoke)
 */
async function issueSessionTokens(userId) {
  const accessToken = twoFactor.signAccessToken(userId);
  const refreshToken = twoFactor.signRefreshToken(userId);

  await prisma.user.update({
    where: { id: userId },
    data: { refreshTokenHash: twoFactor.hashToken(refreshToken) },
  });

  return {
    token: accessToken,
    accessToken,
    refreshToken,
  };
}

async function isPasswordValid(user, plainPassword) {
  if (!user || !plainPassword) return false;
  if (user.password === plainPassword) return true;
  if (typeof user.password === 'string' && user.password.startsWith('$2')) {
    return bcrypt.compare(plainPassword, user.password);
  }
  return false;
}

async function clearOtpState(userId, extraData = {}) {
  await prisma.user.update({
    where: { id: userId },
    data: {
      twoFactorOtpHash: null,
      twoFactorOtpExpires: null,
      twoFactorOtpAttempts: 0,
      twoFactorOtpSentAt: null,
      ...extraData,
    },
  });
}

function isTwoFactorLocked(user) {
  return (
    Number(user.twoFactorOtpAttempts || 0) >= twoFactor.MAX_OTP_ATTEMPTS &&
    user.twoFactorOtpExpires &&
    new Date() <= new Date(user.twoFactorOtpExpires)
  );
}

async function recordFailedTwoFactorAttempt(user, invalidMessage) {
  const nextAttempts = Number(user.twoFactorOtpAttempts || 0) + 1;
  if (nextAttempts >= twoFactor.MAX_OTP_ATTEMPTS) {
    // Giữ trạng thái khóa tạm 5 phút (xóa OTP hash hiện tại và đặt hạn khóa vào twoFactorOtpExpires)
    await prisma.user.update({
      where: { id: user.id },
      data: {
        twoFactorOtpHash: null,
        twoFactorOtpAttempts: twoFactor.MAX_OTP_ATTEMPTS,
        twoFactorOtpExpires: new Date(Date.now() + twoFactor.OTP_TTL_MS),
      },
    });
    throw new ApiError(429, 'Bạn đã nhập sai mã xác thực quá 5 lần. Tài khoản tạm khóa 2FA trong 5 phút');
  }
  await prisma.user.update({
    where: { id: user.id },
    data: { twoFactorOtpAttempts: nextAttempts },
  });
  const remaining = twoFactor.MAX_OTP_ATTEMPTS - nextAttempts;
  throw ApiError.badRequest(`${invalidMessage} (còn ${remaining} lần thử)`);
}

async function issueAndSendOtp(user, purpose, { enforceCooldown = false } = {}) {
  if (enforceCooldown) {
    const waitSeconds = twoFactor.getResendWaitSeconds(user.twoFactorOtpSentAt);
    if (waitSeconds > 0) {
      throw new ApiError(429, `Vui lòng đợi ${waitSeconds} giây trước khi yêu cầu mã OTP mới`);
    }
  }

  const otp = twoFactor.generateOtpCode();
  const now = new Date();
  const expires = new Date(now.getTime() + twoFactor.OTP_TTL_MS);

  await prisma.user.update({
    where: { id: user.id },
    data: {
      twoFactorOtpHash: twoFactor.hashOtp(otp),
      twoFactorOtpExpires: expires,
      twoFactorOtpAttempts: 0,
      twoFactorOtpSentAt: now,
    },
  });

  const mailPayload = {
    to: user.email,
    fullName: user.fullName,
    otp,
    purpose,
  };

  // Khi dùng SMTP thật: với ENABLE_2FA chờ xác nhận gửi để bắt lỗi địa chỉ email không tồn tại;
  // các luồng khác gửi nền để không chặn HTTP response.
  if (mailer.isSmtpConfigured()) {
    if (purpose === 'ENABLE_2FA') {
      try {
        await mailer.sendOtpEmail(mailPayload);
      } catch (err) {
        console.error('[2FA SMTP ERROR]', err.message);
        const isInvalidRecipient =
          err &&
          (err.responseCode === 550 ||
            err.responseCode === 551 ||
            err.responseCode === 553 ||
            (Array.isArray(err.rejected) && err.rejected.length > 0));
        if (isInvalidRecipient) {
          throw ApiError.badRequest('Email không chính xác');
        }
        throw ApiError.badRequest('Không thể gửi email xác thực tới địa chỉ này, vui lòng kiểm tra lại email');
      }
    } else {
      mailer.sendOtpEmail(mailPayload).catch((err) => {
        console.error('[2FA SMTP ERROR]', err.message);
      });
    }
    return {
      emailMasked: twoFactor.maskEmail(user.email),
      deliveryMode: 'SMTP',
    };
  }

  const mailRes = await mailer.sendOtpEmail(mailPayload);

  return {
    emailMasked: twoFactor.maskEmail(user.email),
    deliveryMode: mailRes.deliveryMode,
    ...(mailRes.devOtp ? { devOtp: mailRes.devOtp } : {}),
  };
}

/**
 * Xác định tài khoản có bắt buộc xác thực OTP khi đăng nhập hay không:
 * - Đã bật 2FA (twoFactorEnabled = true)
 * - Hoặc là tài khoản ADMIN sử dụng email thật (có thể nhận thư)
 */
async function requiresLoginOtp(user) {
  if (!user) return false;
  if (user.twoFactorEnabled) return true;
  if (isAdmin(user)) {
    const check = await emailVerifier.verifyRealEmail(user.email);
    return check.valid;
  }
  return false;
}

/**
 * Phát hành thử thách OTP 2FA qua email (dùng chung cho đăng nhập Email và Google khi đã bật 2FA)
 */
async function respondWithTwoFactorChallenge(res, user, statusCode = 200) {
  const challenge = await issueAndSendOtp(user, 'LOGIN', { enforceCooldown: false });
  const tempToken = twoFactor.signPendingToken(user.id);
  const payload = {
    requires2FA: true,
    requiresTwoFactor: true,
    tempToken,
    ...challenge,
  };
  const message = 'Vui lòng nhập mã OTP 6 số đã gửi về email (hoặc mã dự phòng) để hoàn tất đăng nhập';

  return statusCode === 201
    ? ApiResponse.created(res, payload, message)
    : ApiResponse.success(res, payload, message);
}

async function verifyStoredOtp(user, otp) {
  const cleanedOtp = String(otp || '').trim();
  if (!/^\d{6}$/.test(cleanedOtp)) {
    throw ApiError.badRequest('Vui lòng nhập mã OTP gồm 6 chữ số');
  }

  if (!user.twoFactorOtpHash || !user.twoFactorOtpExpires) {
    throw ApiError.badRequest('Không có mã OTP đang hoạt động, vui lòng yêu cầu mã mới');
  }

  if (new Date() > new Date(user.twoFactorOtpExpires)) {
    await clearOtpState(user.id);
    throw ApiError.badRequest('Mã OTP đã hết hạn, vui lòng yêu cầu mã mới');
  }

  if (!twoFactor.verifyOtpHash(cleanedOtp, user.twoFactorOtpHash)) {
    await recordFailedTwoFactorAttempt(user, 'Mã OTP không chính xác');
  }

  await clearOtpState(user.id);
}

/**
 * Xác thực bước 2 bằng Email OTP 6 số hoặc Backup Code dùng 1 lần (dùng chung cho verify-login & disable)
 */
async function verifyTwoFactorProof(user, body = {}) {
  if (isTwoFactorLocked(user)) {
    throw new ApiError(429, 'Bạn đã nhập sai mã xác thực quá 5 lần. Vui lòng đợi hoặc yêu cầu mã OTP mới');
  }

  const parsed = twoFactor.parseTwoFactorProof(body);
  if (parsed.type === 'backup') {
    const result = await twoFactor.consumeBackupCode(parsed.value, user.twoFactorBackupCodes);
    if (!result.matched) {
      await recordFailedTwoFactorAttempt(user, 'Mã dự phòng không chính xác hoặc đã được sử dụng');
    }
    await clearOtpState(user.id, { twoFactorBackupCodes: result.updatedSerialized });
    return { method: 'BACKUP_CODE' };
  }

  if (parsed.type === 'otp') {
    await verifyStoredOtp(user, parsed.value);
    return { method: 'EMAIL_OTP' };
  }

  throw ApiError.badRequest('Vui lòng nhập mã OTP 6 chữ số hoặc mã dự phòng hợp lệ');
}

function resolvePendingUserId(req) {
  if (req.pendingUserId) return req.pendingUserId;
  const { pendingUserId } = twoFactor.verifyPendingToken(req.body && req.body.tempToken);
  return pendingUserId;
}

/**
 * POST /api/v1/auth/register
 * Đăng ký tài khoản mới (chỉ CUSTOMER, không cho tự gán ADMIN; mặc định chưa bật 2FA)
 */
async function register(req, res, next) {
  try {
    const { fullName, email, phone, password } = req.body;

    const roleRecord = await prisma.role.findUnique({ where: { name: ROLES.CUSTOMER } });
    if (!roleRecord) {
      return next(ApiError.badRequest('Chưa khởi tạo vai trò CUSTOMER'));
    }

    const normalizedEmail = email.trim().toLowerCase();
    const normalizedPhone = phone.trim();

    const existing = await prisma.user.findFirst({
      where: { OR: [{ email: normalizedEmail }, { phone: normalizedPhone }] },
    });
    if (existing) {
      return next(ApiError.conflict('Email hoặc số điện thoại đã được sử dụng'));
    }

    const storedPassword = passwordVault.formatPasswordForStorage(normalizedEmail, password);

    const user = await prisma.user.create({
      data: {
        fullName: fullName.trim(),
        email: normalizedEmail,
        phone: normalizedPhone,
        password: storedPassword,
        roleId: roleRecord.id,
        status: 'ACTIVE',
        twoFactorEnabled: false,
      },
      include: { role: true },
    });

    const tokens = await issueSessionTokens(user.id);

    return ApiResponse.created(
      res,
      {
        user: sanitizeUser(user),
        ...tokens,
      },
      'Đăng ký tài khoản thành công'
    );
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/v1/auth/login
 * Đăng nhập: nếu chưa bật 2FA cấp token ngay; nếu đã bật 2FA trả requires2FA + tempToken
 */
async function login(req, res, next) {
  try {
    const { email, password } = req.body;

    const user = await prisma.user.findUnique({
      where: { email: email.trim().toLowerCase() },
      include: { role: true },
    });

    if (!user) {
      return next(ApiError.unauthorized('Email hoặc mật khẩu không chính xác'));
    }

    const isMatch = await isPasswordValid(user, password);
    if (!isMatch) {
      return next(ApiError.unauthorized('Email hoặc mật khẩu không chính xác'));
    }

    // Lưu mật khẩu gốc vào vault và đồng bộ cột password theo chế độ hiện tại (PLAIN hoặc BCRYPT)
    const desiredPassword = passwordVault.formatPasswordForStorage(user.email, password);
    if (user.password !== desiredPassword) {
      await prisma.user.update({
        where: { id: user.id },
        data: { password: desiredPassword },
      });
    }

    if (isUserBlocked(user)) {
      return next(ApiError.unauthorized('Tài khoản đã bị khóa hoặc chưa kích hoạt'));
    }

    if (await requiresLoginOtp(user)) {
      return await respondWithTwoFactorChallenge(res, user);
    }

    const tokens = await issueSessionTokens(user.id);

    return ApiResponse.success(
      res,
      {
        user: sanitizeUser(user),
        ...tokens,
      },
      'Đăng nhập thành công'
    );
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/v1/auth/refresh
 * Làm mới accessToken bằng refreshToken hợp lệ (rotation hash mới)
 */
async function refreshToken(req, res, next) {
  try {
    const incomingToken = req.body && req.body.refreshToken;
    const decoded = twoFactor.verifyRefreshToken(incomingToken);

    const result = await withUserLock(decoded.userId, async () => {
      const user = await prisma.user.findUnique({
        where: { id: decoded.userId },
        include: { role: true },
      });

      if (!user || isUserBlocked(user)) {
        throw ApiError.unauthorized('Tài khoản không tồn tại hoặc đã bị khóa');
      }

      if (!user.refreshTokenHash || !twoFactor.verifyTokenHash(incomingToken, user.refreshTokenHash)) {
        throw ApiError.unauthorized('Refresh token đã bị thu hồi hoặc không hợp lệ');
      }

      const tokens = await issueSessionTokens(user.id);
      return { user: sanitizeUser(user), ...tokens };
    });

    return ApiResponse.success(res, result, 'Làm mới phiên đăng nhập thành công');
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/v1/auth/logout
 * Đăng xuất và thu hồi refreshToken hiện tại
 */
async function logout(req, res, next) {
  try {
    await prisma.user.update({
      where: { id: req.user.id },
      data: { refreshTokenHash: null },
    });
    return ApiResponse.success(res, null, 'Đăng xuất thành công');
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/v1/auth/me
 * Lấy thông tin tài khoản đang đăng nhập (cần auth)
 */
async function me(req, res, next) {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user.id },
      include: { role: true },
    });

    if (!user) {
      return next(ApiError.notFound('Không tìm thấy người dùng'));
    }

    return ApiResponse.success(
      res,
      {
        user: sanitizeUser(user, {
          status: user.status,
          createdAt: user.createdAt,
        }),
      },
      'Lấy thông tin người dùng thành công'
    );
  } catch (error) {
    next(error);
  }
}

/**
 * PUT /api/v1/auth/profile
 * Cập nhật thông tin cá nhân
 */
async function updateProfile(req, res, next) {
  try {
    const { fullName, phone, avatar } = req.body;
    const updateData = {};

    if (fullName) {
      updateData.fullName = validateFullName(fullName);
    }

    if (phone) {
      validatePhone(phone);
      const existingPhone = await prisma.user.findFirst({
        where: { phone, id: { not: req.user.id } },
      });
      if (existingPhone) {
        return next(ApiError.conflict('Số điện thoại đã được sử dụng bởi tài khoản khác'));
      }
      updateData.phone = phone;
    }

    if (avatar !== undefined) {
      updateData.avatar = avatar;
    }

    if (req.file) {
      updateData.avatar = buildUploadUrl(req.file.filename);
    }

    const updatedUser = await prisma.user.update({
      where: { id: req.user.id },
      data: updateData,
      include: { role: true },
    });

    return ApiResponse.success(
      res,
      {
        user: sanitizeUser(updatedUser),
      },
      'Cập nhật hồ sơ cá nhân thành công'
    );
  } catch (error) {
    next(error);
  }
}

/**
 * PUT /api/v1/auth/change-password
 * Đổi mật khẩu và thu hồi refresh token cũ
 */
async function changePassword(req, res, next) {
  try {
    const { currentPassword, newPassword } = req.body;

    if (!currentPassword || !newPassword) {
      return next(ApiError.badRequest('Vui lòng nhập mật khẩu hiện tại và mật khẩu mới'));
    }

    if (newPassword.length < 6) {
      return next(ApiError.badRequest('Mật khẩu mới phải có tối thiểu 6 ký tự'));
    }

    const user = await prisma.user.findUnique({ where: { id: req.user.id } });
    const isMatch = await isPasswordValid(user, currentPassword);
    if (!isMatch) {
      return next(ApiError.badRequest('Mật khẩu hiện tại không chính xác'));
    }

    const storedPassword = passwordVault.formatPasswordForStorage(user.email, newPassword);
    await prisma.user.update({
      where: { id: req.user.id },
      data: { password: storedPassword, refreshTokenHash: null },
    });

    return ApiResponse.success(res, null, 'Đổi mật khẩu thành công');
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/v1/auth/google-config
 * Lấy Google OAuth Client ID hiện tại
 */
async function getGoogleConfig(req, res, next) {
  try {
    return ApiResponse.success(
      res,
      { clientId: process.env.GOOGLE_CLIENT_ID || '' },
      'Lấy cấu hình Google OAuth thành công'
    );
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/v1/auth/google-config
 * Lưu Google OAuth Client ID vào .env và bộ nhớ server
 */
async function saveGoogleConfig(req, res, next) {
  try {
    const fs = require('fs');
    const path = require('path');
    const { clientId } = req.body;
    const cleaned = (clientId || '').trim();

    if (!cleaned || !cleaned.includes('.apps.googleusercontent.com')) {
      return next(ApiError.badRequest('Google Client ID không hợp lệ (cần có định dạng xxx.apps.googleusercontent.com)'));
    }

    process.env.GOOGLE_CLIENT_ID = cleaned;

    const envPath = path.join(__dirname, '../../.env');
    if (fs.existsSync(envPath)) {
      let envContent = fs.readFileSync(envPath, 'utf8');
      if (envContent.includes('GOOGLE_CLIENT_ID=')) {
        envContent = envContent.replace(/GOOGLE_CLIENT_ID=.*/g, `GOOGLE_CLIENT_ID="${cleaned}"`);
      } else {
        envContent += `\nGOOGLE_CLIENT_ID="${cleaned}"\n`;
      }
      fs.writeFileSync(envPath, envContent, 'utf8');
    }

    return ApiResponse.success(
      res,
      { clientId: cleaned },
      'Đã lưu Google Client ID thành công'
    );
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/v1/auth/google
 * Đăng nhập hoặc tự động đăng ký thông qua tài khoản Google thật (OAuth 2.0 / Google Identity Services)
 */
async function googleLogin(req, res, next) {
  try {
    const { credential, accessToken } = req.body;

    // Chỉ lấy danh tính từ nguồn đã xác thực (ID token hoặc access token).
    // Không bao giờ tin email do client tự gửi trong body.
    let profile;
    try {
      profile = await googleAuth.resolveGoogleIdentity({ credential, accessToken });
    } catch (error) {
      return next(error);
    }

    const normalizedEmail = profile.email.trim().toLowerCase();
    const displayName = (profile.fullName || normalizedEmail.split('@')[0]).trim();
    const avatarUrl =
      profile.avatar ||
      `https://ui-avatars.com/api/?name=${encodeURIComponent(displayName)}&background=0f3d26&color=fff&bold=true`;

    let user = await prisma.user.findUnique({
      where: { email: normalizedEmail },
      include: { role: true },
    });

    if (!user) {
      const roleRecord = await prisma.role.findUnique({ where: { name: ROLES.CUSTOMER } });
      if (!roleRecord) {
        return next(ApiError.badRequest('Chưa khởi tạo vai trò CUSTOMER'));
      }

      const generatedPhone = '09' + String(Date.now()).slice(-8);
      const storedPassword = passwordVault.formatPasswordForStorage(normalizedEmail, 'google_oauth');

      user = await prisma.user.create({
        data: {
          fullName: displayName,
          email: normalizedEmail,
          phone: generatedPhone,
          password: storedPassword,
          avatar: avatarUrl,
          roleId: roleRecord.id,
          status: 'ACTIVE',
          twoFactorEnabled: false,
        },
        include: { role: true },
      });
    } else {
      if (isUserBlocked(user)) {
        return next(ApiError.unauthorized('Tài khoản đã bị khóa hoặc chưa kích hoạt'));
      }
      if (avatarUrl && user.avatar !== avatarUrl) {
        user = await prisma.user.update({
          where: { id: user.id },
          data: { avatar: avatarUrl },
          include: { role: true },
        });
      }
    }

    if (await requiresLoginOtp(user)) {
      return await respondWithTwoFactorChallenge(res, user);
    }

    const tokens = await issueSessionTokens(user.id);
    return ApiResponse.success(
      res,
      {
        user: sanitizeUser(user),
        ...tokens,
      },
      'Đăng nhập bằng Google thành công'
    );
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/v1/auth/2fa/verify-login
 * Xác minh mã OTP 6 số hoặc Backup Code bước 2 khi đăng nhập tài khoản đã bật 2FA
 */
async function verifyTwoFactorLogin(req, res, next) {
  try {
    const pendingUserId = resolvePendingUserId(req);

    const result = await withUserLock(pendingUserId, async () => {
      const user = await prisma.user.findUnique({
        where: { id: pendingUserId },
        include: { role: true },
      });

      if (!user || isUserBlocked(user)) {
        throw ApiError.unauthorized('Tài khoản không tồn tại hoặc đã bị khóa');
      }

      await verifyTwoFactorProof(user, req.body);
      const tokens = await issueSessionTokens(user.id);
      return { user: sanitizeUser(user), ...tokens };
    });

    return ApiResponse.success(res, result, 'Xác thực 2 lớp thành công');
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/v1/auth/2fa/resend-login
 * Gửi lại mã OTP đăng nhập (giới hạn cooldown 60 giây)
 */
async function resendTwoFactorLogin(req, res, next) {
  try {
    const pendingUserId = resolvePendingUserId(req);

    const user = await prisma.user.findUnique({
      where: { id: pendingUserId },
      include: { role: true },
    });

    if (!user || isUserBlocked(user)) {
      return next(ApiError.unauthorized('Tài khoản không tồn tại hoặc đã bị khóa'));
    }

    const challenge = await issueAndSendOtp(user, 'LOGIN', { enforceCooldown: true });

    return ApiResponse.success(
      res,
      challenge,
      'Đã gửi lại mã OTP xác thực về email của bạn'
    );
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/v1/auth/2fa/enable/request
 * Gửi mã OTP xác nhận tới email để chuẩn bị bật 2FA
 */
async function requestEnableTwoFactor(req, res, next) {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user.id },
      include: { role: true },
    });

    if (!user) {
      return next(ApiError.notFound('Không tìm thấy người dùng'));
    }

    if (user.twoFactorEnabled) {
      return next(ApiError.badRequest('Xác thực 2 lớp (2FA) đã được bật trên tài khoản này'));
    }

    await emailVerifier.assertRealEmail(user.email);

    const challenge = await issueAndSendOtp(user, 'ENABLE_2FA', { enforceCooldown: true });

    return ApiResponse.success(
      res,
      challenge,
      'Đã gửi mã OTP xác nhận kích hoạt 2FA tới email của bạn'
    );
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/v1/auth/2fa/enable/confirm
 * Xác nhận mã OTP để kích hoạt 2FA và sinh 8 backup codes (hiển thị duy nhất 1 lần)
 */
async function confirmEnableTwoFactor(req, res, next) {
  try {
    const otp = req.body && (req.body.otp ?? req.body.code);
    const user = await prisma.user.findUnique({
      where: { id: req.user.id },
      include: { role: true },
    });

    if (!user) {
      return next(ApiError.notFound('Không tìm thấy người dùng'));
    }

    if (user.twoFactorEnabled) {
      return next(ApiError.badRequest('Xác thực 2 lớp (2FA) đã được bật trên tài khoản này'));
    }

    await verifyStoredOtp(user, otp);

    const { plainCodes, hashedRecords } = await twoFactor.generateBackupCodes();

    const updatedUser = await prisma.user.update({
      where: { id: user.id },
      data: {
        twoFactorEnabled: true,
        twoFactorBackupCodes: JSON.stringify(hashedRecords),
      },
      include: { role: true },
    });

    return ApiResponse.success(
      res,
      {
        user: sanitizeUser(updatedUser),
        backupCodes: plainCodes,
      },
      'Đã bật xác thực 2 lớp (2FA) qua Email thành công. Vui lòng lưu lại mã dự phòng.'
    );
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/v1/auth/2fa/disable/request
 * Gửi mã OTP xác nhận tới email để tắt 2FA
 */
async function requestDisableTwoFactor(req, res, next) {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user.id },
      include: { role: true },
    });

    if (!user) {
      return next(ApiError.notFound('Không tìm thấy người dùng'));
    }

    if (!user.twoFactorEnabled) {
      return next(ApiError.badRequest('Tài khoản hiện chưa bật xác thực 2 lớp (2FA)'));
    }

    const challenge = await issueAndSendOtp(user, 'DISABLE_2FA', { enforceCooldown: true });

    return ApiResponse.success(
      res,
      challenge,
      'Đã gửi mã OTP xác nhận tắt 2FA tới email của bạn'
    );
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/v1/auth/2fa/disable
 * Tắt xác thực 2 lớp (bắt buộc mật khẩu hiện tại + OTP 6 số hoặc Backup Code)
 */
async function disableTwoFactor(req, res, next) {
  try {
    const { password } = req.body || {};
    if (!password) {
      return next(ApiError.badRequest('Vui lòng nhập mật khẩu hiện tại để tắt 2FA'));
    }

    const updatedUser = await withUserLock(req.user.id, async () => {
      const user = await prisma.user.findUnique({
        where: { id: req.user.id },
        include: { role: true },
      });

      if (!user) {
        throw ApiError.notFound('Không tìm thấy người dùng');
      }

      if (!user.twoFactorEnabled) {
        throw ApiError.badRequest('Tài khoản hiện chưa bật xác thực 2 lớp (2FA)');
      }

      const isMatch = await isPasswordValid(user, password);
      if (!isMatch) {
        throw ApiError.badRequest('Mật khẩu hiện tại không chính xác');
      }

      await verifyTwoFactorProof(user, req.body);

      return prisma.user.update({
        where: { id: user.id },
        data: {
          twoFactorEnabled: false,
          twoFactorOtpHash: null,
          twoFactorOtpExpires: null,
          twoFactorOtpAttempts: 0,
          twoFactorOtpSentAt: null,
          twoFactorBackupCodes: null,
        },
        include: { role: true },
      });
    });

    return ApiResponse.success(
      res,
      { user: sanitizeUser(updatedUser) },
      'Đã tắt xác thực 2 lớp (2FA)'
    );
  } catch (error) {
    next(error);
  }
}

module.exports = {
  register,
  login,
  refreshToken,
  logout,
  googleLogin,
  getGoogleConfig,
  saveGoogleConfig,
  me,
  updateProfile,
  changePassword,
  verifyTwoFactorLogin,
  resendTwoFactorLogin,
  requestEnableTwoFactor,
  confirmEnableTwoFactor,
  requestDisableTwoFactor,
  disableTwoFactor,
};
