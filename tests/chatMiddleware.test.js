const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');

const { JWT_SECRET } = require('../src/config/environment');
const authenticate = require('../src/middleware/auth.middleware');
const { optionalAuthenticate } = authenticate;
const { chatLimiter } = require('../src/middleware/rateLimit.middleware');

test('optionalAuthenticate cho phép đi qua với req.user = null khi không có Authorization header', async () => {
  const req = { headers: {} };
  let nextArg;
  await optionalAuthenticate(req, {}, (err) => {
    nextArg = err;
  });
  assert.equal(nextArg, undefined);
  assert.equal(req.user, null);
});

test('optionalAuthenticate trả 401 khi có Bearer token nhưng token không hợp lệ', async () => {
  const req = { headers: { authorization: 'Bearer invalid.token.here' } };
  let nextArg;
  await optionalAuthenticate(req, {}, (err) => {
    nextArg = err;
  });
  assert.ok(nextArg);
  assert.equal(nextArg.statusCode, 401);
});

test('optionalAuthenticate trả 401 khi token có purpose 2fa_pending', async () => {
  const token = jwt.sign({ userId: 1, purpose: '2fa_pending' }, JWT_SECRET, { expiresIn: '5m' });
  const req = { headers: { authorization: `Bearer ${token}` } };
  let nextArg;
  await optionalAuthenticate(req, {}, (err) => {
    nextArg = err;
  });
  assert.ok(nextArg);
  assert.equal(nextArg.statusCode, 401);
});

test('chatLimiter được export là middleware function', () => {
  assert.equal(typeof chatLimiter, 'function');
});
