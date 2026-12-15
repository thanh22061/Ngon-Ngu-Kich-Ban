const test = require('node:test');
const assert = require('node:assert/strict');

process.env.NODE_ENV = 'development';
process.env.SMTP_HOST = '';
process.env.SMTP_USER = '';
process.env.SMTP_PASS = '';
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

const jwt = require('jsonwebtoken');
const { JWT_SECRET } = require('../src/config/environment');

const users = [
  { id: 1, roleId: 1, fullName: 'Customer', email: 'customer@example.com', phone: '0900000001', password: 'x', status: 'ACTIVE' },
  { id: 3, roleId: 3, fullName: 'Admin', email: 'admin@example.com', phone: '0900000003', password: 'x', status: 'ACTIVE' },
];

mockDb.user.findUnique = async ({ where, include }) => {
  const found =
    users.find((u) =>
      where.id !== undefined ? u.id === where.id : u.email === where.email
    ) || null;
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

async function runGoogleLogin(body) {
  const res = {
    statusCode: null,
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

  let error = null;
  await googleLogin({ body }, res, (err) => {
    error = err;
  });
  return { res, error };
}

test('googleLogin rejects a body-only email', async () => {
  createdUser = null;

  const { error } = await runGoogleLogin({ email: 'victim@example.com' });

  assert.ok(error);
  assert.equal(error.statusCode, 400);
  assert.equal(createdUser, null);
});

test('googleLogin rejects empty or non-string credentials', async () => {
  createdUser = null;

  for (const credential of ['', {}, 0, null]) {
    const { error } = await runGoogleLogin({ email: 'victim@example.com', credential });
    assert.ok(error, `credential ${JSON.stringify(credential)} must be rejected`);
    assert.equal(error.statusCode, 400);
  }

  assert.equal(createdUser, null);
});

test('googleLogin rejects a forged access token', async () => {
  createdUser = null;
  const originalFetch = global.fetch;
  global.fetch = async () => ({ ok: false, async json() { return {}; } });

  try {
    const { error } = await runGoogleLogin({
      email: 'victim@example.com',
      accessToken: 'forged',
    });

    assert.ok(error);
    assert.equal(error.statusCode, 401);
    assert.equal(createdUser, null);
  } finally {
    global.fetch = originalFetch;
  }
});

test('googleLogin uses the verified access-token email, not the body email', async () => {
  createdUser = null;
  const originalFetch = global.fetch;
  global.fetch = async () => ({
    ok: true,
    async json() {
      return {
        email: 'verified@gmail.com',
        email_verified: true,
        name: 'Verified User',
        picture: 'https://example.com/v.png',
      };
    },
  });

  try {
    const { res, error } = await runGoogleLogin({
      email: 'attacker@example.com',
      accessToken: 'valid',
    });

    assert.equal(error, null);
    assert.equal(res.statusCode, 200);
    assert.equal(createdUser.email, 'verified@gmail.com');
    assert.equal(res.body.data.requires2FA, undefined);
    assert.ok(res.body.data.accessToken);
    assert.equal(res.body.data.token, res.body.data.accessToken);
    assert.ok(res.body.data.refreshToken);
  } finally {
    global.fetch = originalFetch;
  }
});
