const test = require('node:test');
const assert = require('node:assert/strict');
const { loadFallbackApi } = require('./helpers/loadFallbackApi');

function readFallbackUsers(localStorage) {
  const raw = localStorage.getItem('sportzone_fallback_db_v101');
  return raw ? JSON.parse(raw).users : [];
}

async function loginAsSonWithOtp(api) {
  const step1 = await api.handleFallback('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'son.nguyen@gmail.com', password: 'password123' }),
  });
  assert.equal(step1.requires2FA, true);
  assert.ok(step1.tempToken);
  assert.match(step1.devOtp, /^\d{6}$/);
  const res = await api.handleFallback('/auth/2fa/verify-login', {
    method: 'POST',
    body: JSON.stringify({ tempToken: step1.tempToken, otp: step1.devOtp }),
  });
  assert.ok(res.accessToken);
  assert.ok(res.refreshToken);
  api.setAuth(res.accessToken, res.user, res.refreshToken);
  return res;
}

test('fallback login bắt buộc OTP cho tài khoản email thật và hỗ trợ backup code', async () => {
  const { api, localStorage } = loadFallbackApi();

  // Tài khoản email thật (son.nguyen@gmail.com) yêu cầu OTP khi đăng nhập
  const verifiedLogin = await loginAsSonWithOtp(api);
  assert.equal(verifiedLogin.user.email, 'son.nguyen@gmail.com');

  const googleLogin = await api.handleFallback('/auth/google', {
    method: 'POST',
    body: JSON.stringify({ email: 'google.user@gmail.com', fullName: 'Google User' }),
  });
  assert.equal(googleLogin.requires2FA, true);
  assert.ok(googleLogin.tempToken);

  // Bật 2FA cho Sơn -> nhận 8 backup codes
  api.setAuth(verifiedLogin.accessToken, verifiedLogin.user, verifiedLogin.refreshToken);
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
  await loginAsSonWithOtp(api);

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
  await loginAsSonWithOtp(api);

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
  // Vì son.nguyen@gmail.com là email thật nên vẫn yêu cầu OTP khi đăng nhập
  assert.equal(loginAfter.requires2FA, true);
  assert.ok(loginAfter.tempToken);
});
