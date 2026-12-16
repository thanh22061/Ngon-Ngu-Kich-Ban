const test = require('node:test');
const assert = require('node:assert/strict');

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
      async create({ data, include }) {
        const created = { id: 99, ...data };
        users.push(created);
        return attachRole(created, include);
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

test('authenticate rejects tempToken and refreshToken', async () => {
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

  const refreshToken = twoFactor.signRefreshToken(10);
  let refreshErr = null;
  await authenticate({ headers: { authorization: `Bearer ${refreshToken}` } }, createRes(), (e) => {
    refreshErr = e;
  });
  assert.ok(refreshErr);
  assert.equal(refreshErr.statusCode, 401);
});

test('verify2FAToken accepts tempToken from Bearer header or body and rejects access/refresh tokens', async () => {
  const mockDb = createMockDb([]);
  const { authenticate } = loadWithMockDb(mockDb);
  const { verify2FAToken } = authenticate;
  assert.equal(typeof verify2FAToken, 'function');

  const tempToken = twoFactor.signPendingToken(21);

  // Từ Authorization Bearer header
  const reqHeader = { headers: { authorization: `Bearer ${tempToken}` }, body: {} };
  let errHeader = null;
  await verify2FAToken(reqHeader, createRes(), (e) => {
    errHeader = e;
  });
  assert.equal(errHeader, undefined);
  assert.equal(reqHeader.pendingUserId, 21);

  // Từ body.tempToken
  const reqBody = { headers: {}, body: { tempToken } };
  let errBody = null;
  await verify2FAToken(reqBody, createRes(), (e) => {
    errBody = e;
  });
  assert.equal(errBody, undefined);
  assert.equal(reqBody.pendingUserId, 21);

  // Access token bị từ chối 401
  const accessToken = twoFactor.signAccessToken(21);
  let errAccess = null;
  await verify2FAToken({ headers: { authorization: `Bearer ${accessToken}` }, body: {} }, createRes(), (e) => {
    errAccess = e;
  });
  assert.ok(errAccess);
  assert.equal(errAccess.statusCode, 401);

  // Refresh token bị từ chối 401
  const refreshToken = twoFactor.signRefreshToken(21);
  let errRefresh = null;
  await verify2FAToken({ headers: {}, body: { tempToken: refreshToken } }, createRes(), (e) => {
    errRefresh = e;
  });
  assert.ok(errRefresh);
  assert.equal(errRefresh.statusCode, 401);
});

test('login with twoFactorEnabled=false issues accessToken and refreshToken immediately', async () => {
  const mockDb = createMockDb([
    {
      id: 10,
      roleId: 1,
      fullName: 'Plain User',
      email: 'plain@example.com',
      phone: '0981111110',
      password: 'password123',
      status: 'ACTIVE',
      twoFactorEnabled: false,
    },
  ]);
  const { authController } = loadWithMockDb(mockDb);

  const { res, err } = await runHandler(authController.login, {
    body: { email: 'plain@example.com', password: 'password123' },
  });

  assert.equal(err, null);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.data.requires2FA, undefined);
  assert.ok(res.body.data.accessToken);
  assert.equal(res.body.data.token, res.body.data.accessToken);
  assert.ok(res.body.data.refreshToken);
  assert.ok(mockDb.users[0].refreshTokenHash);
  assert.equal(res.body.data.user.refreshTokenHash, undefined);
  assert.equal(res.body.data.user.twoFactorBackupCodes, undefined);
});

test('login with twoFactorEnabled=true returns requires2FA, tempToken, devOtp and stores hashed OTP', async () => {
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
  assert.equal(res.body.data.requires2FA, true);
  assert.equal(res.body.data.requiresTwoFactor, true);
  assert.ok(res.body.data.tempToken);
  assert.equal(res.body.data.token, undefined);
  assert.equal(res.body.data.accessToken, undefined);
  assert.equal(res.body.data.refreshToken, undefined);
  assert.match(res.body.data.devOtp, /^\d{6}$/);
  assert.equal(res.body.data.emailMasked, 'so***@example.com');

  const stored = mockDb.users[0];
  assert.ok(stored.twoFactorOtpHash);
  assert.notEqual(stored.twoFactorOtpHash, res.body.data.devOtp);
  assert.equal(stored.twoFactorOtpAttempts, 0);
});

test('verifyTwoFactorLogin issues access + refresh tokens and clears OTP state on valid OTP', async () => {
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
    pendingUserId: 12,
    body: { tempToken, otp: devOtp },
  });

  assert.equal(verifyOut.err, null);
  assert.equal(verifyOut.res.statusCode, 200);
  assert.ok(verifyOut.res.body.data.accessToken);
  assert.equal(verifyOut.res.body.data.token, verifyOut.res.body.data.accessToken);
  assert.ok(verifyOut.res.body.data.refreshToken);
  assert.equal(verifyOut.res.body.data.user.twoFactorEnabled, true);
  assert.equal(mockDb.users[0].twoFactorOtpHash, null);
  assert.ok(mockDb.users[0].refreshTokenHash);
});

test('verifyTwoFactorLogin accepts a one-time backup code and rejects reuse', async () => {
  const { plainCodes, hashedRecords } = await twoFactor.generateBackupCodes(8);
  const mockDb = createMockDb([
    {
      id: 16,
      roleId: 1,
      fullName: 'Backup User',
      email: 'backup@example.com',
      phone: '0981111118',
      password: 'password123',
      status: 'ACTIVE',
      twoFactorEnabled: true,
      twoFactorBackupCodes: JSON.stringify(hashedRecords),
    },
  ]);
  const { authController } = loadWithMockDb(mockDb);

  const loginOut = await runHandler(authController.login, {
    body: { email: 'backup@example.com', password: 'password123' },
  });
  const { tempToken } = loginOut.res.body.data;

  const firstUse = await runHandler(authController.verifyTwoFactorLogin, {
    pendingUserId: 16,
    body: { tempToken, backupCode: plainCodes[0] },
  });
  assert.equal(firstUse.err, null);
  assert.ok(firstUse.res.body.data.accessToken);
  assert.ok(firstUse.res.body.data.refreshToken);

  const secondUse = await runHandler(authController.verifyTwoFactorLogin, {
    pendingUserId: 16,
    body: { tempToken, backupCode: plainCodes[0] },
  });
  assert.ok(secondUse.err);
  assert.equal(secondUse.err.statusCode, 400);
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
      pendingUserId: 13,
      body: { tempToken, otp: wrongOtp },
    });
    assert.equal(attempt.err.statusCode, 400);
  }

  const fifthAttempt = await runHandler(authController.verifyTwoFactorLogin, {
    pendingUserId: 13,
    body: { tempToken, otp: wrongOtp },
  });
  assert.equal(fifthAttempt.err.statusCode, 429);
  assert.equal(mockDb.users[0].twoFactorOtpHash, null);

  // Test expired OTP
  mockDb.users[0].twoFactorOtpHash = twoFactor.hashOtp('654321');
  mockDb.users[0].twoFactorOtpExpires = new Date(Date.now() - 1000);
  mockDb.users[0].twoFactorOtpAttempts = 0;

  const expiredOut = await runHandler(authController.verifyTwoFactorLogin, {
    pendingUserId: 13,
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
    pendingUserId: 14,
    body: { tempToken: loginOut.res.body.data.tempToken },
  });
  assert.equal(resendOut.err.statusCode, 429);
});

test('enable returns 8 backupCodes once; disable requires password + valid OTP or backupCode', async () => {
  const mockDb = createMockDb([
    {
      id: 15,
      roleId: 1,
      fullName: 'Toggle User',
      email: 'toggle@gmail.com',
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
  assert.equal(Array.isArray(confirmEnable.res.body.data.backupCodes), true);
  assert.equal(confirmEnable.res.body.data.backupCodes.length, 8);
  assert.ok(mockDb.users[0].twoFactorBackupCodes);
  assert.equal(confirmEnable.res.body.data.user.twoFactorBackupCodes, undefined);

  // Thiếu OTP/backupCode khi tắt 2FA -> 400
  const disableNoCode = await runHandler(authController.disableTwoFactor, {
    user: { id: 15 },
    body: { password: 'password123' },
  });
  assert.equal(disableNoCode.err.statusCode, 400);
  assert.equal(mockDb.users[0].twoFactorEnabled, true);

  // Gửi OTP xác nhận tắt 2FA (reset cooldown để test ngay)
  mockDb.users[0].twoFactorOtpSentAt = null;
  const reqDisable = await runHandler(authController.requestDisableTwoFactor, {
    user: { id: 15 },
    body: {},
  });
  assert.equal(reqDisable.err, null);
  assert.match(reqDisable.res.body.data.devOtp, /^\d{6}$/);

  // Sai mật khẩu -> 400
  const badPassword = await runHandler(authController.disableTwoFactor, {
    user: { id: 15 },
    body: { password: 'wrong-password', otp: reqDisable.res.body.data.devOtp },
  });
  assert.equal(badPassword.err.statusCode, 400);
  assert.equal(mockDb.users[0].twoFactorEnabled, true);

  // Đúng mật khẩu + đúng OTP -> tắt thành công và xóa backup codes
  const goodDisable = await runHandler(authController.disableTwoFactor, {
    user: { id: 15 },
    body: { password: 'password123', otp: reqDisable.res.body.data.devOtp },
  });
  assert.equal(goodDisable.err, null);
  assert.equal(goodDisable.res.body.data.user.twoFactorEnabled, false);
  assert.equal(mockDb.users[0].twoFactorEnabled, false);
  assert.equal(mockDb.users[0].twoFactorBackupCodes, null);
});

test('register requires real email, enables 2FA and sends OTP challenge', async () => {
  const mockDb = createMockDb([]);
  const { authController } = loadWithMockDb(mockDb);

  const fakeRes = await runHandler(authController.register, {
    body: {
      fullName: 'Fake User',
      email: 'newuser@example.com',
      phone: '0912345670',
      password: 'password123',
    },
  });
  assert.ok(fakeRes.err);
  assert.equal(fakeRes.err.statusCode, 400);
  assert.equal(fakeRes.err.message, 'Email không chính xác');

  const regRes = await runHandler(authController.register, {
    body: {
      fullName: 'New User',
      email: 'newuser@gmail.com',
      phone: '0912345678',
      password: 'password123',
    },
  });

  assert.equal(regRes.err, null);
  assert.equal(regRes.res.statusCode, 201);
  assert.equal(regRes.res.body.data.requires2FA, true);
  assert.ok(regRes.res.body.data.tempToken);
  assert.match(regRes.res.body.data.devOtp, /^\d{6}$/);
  assert.equal(mockDb.users[0].twoFactorEnabled, true);
});

test('refresh rotates refreshToken and logout revokes it', async () => {
  const mockDb = createMockDb([
    {
      id: 20,
      roleId: 1,
      fullName: 'Refresh User',
      email: 'refresh@example.com',
      phone: '0981111120',
      password: 'password123',
      status: 'ACTIVE',
      twoFactorEnabled: false,
    },
  ]);
  const { authController } = loadWithMockDb(mockDb);

  const loginOut = await runHandler(authController.login, {
    body: { email: 'refresh@example.com', password: 'password123' },
  });
  const firstRefresh = loginOut.res.body.data.refreshToken;

  const refreshOut = await runHandler(authController.refreshToken, {
    body: { refreshToken: firstRefresh },
  });
  assert.equal(refreshOut.err, null);
  assert.ok(refreshOut.res.body.data.accessToken);
  assert.ok(refreshOut.res.body.data.refreshToken);
  assert.notEqual(refreshOut.res.body.data.refreshToken, firstRefresh);

  // Refresh token cũ bị từ chối sau khi đã rotate
  const reuseOld = await runHandler(authController.refreshToken, {
    body: { refreshToken: firstRefresh },
  });
  assert.ok(reuseOld.err);
  assert.equal(reuseOld.err.statusCode, 401);

  // Logout thu hồi refresh token mới
  const logoutOut = await runHandler(authController.logout, {
    user: { id: 20 },
    body: {},
  });
  assert.equal(logoutOut.err, null);
  assert.equal(mockDb.users[0].refreshTokenHash, null);

  const afterLogout = await runHandler(authController.refreshToken, {
    body: { refreshToken: refreshOut.res.body.data.refreshToken },
  });
  assert.ok(afterLogout.err);
  assert.equal(afterLogout.err.statusCode, 401);
});

test('backup code brute-force locks account for 5 minutes after 5 failed attempts and blocks parallel reuse', async () => {
  const { plainCodes, hashedRecords } = await twoFactor.generateBackupCodes(8);
  const mockDb = createMockDb([
    {
      id: 22,
      roleId: 1,
      fullName: 'Lock Backup User',
      email: 'lockbackup@example.com',
      phone: '0981111122',
      password: 'password123',
      status: 'ACTIVE',
      twoFactorEnabled: true,
      twoFactorBackupCodes: JSON.stringify(hashedRecords),
    },
  ]);
  const { authController } = loadWithMockDb(mockDb);

  const loginOut = await runHandler(authController.login, {
    body: { email: 'lockbackup@example.com', password: 'password123' },
  });
  const { tempToken } = loginOut.res.body.data;

  // 2 request song song gửi cùng 1 backup code -> chỉ đúng 1 request thành công
  const [p1, p2] = await Promise.all([
    runHandler(authController.verifyTwoFactorLogin, {
      pendingUserId: 22,
      body: { tempToken, backupCode: plainCodes[0] },
    }),
    runHandler(authController.verifyTwoFactorLogin, {
      pendingUserId: 22,
      body: { tempToken, backupCode: plainCodes[0] },
    }),
  ]);
  const successes = [p1, p2].filter((r) => r.err === null);
  const failures = [p1, p2].filter((r) => r.err !== null);
  assert.equal(successes.length, 1);
  assert.equal(failures.length, 1);
  assert.equal(failures[0].err.statusCode, 400);

  // 5 lần nhập sai backup code -> khóa 429, lần thứ 6 kể cả mã đúng vẫn bị chặn 429
  mockDb.users[0].twoFactorOtpAttempts = 0;
  for (let i = 1; i <= 4; i += 1) {
    const fail = await runHandler(authController.verifyTwoFactorLogin, {
      pendingUserId: 22,
      body: { tempToken, backupCode: 'DEAD-BEEF' },
    });
    assert.equal(fail.err.statusCode, 400);
  }
  const fifth = await runHandler(authController.verifyTwoFactorLogin, {
    pendingUserId: 22,
    body: { tempToken, backupCode: 'DEAD-BEEF' },
  });
  assert.equal(fifth.err.statusCode, 429);

  const sixthEvenValid = await runHandler(authController.verifyTwoFactorLogin, {
    pendingUserId: 22,
    body: { tempToken, backupCode: plainCodes[1] },
  });
  assert.equal(sixthEvenValid.err.statusCode, 429);
});

test('admin with real email sends OTP via SMTP on login even when twoFactorEnabled is false', async () => {
  const mailerPath = require.resolve('../src/utils/mailer');
  const origMailerCache = require.cache[mailerPath];
  const sentPayloads = [];
  require.cache[mailerPath] = {
    id: mailerPath,
    filename: mailerPath,
    loaded: true,
    exports: {
      isSmtpConfigured: () => true,
      sendOtpEmail: async (payload) => {
        sentPayloads.push(payload);
        return { deliveryMode: 'SMTP', messageId: '<admin-otp@gmail.com>' };
      },
    },
  };

  try {
    const mockDb = createMockDb([
      {
        id: 2,
        roleId: 3,
        fullName: 'Quản Trị Viên SportZone',
        email: 'thanh220906@gmail.com',
        phone: '0901000001',
        password: 'password123',
        status: 'ACTIVE',
        twoFactorEnabled: false,
      },
    ]);
    const { authController } = loadWithMockDb(mockDb);

    const out = await runHandler(authController.login, {
      body: { email: 'thanh220906@gmail.com', password: 'password123' },
    });
    assert.equal(out.err, null);
    assert.equal(out.res.statusCode, 200);
    assert.equal(out.res.body.data.requires2FA, true);
    assert.equal(out.res.body.data.deliveryMode, 'SMTP');
    assert.equal(out.res.body.data.devOtp, undefined);
    assert.equal(sentPayloads.length, 1);
    assert.equal(sentPayloads[0].to, 'thanh220906@gmail.com');
    assert.equal(sentPayloads[0].purpose, 'LOGIN');
    assert.match(sentPayloads[0].otp, /^\d{6}$/);
  } finally {
    require.cache[mailerPath] = origMailerCache;
    delete require.cache[require.resolve('../src/controllers/auth.controller')];
  }
});

test('admin with internal/fake email and twoFactorEnabled=false logs in without OTP', async () => {
  const mockDb = createMockDb([
    {
      id: 3,
      roleId: 3,
      fullName: 'Admin Nội Bộ',
      email: 'admin@sportzone.vn',
      phone: '0901000002',
      password: 'password123',
      status: 'ACTIVE',
      twoFactorEnabled: false,
    },
  ]);
  const { authController } = loadWithMockDb(mockDb);

  const out = await runHandler(authController.login, {
    body: { email: 'admin@sportzone.vn', password: 'password123' },
  });
  assert.equal(out.err, null);
  assert.equal(out.res.statusCode, 200);
  assert.equal(out.res.body.data.requires2FA, undefined);
  assert.ok(out.res.body.data.accessToken);
});

test('login returns 400 when SMTP fails to send OTP instead of silently returning 200', async () => {
  const mailerPath = require.resolve('../src/utils/mailer');
  const origMailerCache = require.cache[mailerPath];
  require.cache[mailerPath] = {
    id: mailerPath,
    filename: mailerPath,
    loaded: true,
    exports: {
      isSmtpConfigured: () => true,
      sendOtpEmail: async () => {
        const err = new Error('SMTP connection timeout');
        throw err;
      },
    },
  };

  try {
    const mockDb = createMockDb([
      {
        id: 4,
        roleId: 3,
        fullName: 'Admin SMTP Error',
        email: 'thanh220906@gmail.com',
        phone: '0901000003',
        password: 'password123',
        status: 'ACTIVE',
        twoFactorEnabled: false,
      },
    ]);
    const { authController } = loadWithMockDb(mockDb);

    const out = await runHandler(authController.login, {
      body: { email: 'thanh220906@gmail.com', password: 'password123' },
    });
    assert.ok(out.err);
    assert.equal(out.err.statusCode, 400);
    assert.match(out.err.message, /Không thể gửi email xác thực OTP/);
  } finally {
    require.cache[mailerPath] = origMailerCache;
    delete require.cache[require.resolve('../src/controllers/auth.controller')];
  }
});
