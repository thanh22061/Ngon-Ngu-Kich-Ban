const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { webcrypto } = require('node:crypto');

function createLocalStorage() {
  const store = new Map();
  return {
    getItem(key) {
      return store.has(key) ? store.get(key) : null;
    },
    setItem(key, value) {
      store.set(key, String(value));
    },
    removeItem(key) {
      store.delete(key);
    },
    clear() {
      store.clear();
    },
  };
}

function loadFallbackApi() {
  const source = fs.readFileSync(path.join(__dirname, '../public/js/api.js'), 'utf8');
  const localStorage = createLocalStorage();
  const sandbox = {
    window: { location: { port: '5000' }, app: { handleSessionExpired() {} } },
    localStorage,
    fetch: async () => {
      throw new Error('Failed to fetch');
    },
    console,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    URLSearchParams,
    TextEncoder,
    crypto: webcrypto,
    atob: (value) => Buffer.from(value, 'base64').toString('binary'),
    btoa: (value) => Buffer.from(value, 'binary').toString('base64'),
  };
  vm.createContext(sandbox);
  const rolesSource = fs.readFileSync(path.join(__dirname, '../shared/roles.js'), 'utf8');
  vm.runInContext(rolesSource, sandbox, { filename: 'shared/roles.js' });
  sandbox.window.SZRoles = sandbox.SZRoles;
  vm.runInContext(source, sandbox, { filename: 'public/js/api.js' });
  return { api: sandbox.window.api, localStorage };
}

function readFallbackUsers(localStorage) {
  const raw = localStorage.getItem('sportzone_fallback_db_v101');
  return raw ? JSON.parse(raw).users : [];
}

async function loginAsSon(api) {
  const login = await api.handleFallback('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'son.nguyen@gmail.com', password: 'password123' }),
  });
  api.setAuth(login.token, login.user);
  return login;
}

test('fallback 2FA enable flow then login returns an OTP challenge', async () => {
  const { api, localStorage } = loadFallbackApi();
  await loginAsSon(api);

  const challenge = await api.handleFallback('/auth/2fa/enable/request', { method: 'POST' });
  assert.equal(challenge.deliveryMode, 'DEV_PREVIEW');
  assert.match(challenge.emailMasked, /^so\*\*\*@gmail\.com$/);
  assert.match(challenge.devOtp, /^\d{6}$/);

  const storedUser = readFallbackUsers(localStorage).find((u) => u.email === 'son.nguyen@gmail.com');
  assert.ok(storedUser.twoFactorOtpHash, 'OTP hash should be stored in fallback DB');
  assert.notEqual(storedUser.twoFactorOtpHash, challenge.devOtp, 'OTP must not be stored in plaintext');

  const confirmed = await api.handleFallback('/auth/2fa/enable/confirm', {
    method: 'POST',
    body: JSON.stringify({ otp: challenge.devOtp }),
  });
  assert.equal(confirmed.user.twoFactorEnabled, true);
  assert.equal(api.getCurrentUser().twoFactorEnabled, true);

  const login = await api.handleFallback('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'son.nguyen@gmail.com', password: 'password123' }),
  });
  assert.equal(login.requiresTwoFactor, true);
  assert.equal(login.token, undefined);
  assert.match(login.tempToken, /^demo-2fa-\d+$/);
  assert.match(login.devOtp, /^\d{6}$/);

  const verified = await api.handleFallback('/auth/2fa/verify-login', {
    method: 'POST',
    body: JSON.stringify({ tempToken: login.tempToken, otp: login.devOtp }),
  });
  assert.match(verified.token, /^demo-jwt-token-\d+$/);
  assert.equal(verified.user.twoFactorEnabled, true);
});

test('fallback resend enforces 60s cooldown and verify-login locks after 5 wrong OTPs', async () => {
  const { api } = loadFallbackApi();
  await loginAsSon(api);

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

test('fallback disable 2FA requires the current password', async () => {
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
  assert.ok(login.token);
  assert.equal(login.requiresTwoFactor, undefined);
});
