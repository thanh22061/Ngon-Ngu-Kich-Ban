const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const app = require('../src/app');
const matchController = require('../src/controllers/match.controller');

const MATCHES_FILE = path.join(__dirname, '../src/data/matches.json');

function request(server, method, urlPath, body) {
  return new Promise((resolve, reject) => {
    const addr = server.address();
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: addr.port,
        path: urlPath,
        method,
        headers: { 'Content-Type': 'application/json', Connection: 'close' },
      },
      (res) => {
        let data = '';
        res.on('data', (chunk) => {
          data += chunk;
        });
        res.on('end', () => {
          resolve({ status: res.statusCode, body: JSON.parse(data || '{}') });
        });
      }
    );
    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

function invokeController(fn, { params = {}, body = {}, user = null } = {}) {
  return new Promise((resolve) => {
    const req = { params, body, user };
    const res = {
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(payload) {
        resolve({ status: this.statusCode || 200, body: payload });
      },
    };
    fn(req, res, (err) => {
      resolve({ status: err.statusCode || 500, error: err });
    });
  });
}

test('match write endpoints require authentication (401)', async () => {
  const server = app.listen(0);
  try {
    const createRes = await request(server, 'POST', '/api/v1/matches', { title: 'Test' });
    assert.equal(createRes.status, 401);

    const joinRes = await request(server, 'POST', '/api/v1/matches/1/join', {});
    assert.equal(joinRes.status, 401);

    const cancelRes = await request(server, 'POST', '/api/v1/matches/1/cancel', {});
    assert.equal(cancelRes.status, 401);
  } finally {
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
  }
});

test('match business logic: join validates positive count and cancel enforces creator ownership', async () => {
  const backup = fs.existsSync(MATCHES_FILE) ? fs.readFileSync(MATCHES_FILE, 'utf8') : null;
  const owner = { id: 101, email: 'owner@example.com', role: 'CUSTOMER' };
  const other = { id: 202, email: 'other@example.com', role: 'CUSTOMER' };

  try {
    // 1. Tạo kèo mới bởi user 101
    const createRes = await invokeController(matchController.createMatch, {
      user: owner,
      body: {
        title: 'Kèo test nghiệp vụ',
        sportSlug: 'pickleball',
        venueName: 'Sân Test',
        date: '2026-12-20',
        startTime: '18:00',
        endTime: '20:00',
        creatorPhone: '0901234567',
        neededCount: 2,
      },
    });
    assert.equal(createRes.status, 201);
    const matchId = createRes.body.data.match.id;
    assert.equal(createRes.body.data.match.creatorId, 101);

    // 2. Tham gia kèo với số lượng âm hoặc 0 -> 400
    const negJoin = await invokeController(matchController.joinMatch, {
      user: other,
      params: { id: matchId },
      body: { name: 'Khách', phone: '0909999999', count: -2 },
    });
    assert.equal(negJoin.status, 400);

    const zeroJoin = await invokeController(matchController.joinMatch, {
      user: other,
      params: { id: matchId },
      body: { name: 'Khách', phone: '0909999999', count: 0 },
    });
    assert.equal(zeroJoin.status, 400);

    // 3. Người khác hủy kèo (kể cả không gửi phone) -> 403
    const otherCancel = await invokeController(matchController.cancelMatch, {
      user: other,
      params: { id: matchId },
      body: {},
    });
    assert.equal(otherCancel.status, 403);

    // 4. Chủ kèo hủy -> 200
    const ownerCancel = await invokeController(matchController.cancelMatch, {
      user: owner,
      params: { id: matchId },
      body: {},
    });
    assert.equal(ownerCancel.status, 200);
    assert.equal(ownerCancel.body.data.match.status, 'CANCELLED');
  } finally {
    if (backup !== null) {
      fs.writeFileSync(MATCHES_FILE, backup, 'utf8');
    }
  }
});
