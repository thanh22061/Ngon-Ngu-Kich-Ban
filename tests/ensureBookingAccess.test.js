const test = require('node:test');
const assert = require('node:assert/strict');

const ensureBookingAccess = require('../src/middleware/ensureBookingAccess');
const { ROLES } = require('../src/config/roles');

function run(req) {
  return new Promise((resolve) => {
    ensureBookingAccess(req, {}, (error) => resolve(error || null));
  });
}

function requestAs(user, booking) {
  return {
    params: { id: String(booking.id) },
    user,
    booking,
  };
}

test('CUSTOMER truy cập đơn người khác bị 403', async () => {
  const booking = { id: 5, userId: 1 };
  const error = await run(requestAs({ id: 2, role: ROLES.CUSTOMER }, booking));
  assert.ok(error instanceof Error);
  assert.equal(error.statusCode, 403);
});

test('chủ đơn và ADMIN được đi tiếp', async () => {
  const booking = { id: 5, userId: 1 };
  const ownerError = await run(requestAs({ id: 1, role: ROLES.CUSTOMER }, booking));
  assert.equal(ownerError, null);

  const adminError = await run(requestAs({ id: 99, role: ROLES.ADMIN }, booking));
  assert.equal(adminError, null);
});

test('mã đơn không hợp lệ trả 400', async () => {
  const error = await run({
    params: { id: 'abc' },
    user: { id: 1, role: ROLES.CUSTOMER },
  });
  assert.ok(error instanceof Error);
  assert.equal(error.statusCode, 400);
});
