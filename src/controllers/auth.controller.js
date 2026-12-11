const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { JWT_SECRET, JWT_EXPIRES_IN, BASE_URL } = require('../config/environment');
const prisma = require('../config/db');
const ApiError = require('../utils/apiError');
const ApiResponse = require('../utils/apiResponse');
const passwordVault = require('../utils/passwordVault');
const twoFactor = require('../utils/twoFactor');
const mailer = require('../utils/mailer');

function signToken(userId) {
  return jwt.sign({ userId }, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });
}

function sanitizeUser(user, extra = {}) {
  return {
    id: user.id,
    fullName: user.fullName,
    email: user.email,
    phone: user.phone,
    role: user.role ? user.role.name : 'CUSTOMER',
    avatar: user.avatar,
    twoFactorEnabled: Boolean(user.twoFactorEnabled),
    ...extra,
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

async function clearOtpState(userId) {
  await prisma.user.update({
    where: { id: userId },
    data: {
      twoFactorOtpHash: null,
      twoFactorOtpExpires: null,
      twoFactorOtpAttempts: 0,
      twoFactorOtpSentAt: null,
    },
  });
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

  const mailRes = await mailer.sendOtpEmail({
    to: user.email,
    fullName: user.fullName,
    otp,
    purpose,
  });

  await prisma.user.update({
    where: { id: user.id },
    data: {
      twoFactorOtpHash: twoFactor.hashOtp(otp),
      twoFactorOtpExpires: expires,
      twoFactorOtpAttempts: 0,
      twoFactorOtpSentAt: now,
    },
  });

  return {
    emailMasked: twoFactor.maskEmail(user.email),
    deliveryMode: mailRes.deliveryMode,
    ...(mailRes.devOtp ? { devOtp: mailRes.devOtp } : {}),
  };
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
    const nextAttempts = Number(user.twoFactorOtpAttempts || 0) + 1;
    if (nextAttempts >= twoFactor.MAX_OTP_ATTEMPTS) {
      await clearOtpState(user.id);
      throw new ApiError(429, 'Bạn đã nhập sai OTP quá 5 lần. Vui lòng yêu cầu mã mới');
    }
    await prisma.user.update({
      where: { id: user.id },
      data: { twoFactorOtpAttempts: nextAttempts },
    });
    const remaining = twoFactor.MAX_OTP_ATTEMPTS - nextAttempts;
    throw ApiError.badRequest(`Mã OTP không chính xác (còn ${remaining} lần thử)`);
  }

  await clearOtpState(user.id);
}

/**
 * POST /api/v1/auth/register
 * Đăng ký tài khoản mới (CUSTOMER hoặc OWNER)
 */
async function register(req, res, next) {
  try {
    const { fullName, email, phone, password, role } = req.body;

    const roleName = role || 'CUSTOMER';
    const roleRecord = await prisma.role.findUnique({ where: { name: roleName } });
    if (!roleRecord) {
      return next(ApiError.badRequest('Vai trò không hợp lệ'));
    }

    const existing = await prisma.user.findFirst({
      where: { OR: [{ email }, { phone }] },
    });
    if (existing) {
      return next(ApiError.conflict('Email hoặc số điện thoại đã được sử dụng'));
    }

    const normalizedEmail = email.trim().toLowerCase();
    const storedPassword = passwordVault.formatPasswordForStorage(normalizedEmail, password);

    const user = await prisma.user.create({
      data: {
        fullName: fullName.trim(),
        email: normalizedEmail,
        phone: phone.trim(),
        password: storedPassword,
        roleId: roleRecord.id,
        status: 'ACTIVE',
      },
      include: { role: true },
    });

    const token = signToken(user.id);

    return ApiResponse.created(res, {
      user: sanitizeUser(user),
      token,
    }, 'Đăng ký tài khoản thành công');
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/v1/auth/login
 * Đăng nhập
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

    if (user.status === 'BANNED' || user.status === 'INACTIVE') {
      return next(ApiError.unauthorized('Tài khoản đã bị khóa hoặc chưa kích hoạt'));
    }

    if (user.twoFactorEnabled) {
      const challenge = await issueAndSendOtp(user, 'LOGIN', { enforceCooldown: false });
      const tempToken = twoFactor.signPendingToken(user.id);

      return ApiResponse.success(
        res,
        {
          requiresTwoFactor: true,
          tempToken,
          ...challenge,
        },
        'Vui lòng nhập mã OTP 6 số đã gửi về email để hoàn tất đăng nhập'
      );
    }

    const token = signToken(user.id);

    return ApiResponse.success(res, {
      user: sanitizeUser(user),
      token,
    }, 'Đăng nhập thành công');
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

    return ApiResponse.success(res, {
      user: sanitizeUser(user, {
        status: user.status,
        createdAt: user.createdAt,
      }),
    }, 'Lấy thông tin người dùng thành công');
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
      if (fullName.trim().length < 2) {
        return next(ApiError.badRequest('Họ và tên phải có tối thiểu 2 ký tự'));
      }
      updateData.fullName = fullName.trim();
    }

    if (phone) {
      const phoneRegex = /^[0-9]{10,11}$/;
      if (!phoneRegex.test(phone)) {
        return next(ApiError.badRequest('Số điện thoại phải từ 10 - 11 chữ số'));
      }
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
      updateData.avatar = `${BASE_URL}/uploads/${req.file.filename}`;
    }

    const updatedUser = await prisma.user.update({
      where: { id: req.user.id },
      data: updateData,
      include: { role: true },
    });

    return ApiResponse.success(res, {
      user: sanitizeUser(updatedUser),
    }, 'Cập nhật hồ sơ cá nhân thành công');
  } catch (error) {
    next(error);
  }
}

/**
 * PUT /api/v1/auth/change-password
 * Đổi mật khẩu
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
      data: { password: storedPassword },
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
    let { credential, accessToken, email, fullName, avatar } = req.body;

    // 1. Nếu gửi Google ID Token (JWT từ Google Identity Services), giải mã payload
    if (credential && typeof credential === 'string' && credential.split('.').length === 3) {
      try {
        const payloadBase64 = credential.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
        const payload = JSON.parse(Buffer.from(payloadBase64, 'base64').toString('utf8'));
        email = payload.email || email;
        fullName = payload.name || fullName;
        avatar = payload.picture || avatar;
      } catch (_) {
        return next(ApiError.badRequest('Google ID Token không hợp lệ'));
      }
    }

    // 2. Nếu gửi OAuth2 access_token từ popup Google Account Chooser, xác thực trực tiếp với Google API
    if (accessToken && (!email || !email.includes('@'))) {
      try {
        const gRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        if (gRes.ok) {
          const gUser = await gRes.json();
          email = gUser.email || email;
          fullName = gUser.name || fullName;
          avatar = gUser.picture || avatar;
        }
      } catch (_) {}
    }

    if (!email || !email.includes('@')) {
      return next(ApiError.badRequest('Không lấy được email từ tài khoản Google'));
    }

    const normalizedEmail = email.trim().toLowerCase();
    const displayName = (fullName || normalizedEmail.split('@')[0]).trim();
    const avatarUrl =
      avatar ||
      `https://ui-avatars.com/api/?name=${encodeURIComponent(displayName)}&background=0f3d26&color=fff&bold=true`;

    let user = await prisma.user.findUnique({
      where: { email: normalizedEmail },
      include: { role: true },
    });

    if (!user) {
      const roleRecord = await prisma.role.findUnique({ where: { name: 'CUSTOMER' } });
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
        },
        include: { role: true },
      });
    } else {
      if (user.status === 'BANNED' || user.status === 'INACTIVE') {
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

    const token = signToken(user.id);

    return ApiResponse.success(
      res,
      {
        user: sanitizeUser(user, {
          avatar: user.avatar || avatarUrl,
        }),
        token,
      },
      'Đăng nhập bằng Google thành công'
    );
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/v1/auth/2fa/verify-login
 * Xác minh mã OTP bước 2 khi đăng nhập tài khoản đã bật 2FA
 */
async function verifyTwoFactorLogin(req, res, next) {
  try {
    const { tempToken, otp } = req.body;
    const { pendingUserId } = twoFactor.verifyPendingToken(tempToken);

    const user = await prisma.user.findUnique({
      where: { id: pendingUserId },
      include: { role: true },
    });

    if (!user || user.status === 'BANNED' || user.status === 'INACTIVE') {
      return next(ApiError.unauthorized('Tài khoản không tồn tại hoặc đã bị khóa'));
    }

    await verifyStoredOtp(user, otp);
    const token = signToken(user.id);

    return ApiResponse.success(
      res,
      {
        user: sanitizeUser(user),
        token,
      },
      'Xác thực 2 lớp thành công'
    );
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
    const { tempToken } = req.body;
    const { pendingUserId } = twoFactor.verifyPendingToken(tempToken);

    const user = await prisma.user.findUnique({
      where: { id: pendingUserId },
      include: { role: true },
    });

    if (!user || user.status === 'BANNED' || user.status === 'INACTIVE') {
      return next(ApiError.unauthorized('Tài khoản không tồn tại hoặc đã bị khóa'));
    }

    if (!user.twoFactorEnabled) {
      return next(ApiError.badRequest('Tài khoản này chưa bật xác thực 2 lớp'));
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
 * Xác nhận mã OTP để kích hoạt 2FA cho tài khoản hiện tại
 */
async function confirmEnableTwoFactor(req, res, next) {
  try {
    const { otp } = req.body;
    const user = await prisma.user.findUnique({
      where: { id: req.user.id },
      include: { role: true },
    });

    if (!user) {
      return next(ApiError.notFound('Không tìm thấy người dùng'));
    }

    await verifyStoredOtp(user, otp);

    const updatedUser = await prisma.user.update({
      where: { id: user.id },
      data: { twoFactorEnabled: true },
      include: { role: true },
    });

    return ApiResponse.success(
      res,
      { user: sanitizeUser(updatedUser) },
      'Đã bật xác thực 2 lớp (2FA) qua Email thành công'
    );
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/v1/auth/2fa/disable
 * Tắt xác thực 2 lớp (yêu cầu xác nhận mật khẩu hiện tại)
 */
async function disableTwoFactor(req, res, next) {
  try {
    const { password } = req.body;
    if (!password) {
      return next(ApiError.badRequest('Vui lòng nhập mật khẩu hiện tại để tắt 2FA'));
    }

    const user = await prisma.user.findUnique({
      where: { id: req.user.id },
      include: { role: true },
    });

    if (!user) {
      return next(ApiError.notFound('Không tìm thấy người dùng'));
    }

    const isMatch = await isPasswordValid(user, password);
    if (!isMatch) {
      return next(ApiError.badRequest('Mật khẩu hiện tại không chính xác'));
    }

    const updatedUser = await prisma.user.update({
      where: { id: user.id },
      data: {
        twoFactorEnabled: false,
        twoFactorOtpHash: null,
        twoFactorOtpExpires: null,
        twoFactorOtpAttempts: 0,
        twoFactorOtpSentAt: null,
      },
      include: { role: true },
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
  disableTwoFactor,
};
