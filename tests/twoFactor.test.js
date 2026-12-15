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

test('signPendingToken & verifyPendingToken reject normal session tokens', () => {
  const pending = twoFactor.signPendingToken(42);
  const decoded = twoFactor.verifyPendingToken(pending);
  assert.equal(decoded.pendingUserId, 42);

  const normalSessionToken = jwt.sign({ userId: 42 }, JWT_SECRET, { expiresIn: '1h' });
  assert.throws(() => twoFactor.verifyPendingToken(normalSessionToken), /không hợp lệ/i);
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
