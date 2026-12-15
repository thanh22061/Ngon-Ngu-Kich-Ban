const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

// Ensure DEV_PREVIEW mode for controller tests
process.env.NODE_ENV = 'development';
process.env.SMTP_HOST = '';
process.env.SMTP_USER = '';
process.env.SMTP_PASS = '';

const dbPath = require.resolve('../src/config/db');
const twoFactor = require('../src/utils/twoFactor');

function createMockDb(initialUsers) {
  const users = initialUsers.map((u) => ({ ...u }));
  const roles = [
    { id: 1, name: 'CUSTOMER' },
    { id: 3, name: 'ADMIN' },
  ];

  function attachRole(user, include) {
    if (!user) return null;
    const copy = { ...user };
    if (include && include.role) {
      copy.role = roles.find((r) => r.id === copy.roleId) || { id: 1, name: 'CUSTOMER' };
    }
    return copy;
  }

  return {
    users,
    user: {
      async findUnique({ where, include }) {
        const found = users.find((u) =>
          where.id !== undefined ? u.id === where.id : u.email === where.email
        );
        return attachRole(found, include);
      },
      async findFirst({ where, include }) {
        const found = users.find((u) => {
          if (where.OR) {
            return where.OR.some((c) => (c.email && u.email === c.email) || (c.phone && u.phone === c.phone));
          }
          return false;
        });
        return attachRole(found, include);
      },
      async update({ where, data, include }) {
        const idx = users.findIndex((u) => u.id === where.id);
        if (idx === -1) throw new Error('User not found');
        users[idx] = { ...users[idx], ...data };
        return attachRole(users[idx], include);
      },
    },
    role: {
      async findUnique({ where }) {
        return roles.find((r) => r.name === where.name) || null;
      },
    },
  };
}

function loadWithMockDb(mockDb) {
  require.cache[dbPath] = {
    id: dbPath,
    filename: dbPath,
    loaded: true,
    exports: mockDb,
  };
  delete require.cache[require.resolve('../src/middleware/auth.middleware')];
  delete require.cache[require.resolve('../src/controllers/auth.controller')];
  return {
    authenticate: require('../src/middleware/auth.middleware'),
    authController: require('../src/controllers/auth.controller'),
  };
}

function createRes() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

async function runHandler(fn, req) {
  const res = createRes();
  let err = null;
  await fn(req, res, (e) => {
    err = e;
  });
  return { res, err };
}

test('authenticate rejects tempToken signed for 2FA pending login', async () => {
  const mockDb = createMockDb([
    {
      id: 10,
      roleId: 1,
      fullName: 'Test User',
      email: 'user@example.com',
      phone: '0981111111',
      password: 'password123',
      status: 'ACTIVE',
      twoFactorEnabled: true,
    },
  ]);
  const { authenticate } = loadWithMockDb(mockDb);
  const tempToken = twoFactor.signPendingToken(10);

  let nextErr = null;
  await authenticate({ headers: { authorization: `Bearer ${tempToken}` } }, createRes(), (e) => {
    nextErr = e;
  });

  assert.ok(nextErr);
  assert.equal(nextErr.statusCode, 401);
});

test('login with twoFactorEnabled=true returns requiresTwoFactor, tempToken, devOtp and stores hashed OTP', async () => {
  const mockDb = createMockDb([
    {
      id: 11,
      roleId: 1,
      fullName: 'Son Nguyen',
      email: 'son@example.com',
      phone: '0981111112',
      password: 'password123',
      status: 'ACTIVE',
      twoFactorEnabled: true,
    },
  ]);
  const { authController } = loadWithMockDb(mockDb);

  const { res, err } = await runHandler(authController.login, {
    body: { email: 'son@example.com', password: 'password123' },
  });

  assert.equal(err, null);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.data.requiresTwoFactor, true);
  assert.ok(res.body.data.tempToken);
  assert.equal(res.body.data.token, undefined);
  assert.match(res.body.data.devOtp, /^\d{6}$/);
  assert.equal(res.body.data.emailMasked, 'so***@example.com');

  const stored = mockDb.users[0];
  assert.ok(stored.twoFactorOtpHash);
  assert.notEqual(stored.twoFactorOtpHash, res.body.data.devOtp);
  assert.equal(stored.twoFactorOtpAttempts, 0);
});

test('verifyTwoFactorLogin issues JWT and clears OTP state on valid code', async () => {
  const mockDb = createMockDb([
    {
      id: 12,
      roleId: 1,
      fullName: 'Quang Nguyen',
      email: 'quang@example.com',
      phone: '0981111113',
      password: 'password123',
      status: 'ACTIVE',
      twoFactorEnabled: true,
    },
  ]);
  const { authController } = loadWithMockDb(mockDb);

  const loginOut = await runHandler(authController.login, {
    body: { email: 'quang@example.com', password: 'password123' },
  });
  const { tempToken, devOtp } = loginOut.res.body.data;

  const verifyOut = await runHandler(authController.verifyTwoFactorLogin, {
    body: { tempToken, otp: devOtp },
  });

  assert.equal(verifyOut.err, null);
  assert.equal(verifyOut.res.statusCode, 200);
  assert.ok(verifyOut.res.body.data.token);
  assert.equal(verifyOut.res.body.data.user.twoFactorEnabled, true);
  assert.equal(mockDb.users[0].twoFactorOtpHash, null);
});

test('verifyTwoFactorLogin locks challenge on 5th wrong OTP (429) and rejects expired OTP (400)', async () => {
  const mockDb = createMockDb([
    {
      id: 13,
      roleId: 1,
      fullName: 'Lock Test',
      email: 'lock@example.com',
      phone: '0981111114',
      password: 'password123',
      status: 'ACTIVE',
      twoFactorEnabled: true,
    },
  ]);
  const { authController } = loadWithMockDb(mockDb);

  const loginOut = await runHandler(authController.login, {
    body: { email: 'lock@example.com', password: 'password123' },
  });
  const { tempToken, devOtp } = loginOut.res.body.data;
  const wrongOtp = devOtp === '000000' ? '111111' : '000000';

  for (let i = 1; i <= 4; i++) {
    const attempt = await runHandler(authController.verifyTwoFactorLogin, {
      body: { tempToken, otp: wrongOtp },
    });
    assert.equal(attempt.err.statusCode, 400);
  }

  const fifthAttempt = await runHandler(authController.verifyTwoFactorLogin, {
    body: { tempToken, otp: wrongOtp },
  });
  assert.equal(fifthAttempt.err.statusCode, 429);
  assert.equal(mockDb.users[0].twoFactorOtpHash, null);

  // Test expired OTP
  mockDb.users[0].twoFactorOtpHash = twoFactor.hashOtp('654321');
  mockDb.users[0].twoFactorOtpExpires = new Date(Date.now() - 1000);
  mockDb.users[0].twoFactorOtpAttempts = 0;

  const expiredOut = await runHandler(authController.verifyTwoFactorLogin, {
    body: { tempToken, otp: '654321' },
  });
  assert.equal(expiredOut.err.statusCode, 400);
});

test('resendTwoFactorLogin enforces 60s cooldown (429)', async () => {
  const mockDb = createMockDb([
    {
      id: 14,
      roleId: 1,
      fullName: 'Cooldown User',
      email: 'cool@example.com',
      phone: '0981111115',
      password: 'password123',
      status: 'ACTIVE',
      twoFactorEnabled: true,
    },
  ]);
  const { authController } = loadWithMockDb(mockDb);

  const loginOut = await runHandler(authController.login, {
    body: { email: 'cool@example.com', password: 'password123' },
  });

  const resendOut = await runHandler(authController.resendTwoFactorLogin, {
    body: { tempToken: loginOut.res.body.data.tempToken },
  });
  assert.equal(resendOut.err.statusCode, 429);
});

test('enable/request + enable/confirm enables 2FA and disable requires valid password', async () => {
  const mockDb = createMockDb([
    {
      id: 15,
      roleId: 1,
      fullName: 'Toggle User',
      email: 'toggle@example.com',
      phone: '0981111116',
      password: 'password123',
      status: 'ACTIVE',
      twoFactorEnabled: false,
    },
  ]);
  const { authController } = loadWithMockDb(mockDb);

  const reqEnable = await runHandler(authController.requestEnableTwoFactor, {
    user: { id: 15 },
    body: {},
  });
  assert.equal(reqEnable.err, null);
  assert.match(reqEnable.res.body.data.devOtp, /^\d{6}$/);

  const confirmEnable = await runHandler(authController.confirmEnableTwoFactor, {
    user: { id: 15 },
    body: { otp: reqEnable.res.body.data.devOtp },
  });
  assert.equal(confirmEnable.err, null);
  assert.equal(confirmEnable.res.body.data.user.twoFactorEnabled, true);
  assert.equal(mockDb.users[0].twoFactorEnabled, true);

  const badDisable = await runHandler(authController.disableTwoFactor, {
    user: { id: 15 },
    body: { password: 'wrong-password' },
  });
  assert.equal(badDisable.err.statusCode, 400);
  assert.equal(mockDb.users[0].twoFactorEnabled, true);

  const goodDisable = await runHandler(authController.disableTwoFactor, {
    user: { id: 15 },
    body: { password: 'password123' },
  });
  assert.equal(goodDisable.err, null);
  assert.equal(goodDisable.res.body.data.user.twoFactorEnabled, false);
  assert.equal(mockDb.users[0].twoFactorEnabled, false);
});

test('register requires Email OTP before issuing session token', async () => {
  const mockDb = createMockDb([]);
  mockDb.user.create = async ({ data, include }) => {
    const created = { id: 99, ...data };
    mockDb.users.push(created);
    return include?.role ? { ...created, role: { id: 1, name: 'CUSTOMER' } } : created;
  };
  const { authController } = loadWithMockDb(mockDb);
  const regRes = await runHandler(authController.register, {
    body: {
      fullName: 'New User',
      email: 'newuser@example.com',
      phone: '0912345678',
      password: 'password123',
    },
  });

  assert.equal(regRes.err, null);
  assert.equal(regRes.res.body.data.requiresTwoFactor, true);
  assert.equal(regRes.res.body.data.token, undefined);
  assert.ok(regRes.res.body.data.tempToken);
  assert.match(regRes.res.body.data.devOtp, /^\d{6}$/);

  const verifyRes = await runHandler(authController.verifyTwoFactorLogin, {
    body: {
      tempToken: regRes.res.body.data.tempToken,
      otp: regRes.res.body.data.devOtp,
    },
  });

  assert.equal(verifyRes.err, null);
  assert.ok(verifyRes.res.body.data.token);
  assert.equal(verifyRes.res.body.data.user.email, 'newuser@example.com');
});
