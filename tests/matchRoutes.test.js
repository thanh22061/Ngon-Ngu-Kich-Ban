const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const app = require('../src/app');

function request(server, method, path, body) {
  return new Promise((resolve, reject) => {
    const addr = server.address();
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: addr.port,
        path,
        method,
        headers: { 'Content-Type': 'application/json' },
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
    await new Promise((resolve) => server.close(resolve));
  }
});
