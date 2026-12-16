const test = require('node:test');
const assert = require('node:assert/strict');

const emailVerifier = require('../src/utils/emailVerifier');
const authController = require('../src/controllers/auth.controller');
const prisma = require('../src/config/db');

test('emailVerifier: từ chối email sai định dạng và domain giả/demo (sportzone.vn, example.com, .test)', async () => {
  for (const fake of [
    'khong-hop-le',
    'admin@sportzone.vn',
    'user@example.com',
    'demo@test.com',
    'abc@domain.local',
    'abc@domain.invalid',
  ]) {
    const res = await emailVerifier.verifyRealEmail(fake, {
      resolveMx: async () => [{ exchange: 'mx.fake.com', priority: 10 }],
    });
    assert.equal(res.valid, false, `Phải từ chối ${fake}`);
  }
});

test('emailVerifier: từ chối domain không có bản ghi MX (ENOTFOUND / mảng rỗng)', async () => {
  const notFound = await emailVerifier.verifyRealEmail('user@domain-khong-ton-tai-xyz.com', {
    resolveMx: async () => {
      const err = new Error('queryMx ENOTFOUND');
      err.code = 'ENOTFOUND';
      throw err;
    },
  });
  assert.equal(notFound.valid, false);
  assert.equal(notFound.reason, 'NO_MX_RECORD');

  const emptyMx = await emailVerifier.verifyRealEmail('user@no-mx-domain.com', {
    resolveMx: async () => [],
  });
  assert.equal(emptyMx.valid, false);
});

test('emailVerifier: chấp nhận email thật có bản ghi MX', async () => {
  const ok = await emailVerifier.verifyRealEmail('vuthanhtung1802@gmail.com', {
    resolveMx: async () => [{ exchange: 'gmail-smtp-in.l.google.com', priority: 5 }],
  });
  assert.equal(ok.valid, true);
});

test('requestEnableTwoFactor báo 400 "Email không chính xác" với tài khoản dùng email giả/demo', async () => {
  const prevFindUnique = prisma.user.findUnique;
  let capturedErr = null;
  try {
    prisma.user.findUnique = async () => ({
      id: 1,
      email: 'admin@sportzone.vn',
      fullName: 'Admin Demo',
      twoFactorEnabled: false,
      role: { name: 'ADMIN' },
    });

    await authController.requestEnableTwoFactor(
      { user: { id: 1 } },
      {},
      (err) => {
        capturedErr = err;
      }
    );

    assert.ok(capturedErr);
    assert.equal(capturedErr.statusCode, 400);
    assert.equal(capturedErr.message, 'Email không chính xác');
  } finally {
    prisma.user.findUnique = prevFindUnique;
  }
});

test('login: tài khoản ADMIN dùng email thật bắt buộc xác thực OTP dù twoFactorEnabled=false', async () => {
  const prevFindUnique = prisma.user.findUnique;
  const prevUpdate = prisma.user.update;
  try {
    prisma.user.findUnique = async () => ({
      id: 99,
      email: 'thanh220906@gmail.com',
      fullName: 'Quản Trị Viên',
      password: '123456',
      status: 'ACTIVE',
      twoFactorEnabled: false,
      role: { id: 2, name: 'ADMIN' },
    });
    prisma.user.update = async ({ data }) => ({ id: 99, ...data });

    let responseBody = null;
    const res = {
      status() {
        return this;
      },
      json(body) {
        responseBody = body;
        return this;
      },
    };
    let nextErr = null;
    await authController.login(
      { body: { email: 'thanh220906@gmail.com', password: '123456' } },
      res,
      (err) => {
        nextErr = err;
      }
    );

    assert.equal(nextErr, null);
    assert.equal(responseBody.data.requires2FA, true);
    assert.ok(responseBody.data.tempToken);
  } finally {
    prisma.user.findUnique = prevFindUnique;
    prisma.user.update = prevUpdate;
  }
});
