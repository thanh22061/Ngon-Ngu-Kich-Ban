const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');

const twoFactor = require('../src/utils/twoFactor');
const mailer = require('../src/utils/mailer');
const { JWT_SECRET } = require('../src/config/environment');

test('generateOtpCode returns 6 numeric digits and hashOtp/verifyOtpHash work', () => {
  const code = twoFactor.generateOtpCode();
  assert.match(code, /^\d{6}$/);
  const hash = twoFactor.hashOtp(code);
  assert.equal(twoFactor.verifyOtpHash(code, hash), true);
  assert.equal(twoFactor.verifyOtpHash('000000', twoFactor.hashOtp('111111')), false);
});

test('maskEmail hides middle characters while preserving domain', () => {
  assert.equal(twoFactor.maskEmail('son.nguyen@gmail.com'), 'so***@gmail.com');
  assert.equal(twoFactor.maskEmail('ab@gmail.com'), 'a***@gmail.com');
});

test('signPendingToken & verifyPendingToken use scope 2fa_pending and reject access/refresh tokens', () => {
  const pending = twoFactor.signPendingToken(42);
  const raw = jwt.verify(pending, JWT_SECRET);
  assert.equal(raw.scope, '2fa_pending');
  const decoded = twoFactor.verifyPendingToken(pending);
  assert.equal(decoded.pendingUserId, 42);

  const accessToken = twoFactor.signAccessToken(42);
  assert.throws(() => twoFactor.verifyPendingToken(accessToken), /không hợp lệ/i);

  const refreshToken = twoFactor.signRefreshToken(42);
  assert.throws(() => twoFactor.verifyPendingToken(refreshToken), /không hợp lệ/i);
});

test('signAccessToken & signRefreshToken produce distinct token types and hashToken verifies safely', () => {
  const accessToken = twoFactor.signAccessToken(7);
  const accessPayload = jwt.verify(accessToken, JWT_SECRET);
  assert.equal(accessPayload.userId, 7);
  assert.equal(accessPayload.tokenType, 'access');

  const refreshToken = twoFactor.signRefreshToken(7);
  const refreshPayload = twoFactor.verifyRefreshToken(refreshToken);
  assert.equal(refreshPayload.userId, 7);
  assert.equal(refreshPayload.tokenType, 'refresh');
  assert.ok(refreshPayload.jti);

  // Access token không thể dùng như refresh token
  assert.throws(() => twoFactor.verifyRefreshToken(accessToken), /không hợp lệ/i);

  const hashed = twoFactor.hashToken(refreshToken);
  assert.equal(twoFactor.verifyTokenHash(refreshToken, hashed), true);
  assert.equal(twoFactor.verifyTokenHash('wrong-token', hashed), false);
});

test('generateBackupCodes tạo 8 mã hash bằng bcrypt và consumeBackupCode chỉ cho dùng 1 lần', async () => {
  const { plainCodes, hashedRecords } = await twoFactor.generateBackupCodes(8);
  assert.equal(plainCodes.length, 8);
  assert.equal(hashedRecords.length, 8);
  assert.match(plainCodes[0], /^[A-F0-9]{4}-[A-F0-9]{4}$/);
  assert.ok(hashedRecords[0].hash.startsWith('$2'), 'Backup code phải được hash bằng bcrypt');
  assert.equal(hashedRecords[0].used, false);

  const serialized = JSON.stringify(hashedRecords);
  // Chấp nhận nhập chữ thường không dấu gạch ngang
  const firstInput = plainCodes[0].toLowerCase().replace('-', '');
  const firstUse = await twoFactor.consumeBackupCode(firstInput, serialized);
  assert.equal(firstUse.matched, true);
  const updatedRecords = JSON.parse(firstUse.updatedSerialized);
  assert.equal(updatedRecords[0].used, true);

  // Dùng lại cùng mã lần 2 phải bị từ chối
  const secondUse = await twoFactor.consumeBackupCode(plainCodes[0], firstUse.updatedSerialized);
  assert.equal(secondUse.matched, false);

  // Mã sai bị từ chối
  const invalidUse = await twoFactor.consumeBackupCode('FFFF-0000', firstUse.updatedSerialized);
  assert.equal(invalidUse.matched, false);
});

test('getResendWaitSeconds enforces 60s cooldown', () => {
  const now = Date.now();
  assert.equal(twoFactor.getResendWaitSeconds(null, now), 0);
  assert.equal(twoFactor.getResendWaitSeconds(new Date(now - 20_000), now), 40);
  assert.equal(twoFactor.getResendWaitSeconds(new Date(now - 61_000), now), 0);
});

test('sendOtpEmail falls back to DEV_PREVIEW when SMTP is not configured in non-production', async () => {
  const result = await mailer.sendOtpEmail(
    { to: 'user@example.com', fullName: 'User', otp: '123456', purpose: 'LOGIN' },
    { smtpConfig: { host: '', user: '', pass: '' }, nodeEnv: 'development' }
  );
  assert.equal(result.deliveryMode, 'DEV_PREVIEW');
  assert.equal(result.devOtp, '123456');
});

test('sendOtpEmail omits devOtp in production when SMTP is missing', async () => {
  await assert.rejects(
    () =>
      mailer.sendOtpEmail(
        { to: 'user@example.com', fullName: 'User', otp: '123456', purpose: 'LOGIN' },
        { smtpConfig: { host: '', user: '', pass: '' }, nodeEnv: 'production' }
      ),
    /SMTP/i
  );
});

test('sendOtpEmail reuses pooled SMTP transporter for identical config', async () => {
  let transportCreated = 0;
  let capturedConfig = null;
  let mailSent = 0;
  const fakeCreateTransport = (config) => {
    transportCreated += 1;
    capturedConfig = config;
    return {
      sendMail: async () => {
        mailSent += 1;
      },
    };
  };

  const smtpConfig = {
    host: 'smtp.example.com',
    port: 587,
    secure: false,
    user: 'bot@example.com',
    pass: 'secret',
    from: 'SportZone <bot@example.com>',
  };

  await mailer.sendOtpEmail(
    { to: 'a@example.com', fullName: 'A', otp: '111111', purpose: 'LOGIN' },
    { smtpConfig, createTransport: fakeCreateTransport }
  );
  await mailer.sendOtpEmail(
    { to: 'b@example.com', fullName: 'B', otp: '222222', purpose: 'LOGIN' },
    { smtpConfig, createTransport: fakeCreateTransport }
  );

  assert.equal(transportCreated, 1);
  assert.equal(mailSent, 2);
  assert.equal(capturedConfig.pool, true);
});

test('sendOtpEmail returns messageId and throws when SMTP rejects recipient', async () => {
  const smtpConfig = {
    host: 'smtp.gmail.com',
    port: 587,
    secure: false,
    user: 'thanh220906@gmail.com',
    pass: 'app-password',
    from: 'SportZone <thanh220906@gmail.com>',
  };

  const okResult = await mailer.sendOtpEmail(
    { to: 'thanh220906@gmail.com', fullName: 'Admin', otp: '654321', purpose: 'LOGIN' },
    {
      smtpConfig,
      createTransport: () => ({
        sendMail: async () => ({ messageId: '<msg-admin-1@gmail.com>', rejected: [] }),
      }),
    }
  );
  assert.equal(okResult.deliveryMode, 'SMTP');
  assert.equal(okResult.messageId, '<msg-admin-1@gmail.com>');

  await assert.rejects(
    () =>
      mailer.sendOtpEmail(
        { to: 'invalid@gmail.com', fullName: 'Invalid', otp: '654321', purpose: 'LOGIN' },
        {
          smtpConfig,
          createTransport: () => ({
            sendMail: async () => ({ messageId: '<msg-rej@gmail.com>', rejected: ['invalid@gmail.com'] }),
          }),
        }
      ),
    (err) => Array.isArray(err.rejected) && err.rejected.includes('invalid@gmail.com')
  );
});
