const test = require('node:test');
const assert = require('node:assert/strict');

const paymentService = require('../src/services/paymentService');
const policy = require('../shared/paymentPolicy');
const vnpay = require('../src/utils/vnpay');
const { createFakeDb, createFakeHelpers } = require('./helpers/fakeDb');

const NOW = new Date('2026-12-13T10:00:00+07:00');
const SECRET = 'test-secret-123';
const TMN = 'SPORTZ01';

function seed(overrides = {}) {
  return {
    venues: [{ id: 1, name: 'EPU Arena', openTime: '05:30', closeTime: '23:30', status: 'APPROVED' }],
    courts: [{ id: 1, name: 'Sân 1', venueId: 1, status: 'ACTIVE' }],
    price_rules: [
      { id: 1, courtId: 1, startTime: '17:00', endTime: '23:30', price: 220000, isPeak: true, dayOfWeek: null },
    ],
    roles: [
      { id: 1, name: 'ADMIN' },
      { id: 2, name: 'CUSTOMER' },
    ],
    users: [
      { id: 1, fullName: 'Khách', roleId: 2 },
      { id: 2, fullName: 'Người khác', roleId: 2 },
    ],
    bookings: [
      {
        id: 1,
        bookingCode: 'SZ-20261213-0001',
        userId: 1,
        courtId: 1,
        bookingDate: '2027-01-15T00:00:00.000Z',
        startTime: '19:00',
        endTime: '21:00',
        startAt: '2027-01-15T12:00:00.000Z',
        totalAmount: 440000,
        subtotalAmount: 440000,
        discountAmount: 0,
        paidAmount: 0,
        refundAmount: 0,
        holdExpiresAt: new Date(NOW.getTime() + 15 * 60 * 1000).toISOString(),
        status: policy.BOOKING_STATUS.PENDING,
        ...(overrides.booking || {}),
      },
    ],
    booking_slots: [],
    payments: [
      {
        id: 1,
        bookingId: 1,
        paymentCode: 'SZ1-1',
        amount: 440000,
        paymentMethod: 'VNPAY',
        status: policy.PAYMENT_STATUS.PENDING,
        ...(overrides.payment || {}),
      },
    ],
    payment_events: [],
    coupons: [],
    notifications: [],
  };
}

function context(overrides) {
  const db = createFakeDb(seed(overrides));
  const helpers = createFakeHelpers(db);
  const sent = [];
  const adminSent = [];
  return {
    db,
    sent,
    adminSent,
    deps: {
      prisma: db,
      helpers,
      now: NOW,
      secret: SECRET,
      tmnCode: TMN,
      url: 'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html',
      returnUrl: 'http://localhost:5000/api/v1/payments/vnpay-return',
      notify: async (userId, type, params) => sent.push({ userId, type, params }),
      notifyAdmins: async (type, params) => adminSent.push({ type, params }),
    },
  };
}

function signedQuery(params) {
  const query = { ...params };
  query.vnp_SecureHash = vnpay.signData(query, SECRET);
  return query;
}

function successQuery(amount = 440000, txnRef = 'SZ1-1') {
  return signedQuery({
    vnp_TmnCode: TMN,
    vnp_TxnRef: txnRef,
    vnp_Amount: String(amount * 100),
    vnp_ResponseCode: '00',
    vnp_TransactionStatus: '00',
    vnp_TransactionNo: '123456',
    vnp_BankCode: 'NCB',
  });
}

test('tạo URL VNPay đúng số tiền server và chặn người khác', async () => {
  const ctx = context();
  const result = await paymentService.createVnpayUrl(1, { id: 1, role: 'CUSTOMER' }, ctx.deps);
  assert.equal(result.amount, 440000);
  assert.match(result.paymentUrl, /vnp_Amount=44000000/);

  await assert.rejects(
    () => paymentService.createVnpayUrl(1, { id: 2, role: 'CUSTOMER' }, ctx.deps),
    (error) => error.statusCode === 403
  );
});

test('booking hết hạn giữ chỗ không tạo được URL (410)', async () => {
  const ctx = context({ booking: { holdExpiresAt: new Date(NOW.getTime() - 1000).toISOString() } });
  await assert.rejects(
    () => paymentService.createVnpayUrl(1, { id: 1, role: 'CUSTOMER' }, ctx.deps),
    (error) => error.statusCode === 410
  );
});

test('callback thiếu/sai chữ ký trả 97 và không đổi trạng thái', async () => {
  const ctx = context();
  const result = await paymentService.handleVnpayCallback(
    { ...successQuery(), vnp_SecureHash: 'deadbeef' },
    'IPN',
    ctx.deps
  );
  assert.equal(result.RspCode, '97');
  assert.equal(ctx.db.tables.payments[0].status, policy.PAYMENT_STATUS.PENDING);
  assert.equal(ctx.db.tables.bookings[0].status, policy.BOOKING_STATUS.PENDING);
});

test('callback sai số tiền trả 04 và giữ PENDING', async () => {
  const ctx = context();
  const result = await paymentService.handleVnpayCallback(successQuery(1000), 'IPN', ctx.deps);
  assert.equal(result.RspCode, '04');
  assert.equal(ctx.db.tables.payments[0].status, policy.PAYMENT_STATUS.PENDING);
});

test('callback hợp lệ xác nhận PAID + CONFIRMED, gọi lặp trả 02', async () => {
  const ctx = context();
  const first = await paymentService.handleVnpayCallback(successQuery(), 'IPN', ctx.deps);
  assert.equal(first.RspCode, '00');
  assert.equal(ctx.db.tables.payments[0].status, policy.PAYMENT_STATUS.PAID);
  assert.equal(ctx.db.tables.bookings[0].status, policy.BOOKING_STATUS.CONFIRMED);
  const notifyCount = ctx.sent.length;

  const second = await paymentService.handleVnpayCallback(successQuery(), 'IPN', ctx.deps);
  assert.equal(second.RspCode, '02');
  assert.equal(ctx.sent.length, notifyCount);
});

test('thanh toán muộn cho booking đã hủy chuyển REFUND_PENDING', async () => {
  const ctx = context({ booking: { status: policy.BOOKING_STATUS.CANCELLED } });
  const result = await paymentService.handleVnpayCallback(successQuery(), 'IPN', ctx.deps);
  assert.equal(result.RspCode, '00');
  assert.equal(ctx.db.tables.payments[0].status, policy.PAYMENT_STATUS.REFUND_PENDING);
  assert.equal(ctx.db.tables.payments[0].refundAmount, 440000);
  assert.equal(ctx.db.tables.bookings[0].status, policy.BOOKING_STATUS.CANCELLED);
  assert.equal(ctx.adminSent[0].type, 'REFUND_NEEDED');
});

test('ADMIN xác nhận VietQR/tiền mặt chuyển booking sang CONFIRMED', async () => {
  const ctx = context();
  const result = await paymentService.confirmPaymentByAdmin(1, { method: 'VIETQR' }, 99, ctx.deps);
  assert.equal(result.changed, true);
  assert.equal(ctx.db.tables.payments[0].status, policy.PAYMENT_STATUS.PAID);
  assert.equal(ctx.db.tables.payments[0].confirmedBy, 99);
  assert.equal(ctx.db.tables.bookings[0].status, policy.BOOKING_STATUS.CONFIRMED);
});

test('markPaid trừ lượt coupon đúng một lần, gọi lặp không trừ thêm', async () => {
  const ctx = context({ booking: { couponId: 1 } });
  ctx.db.tables.coupons.push({
    id: 1,
    code: 'CHAOBANMOI',
    usageLimit: 10,
    usedCount: 0,
    isActive: true,
    validFrom: '2026-01-01T00:00:00+07:00',
    validUntil: '2027-12-31T23:59:59+07:00',
  });

  const first = await paymentService.markPaid(
    1,
    { paidAmount: 440000, method: 'VIETQR', confirmedBy: 99 },
    ctx.deps
  );
  assert.equal(first.changed, true);
  assert.equal(ctx.db.tables.coupons[0].usedCount, 1);

  const second = await paymentService.markPaid(
    1,
    { paidAmount: 440000, method: 'VIETQR', confirmedBy: 99 },
    ctx.deps
  );
  assert.equal(second.changed, false);
  assert.equal(ctx.db.tables.coupons[0].usedCount, 1);
  assert.equal(ctx.db.tables.payments[0].status, policy.PAYMENT_STATUS.PAID);
});

test('từ chối chuyển trạng thái payment sai chiều', async () => {
  const refunded = context({ payment: { status: policy.PAYMENT_STATUS.REFUNDED } });
  const paidAgain = await paymentService.markPaid(
    1,
    { paidAmount: 440000, method: 'VIETQR' },
    refunded.deps
  );
  assert.equal(paidAgain.changed, false);
  assert.equal(refunded.db.tables.payments[0].status, policy.PAYMENT_STATUS.REFUNDED);

  const paid = context({ payment: { status: policy.PAYMENT_STATUS.PAID } });
  const failed = await paymentService.markFailed(1, 'thử', paid.deps);
  assert.equal(failed.changed, false);
  assert.equal(paid.db.tables.payments[0].status, policy.PAYMENT_STATUS.PAID);
});

test('xác nhận hoàn tiền chỉ đi từ REFUND_PENDING và idempotent', async () => {
  const ctx = context();
  await assert.rejects(
    () => paymentService.confirmRefund(1, 99, ctx.deps),
    (error) => error.statusCode === 409
  );

  ctx.db.tables.payments[0].status = policy.PAYMENT_STATUS.REFUND_PENDING;
  ctx.db.tables.payments[0].refundAmount = 396000;
  const first = await paymentService.confirmRefund(1, 99, ctx.deps);
  assert.equal(first.status, policy.PAYMENT_STATUS.REFUNDED);
  assert.equal(ctx.db.tables.payments[0].refundAmount, 396000);

  const second = await paymentService.confirmRefund(1, 99, ctx.deps);
  assert.equal(second.changed, false);
  assert.equal(ctx.db.tables.payments[0].status, policy.PAYMENT_STATUS.REFUNDED);
});
