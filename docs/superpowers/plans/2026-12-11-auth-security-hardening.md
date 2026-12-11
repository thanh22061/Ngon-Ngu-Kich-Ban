# Auth Security Hardening Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Verify Google ID tokens properly, restrict Google config changes to admins, and rate-limit auth/OTP endpoints.

**Architecture:** Add two focused utilities (`googleAuth`, `rateLimit`), wire them into the existing Express auth controller/routes, and cover each behavior with `node:test` before implementation.

**Tech Stack:** Node 24, Express 4, CommonJS, `node:test`, `google-auth-library@^11.4.0`, `express-rate-limit@^8.7.6`.

**Spec:** `docs/superpowers/specs/2026-12-11-auth-security-hardening-design.md`

## Global Constraints

- CommonJS only (`require`/`module.exports`), Node 24.
- Không đổi response shape của API hay UI trong `public/`.
- Không sửa `passwordVault`, JWT storage, hoặc luồng fallback frontend.
- Test command: `node --test tests/*.test.js`.
- Dependencies mới: `google-auth-library@^11.4.0`, `express-rate-limit@^8.7.6`.
- Mọi `ApiError` phải giữ đúng status: 400 thiếu cấu hình/dữ liệu, 401 token sai, 403 sai quyền, 429 vượt giới hạn.

## Review Focus

- Google credential giả/không phải JWT → phải trả 401 hoặc 400, tuyệt đối không tạo user. (Task 2 test)
- Google token hết hạn hoặc sai chữ ký → 401. (Task 1 test)
- Thiếu `GOOGLE_CLIENT_ID` → 400 rõ ràng, không fallback tin payload. (Task 1 + Task 2 tests)
- `POST /auth/google-config` không token → 401; CUSTOMER → 403; ADMIN body sai → 400. (Task 3 test)
- Vượt ngưỡng login → 429; request dưới ngưỡng vẫn trả 401 như cũ. (Task 4 test)

---

### Task 1: Google ID token verification utility

**Files:**
- Create: `src/utils/googleAuth.js`
- Test: `tests/googleAuth.test.js`

**Interfaces:**
- Consumes: `process.env.GOOGLE_CLIENT_ID`, `ApiError`, `google-auth-library`.
- Produces: `verifyGoogleIdToken(credential, deps = {}) -> Promise<{ email, fullName, avatar }>`; throws `ApiError(400)` when config/token missing, `ApiError(401)` when invalid or email unverified.

- [ ] **Step 1: Write the failing test**

Create `tests/googleAuth.test.js`:

```js
const test = require('node:test');
const assert = require('node:assert/strict');

const { verifyGoogleIdToken } = require('../src/utils/googleAuth');

test('verifyGoogleIdToken returns profile for a verified Google token', async () => {
  const fakeClient = {
    async verifyIdToken({ idToken, audience }) {
      assert.equal(idToken, 'valid-token');
      assert.equal(audience, 'client.apps.googleusercontent.com');
      return {
        getPayload: () => ({
          email: 'user@gmail.com',
          email_verified: true,
          name: 'Google User',
          picture: 'https://example.com/a.png',
        }),
      };
    },
  };

  const profile = await verifyGoogleIdToken('valid-token', {
    clientId: 'client.apps.googleusercontent.com',
    client: fakeClient,
  });

  assert.deepEqual(profile, {
    email: 'user@gmail.com',
    fullName: 'Google User',
    avatar: 'https://example.com/a.png',
  });
});

test('verifyGoogleIdToken rejects when GOOGLE_CLIENT_ID is missing', async () => {
  await assert.rejects(
    () => verifyGoogleIdToken('token', { clientId: '', client: {} }),
    (err) => err.statusCode === 400
  );
});

test('verifyGoogleIdToken rejects invalid or expired tokens', async () => {
  const fakeClient = {
    async verifyIdToken() {
      throw new Error('bad token');
    },
  };

  await assert.rejects(
    () => verifyGoogleIdToken('bad', { clientId: 'client', client: fakeClient }),
    (err) => err.statusCode === 401
  );
});

test('verifyGoogleIdToken rejects unverified Google email', async () => {
  const fakeClient = {
    async verifyIdToken() {
      return { getPayload: () => ({ email: 'user@gmail.com', email_verified: false }) };
    },
  };

  await assert.rejects(
    () => verifyGoogleIdToken('token', { clientId: 'client', client: fakeClient }),
    (err) => err.statusCode === 401
  );
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/googleAuth.test.js`
Expected: FAIL with `Cannot find module '../src/utils/googleAuth'`.

- [ ] **Step 3: Install dependency and implement the utility**

Run: `npm install google-auth-library@^11.4.0`

Create `src/utils/googleAuth.js` exporting `verifyGoogleIdToken(credential, deps = {})`:
- Resolve `clientId` from `deps.clientId ?? process.env.GOOGLE_CLIENT_ID ?? ''`; throw `ApiError.badRequest('Chưa cấu hình Google Client ID')` if empty.
- Throw `ApiError.badRequest('Thiếu Google ID token')` when `credential` is not a non-empty string.
- Build `const client = deps.client || new OAuth2Client(clientId)`.
- Call `client.verifyIdToken({ idToken: credential, audience: clientId })` inside `try/catch`; on error throw `ApiError.unauthorized('Google ID token không hợp lệ hoặc đã hết hạn')`.
- Read `ticket.getPayload()`; if `!payload || payload.email_verified !== true || !payload.email`, throw `ApiError.unauthorized('Tài khoản Google chưa xác thực email')`.
- Return `{ email: payload.email, fullName: payload.name, avatar: payload.picture }`.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/googleAuth.test.js`
Expected: 4 tests pass, 0 fail.

- [ ] **Step 5: Commit**

```bash
git add package.json package-lock.json src/utils/googleAuth.js tests/googleAuth.test.js
git commit -m "feat: verify Google ID tokens with google-auth-library"
```

---

### Task 2: Use verified Google identity in `googleLogin`

**Files:**
- Modify: `src/controllers/auth.controller.js` (import `googleAuth`; replace manual base64 decode in `googleLogin`, around lines 395-425)
- Test: `tests/authSecurity.test.js` (new file)

**Interfaces:**
- Consumes: `verifyGoogleIdToken(credential)` from Task 1.
- Produces: `googleLogin` never trusts `credential` payload without verification; invalid/missing config surfaces as `ApiError`.

- [ ] **Step 1: Write the failing test**

Create `tests/authSecurity.test.js`:

```js
const test = require('node:test');
const assert = require('node:assert/strict');

process.env.NODE_ENV = 'development';
delete process.env.GOOGLE_CLIENT_ID;

const dbPath = require.resolve('../src/config/db');

let createdUser = null;

const mockDb = {
  user: {
    async findUnique() {
      return null;
    },
    async create({ data, include }) {
      createdUser = { id: 99, ...data, role: { id: 1, name: 'CUSTOMER' } };
      return createdUser;
    },
    async update() {
      return null;
    },
  },
  role: {
    async findUnique() {
      return { id: 1, name: 'CUSTOMER' };
    },
  },
};

require.cache[dbPath] = {
  id: dbPath,
  filename: dbPath,
  loaded: true,
  exports: mockDb,
};

const { googleLogin } = require('../src/controllers/auth.controller');

test('googleLogin rejects an unverified credential payload', async () => {
  process.env.GOOGLE_CLIENT_ID = '';

  const forgedPayload = Buffer.from(
    JSON.stringify({ email: 'victim@example.com', name: 'Victim' })
  ).toString('base64url');
  const forgedCredential = `aaa.${forgedPayload}.ccc`;

  let error = null;
  const res = {
    status() {
      return this;
    },
    json() {
      return this;
    },
  };

  await googleLogin(
    { body: { credential: forgedCredential, email: 'victim@example.com' } },
    res,
    (err) => {
      error = err;
    }
  );

  assert.ok(error);
  assert.equal(error.statusCode, 400);
  assert.equal(createdUser, null);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/authSecurity.test.js`
Expected: FAIL because the current `googleLogin` decodes the forged payload and proceeds without an error.

- [ ] **Step 3: Integrate the verifier**

In `src/controllers/auth.controller.js`:
- Add `const googleAuth = require('../utils/googleAuth');` with the other requires.
- In `googleLogin`, replace the `credential.split('.').length === 3` base64-decoding block with:

```js
if (credential && typeof credential === 'string') {
  try {
    const profile = await googleAuth.verifyGoogleIdToken(credential);
    email = profile.email || email;
    fullName = profile.fullName || fullName;
    avatar = profile.avatar || avatar;
  } catch (error) {
    return next(error);
  }
}
```

- Leave the `accessToken` → Google `userinfo` branch unchanged.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/authSecurity.test.js`
Expected: 1 test passes, 0 fail.

- [ ] **Step 5: Commit**

```bash
git add src/controllers/auth.controller.js tests/authSecurity.test.js
git commit -m "fix: verify Google credential before creating a session"
```

---

### Task 3: Restrict Google config changes to ADMIN

**Files:**
- Modify: `src/routes/auth.routes.js:31`
- Test: `tests/authSecurity.test.js` (append)

**Interfaces:**
- Consumes: `authenticate`, `authorize('ADMIN')`, existing `saveGoogleConfig`.
- Produces: `POST /api/v1/auth/google-config` returns 401 without a token, 403 for non-admin, and reaches `saveGoogleConfig` only for ADMIN.

- [ ] **Step 1: Write the failing test**

Append to `tests/authSecurity.test.js`:

```js
const jwt = require('jsonwebtoken');
const { JWT_SECRET } = require('../src/config/environment');

const users = [
  { id: 1, roleId: 1, fullName: 'Customer', email: 'customer@example.com', phone: '0900000001', password: 'x', status: 'ACTIVE' },
  { id: 3, roleId: 3, fullName: 'Admin', email: 'admin@example.com', phone: '0900000003', password: 'x', status: 'ACTIVE' },
];

mockDb.user.findUnique = async ({ where, include }) => {
  const found = users.find((u) => u.id === where.id) || null;
  if (!found) return null;
  const copy = { ...found };
  if (include && include.role) {
    copy.role = found.roleId === 3 ? { id: 3, name: 'ADMIN' } : { id: 1, name: 'CUSTOMER' };
  }
  return copy;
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
  return { status: response.status, body: await response.json() };
}

test('POST /auth/google-config requires an ADMIN session', async () => {
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    const anonymous = await httpRequest(baseUrl, '/auth/google-config', {
      method: 'POST',
      body: { clientId: 'bad' },
    });
    assert.equal(anonymous.status, 401);

    const customerToken = jwt.sign({ userId: 1 }, JWT_SECRET);
    const asCustomer = await httpRequest(baseUrl, '/auth/google-config', {
      method: 'POST',
      token: customerToken,
      body: { clientId: 'bad' },
    });
    assert.equal(asCustomer.status, 403);

    const adminToken = jwt.sign({ userId: 3 }, JWT_SECRET);
    const asAdminInvalid = await httpRequest(baseUrl, '/auth/google-config', {
      method: 'POST',
      token: adminToken,
      body: { clientId: 'bad' },
    });
    assert.equal(asAdminInvalid.status, 400);

    const fs = require('node:fs');
    const originalWrite = fs.writeFileSync;
    const originalClientId = process.env.GOOGLE_CLIENT_ID;
    fs.writeFileSync = () => {};
    try {
      const asAdmin = await httpRequest(baseUrl, '/auth/google-config', {
        method: 'POST',
        token: adminToken,
        body: { clientId: '123456.apps.googleusercontent.com' },
      });
      assert.equal(asAdmin.status, 200);
      assert.equal(process.env.GOOGLE_CLIENT_ID, '123456.apps.googleusercontent.com');
    } finally {
      fs.writeFileSync = originalWrite;
      if (originalClientId === undefined) delete process.env.GOOGLE_CLIENT_ID;
      else process.env.GOOGLE_CLIENT_ID = originalClientId;
    }
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/authSecurity.test.js`
Expected: FAIL — the anonymous request currently returns 400 (body validation) instead of 401, and the customer request is not 403.

- [ ] **Step 3: Protect the route**

In `src/routes/auth.routes.js`:
- Import `const authorize = require('../middleware/role.middleware');`.
- Change line 31 to:

```js
router.post('/google-config', authenticate, authorize('ADMIN'), saveGoogleConfig);
```

- Keep `GET /google-config` public.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/authSecurity.test.js`
Expected: 2 tests pass, 0 fail.

- [ ] **Step 5: Commit**

```bash
git add src/routes/auth.routes.js tests/authSecurity.test.js
git commit -m "fix: require ADMIN for google-config updates"
```

---

### Task 4: Rate limit login, Google login, and OTP endpoints

**Files:**
- Create: `src/middleware/rateLimit.middleware.js`
- Modify: `src/routes/auth.routes.js` (login, google, 2FA routes)
- Test: `tests/rateLimit.test.js`

**Interfaces:**
- Produces: `createLimiter({ windowMs, max, message })` returns an Express middleware; `authLimiter` (30 requests / 15 min) and `otpLimiter` (20 requests / 15 min) are exported.
- Consumes: `express-rate-limit`.

- [ ] **Step 1: Write the failing test**

Create `tests/rateLimit.test.js`:

```js
const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');

const { createLimiter } = require('../src/middleware/rateLimit.middleware');

async function listen(app) {
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  return {
    baseUrl: `http://127.0.0.1:${server.address().port}`,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

test('createLimiter returns 429 after max requests', async () => {
  const app = express();
  app.get(
    '/limited',
    createLimiter({ windowMs: 60_000, max: 2, message: 'slow down' }),
    (req, res) => res.json({ ok: true })
  );

  const server = await listen(app);
  try {
    assert.equal((await fetch(`${server.baseUrl}/limited`)).status, 200);
    assert.equal((await fetch(`${server.baseUrl}/limited`)).status, 200);
    const blocked = await fetch(`${server.baseUrl}/limited`);
    assert.equal(blocked.status, 429);
    assert.equal((await blocked.json()).statusCode, 429);
  } finally {
    await server.close();
  }
});

test('POST /auth/login is rate limited after 30 attempts', async () => {
  const dbPath = require.resolve('../src/config/db');
  require.cache[dbPath] = {
    id: dbPath,
    filename: dbPath,
    loaded: true,
    exports: { user: { async findUnique() { return null; } } },
  };
  const app = require('../src/app');
  const server = await listen(app);

  try {
    const body = JSON.stringify({ email: 'nobody@example.com', password: 'password123' });
    for (let i = 0; i < 30; i += 1) {
      const res = await fetch(`${server.baseUrl}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
      });
      assert.equal(res.status, 401);
    }

    const blocked = await fetch(`${server.baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
    });
    assert.equal(blocked.status, 429);
  } finally {
    await server.close();
  }
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/rateLimit.test.js`
Expected: FAIL with `Cannot find module '../src/middleware/rateLimit.middleware'`.

- [ ] **Step 3: Install dependency and implement the middleware**

Run: `npm install express-rate-limit@^8.7.6`

Create `src/middleware/rateLimit.middleware.js`:
- `createLimiter({ windowMs, max, message })` returns `rateLimit({ windowMs, max, standardHeaders: true, legacyHeaders: false, message: { success: false, statusCode: 429, message } })`.
- Export `authLimiter = createLimiter({ windowMs: 15 * 60 * 1000, max: 30, message: 'Quá nhiều lần đăng nhập, vui lòng thử lại sau 15 phút' })`.
- Export `otpLimiter = createLimiter({ windowMs: 15 * 60 * 1000, max: 20, message: 'Quá nhiều yêu cầu OTP, vui lòng thử lại sau 15 phút' })`.

In `src/routes/auth.routes.js`:
- Import `const { authLimiter, otpLimiter } = require('../middleware/rateLimit.middleware');`.
- Set the routes exactly to:

```js
router.post('/login', authLimiter, validateLogin, login);
router.post('/2fa/verify-login', otpLimiter, verifyTwoFactorLogin);
router.post('/2fa/resend-login', otpLimiter, resendTwoFactorLogin);
router.post('/2fa/enable/request', otpLimiter, authenticate, requestEnableTwoFactor);
router.post('/google', authLimiter, googleLogin);
```

- Keep the remaining routes unchanged (`/register`, `/2fa/enable/confirm`, `/2fa/disable`, `/google-config`, `/me`, `/profile`, `/change-password`).

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/rateLimit.test.js`
Expected: 2 tests pass, 0 fail.

- [ ] **Step 5: Commit**

```bash
git add package.json package-lock.json src/middleware/rateLimit.middleware.js src/routes/auth.routes.js tests/rateLimit.test.js
git commit -m "feat: rate limit auth and OTP endpoints"
```

---

### Task 5: Add `npm test` and verify the full suite

**Files:**
- Modify: `package.json`

**Interfaces:**
- Produces: `npm test` runs every `tests/*.test.js` file with `node --test`.

- [ ] **Step 1: Add the test script**

In `package.json` `scripts`, add:

```json
"test": "node --test tests/*.test.js"
```

- [ ] **Step 2: Run the full suite**

Run: `npm test`
Expected: all existing 19 tests plus the new tests pass; `fail 0`.

- [ ] **Step 3: Syntax-check new files**

Run: `node --check src/utils/googleAuth.js && node --check src/middleware/rateLimit.middleware.js`
Expected: no output, exit code 0.

- [ ] **Step 4: Commit**

```bash
git add package.json
git commit -m "chore: add npm test script"
```
