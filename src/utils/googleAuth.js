const { OAuth2Client } = require('google-auth-library');
const ApiError = require('./apiError');

const USERINFO_URL = 'https://www.googleapis.com/oauth2/v3/userinfo';

function toProfile(payload) {
  if (!payload || payload.email_verified !== true || !payload.email) {
    throw ApiError.unauthorized('Tài khoản Google chưa xác thực email');
  }

  return {
    email: payload.email,
    fullName: payload.name,
    avatar: payload.picture,
  };
}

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

  return toProfile(payload);
}

/**
 * Xác thực Google OAuth2 access token bằng endpoint userinfo chính thức.
 *
 * @param {string} accessToken OAuth2 access token từ Google Identity Services
 * @param {{ fetch?: Function }} [deps] Dependency injection cho test
 * @returns {Promise<{ email: string, fullName: string|undefined, avatar: string|undefined }>}
 */
async function verifyGoogleAccessToken(accessToken, deps = {}) {
  if (!accessToken || typeof accessToken !== 'string') {
    throw ApiError.badRequest('Thiếu Google access token');
  }

  const fetchImpl = deps.fetch || global.fetch;
  let response;
  try {
    response = await fetchImpl(USERINFO_URL, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
  } catch (_) {
    throw ApiError.unauthorized('Không xác thực được Google access token');
  }

  if (!response || !response.ok) {
    throw ApiError.unauthorized('Google access token không hợp lệ hoặc đã hết hạn');
  }

  let payload;
  try {
    payload = await response.json();
  } catch (_) {
    throw ApiError.unauthorized('Không đọc được thông tin tài khoản Google');
  }

  return toProfile(payload);
}

/**
 * Chỉ trả về danh tính Google đã được xác thực. Không bao giờ tin email từ body.
 * Ưu tiên `credential` (ID token), sau đó `accessToken`.
 *
 * @param {{ credential?: string, accessToken?: string }} input
 * @param {object} [deps] Dependency injection cho test
 */
async function resolveGoogleIdentity({ credential, accessToken } = {}, deps = {}) {
  if (credential) {
    return verifyGoogleIdToken(credential, deps);
  }

  if (accessToken) {
    return verifyGoogleAccessToken(accessToken, deps);
  }

  throw ApiError.badRequest('Vui lòng cung cấp Google credential hoặc accessToken');
}

module.exports = {
  verifyGoogleIdToken,
  verifyGoogleAccessToken,
  resolveGoogleIdentity,
};
