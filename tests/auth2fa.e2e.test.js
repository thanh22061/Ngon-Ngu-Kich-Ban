const test = require('node:test');
const assert = require('node:assert/strict');

process.env.NODE_ENV = 'development';
process.env.SMTP_HOST = '';
process.env.SMTP_USER = '';
process.env.SMTP_PASS = '';

const dbPath = require.resolve('../src/config/db');
const vaultPath = require.resolve('../src/utils/passwordVault');

function createMockDb() {
  const roles = [
    { id: 1, name: 'CUSTOMER' },
    { id: 3, name: 'ADMIN' },
  ];
  const users = [];
  let nextId = 100;

  function withRole(user, include) {
    if (!user) return null;
    const copy = { ...user };
    if (include && include.role) {
      copy.role = roles.find((r) => r.id === copy.roleId) || roles[0];
    }
    return copy;
  }

  function matchesWhere(user, where) {
    if (where.id !== undefined && user.id !== where.id) return false;
    if (where.email !== undefined && user.email !== where.email) return false;
    if (where.phone !== undefined && user.phone !== where.phone) return false;
    if (where.OR) {
      return where.OR.some((condition) => matchesWhere(user, condition));
    }
    return true;
  }

  return {
    users,
    user: {
      async findUnique({ where, include }) {
        return withRole(users.find((u) => matchesWhere(u, where)), include);
      },
      async findFirst({ where, include }) {
        return withRole(users.find((u) => matchesWhere(u, where)), include);
      },
      async create({ data, include }) {
        const user = { id: (nextId += 1), ...data };
        users.push(user);
        return withRole(user, include);
      },
      async update({ where, data, include }) {
        const idx = users.findIndex((u) => matchesWhere(u, where));
        if (idx === -1) throw new Error('User not found');
        users[idx] = { ...users[idx], ...data };
        return withRole(users[idx], include);
      },
    },
    role: {
      async findUnique({ where }) {
        return roles.find((r) => r.name === where.name || r.id === where.id) || null;
      },
    },
  };
}

const mockDb = createMockDb();
require.cache[dbPath] = {
  id: dbPath,
  filename: dbPath,
  loaded: true,
  exports: mockDb,
};
require.cache[vaultPath] = {
  id: vaultPath,
  filename: vaultPath,
  loaded: true,
  exports: {
    formatPasswordForStorage: (email, password) => password,
    resolvePlainPassword: (user) => user.password,
    getMode: () => 'PLAIN',
    savePlainPassword: () => {},
    setMode: () => 'PLAIN',
  },
};

const app = require('../src/app');

async function httpRequest(baseUrl, path, { method = 'GET', token, body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(`${baseUrl}/api/v1${path}`, {
    method,
    headers,
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const json = await response.json();
  return { status: response.status, body: json };
}

test('full Email OTP 2FA, backup codes, refresh token & disable flow on Express app', async () => {
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    // 1. Đăng ký tài khoản mới bằng email thật -> bật 2FA sẵn và gửi OTP xác thực ngay
    const register = await httpRequest(baseUrl, '/auth/register', {
      method: 'POST',
      body: {
        fullName: 'E2E Two Factor',
        email: 'e2e.2fa@gmail.com',
        phone: '0987654321',
        password: 'password123',
        role: 'CUSTOMER',
      },
    });
    assert.equal(register.status, 201);
    assert.equal(register.body.data.requires2FA, true);
    assert.ok(register.body.data.tempToken);
    assert.match(register.body.data.devOtp, /^\d{6}$/);

    // 2. Xác thực OTP sau đăng ký -> nhận access + refresh token
    const verifiedReg = await httpRequest(baseUrl, '/auth/2fa/verify-login', {
      method: 'POST',
      body: {
        tempToken: register.body.data.tempToken,
        otp: register.body.data.devOtp,
      },
    });
    assert.equal(verifiedReg.status, 200);
    assert.equal(verifiedReg.body.data.user.twoFactorEnabled, true);
    const sessionToken = verifiedReg.body.data.accessToken;
    const refreshTok = verifiedReg.body.data.refreshToken;
    assert.ok(sessionToken);
    assert.ok(refreshTok);

    // 3. Refresh token hoạt động và không dùng refreshToken cho /auth/me được
    const meWithRefresh = await httpRequest(baseUrl, '/auth/me', { token: refreshTok });
    assert.equal(meWithRefresh.status, 401);

    const refreshed = await httpRequest(baseUrl, '/auth/refresh', {
      method: 'POST',
      body: { refreshToken: refreshTok },
    });
    assert.equal(refreshed.status, 200);
    assert.ok(refreshed.body.data.accessToken);
    assert.notEqual(refreshed.body.data.refreshToken, refreshTok);

    // 4. Tắt 2FA rồi bật lại để lấy 8 backup codes (chỉ 1 lần)
    const reqDisableInit = await httpRequest(baseUrl, '/auth/2fa/disable/request', {
      method: 'POST',
      token: refreshed.body.data.accessToken,
    });
    assert.equal(reqDisableInit.status, 200);
    const confirmDisableInit = await httpRequest(baseUrl, '/auth/2fa/disable', {
      method: 'POST',
      token: refreshed.body.data.accessToken,
      body: { password: 'password123', otp: reqDisableInit.body.data.devOtp },
    });
    assert.equal(confirmDisableInit.status, 200);
    assert.equal(confirmDisableInit.body.data.user.twoFactorEnabled, false);

    // Chờ hết cooldown bằng cách reset twoFactorOtpSentAt trên mock user
    mockDb.users[0].twoFactorOtpSentAt = null;

    const reqEnable = await httpRequest(baseUrl, '/auth/2fa/enable/request', {
      method: 'POST',
      token: refreshed.body.data.accessToken,
    });
    assert.equal(reqEnable.status, 200);
    assert.match(reqEnable.body.data.devOtp, /^\d{6}$/);

    const confirmEnable = await httpRequest(baseUrl, '/auth/2fa/enable/confirm', {
      method: 'POST',
      token: refreshed.body.data.accessToken,
      body: { otp: reqEnable.body.data.devOtp },
    });
    assert.equal(confirmEnable.status, 200);
    assert.equal(confirmEnable.body.data.user.twoFactorEnabled, true);
    const backupCodes = confirmEnable.body.data.backupCodes;
    assert.equal(Array.isArray(backupCodes), true);
    assert.equal(backupCodes.length, 8);

    // 5. Đăng nhập sau khi bật 2FA -> KHÔNG trả access token, trả requires2FA + tempToken
    const login2fa = await httpRequest(baseUrl, '/auth/login', {
      method: 'POST',
      body: { email: 'e2e.2fa@gmail.com', password: 'password123' },
    });
    assert.equal(login2fa.status, 200);
    assert.equal(login2fa.body.data.requires2FA, true);
    assert.equal(login2fa.body.data.accessToken, undefined);
    assert.ok(login2fa.body.data.tempToken);

    // 6. tempToken không qua được /auth/me; accessToken không qua được verify-login
    const meWithTemp = await httpRequest(baseUrl, '/auth/me', { token: login2fa.body.data.tempToken });
    assert.equal(meWithTemp.status, 401);

    const badVerify = await httpRequest(baseUrl, '/auth/2fa/verify-login', {
      method: 'POST',
      token: refreshed.body.data.accessToken,
      body: { otp: login2fa.body.data.devOtp },
    });
    assert.equal(badVerify.status, 401);

    // 7. Xác thực 2FA bằng backup code qua Authorization Bearer tempToken
    const verifyByBackup = await httpRequest(baseUrl, '/auth/2fa/verify-login', {
      method: 'POST',
      token: login2fa.body.data.tempToken,
      body: { backupCode: backupCodes[0] },
    });
    assert.equal(verifyByBackup.status, 200);
    assert.ok(verifyByBackup.body.data.accessToken);
    assert.ok(verifyByBackup.body.data.refreshToken);

    // 8. Dùng lại backup code đã dùng -> 400
    const reuseBackup = await httpRequest(baseUrl, '/auth/2fa/verify-login', {
      method: 'POST',
      token: login2fa.body.data.tempToken,
      body: { backupCode: backupCodes[0] },
    });
    assert.equal(reuseBackup.status, 400);

    // 9. Tắt 2FA yêu cầu password + OTP (hoặc backup code)
    const disableNoCode = await httpRequest(baseUrl, '/auth/2fa/disable', {
      method: 'POST',
      token: verifyByBackup.body.data.accessToken,
      body: { password: 'password123' },
    });
    assert.equal(disableNoCode.status, 400);

    const disableWithBackup = await httpRequest(baseUrl, '/auth/2fa/disable', {
      method: 'POST',
      token: verifyByBackup.body.data.accessToken,
      body: { password: 'password123', backupCode: backupCodes[1] },
    });
    assert.equal(disableWithBackup.status, 200);
    assert.equal(disableWithBackup.body.data.user.twoFactorEnabled, false);

    // 10. Vì e2e.2fa@gmail.com là email thật -> đăng nhập vẫn yêu cầu OTP 2FA
    const loginAfterDisable = await httpRequest(baseUrl, '/auth/login', {
      method: 'POST',
      body: { email: 'e2e.2fa@gmail.com', password: 'password123' },
    });
    assert.equal(loginAfterDisable.status, 200);
    assert.equal(loginAfterDisable.body.data.requires2FA, true);
    assert.ok(loginAfterDisable.body.data.tempToken);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
