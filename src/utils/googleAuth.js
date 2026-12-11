const { OAuth2Client } = require('google-auth-library');
const ApiError = require('./apiError');

/**
 * Xác thực Google ID token bằng thư viện chính thức của Google.
 * Kiểm tra chữ ký, issuer, thời hạn và audience (GOOGLE_CLIENT_ID).
 *
 * @param {string} credential Google ID token (JWT) từ Google Identity Services
 * @param {{ clientId?: string, client?: object }} [deps] Dependency injection cho test
 * @returns {Promise<{ email: string, fullName: string|undefined, avatar: string|undefined }>}
 */
async function verifyGoogleIdToken(credential, deps = {}) {
  const clientId = deps.clientId ?? process.env.GOOGLE_CLIENT_ID ?? '';
  if (!clientId) {
    throw ApiError.badRequest('Chưa cấu hình Google Client ID');
  }

  if (!credential || typeof credential !== 'string') {
    throw ApiError.badRequest('Thiếu Google ID token');
  }

  const client = deps.client || new OAuth2Client(clientId);
  let payload;
  try {
    const ticket = await client.verifyIdToken({ idToken: credential, audience: clientId });
    payload = ticket.getPayload();
  } catch (_) {
    throw ApiError.unauthorized('Google ID token không hợp lệ hoặc đã hết hạn');
  }

  if (!payload || payload.email_verified !== true || !payload.email) {
    throw ApiError.unauthorized('Tài khoản Google chưa xác thực email');
  }

  return {
    email: payload.email,
    fullName: payload.name,
    avatar: payload.picture,
  };
}

module.exports = {
  verifyGoogleIdToken,
};
