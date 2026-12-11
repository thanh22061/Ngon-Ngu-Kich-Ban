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
