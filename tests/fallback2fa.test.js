const test = require('node:test');
const assert = require('node:assert/strict');
const { loadFallbackApi } = require('./helpers/loadFallbackApi');

function readFallbackUsers(localStorage) {
  const raw = localStorage.getItem('sportzone_fallback_db_v101');
  return raw ? JSON.parse(raw).users : [];
}

async function loginPlainAsSon(api) {
  const res = await api.handleFallback('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'son.nguyen@gmail.com', password: 'password123' }),
  });
  assert.equal(res.requires2FA, undefined);
  assert.ok(res.accessToken);
  assert.ok(res.refreshToken);
  api.setAuth(res.accessToken, res.user, res.refreshToken);
  return res;
}

test('fallback login tôn trọng twoFactorEnabled (tắt -> cấp token ngay, bật -> yêu cầu OTP/backup code)', async () => {
  const { api, localStorage } = loadFallbackApi();

  // Chưa bật 2FA -> đăng nhập thẳng (cả email và Google)
  const plainLogin = await loginPlainAsSon(api);
  assert.equal(plainLogin.user.email, 'son.nguyen@gmail.com');

  const googleLogin = await api.handleFallback('/auth/google', {
    method: 'POST',
    body: JSON.stringify({ email: 'google.user@gmail.com', fullName: 'Google User' }),
  });
  assert.equal(googleLogin.requires2FA, undefined);
  assert.ok(googleLogin.accessToken);
  assert.equal(googleLogin.user.email, 'google.user@gmail.com');

  // Bật 2FA cho Sơn -> nhận 8 backup codes
  api.setAuth(plainLogin.accessToken, plainLogin.user, plainLogin.refreshToken);
  const enableChallenge = await api.handleFallback('/auth/2fa/enable/request', { method: 'POST' });
  assert.match(enableChallenge.devOtp, /^\d{6}$/);
  const enabled = await api.handleFallback('/auth/2fa/enable/confirm', {
    method: 'POST',
    body: JSON.stringify({ otp: enableChallenge.devOtp }),
  });
  assert.equal(enabled.user.twoFactorEnabled, true);
  assert.equal(Array.isArray(enabled.backupCodes), true);
  assert.equal(enabled.backupCodes.length, 8);

  // Đăng nhập lại sau khi bật 2FA -> yêu cầu OTP
  const login2fa = await api.handleFallback('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'son.nguyen@gmail.com', password: 'password123' }),
  });
  assert.equal(login2fa.requires2FA, true);
  assert.equal(login2fa.requiresTwoFactor, true);
  assert.equal(login2fa.accessToken, undefined);
  assert.match(login2fa.tempToken, /^demo-2fa-\d+$/);
  assert.match(login2fa.devOtp, /^\d{6}$/);

  const storedUser = readFallbackUsers(localStorage).find((u) => u.email === 'son.nguyen@gmail.com');
  assert.ok(storedUser.twoFactorOtpHash);
  assert.notEqual(storedUser.twoFactorOtpHash, login2fa.devOtp);

  // Xác thực bằng backup code -> thành công, dùng lại lần 2 bị từ chối
  const verifiedByBackup = await api.handleFallback('/auth/2fa/verify-login', {
    method: 'POST',
    body: JSON.stringify({ tempToken: login2fa.tempToken, backupCode: enabled.backupCodes[0] }),
  });
  assert.ok(verifiedByBackup.accessToken);
  assert.ok(verifiedByBackup.refreshToken);

  await assert.rejects(
    () =>
      api.handleFallback('/auth/2fa/verify-login', {
        method: 'POST',
        body: JSON.stringify({ tempToken: login2fa.tempToken, backupCode: enabled.backupCodes[0] }),
      }),
    /không chính xác|đã được sử dụng/i
  );
});

test('fallback resend enforces 60s cooldown and verify-login locks after 5 wrong OTPs', async () => {
  const { api } = loadFallbackApi();
  await loginPlainAsSon(api);

  const enableChallenge = await api.handleFallback('/auth/2fa/enable/request', { method: 'POST' });
  await api.handleFallback('/auth/2fa/enable/confirm', {
    method: 'POST',
    body: JSON.stringify({ otp: enableChallenge.devOtp }),
  });

  const login = await api.handleFallback('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'son.nguyen@gmail.com', password: 'password123' }),
  });

  await assert.rejects(
    () =>
      api.handleFallback('/auth/2fa/resend-login', {
        method: 'POST',
        body: JSON.stringify({ tempToken: login.tempToken }),
      }),
    /Vui lòng đợi \d+ giây/
  );

  const wrongOtp = login.devOtp === '000000' ? '111111' : '000000';
  for (let attempt = 1; attempt <= 4; attempt += 1) {
    await assert.rejects(
      () =>
        api.handleFallback('/auth/2fa/verify-login', {
          method: 'POST',
          body: JSON.stringify({ tempToken: login.tempToken, otp: wrongOtp }),
        }),
      /Mã OTP không chính xác/
    );
  }

  await assert.rejects(
    () =>
      api.handleFallback('/auth/2fa/verify-login', {
        method: 'POST',
        body: JSON.stringify({ tempToken: login.tempToken, otp: wrongOtp }),
      }),
    /quá 5 lần/
  );
});

test('fallback disable 2FA requires password + OTP/backupCode and login afterwards succeeds directly', async () => {
  const { api } = loadFallbackApi();
  await loginPlainAsSon(api);

  const enableChallenge = await api.handleFallback('/auth/2fa/enable/request', { method: 'POST' });
  const enabled = await api.handleFallback('/auth/2fa/enable/confirm', {
    method: 'POST',
    body: JSON.stringify({ otp: enableChallenge.devOtp }),
  });

  await assert.rejects(
    () =>
      api.handleFallback('/auth/2fa/disable', {
        method: 'POST',
        body: JSON.stringify({ password: 'password123' }),
      }),
    /OTP|dự phòng/i
  );

  const disabled = await api.handleFallback('/auth/2fa/disable', {
    method: 'POST',
    body: JSON.stringify({ password: 'password123', backupCode: enabled.backupCodes[0] }),
  });
  assert.equal(disabled.user.twoFactorEnabled, false);

  const loginAfter = await api.handleFallback('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'son.nguyen@gmail.com', password: 'password123' }),
  });
  assert.equal(loginAfter.requires2FA, undefined);
  assert.ok(loginAfter.accessToken);
});
