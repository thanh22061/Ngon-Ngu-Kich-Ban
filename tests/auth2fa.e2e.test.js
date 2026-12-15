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
    assert.equal(register.body.data.requiresTwoFactor, true);
    assert.equal(register.body.data.token, undefined);
    assert.ok(register.body.data.tempToken);
    assert.match(register.body.data.devOtp, /^\d{6}$/);

    const verifyRegister = await httpRequest(baseUrl, '/auth/2fa/verify-login', {
      method: 'POST',
      body: {
        tempToken: register.body.data.tempToken,
        otp: register.body.data.devOtp,
      },
    });
    assert.equal(verifyRegister.status, 200);
    const sessionToken = verifyRegister.body.data.token;
    assert.ok(sessionToken);
    assert.equal(verifyRegister.body.data.user.twoFactorEnabled, true);

    // 2. Password login requires Email OTP immediately after registration
    const login = await httpRequest(baseUrl, '/auth/login', {
      method: 'POST',
      body: { email: 'e2e.2fa@example.com', password: 'password123' },
    });
    assert.equal(login.status, 200);
    assert.equal(login.body.data.requiresTwoFactor, true);
    assert.equal(login.body.data.token, undefined);
    assert.ok(login.body.data.tempToken);
    assert.match(login.body.data.devOtp, /^\d{6}$/);
    assert.match(login.body.data.emailMasked, /^e2\*\*\*@example\.com$/);

    // 3. tempToken must never pass the authenticate middleware
    const meWithTempToken = await httpRequest(baseUrl, '/auth/me', { token: login.body.data.tempToken });
    assert.equal(meWithTempToken.status, 401);

    // 4. A normal session JWT must not be accepted as tempToken
    const badVerify = await httpRequest(baseUrl, '/auth/2fa/verify-login', {
      method: 'POST',
      body: { tempToken: sessionToken, otp: login.body.data.devOtp },
    });
    assert.equal(badVerify.status, 401);

    // 5. Resend immediately is blocked by the 60s cooldown
    const resend = await httpRequest(baseUrl, '/auth/2fa/resend-login', {
      method: 'POST',
      body: { tempToken: login.body.data.tempToken },
    });
    assert.equal(resend.status, 429);

    // 6. Verify the OTP and receive a real session JWT
    const verify = await httpRequest(baseUrl, '/auth/2fa/verify-login', {
      method: 'POST',
      body: { tempToken: login.body.data.tempToken, otp: login.body.data.devOtp },
    });
    assert.equal(verify.status, 200);
    assert.ok(verify.body.data.token);
    assert.equal(verify.body.data.user.twoFactorEnabled, true);

    // 7. The issued JWT can access protected routes
    const me = await httpRequest(baseUrl, '/auth/me', { token: verify.body.data.token });
    assert.equal(me.status, 200);
    assert.equal(me.body.data.user.email, 'e2e.2fa@example.com');

    // 8. Google login also requires Email OTP sent to the Google email
    const originalFetch = global.fetch;
    global.fetch = async (url, options) => {
      if (String(url).includes('oauth2/v3/userinfo')) {
        return {
          ok: true,
          async json() {
            return {
              email: 'google.2fa@gmail.com',
              email_verified: true,
              name: 'Google Two Factor',
              picture: 'https://example.com/g.png',
            };
          },
        };
      }
      return originalFetch(url, options);
    };

    try {
      const googleLoginRes = await httpRequest(baseUrl, '/auth/google', {
        method: 'POST',
        body: { accessToken: 'valid-google-token' },
      });
      assert.equal(googleLoginRes.status, 200);
      assert.equal(googleLoginRes.body.data.requiresTwoFactor, true);
      assert.equal(googleLoginRes.body.data.token, undefined);
      assert.ok(googleLoginRes.body.data.tempToken);
      assert.match(googleLoginRes.body.data.devOtp, /^\d{6}$/);
      assert.match(googleLoginRes.body.data.emailMasked, /^go\*\*\*@gmail\.com$/);

      const verifyGoogle = await httpRequest(baseUrl, '/auth/2fa/verify-login', {
        method: 'POST',
        body: {
          tempToken: googleLoginRes.body.data.tempToken,
          otp: googleLoginRes.body.data.devOtp,
        },
      });
      assert.equal(verifyGoogle.status, 200);
      assert.ok(verifyGoogle.body.data.token);
      assert.equal(verifyGoogle.body.data.user.email, 'google.2fa@gmail.com');
    } finally {
      global.fetch = originalFetch;
    }

    // 9. Even if twoFactorEnabled is toggled off, login still enforces Email OTP
    const disable = await httpRequest(baseUrl, '/auth/2fa/disable', {
      method: 'POST',
      token: verify.body.data.token,
      body: { password: 'password123' },
    });
    assert.equal(disable.status, 200);
    assert.equal(disable.body.data.user.twoFactorEnabled, false);

    const loginAfterDisable = await httpRequest(baseUrl, '/auth/login', {
      method: 'POST',
      body: { email: 'e2e.2fa@example.com', password: 'password123' },
    });
    assert.equal(loginAfterDisable.status, 200);
    assert.equal(loginAfterDisable.body.data.requiresTwoFactor, true);
    assert.equal(loginAfterDisable.body.data.token, undefined);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
