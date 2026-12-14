const test = require('node:test');
const assert = require('node:assert/strict');

const { createChatTools } = require('../src/services/chatTools');
const { ROLES } = require('../shared/roles');

test('khách vãng lai không có tool cá nhân/admin và bị từ chối khi gọi', async () => {
  const tools = createChatTools({ db: {} });
  const defs = tools.getToolDefinitions({ user: null });
  const names = defs.map((d) => d.name);

  assert.ok(names.includes('searchVenues'));
  assert.ok(names.includes('getPolicies'));
  assert.ok(!names.includes('getMyBookings'));
  assert.ok(!names.includes('getAdminSummary'));

  const res = await tools.executeTool('getMyBookings', {}, { user: null });
  assert.equal(res.error, 'FORBIDDEN');
});

test('getMyBookings luôn dùng userId từ JWT, bỏ qua userId do model truyền', async () => {
  let queriedUserId = null;
  const mockDb = {
    booking: {
      findMany: async ({ where }) => {
        queriedUserId = where.userId;
        return [{ id: 10, bookingCode: 'SZ10', status: 'PENDING', totalAmount: 200000 }];
      },
    },
  };
  const tools = createChatTools({ db: mockDb });
  const res = await tools.executeTool(
    'getMyBookings',
    { userId: 999, limit: 5 },
    { user: { id: 42, role: ROLES.CUSTOMER } }
  );

  assert.equal(queriedUserId, 42);
  assert.equal(res.bookings.length, 1);
});

test('getAdminSummary bị từ chối với CUSTOMER và hoạt động với ADMIN', async () => {
  const mockDb = {
    user: { count: async () => 10 },
    venue: { count: async () => 100 },
    booking: { count: async () => 25 },
  };
  const tools = createChatTools({ db: mockDb });

  const custDefs = tools.getToolDefinitions({ user: { id: 1, role: ROLES.CUSTOMER } });
  assert.ok(!custDefs.some((d) => d.name === 'getAdminSummary'));

  const custRes = await tools.executeTool('getAdminSummary', {}, { user: { id: 1, role: ROLES.CUSTOMER } });
  assert.equal(custRes.error, 'FORBIDDEN');

  const adminDefs = tools.getToolDefinitions({ user: { id: 2, role: ROLES.ADMIN } });
  assert.ok(adminDefs.some((d) => d.name === 'getAdminSummary'));

  const adminRes = await tools.executeTool('getAdminSummary', {}, { user: { id: 2, role: ROLES.ADMIN } });
  assert.deepEqual(adminRes, { totalUsers: 10, totalVenues: 100, totalBookings: 25 });
});

test('getPolicies trả về HOLD_MINUTES và thông tin hoàn tiền từ shared/paymentPolicy', async () => {
  const tools = createChatTools({ db: {} });
  const res = await tools.executeTool('getPolicies', {}, { user: null });
  assert.ok(typeof res.holdMinutes === 'number');
  assert.ok(res.paymentMethods);
});
