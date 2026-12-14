const test = require('node:test');
const assert = require('node:assert/strict');

const policy = require('../shared/paymentPolicy');

test('máy trạng thái booking chỉ cho phép chuyển hợp lệ', () => {
  const { BOOKING_STATUS, canTransitionBooking } = policy;
  assert.equal(canTransitionBooking(BOOKING_STATUS.PENDING, BOOKING_STATUS.CONFIRMED), true);
  assert.equal(canTransitionBooking(BOOKING_STATUS.PENDING, BOOKING_STATUS.CANCELLED), true);
  assert.equal(canTransitionBooking(BOOKING_STATUS.PENDING, BOOKING_STATUS.EXPIRED), true);
  assert.equal(canTransitionBooking(BOOKING_STATUS.CONFIRMED, BOOKING_STATUS.CANCELLED), true);
  assert.equal(canTransitionBooking(BOOKING_STATUS.CANCELLED, BOOKING_STATUS.CONFIRMED), false);
  assert.equal(canTransitionBooking(BOOKING_STATUS.EXPIRED, BOOKING_STATUS.CONFIRMED), false);
});

test('máy trạng thái payment bắt buộc đi qua REFUND_PENDING', () => {
  const { PAYMENT_STATUS, canTransitionPayment } = policy;
  assert.equal(canTransitionPayment(PAYMENT_STATUS.PENDING, PAYMENT_STATUS.PAID), true);
  assert.equal(canTransitionPayment(PAYMENT_STATUS.PENDING, PAYMENT_STATUS.FAILED), true);
  assert.equal(canTransitionPayment(PAYMENT_STATUS.FAILED, PAYMENT_STATUS.PENDING), true);
  assert.equal(canTransitionPayment(PAYMENT_STATUS.FAILED, PAYMENT_STATUS.PAID), true);
  assert.equal(canTransitionPayment(PAYMENT_STATUS.PAID, PAYMENT_STATUS.REFUND_PENDING), true);
  assert.equal(canTransitionPayment(PAYMENT_STATUS.PAID, PAYMENT_STATUS.FAILED), false);
  assert.equal(canTransitionPayment(PAYMENT_STATUS.REFUND_PENDING, PAYMENT_STATUS.REFUNDED), true);
  assert.equal(canTransitionPayment(PAYMENT_STATUS.PAID, PAYMENT_STATUS.REFUNDED), false);
  assert.equal(canTransitionPayment(PAYMENT_STATUS.REFUNDED, PAYMENT_STATUS.PAID), false);
});

test('HOLD_MINUTES đọc từ env, mặc định 10 phút', () => {
  assert.equal(policy.DEFAULT_HOLD_MINUTES, 10);
  const envValue = Number(process.env.HOLD_MINUTES);
  const expected = Number.isFinite(envValue) && envValue > 0 ? Math.round(envValue) : 10;
  assert.equal(policy.HOLD_MINUTES, expected);
});

test('toGmt7Instant không phụ thuộc múi giờ máy chủ', () => {
  const originalTz = process.env.TZ;
  try {
    process.env.TZ = 'UTC';
    assert.equal(
      policy.toGmt7Instant('2026-12-14', '10:00').toISOString(),
      '2026-12-14T03:00:00.000Z'
    );
    process.env.TZ = 'Asia/Ho_Chi_Minh';
    assert.equal(
      policy.toGmt7Instant('2026-12-14', '10:00').toISOString(),
      '2026-12-14T03:00:00.000Z'
    );
  } finally {
    process.env.TZ = originalTz;
  }
});

test('hoàn tiền đúng mốc 2 giờ trên số thực trả', () => {
  const startAt = new Date('2026-12-14T10:00:00+07:00');
  const exactlyTwoHours = new Date('2026-12-14T08:00:00+07:00');
  const oneHourFiftyNine = new Date('2026-12-14T08:01:00+07:00');

  assert.deepEqual(policy.calculateRefund({ paidAmount: 396000, startAt, now: exactlyTwoHours }), {
    eligible: true,
    refundAmount: 396000,
    reason: 'BEFORE_REFUND_DEADLINE',
  });
  assert.deepEqual(policy.calculateRefund({ paidAmount: 396000, startAt, now: oneHourFiftyNine }), {
    eligible: false,
    refundAmount: 0,
    reason: 'AFTER_REFUND_DEADLINE',
  });
  assert.equal(policy.calculateRefund({ paidAmount: 0, startAt, now: exactlyTwoHours }).eligible, false);
});

test('hết hạn giữ chỗ so sánh đúng biên', () => {
  const now = new Date('2026-12-14T08:00:00Z');
  assert.equal(policy.isHoldExpired('2026-12-14T08:00:00Z', now), true);
  assert.equal(policy.isHoldExpired('2026-12-14T08:00:01Z', now), false);
  assert.equal(policy.isHoldExpired(null, now), false);
});
