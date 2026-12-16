const nodemailer = require('nodemailer');
const env = require('../config/environment');

const transporterPoolByFactory = new WeakMap();

function getDefaultSmtpConfig() {
  return {
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_SECURE,
    user: env.SMTP_USER,
    pass: env.SMTP_PASS,
    from: env.SMTP_FROM,
  };
}

function getPooledTransporter(smtpConfig, createTransport) {
  let factoryCache = transporterPoolByFactory.get(createTransport);
  if (!factoryCache) {
    factoryCache = new Map();
    transporterPoolByFactory.set(createTransport, factoryCache);
  }

  const cacheKey = `${smtpConfig.host}:${smtpConfig.port || 587}:${Boolean(smtpConfig.secure)}:${smtpConfig.user}:${smtpConfig.pass}`;
  if (!factoryCache.has(cacheKey)) {
    factoryCache.set(
      cacheKey,
      createTransport({
        pool: true,
        maxConnections: 5,
        connectionTimeout: 10000,
        greetingTimeout: 10000,
        socketTimeout: 15000,
        host: smtpConfig.host,
        port: smtpConfig.port || 587,
        secure: Boolean(smtpConfig.secure),
        auth: {
          user: smtpConfig.user,
          pass: smtpConfig.pass,
        },
      })
    );
  }

  return factoryCache.get(cacheKey);
}

/**
 * Kiểm tra cấu hình SMTP đã đầy đủ hay chưa
 */
function isSmtpConfigured(smtpConfig = getDefaultSmtpConfig()) {
  return Boolean(smtpConfig && smtpConfig.host && smtpConfig.user && smtpConfig.pass);
}

/**
 * Gửi email OTP xác thực 2FA qua SMTP (hoặc chế độ DEV_PREVIEW khi non-production chưa cấu hình SMTP)
 */
async function sendOtpEmail({ to, fullName, otp, purpose = 'LOGIN' }, deps = {}) {
  const smtpConfig = deps.smtpConfig || getDefaultSmtpConfig();
  const nodeEnv = deps.nodeEnv || env.NODE_ENV;
  const createTransport = deps.createTransport || nodemailer.createTransport.bind(nodemailer);

  if (!isSmtpConfigured(smtpConfig)) {
    if (nodeEnv === 'production') {
      throw new Error('Máy chủ chưa cấu hình SMTP để gửi mã OTP xác thực 2FA');
    }
    console.info(`[2FA DEV_PREVIEW] OTP (${purpose}) cho ${to}: ${otp}`);
    return { deliveryMode: 'DEV_PREVIEW', devOtp: otp };
  }

  const actionLabel =
    purpose === 'ENABLE_2FA'
      ? 'kích hoạt xác thực 2 lớp (2FA)'
      : purpose === 'DISABLE_2FA'
        ? 'tắt xác thực 2 lớp (2FA)'
        : 'đăng nhập tài khoản SportZone';

  const transporter = getPooledTransporter(smtpConfig, createTransport);

  const info = await transporter.sendMail({
    from: smtpConfig.from || smtpConfig.user,
    to,
    subject: `[SportZone] Mã xác thực OTP: ${otp}`,
    text: `Xin chào ${fullName || 'bạn'},\n\nMã OTP để ${actionLabel} của bạn là: ${otp}\nMã có hiệu lực trong 5 phút. Không chia sẻ mã này cho bất kỳ ai.`,
    html: `
      <div style="font-family:Arial,sans-serif;max-width:480px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:16px">
        <h2 style="margin:0 0 12px;color:#0f3d26">SportZone — Xác thực 2 lớp (2FA)</h2>
        <p style="color:#334155;font-size:14px">Xin chào <strong>${fullName || 'bạn'}</strong>,</p>
        <p style="color:#334155;font-size:14px">Mã OTP để ${actionLabel} của bạn là:</p>
        <div style="margin:20px 0;padding:16px;text-align:center;background:#f0fdf4;border:1px dashed #16a34a;border-radius:12px;font-size:28px;font-weight:bold;letter-spacing:6px;color:#0f3d26">
          ${otp}
        </div>
        <p style="color:#64748b;font-size:12px">Mã có hiệu lực trong <strong>5 phút</strong>. Nếu bạn không thực hiện yêu cầu này, hãy đổi mật khẩu ngay.</p>
      </div>
    `,
  });

  if (info && Array.isArray(info.rejected) && info.rejected.length > 0) {
    const err = new Error(`Máy chủ SMTP từ chối địa chỉ nhận: ${info.rejected.join(', ')}`);
    err.rejected = info.rejected;
    throw err;
  }

  const messageId = (info && info.messageId) || null;
  console.info(`[2FA SMTP SENT] purpose=${purpose} to=${to} messageId=${messageId || 'n/a'}`);

  return { deliveryMode: 'SMTP', messageId };
}

module.exports = {
  isSmtpConfigured,
  sendOtpEmail,
};
