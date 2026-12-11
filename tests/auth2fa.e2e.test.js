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
    { id: 2, name: 'OWNER' },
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
    user: {
      async findUnique({ where, include }) {
        return withRole(users.find((u) => matchesWhere(u, where)), include);
      },
      async findFirst({ where, include }) {
        return withRole(users.find((u) => matchesWhere(u, where)), include);
      },
      async create({ data, include }) {
        const user = { id: nextId += 1, ...data };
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

test('full Email OTP 2FA HTTP round trip on the Express app', async () => {
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    // 1. Register a fresh customer
    const register = await httpRequest(baseUrl, '/auth/register', {
      method: 'POST',
      body: {
        fullName: 'E2E Two Factor',
        email: 'e2e.2fa@example.com',
        phone: '0987654321',
        password: 'password123',
        role: 'CUSTOMER',
      },
    });
    assert.equal(register.status, 201);
    const sessionToken = register.body.data.token;
    assert.ok(sessionToken);
    assert.equal(register.body.data.user.twoFactorEnabled, false);

    // 2. Request OTP to enable 2FA
    const enableRequest = await httpRequest(baseUrl, '/auth/2fa/enable/request', {
      method: 'POST',
      token: sessionToken,
    });
    assert.equal(enableRequest.status, 200);
    assert.equal(enableRequest.body.data.deliveryMode, 'DEV_PREVIEW');
    assert.match(enableRequest.body.data.devOtp, /^\d{6}$/);
    assert.match(enableRequest.body.data.emailMasked, /^e2\*\*\*@example\.com$/);

    // 3. Confirm the OTP and flip twoFactorEnabled on
    const enableConfirm = await httpRequest(baseUrl, '/auth/2fa/enable/confirm', {
      method: 'POST',
      token: sessionToken,
      body: { otp: enableRequest.body.data.devOtp },
    });
    assert.equal(enableConfirm.status, 200);
    assert.equal(enableConfirm.body.data.user.twoFactorEnabled, true);

    // 4. Password login now returns a pending 2FA challenge, not a session token
    const login = await httpRequest(baseUrl, '/auth/login', {
      method: 'POST',
      body: { email: 'e2e.2fa@example.com', password: 'password123' },
    });
    assert.equal(login.status, 200);
    assert.equal(login.body.data.requiresTwoFactor, true);
    assert.equal(login.body.data.token, undefined);
    assert.ok(login.body.data.tempToken);
    assert.match(login.body.data.devOtp, /^\d{6}$/);

    // 5. tempToken must never pass the authenticate middleware
    const meWithTempToken = await httpRequest(baseUrl, '/auth/me', { token: login.body.data.tempToken });
    assert.equal(meWithTempToken.status, 401);

    // 6. A normal session JWT must not be accepted as tempToken
    const badVerify = await httpRequest(baseUrl, '/auth/2fa/verify-login', {
      method: 'POST',
      body: { tempToken: sessionToken, otp: login.body.data.devOtp },
    });
    assert.equal(badVerify.status, 401);

    // 7. Resend immediately is blocked by the 60s cooldown
    const resend = await httpRequest(baseUrl, '/auth/2fa/resend-login', {
      method: 'POST',
      body: { tempToken: login.body.data.tempToken },
    });
    assert.equal(resend.status, 429);

    // 8. Verify the OTP and receive a real session JWT
    const verify = await httpRequest(baseUrl, '/auth/2fa/verify-login', {
      method: 'POST',
      body: { tempToken: login.body.data.tempToken, otp: login.body.data.devOtp },
    });
    assert.equal(verify.status, 200);
    assert.ok(verify.body.data.token);
    assert.equal(verify.body.data.user.twoFactorEnabled, true);

    // 9. The issued JWT can access protected routes
    const me = await httpRequest(baseUrl, '/auth/me', { token: verify.body.data.token });
    assert.equal(me.status, 200);
    assert.equal(me.body.data.user.email, 'e2e.2fa@example.com');

    // 10. Disable 2FA with the correct password
    const disable = await httpRequest(baseUrl, '/auth/2fa/disable', {
      method: 'POST',
      token: verify.body.data.token,
      body: { password: 'password123' },
    });
    assert.equal(disable.status, 200);
    assert.equal(disable.body.data.user.twoFactorEnabled, false);

    // 11. The next login skips the OTP challenge
    const loginAfterDisable = await httpRequest(baseUrl, '/auth/login', {
      method: 'POST',
      body: { email: 'e2e.2fa@example.com', password: 'password123' },
    });
    assert.equal(loginAfterDisable.status, 200);
    assert.ok(loginAfterDisable.body.data.token);
    assert.equal(loginAfterDisable.body.data.requiresTwoFactor, undefined);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
