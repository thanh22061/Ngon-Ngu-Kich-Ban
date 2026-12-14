const test = require('node:test');
const assert = require('node:assert/strict');

const bookingService = require('../src/services/bookingService');
const paymentService = require('../src/services/paymentService');
const policy = require('../shared/paymentPolicy');
const { createFakeDb, createFakeHelpers } = require('./helpers/fakeDb');

const NOW = new Date('2026-12-13T10:00:00+07:00');
const DATE = '2027-01-15';

function seed() {
  return {
    venues: [
      {
        id: 1,
        name: 'EPU Arena',
        openTime: '05:30',
        closeTime: '23:30',
        status: 'APPROVED',
        ownerId: 99,
      },
    ],
    courts: [{ id: 1, name: 'Sân 1', venueId: 1, status: 'ACTIVE' }],
    price_rules: [
      { id: 1, courtId: 1, startTime: '05:30', endTime: '17:00', price: 150000, isPeak: false, dayOfWeek: null },
      { id: 2, courtId: 1, startTime: '17:00', endTime: '23:30', price: 220000, isPeak: true, dayOfWeek: null },
    ],
    roles: [
      { id: 1, name: 'ADMIN' },
      { id: 2, name: 'CUSTOMER' },
    ],
    users: [
      { id: 1, fullName: 'Khách', email: 'khach@example.com', roleId: 2, status: 'ACTIVE' },
      { id: 99, fullName: 'Admin', email: 'admin@example.com', roleId: 1, status: 'ACTIVE' },
    ],
    coupons: [
      {
        id: 1,
        code: 'CHAOBANMOI',
        discountPercent: 10,
        maxDiscount: 50000,
        minOrderAmount: 100000,
        validFrom: '2026-01-01T00:00:00+07:00',
        validUntil: '2027-12-31T23:59:59+07:00',
        usageLimit: 500,
        usedCount: 0,
        isActive: true,
      },
    ],
    bookings: [],
    booking_slots: [],
    payments: [],
    payment_events: [],
    notifications: [],
  };
}

function context(seedData, now = NOW) {
  const db = createFakeDb(seedData || seed());
  const helpers = createFakeHelpers(db);
  const sent = [];
  const adminSent = [];
  return {
    db,
    helpers,
    sent,
    adminSent,
    deps: {
      prisma: db,
      helpers,
      now,
      notify: async (userId, type, params) => sent.push({ userId, type, params }),
      notifyAdmins: async (type, params) => adminSent.push({ type, params }),
    },
  };
}

async function createPaidBooking(ctx, { startOffsetMs, paidAmount = 396000, userId = 1 }) {
  const result = await bookingService.createBooking(
    { userId, courtId: 1, bookingDate: DATE, startTime: '19:00', endTime: '20:00' },
    ctx.deps
  );
  const booking = ctx.db.tables.bookings.find((b) => b.id === result.booking.id);
  const payment = ctx.db.tables.payments.find((p) => p.bookingId === booking.id);
  booking.status = policy.BOOKING_STATUS.CONFIRMED;
  booking.startAt = new Date(NOW.getTime() + startOffsetMs).toISOString();
  payment.status = policy.PAYMENT_STATUS.PAID;
  payment.paidAmount = paidAmount;
  return { booking, payment };
}

test('quote tính đúng 19:00-21:00 = 440.000 và bỏ qua tiền client gửi', async () => {
  const { deps } = context();
  const quote = await bookingService.getQuote(
    {
      courtId: 1,
      bookingDate: DATE,
      startTime: '19:00',
      endTime: '21:00',
      totalAmount: 1,
      discountAmount: 999999,
    },
    deps
  );
  assert.equal(quote.subtotal, 440000);
  assert.equal(quote.totalAmount, 440000);
  assert.equal(quote.total, 440000);
  assert.equal(quote.discount, 0);
  assert.equal(quote.slots.length, 4);
  assert.equal(quote.holdMinutes, policy.HOLD_MINUTES);
});

test('quote tính đúng 17:30-19:00 = 330.000 (không bỏ phút)', async () => {
  const { deps } = context();
  const quote = await bookingService.getQuote(
    { courtId: 1, bookingDate: DATE, startTime: '17:30', endTime: '19:00' },
    deps
  );
  assert.equal(quote.subtotal, 330000);
});

test('quote áp mã CHAOBANMOI giảm đúng 10% trên giá server', async () => {
  const { deps } = context();
  const quote = await bookingService.getQuote(
    {
      courtId: 1,
      bookingDate: DATE,
      startTime: '19:00',
      endTime: '21:00',
      couponCode: 'CHAOBANMOI',
    },
    deps
  );
  assert.equal(quote.subtotal, 440000);
  assert.equal(quote.discountAmount, 44000);
  assert.equal(quote.totalAmount, 396000);
  assert.equal(quote.discount, 44000);
  assert.equal(quote.total, 396000);
});

test('quote áp mã giảm cố định lớn hơn tổng: tổng về 0, không âm', async () => {
  const data = seed();
  data.coupons.push({
    id: 2,
    code: 'GIAM50K',
    discountType: 'FIXED',
    discountPercent: 0,
    discountAmount: 500000,
    minOrderAmount: 100000,
    validFrom: '2026-01-01',
    validUntil: '2027-12-31',
    usageLimit: 10,
    usedCount: 0,
    isActive: true,
  });
  const { deps } = context(data);
  const quote = await bookingService.getQuote(
    {
      courtId: 1,
      bookingDate: DATE,
      startTime: '19:00',
      endTime: '20:00',
      couponCode: 'GIAM50K',
    },
    deps
  );
  assert.equal(quote.subtotal, 220000);
  assert.equal(quote.discountAmount, 220000);
  assert.equal(quote.totalAmount, 0);
});

test('tạo booking sinh slot 30 phút, payment PENDING, lưu giá gốc/giảm/tổng và giữ chỗ 10 phút', async () => {
  const { db, deps } = context();
  const result = await bookingService.createBooking(
    {
      userId: 1,
      courtId: 1,
      bookingDate: DATE,
      startTime: '19:00',
      endTime: '21:00',
      paymentMethod: 'VIETQR',
      couponCode: 'CHAOBANMOI',
      totalAmount: 1,
      discountAmount: 1,
    },
    deps
  );

  assert.equal(result.booking.status, policy.BOOKING_STATUS.PENDING);
  assert.equal(result.booking.subtotalAmount, 440000);
  assert.equal(result.booking.discountAmount, 44000);
  assert.equal(result.booking.totalAmount, 396000);
  assert.equal(result.payment.amount, 396000);
  assert.equal(result.payment.status, policy.PAYMENT_STATUS.PENDING);
  assert.equal(db.tables.booking_slots.length, 4);
  const holdMs = new Date(result.booking.holdExpiresAt).getTime() - NOW.getTime();
  assert.equal(holdMs, policy.HOLD_MINUTES * 60 * 1000);
});

test('booking qua nửa đêm lưu slot sau 00:00 vào ngày kế tiếp', async () => {
  const data = seed();
  data.venues[0].closeTime = '02:00';
  data.price_rules = [
    { id: 1, courtId: 1, startTime: '22:00', endTime: '02:00', price: '100000', isPeak: false, dayOfWeek: null },
  ];
  const { db, deps } = context(data);
  const result = await bookingService.createBooking(
    { userId: 1, courtId: 1, bookingDate: DATE, startTime: '23:00', endTime: '01:00' },
    deps
  );
  assert.equal(result.booking.totalAmount, 200000);
  assert.equal(db.tables.booking_slots.length, 4);
  const nextDaySlots = db.tables.booking_slots.filter(
    (slot) => new Date(slot.slotDate).toISOString().slice(0, 10) === '2027-01-16'
  );
  assert.equal(nextDaySlots.length, 2);
  assert.deepEqual(
    nextDaySlots.map((slot) => slot.slotStart).sort(),
    ['00:00', '00:30']
  );
});

test('tạo booking trùng slot trả 409 và dọn sạch booking tạm', async () => {
  const { db, deps } = context();
  await bookingService.createBooking(
    { userId: 1, courtId: 1, bookingDate: DATE, startTime: '19:00', endTime: '20:00' },
    deps
  );
  await assert.rejects(
    () =>
      bookingService.createBooking(
        { userId: 1, courtId: 1, bookingDate: DATE, startTime: '19:30', endTime: '20:30' },
        deps
      ),
    (error) => error.statusCode === 409
  );
  assert.equal(db.tables.bookings.length, 1);
  assert.equal(db.tables.payments.length, 1);
  assert.equal(db.tables.booking_slots.length, 2);
});

test('hủy trước đúng 2 giờ hoàn 100% số đã trả', async () => {
  const ctx = context();
  const { booking, payment } = await createPaidBooking(ctx, { startOffsetMs: 2 * 60 * 60 * 1000 });

  const result = await bookingService.cancelBooking(booking.id, { id: 1, role: 'CUSTOMER' }, null, ctx.deps);

  assert.equal(result.booking.status, policy.BOOKING_STATUS.CANCELLED);
  assert.equal(result.refund.eligible, true);
  assert.equal(result.refund.refundAmount, 396000);
  const updatedPayment = ctx.db.tables.payments.find((p) => p.id === payment.id);
  assert.equal(updatedPayment.status, policy.PAYMENT_STATUS.REFUND_PENDING);
  assert.equal(updatedPayment.refundAmount, 396000);
  assert.equal(ctx.db.tables.booking_slots.length, 0);
});

test('hủy trước 1 giờ 59 phút không hoàn tiền', async () => {
  const ctx = context();
  const { payment } = await createPaidBooking(ctx, { startOffsetMs: 119 * 60 * 1000 });

  const result = await bookingService.cancelBooking(payment.bookingId, { id: 1, role: 'CUSTOMER' }, null, ctx.deps);
  assert.equal(result.refund.eligible, false);
  assert.equal(result.refund.refundAmount, 0);
  assert.equal(
    ctx.db.tables.payments.find((p) => p.id === payment.id).status,
    policy.PAYMENT_STATUS.PAID
  );
});

test('hủy đơn đã hủy trả 409', async () => {
  const ctx = context();
  const { booking } = await createPaidBooking(ctx, { startOffsetMs: 3 * 60 * 60 * 1000 });
  booking.status = policy.BOOKING_STATUS.CANCELLED;
  await assert.rejects(
    () => bookingService.cancelBooking(booking.id, { id: 1, role: 'CUSTOMER' }, null, ctx.deps),
    (error) => error.statusCode === 409
  );
});

test('khách khác chủ đơn không được hủy', async () => {
  const ctx = context();
  const { booking } = await createPaidBooking(ctx, { startOffsetMs: 3 * 60 * 60 * 1000 });
  await assert.rejects(
    () => bookingService.cancelBooking(booking.id, { id: 2, role: 'CUSTOMER' }, null, ctx.deps),
    (error) => error.statusCode === 403
  );
});

test('hai request song song cùng slot: một thành công, một 409', async () => {
  const { db, deps } = context();
  const input = {
    userId: 1,
    courtId: 1,
    bookingDate: DATE,
    startTime: '19:00',
    endTime: '20:00',
  };

  const results = await Promise.allSettled([
    bookingService.createBooking(input, deps),
    bookingService.createBooking(input, deps),
  ]);

  const ok = results.filter((result) => result.status === 'fulfilled');
  const failed = results.filter((result) => result.status === 'rejected');
  assert.equal(ok.length, 1);
  assert.equal(failed.length, 1);
  assert.equal(failed[0].reason.statusCode, 409);
  assert.equal(db.tables.bookings.length, 1);
  assert.equal(db.tables.booking_slots.length, 2);
});

test('đơn PENDING quá hạn được nhả slot lười ngay khi tạo đơn mới', async () => {
  const { db, deps } = context();
  const first = await bookingService.createBooking(
    { userId: 1, courtId: 1, bookingDate: DATE, startTime: '19:00', endTime: '20:00' },
    deps
  );
  const stored = db.tables.bookings.find((booking) => booking.id === first.booking.id);
  stored.holdExpiresAt = new Date(NOW.getTime() - 60 * 1000).toISOString();

  // Không chạy job nền: createBooking phải tự quét hết hạn trước khi giữ slot.
  const second = await bookingService.createBooking(
    { userId: 1, courtId: 1, bookingDate: DATE, startTime: '19:00', endTime: '20:00' },
    deps
  );

  assert.equal(stored.status, policy.BOOKING_STATUS.EXPIRED);
  assert.equal(db.tables.payments[0].status, policy.PAYMENT_STATUS.FAILED);
  assert.equal(second.booking.status, policy.BOOKING_STATUS.PENDING);
  assert.deepEqual(
    db.tables.booking_slots.map((slot) => slot.bookingId),
    [second.booking.id, second.booking.id]
  );
});

test('hủy đơn chưa thanh toán: nhả slot, không hoàn, không trừ coupon', async () => {
  const ctx = context();
  const result = await bookingService.createBooking(
    {
      userId: 1,
      courtId: 1,
      bookingDate: DATE,
      startTime: '19:00',
      endTime: '20:00',
      couponCode: 'CHAOBANMOI',
    },
    ctx.deps
  );

  const cancelled = await bookingService.cancelBooking(
    result.booking.id,
    { id: 1, role: 'CUSTOMER' },
    'Bận việc',
    ctx.deps
  );

  assert.equal(cancelled.booking.status, policy.BOOKING_STATUS.CANCELLED);
  assert.equal(cancelled.refund.refundAmount, 0);
  assert.equal(cancelled.booking.cancelReason, 'Bận việc');
  assert.equal(ctx.db.tables.payments[0].status, policy.PAYMENT_STATUS.FAILED);
  assert.equal(ctx.db.tables.coupons[0].usedCount, 0);
  assert.equal(ctx.db.tables.booking_slots.length, 0);
});

test('hoàn tiền tính trên số đã trả sau giảm giá; coupon trừ khi thanh toán và hoàn khi hủy', async () => {
  const ctx = context();
  const created = await bookingService.createBooking(
    {
      userId: 1,
      courtId: 1,
      bookingDate: DATE,
      startTime: '19:00',
      endTime: '21:00',
      paymentMethod: 'VIETQR',
      couponCode: 'CHAOBANMOI',
    },
    ctx.deps
  );
  assert.equal(created.booking.totalAmount, 396000);
  assert.equal(ctx.db.tables.coupons[0].usedCount, 0);

  const paid = await paymentService.markPaid(
    created.payment.id,
    { paidAmount: created.payment.amount, method: 'VIETQR', confirmedBy: 99 },
    ctx.deps
  );
  assert.equal(paid.changed, true);
  assert.equal(paid.bookingStatus, policy.BOOKING_STATUS.CONFIRMED);
  assert.equal(ctx.db.tables.coupons[0].usedCount, 1);
  assert.equal(ctx.db.tables.payments[0].paidAmount, 396000);

  // Giả lập giờ chơi còn 3 giờ để hủy đủ điều kiện hoàn.
  const booking = ctx.db.tables.bookings.find((row) => row.id === created.booking.id);
  booking.startAt = new Date(NOW.getTime() + 3 * 60 * 60 * 1000).toISOString();

  const cancelled = await bookingService.cancelBooking(
    booking.id,
    { id: 1, role: 'CUSTOMER' },
    null,
    ctx.deps
  );
  assert.equal(cancelled.refund.refundAmount, 396000);
  assert.equal(ctx.db.tables.payments[0].status, policy.PAYMENT_STATUS.REFUND_PENDING);
  assert.equal(ctx.db.tables.payments[0].refundAmount, 396000);
  assert.equal(ctx.db.tables.coupons[0].usedCount, 0);
  assert.equal(ctx.db.tables.booking_slots.length, 0);
});

test('hủy sát mốc 2 giờ: đúng 2 giờ hoàn, sớm hơn 1ms không hoàn', async () => {
  const exactly = context();
  const paidAtDeadline = await createPaidBooking(exactly, {
    startOffsetMs: 2 * 60 * 60 * 1000,
  });
  const okResult = await bookingService.cancelBooking(
    paidAtDeadline.booking.id,
    { id: 1, role: 'CUSTOMER' },
    null,
    exactly.deps
  );
  assert.equal(okResult.refund.eligible, true);
  assert.equal(okResult.refund.refundAmount, 396000);

  const early = context();
  const paidJustInside = await createPaidBooking(early, {
    startOffsetMs: 2 * 60 * 60 * 1000 - 1,
  });
  const denied = await bookingService.cancelBooking(
    paidJustInside.booking.id,
    { id: 1, role: 'CUSTOMER' },
    null,
    early.deps
  );
  assert.equal(denied.refund.eligible, false);
  assert.equal(denied.refund.refundAmount, 0);
  assert.equal(early.db.tables.payments[0].status, policy.PAYMENT_STATUS.PAID);
});

test('quét hết hạn chỉ hủy booking quá hạn và chạy lặp an toàn', async () => {
  const { db, deps } = context();
  await bookingService.createBooking(
    { userId: 1, courtId: 1, bookingDate: DATE, startTime: '19:00', endTime: '20:00' },
    deps
  );
  const active = await bookingService.createBooking(
    { userId: 1, courtId: 1, bookingDate: DATE, startTime: '20:00', endTime: '21:00' },
    deps
  );
  db.tables.bookings[0].holdExpiresAt = new Date(NOW.getTime() - 60 * 1000).toISOString();
  active.booking.holdExpiresAt = new Date(NOW.getTime() + 60 * 60 * 1000).toISOString();
  db.tables.bookings.find((b) => b.id === active.booking.id).holdExpiresAt =
    active.booking.holdExpiresAt;

  const first = await bookingService.expireStaleBookings(deps);
  const second = await bookingService.expireStaleBookings(deps);
  assert.equal(first, 1);
  assert.equal(second, 0);
  assert.equal(db.tables.bookings[0].status, policy.BOOKING_STATUS.EXPIRED);
  assert.equal(db.tables.payments[0].status, policy.PAYMENT_STATUS.FAILED);
  assert.equal(db.tables.booking_slots.length, 2);
});
