const test = require('node:test');
const assert = require('node:assert/strict');
const { loadFallbackApi } = require('./helpers/loadFallbackApi');

function readFallbackUsers(localStorage) {
  const raw = localStorage.getItem('sportzone_fallback_db_v101');
  return raw ? JSON.parse(raw).users : [];
}

async function loginAsSon(api) {
  const challenge = await api.handleFallback('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'son.nguyen@gmail.com', password: 'password123' }),
  });
  assert.equal(challenge.requiresTwoFactor, true);
  const verified = await api.handleFallback('/auth/2fa/verify-login', {
    method: 'POST',
    body: JSON.stringify({ tempToken: challenge.tempToken, otp: challenge.devOtp }),
  });
  api.setAuth(verified.token, verified.user);
  return verified;
}

test('fallback login (email và Google) đều yêu cầu OTP 2FA', async () => {
  const { api, localStorage } = loadFallbackApi();

  const login = await api.handleFallback('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'son.nguyen@gmail.com', password: 'password123' }),
  });
  assert.equal(login.requiresTwoFactor, true);
  assert.equal(login.token, undefined);
  assert.match(login.tempToken, /^demo-2fa-\d+$/);
  assert.match(login.devOtp, /^\d{6}$/);
  assert.match(login.emailMasked, /^so\*\*\*@gmail\.com$/);

  const storedUser = readFallbackUsers(localStorage).find((u) => u.email === 'son.nguyen@gmail.com');
  assert.ok(storedUser.twoFactorOtpHash, 'OTP hash should be stored in fallback DB');
  assert.notEqual(storedUser.twoFactorOtpHash, login.devOtp, 'OTP must not be stored in plaintext');

  const verified = await api.handleFallback('/auth/2fa/verify-login', {
    method: 'POST',
    body: JSON.stringify({ tempToken: login.tempToken, otp: login.devOtp }),
  });
  assert.match(verified.token, /^demo-jwt-token-\d+$/);

  const googleLogin = await api.handleFallback('/auth/google', {
    method: 'POST',
    body: JSON.stringify({ email: 'google.user@gmail.com', fullName: 'Google User' }),
  });
  assert.equal(googleLogin.requiresTwoFactor, true);
  assert.equal(googleLogin.token, undefined);
  assert.match(googleLogin.devOtp, /^\d{6}$/);

  const verifiedGoogle = await api.handleFallback('/auth/2fa/verify-login', {
    method: 'POST',
    body: JSON.stringify({ tempToken: googleLogin.tempToken, otp: googleLogin.devOtp }),
  });
  assert.match(verifiedGoogle.token, /^demo-jwt-token-\d+$/);
  assert.equal(verifiedGoogle.user.email, 'google.user@gmail.com');
});

test('fallback resend enforces 60s cooldown and verify-login locks after 5 wrong OTPs', async () => {
  const { api } = loadFallbackApi();

  const login = await api.handleFallback('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'son.nguyen@gmail.com', password: 'password123' }),
  });

  await assert.rejects(
    () => api.handleFallback('/auth/2fa/resend-login', {
      method: 'POST',
      body: JSON.stringify({ tempToken: login.tempToken }),
    }),
    /Vui lòng đợi \d+ giây/
  );

  const wrongOtp = login.devOtp === '000000' ? '111111' : '000000';
  for (let attempt = 1; attempt <= 4; attempt += 1) {
    await assert.rejects(
      () => api.handleFallback('/auth/2fa/verify-login', {
        method: 'POST',
        body: JSON.stringify({ tempToken: login.tempToken, otp: wrongOtp }),
      }),
      /Mã OTP không chính xác/
    );
  }

  await assert.rejects(
    () => api.handleFallback('/auth/2fa/verify-login', {
      method: 'POST',
      body: JSON.stringify({ tempToken: login.tempToken, otp: wrongOtp }),
    }),
    /quá 5 lần/
  );

  await assert.rejects(
    () => api.handleFallback('/auth/2fa/verify-login', {
      method: 'POST',
      body: JSON.stringify({ tempToken: login.tempToken, otp: login.devOtp }),
    }),
    /Không có mã OTP đang hoạt động/
  );
});

test('fallback disable 2FA requires the current password and login still enforces OTP', async () => {
  const { api } = loadFallbackApi();
  await loginAsSon(api);

  const enableChallenge = await api.handleFallback('/auth/2fa/enable/request', { method: 'POST' });
  await api.handleFallback('/auth/2fa/enable/confirm', {
    method: 'POST',
    body: JSON.stringify({ otp: enableChallenge.devOtp }),
  });

  await assert.rejects(
    () => api.handleFallback('/auth/2fa/disable', {
      method: 'POST',
      body: JSON.stringify({ password: 'wrong-password' }),
    }),
    /Mật khẩu hiện tại không chính xác/
  );

  const disabled = await api.handleFallback('/auth/2fa/disable', {
    method: 'POST',
    body: JSON.stringify({ password: 'password123' }),
  });
  assert.equal(disabled.user.twoFactorEnabled, false);
  assert.equal(api.getCurrentUser().twoFactorEnabled, false);

  const login = await api.handleFallback('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'son.nguyen@gmail.com', password: 'password123' }),
  });
  assert.equal(login.requiresTwoFactor, true);
  assert.equal(login.token, undefined);
});
