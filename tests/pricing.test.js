const test = require('node:test');
const assert = require('node:assert/strict');

const pricing = require('../shared/pricing');

const RULES = [
  { startTime: '05:30', endTime: '17:00', price: 150000, isPeak: false, dayOfWeek: null },
  { startTime: '17:00', endTime: '23:30', price: 220000, isPeak: true, dayOfWeek: null },
];

test('slot 30 phút tính đúng 17:30-19:00', () => {
  const quote = pricing.calculatePrice({
    priceRules: RULES,
    startTime: '17:30',
    endTime: '19:00',
  });
  assert.equal(quote.durationMinutes, 90);
  assert.equal(quote.slots.length, 3);
  assert.equal(quote.subtotal, 330000);
});

test('qua biên giờ thường/giờ vàng tính đúng từng ô', () => {
  const quote = pricing.calculatePrice({
    priceRules: RULES,
    startTime: '16:00',
    endTime: '18:00',
  });
  assert.deepEqual(
    quote.slots.map((s) => s.price),
    [75000, 75000, 110000, 110000]
  );
  assert.equal(quote.subtotal, 370000);
});

test('nửa giờ qua biên tính theo tỉ lệ giờ', () => {
  const quote = pricing.calculatePrice({
    priceRules: RULES,
    startTime: '16:30',
    endTime: '17:30',
  });
  assert.deepEqual(
    quote.slots.map((s) => s.price),
    [75000, 110000]
  );
  assert.equal(quote.subtotal, 185000);
});

test('không có price rule thì báo lỗi, không fallback 150000', () => {
  assert.throws(
    () =>
      pricing.calculatePrice({
        priceRules: [RULES[0]],
        startTime: '22:00',
        endTime: '23:00',
      }),
    (error) => error.code === 'NO_PRICE_RULE'
  );
});

test('rule theo thứ trong tuần được tôn trọng', () => {
  const rules = [
    { startTime: '06:00', endTime: '23:00', price: 100000, dayOfWeek: 1 },
    { startTime: '06:00', endTime: '23:00', price: 200000, dayOfWeek: 0 },
  ];
  const sunday = pricing.calculatePrice({
    priceRules: rules,
    startTime: '07:00',
    endTime: '08:00',
    dayOfWeek: 0,
  });
  assert.equal(sunday.subtotal, 200000);
  assert.throws(
    () =>
      pricing.calculatePrice({
        priceRules: rules,
        startTime: '07:00',
        endTime: '08:00',
        dayOfWeek: 3,
      }),
    (error) => error.code === 'NO_PRICE_RULE'
  );
});

test('giờ mở/đóng cửa chặn khung ngoài giờ', () => {
  assert.equal(
    pricing.calculatePrice({
      priceRules: RULES,
      startTime: '05:30',
      endTime: '06:00',
      openTime: '05:30',
      closeTime: '23:30',
    }).subtotal,
    75000
  );
  assert.throws(
    () =>
      pricing.calculatePrice({
        priceRules: RULES,
        startTime: '05:00',
        endTime: '06:00',
        openTime: '05:30',
        closeTime: '23:30',
      }),
    (error) => error.code === 'OUTSIDE_OPEN_HOURS'
  );
});

test('giờ lệch 15 phút bị từ chối', () => {
  assert.throws(
    () => pricing.buildSlots('17:15', '18:00'),
    (error) => error.code === 'NOT_ALIGNED'
  );
  assert.throws(
    () => pricing.buildSlots('18:00', '18:00'),
    (error) => error.code === 'INVALID_RANGE'
  );
});

test('coupon áp max và minOrder, kết quả nguyên VND', () => {
  const coupon = {
    code: 'CHAOBANMOI',
    discountPercent: 10,
    maxDiscount: 50000,
    minOrderAmount: 100000,
    validFrom: '2026-01-01T00:00:00+07:00',
    validUntil: '2027-12-31T23:59:59+07:00',
    usageLimit: 500,
    usedCount: 0,
    isActive: true,
  };
  const now = new Date('2026-12-13T10:00:00+07:00');
  assert.deepEqual(pricing.calculateCouponDiscount({ subtotal: 440000, coupon, now }), {
    discountAmount: 44000,
    finalAmount: 396000,
  });
  assert.deepEqual(pricing.calculateCouponDiscount({ subtotal: 1000000, coupon, now }), {
    discountAmount: 50000,
    finalAmount: 950000,
  });
  assert.throws(
    () => pricing.calculateCouponDiscount({ subtotal: 90000, coupon, now }),
    (error) => error.code === 'COUPON_MIN_ORDER'
  );
});

test('coupon hết hạn hoặc hết lượt bị từ chối', () => {
  const now = new Date('2026-12-13T10:00:00+07:00');
  const base = {
    discountPercent: 10,
    maxDiscount: null,
    minOrderAmount: null,
    validFrom: '2026-01-01T00:00:00+07:00',
    validUntil: '2026-12-12T00:00:00+07:00',
    usageLimit: 10,
    usedCount: 0,
    isActive: true,
  };
  assert.throws(
    () => pricing.calculateCouponDiscount({ subtotal: 440000, coupon: base, now }),
    (error) => error.code === 'COUPON_EXPIRED'
  );
  assert.throws(
    () =>
      pricing.calculateCouponDiscount({
        subtotal: 440000,
        coupon: { ...base, validUntil: '2027-01-01T00:00:00+07:00', usedCount: 10 },
        now,
      }),
    (error) => error.code === 'COUPON_LIMIT'
  );
});
