const test = require('node:test');
const assert = require('node:assert/strict');

const pricing = require('../shared/pricing');

const RULES = [
  { startTime: '05:30', endTime: '17:00', price: 150000, isPeak: false, dayOfWeek: null },
  { startTime: '17:00', endTime: '23:30', price: 220000, isPeak: true, dayOfWeek: null },
];

// 2026-12-12 là Thứ 7, 2026-12-13 là Chủ nhật (GMT+7).
const SATURDAY = '2026-12-12';
const SUNDAY = '2026-12-13';

test('ví dụ 6.2 trong spec: 19:00-21:00 = 440.000, không còn cọc 30% = 132.000', () => {
  const quote = pricing.calculatePrice({
    priceRules: RULES,
    date: SATURDAY,
    startTime: '19:00',
    endTime: '21:00',
  });
  assert.equal(quote.subtotal, 440000);
  assert.equal(quote.discount, 0);
  assert.equal(quote.total, 440000);
  assert.equal(quote.slots.length, 4);
  // Lỗi cũ: UI hiển thị cọc 30% trong khi payment lại ghi 100%.
  assert.notEqual(quote.total, Math.round(440000 * 0.3));
});

test('ví dụ 6.4 trong spec: 17:30-19:00 = 330.000 (công thức cũ bỏ phút chỉ ra 220.000)', () => {
  const quote = pricing.calculatePrice({
    priceRules: RULES,
    date: SATURDAY,
    startTime: '17:30',
    endTime: '19:00',
  });
  assert.equal(quote.subtotal, 330000);
  assert.notEqual(quote.subtotal, 220000);
});

test('ví dụ 6.4: 16:30-17:30 cộng đúng từng đoạn (công thức cũ ra 300.000)', () => {
  const quote = pricing.calculatePrice({
    priceRules: RULES,
    date: SATURDAY,
    startTime: '16:30',
    endTime: '17:30',
  });
  // Đúng theo mô hình "đơn giá giờ × số phút thực tế" mà chính §6.4 dùng cho
  // 17:30-19:00 (1,5 × 220.000 = 330.000): 30 phút giờ thường = 75.000,
  // 30 phút giờ vàng = 110.000 → 185.000.
  // Con số 370.000 trong spec là nhầm số học (cộng nguyên 2 đơn giá giờ cho
  // một khung chỉ dài 1 giờ); nếu làm vậy thì ví dụ 330.000 ngay trên cũng sai.
  assert.deepEqual(
    quote.items.map((item) => item.price),
    [75000, 110000]
  );
  assert.equal(quote.subtotal, 185000);
  assert.notEqual(quote.subtotal, 300000);
});

test('khung giờ vắt qua nhiều mức giá: cộng từng đoạn, không lấy giá của giờ bắt đầu', () => {
  const quote = pricing.calculatePrice({
    priceRules: RULES,
    date: SATURDAY,
    startTime: '16:00',
    endTime: '18:00',
  });
  assert.deepEqual(
    quote.items.map((item) => item.startTime),
    ['16:00', '17:00']
  );
  assert.deepEqual(
    quote.items.map((item) => item.price),
    [150000, 220000]
  );
  assert.equal(quote.subtotal, 370000);
});

test('segment cắt theo biên rule lệch 30 phút vẫn đúng (15 phút + 15 phút)', () => {
  const rules = [
    { startTime: '16:00', endTime: '17:15', price: '120000' },
    { startTime: '17:15', endTime: '22:00', price: '200000' },
  ];
  const quote = pricing.calculatePrice({
    priceRules: rules,
    date: SATURDAY,
    startTime: '17:00',
    endTime: '17:30',
  });
  assert.equal(quote.subtotal, 80000); // 30.000 + 50.000
});

test('start inclusive / end exclusive', () => {
  const rules = [
    { startTime: '16:00', endTime: '17:00', price: '100000' },
    { startTime: '17:00', endTime: '18:00', price: '200000' },
  ];
  const first = pricing.calculatePrice({
    priceRules: rules,
    date: SATURDAY,
    startTime: '16:30',
    endTime: '17:00',
  });
  assert.equal(first.subtotal, 50000);
  const second = pricing.calculatePrice({
    priceRules: rules,
    date: SATURDAY,
    startTime: '17:00',
    endTime: '17:30',
  });
  assert.equal(second.subtotal, 100000);
});

test('qua nửa đêm: 22:00-02:00 = 4 giờ, slot sau 00:00 mang dayOffset = 1', () => {
  const rules = [{ startTime: '22:00', endTime: '02:00', price: '100000' }];
  const quote = pricing.calculatePrice({
    priceRules: rules,
    date: SUNDAY,
    startTime: '22:00',
    endTime: '02:00',
  });
  assert.equal(quote.durationMinutes, 240);
  assert.equal(quote.subtotal, 400000);
  assert.equal(quote.slots.length, 8);
  const midnightSlot = quote.slots.find((slot) => slot.startTime === '00:00');
  assert.equal(midnightSlot.startDayOffset, 1);
  assert.equal(quote.items[0].endDayOffset, 1);
});

test('qua nửa đêm dùng đúng rule của ngày kế tiếp', () => {
  const rules = [
    { startTime: '22:00', endTime: '24:00', price: '100000' },
    { startTime: '00:00', endTime: '02:00', price: '80000', dayOfWeek: 1 },
  ];
  const quote = pricing.calculatePrice({
    priceRules: rules,
    date: SUNDAY,
    startTime: '22:00',
    endTime: '02:00',
  });
  assert.equal(quote.subtotal, 360000); // 2h * 100k + 2h * 80k (Thứ 2)
});

test('rule theo thứ: Chủ nhật nhận cả 0 và 7', () => {
  const rules = [
    { startTime: '06:00', endTime: '23:00', price: '100000' },
    { startTime: '06:00', endTime: '23:00', price: '200000', dayOfWeek: 7 },
  ];
  [0, 7].forEach((sunday) => {
    const quote = pricing.calculatePrice({
      priceRules: rules,
      date: SUNDAY,
      dayOfWeek: sunday,
      startTime: '07:00',
      endTime: '08:00',
    });
    assert.equal(quote.subtotal, 200000);
  });
  const monday = pricing.calculatePrice({
    priceRules: rules,
    date: '2026-12-14',
    startTime: '07:00',
    endTime: '08:00',
  });
  assert.equal(monday.subtotal, 100000);
});

test('rule bị tắt không tham gia tính giá', () => {
  const rules = [
    { startTime: '17:00', endTime: '23:00', price: '200000' },
    { startTime: '17:00', endTime: '23:00', price: '999999', isActive: false },
    { startTime: '17:00', endTime: '23:00', price: '888888', status: 'DISABLED' },
  ];
  const quote = pricing.calculatePrice({
    priceRules: rules,
    date: SATURDAY,
    startTime: '18:00',
    endTime: '19:00',
  });
  assert.equal(quote.subtotal, 200000);
});

test('rule chồng lấn: priority cao thắng, cùng priority thì rule theo thứ cụ thể thắng', () => {
  const priorityRules = [
    { startTime: '17:00', endTime: '23:00', price: '200000', priority: 0 },
    { startTime: '19:00', endTime: '21:00', price: '300000', priority: 5 },
  ];
  const priorityQuote = pricing.calculatePrice({
    priceRules: priorityRules,
    date: SATURDAY,
    startTime: '18:00',
    endTime: '21:00',
  });
  assert.equal(priorityQuote.subtotal, 800000); // 200k + 2 * 300k

  const dayRules = [
    { startTime: '17:00', endTime: '23:00', price: '200000' },
    { startTime: '17:00', endTime: '23:00', price: '250000', dayOfWeek: 6 },
  ];
  const dayQuote = pricing.calculatePrice({
    priceRules: dayRules,
    date: SATURDAY,
    startTime: '19:00',
    endTime: '20:00',
  });
  assert.equal(dayQuote.subtotal, 250000);
});

test('số tiền dạng chuỗi từ sqlcmd JSON vẫn tính đúng và ra số nguyên', () => {
  const rules = [
    { startTime: '05:30', endTime: '17:00', price: '150000' },
    { startTime: '17:00', endTime: '23:30', price: '220000.0000' },
  ];
  const quote = pricing.calculatePrice({
    priceRules: rules,
    date: SATURDAY,
    startTime: '19:00',
    endTime: '21:00',
  });
  assert.equal(quote.subtotal, 440000);
  assert.ok(Number.isInteger(quote.total));
  assert.ok(quote.slots.every((slot) => Number.isInteger(slot.price)));
});

test('làm tròn một chỗ: 155.555đ/giờ, 30 phút = 77.778đ', () => {
  const quote = pricing.calculatePrice({
    priceRules: [{ startTime: '00:00', endTime: '24:00', price: '155555' }],
    date: SATURDAY,
    startTime: '00:00',
    endTime: '00:30',
  });
  assert.equal(quote.subtotal, 77778);
  assert.ok(Number.isInteger(quote.subtotal));
});

test('không có price rule thì báo lỗi, không fallback 150000', () => {
  assert.throws(
    () =>
      pricing.calculatePrice({
        priceRules: [RULES[0]],
        date: SATURDAY,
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
    date: SUNDAY,
    startTime: '07:00',
    endTime: '08:00',
  });
  assert.equal(sunday.subtotal, 200000);
  assert.throws(
    () =>
      pricing.calculatePrice({
        priceRules: rules,
        date: '2026-12-16',
        startTime: '07:00',
        endTime: '08:00',
      }),
    (error) => error.code === 'NO_PRICE_RULE'
  );
});

test('giờ mở/đóng cửa chặn khung ngoài giờ, hỗ trợ giờ đóng qua nửa đêm', () => {
  assert.equal(
    pricing.calculatePrice({
      priceRules: RULES,
      date: SATURDAY,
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
        date: SATURDAY,
        startTime: '05:00',
        endTime: '06:00',
        openTime: '05:30',
        closeTime: '23:30',
      }),
    (error) => error.code === 'OUTSIDE_OPEN_HOURS'
  );
  assert.equal(
    pricing.calculatePrice({
      priceRules: [{ startTime: '18:00', endTime: '02:00', price: '100000' }],
      date: SATURDAY,
      startTime: '23:00',
      endTime: '01:00',
      openTime: '06:00',
      closeTime: '02:00',
    }).subtotal,
    200000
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

test('coupon % có trần và trả kết quả nguyên VND', () => {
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

test('coupon % làm tròn xuống, không vượt quá tổng', () => {
  const coupon = {
    discountPercent: 7.5,
    minOrderAmount: null,
    validUntil: '2027-12-31',
    usageLimit: 10,
    usedCount: 0,
    isActive: true,
  };
  const result = pricing.calculateCouponDiscount({ subtotal: 333333, coupon });
  assert.equal(result.discountAmount, 24999); // floor(333333 * 7.5 / 100)
  assert.equal(result.finalAmount, 308334);
});

test('coupon giảm cố định lớn hơn tổng không làm tổng âm', () => {
  const coupon = {
    code: 'GIAM50K',
    discountType: 'FIXED',
    discountAmount: '500000',
    minOrderAmount: 100000,
    validUntil: '2027-12-31',
    usageLimit: 10,
    usedCount: 0,
    isActive: true,
  };
  const quote = pricing.calculatePrice({
    priceRules: RULES,
    date: SATURDAY,
    startTime: '16:30',
    endTime: '17:30',
    coupon,
  });
  assert.equal(quote.subtotal, 185000);
  assert.equal(quote.discount, 185000);
  assert.equal(quote.total, 0);
  assert.equal(quote.coupon.discountType, 'FIXED');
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
  assert.throws(
    () =>
      pricing.calculateCouponDiscount({
        subtotal: 440000,
        coupon: { ...base, validUntil: '2027-01-01T00:00:00+07:00', isActive: false },
        now,
      }),
    (error) => error.code === 'COUPON_INACTIVE'
  );
});

test('hạn dùng coupon tính theo GMT+7, không phụ thuộc TZ máy chủ', () => {
  const coupon = {
    discountPercent: 10,
    minOrderAmount: null,
    validFrom: '2026-12-13',
    validUntil: '2026-12-13',
    usageLimit: null,
    usedCount: 0,
    isActive: true,
  };
  // 23:59 ngày 13/12 GMT+7 vẫn còn hạn.
  assert.equal(
    pricing.calculateCouponDiscount({
      subtotal: 100000,
      coupon,
      now: new Date('2026-12-13T16:59:00Z'),
    }).finalAmount,
    90000
  );
  // 00:00 ngày 14/12 GMT+7 đã hết hạn.
  assert.throws(
    () =>
      pricing.calculateCouponDiscount({
        subtotal: 100000,
        coupon,
        now: new Date('2026-12-13T17:00:01Z'),
      }),
    (error) => error.code === 'COUPON_EXPIRED'
  );
  // 23:59 ngày 12/12 GMT+7 chưa tới ngày bắt đầu.
  assert.throws(
    () =>
      pricing.calculateCouponDiscount({
        subtotal: 100000,
        coupon,
        now: new Date('2026-12-12T16:59:00Z'),
      }),
    (error) => error.code === 'COUPON_NOT_STARTED'
  );
});

test('SQL Server trả valid_until dạng 00:00 vẫn dùng được hết ngày GMT+7', () => {
  const coupon = {
    discountPercent: 10,
    minOrderAmount: null,
    validFrom: '2026-01-01T00:00:00',
    validUntil: '2026-12-31T00:00:00',
    usageLimit: 10,
    usedCount: 0,
    isActive: true,
  };
  assert.equal(
    pricing.calculateCouponDiscount({
      subtotal: 100000,
      coupon,
      now: new Date('2026-12-31T16:59:00Z'), // 23:59 GMT+7 ngày 31/12
    }).finalAmount,
    90000
  );
  assert.throws(
    () =>
      pricing.calculateCouponDiscount({
        subtotal: 100000,
        coupon,
        now: new Date('2026-12-31T17:00:01Z'), // 00:00:01 GMT+7 ngày 01/01
      }),
    (error) => error.code === 'COUPON_EXPIRED'
  );
});

test('getMinHourlyPrice bỏ qua rule tắt và trả null khi không có rule', () => {
  assert.equal(pricing.getMinHourlyPrice(RULES), 150000);
  assert.equal(
    pricing.getMinHourlyPrice([
      { startTime: '06:00', endTime: '17:00', price: '160000' },
      { startTime: '17:00', endTime: '22:00', price: '90000', isActive: false },
    ]),
    160000
  );
  assert.equal(pricing.getMinHourlyPrice([]), null);
});

test('nhận court/date theo đúng chữ ký calculatePrice', () => {
  const quote = pricing.calculatePrice({
    court: {
      priceRules: RULES,
      venue: { openTime: '05:30', closeTime: '23:30' },
    },
    date: SATURDAY,
    startTime: '19:00',
    endTime: '21:00',
  });
  assert.ok(Array.isArray(quote.items));
  assert.equal(quote.subtotal, 440000);
  assert.equal(quote.total, 440000);
});
