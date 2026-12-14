/**
 * Tính giá và giảm giá dùng chung cho Backend (require) và Frontend (<script>).
 * Đây là nguồn duy nhất của công thức tiền. Không nơi nào khác được tự cộng giá.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.SZPricing = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  const SLOT_MINUTES = 30;
  const MINUTES_PER_DAY = 24 * 60;

  class PricingError extends Error {
    constructor(code, message) {
      super(message);
      this.name = 'PricingError';
      this.code = code;
    }
  }

  function timeToMinutes(value) {
    if (typeof value !== 'string') {
      throw new PricingError('INVALID_TIME', 'Giờ không hợp lệ');
    }
    const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
    if (!match) {
      throw new PricingError('INVALID_TIME', `Giờ không hợp lệ: ${value}`);
    }
    const hours = Number(match[1]);
    const minutes = Number(match[2]);
    if (hours > 23 || minutes > 59) {
      throw new PricingError('INVALID_TIME', `Giờ không hợp lệ: ${value}`);
    }
    return hours * 60 + minutes;
  }

  function minutesToTime(value) {
    const minutes = Number(value);
    if (!Number.isFinite(minutes) || minutes < 0 || minutes >= MINUTES_PER_DAY) {
      throw new PricingError('INVALID_TIME', `Số phút không hợp lệ: ${value}`);
    }
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    return `${String(hours).padStart(2, '0')}:${String(rest).padStart(2, '0')}`;
  }

  function assertAligned(minutes, value) {
    if (minutes % SLOT_MINUTES !== 0) {
      throw new PricingError(
        'NOT_ALIGNED',
        `Khung giờ phải chia hết cho ${SLOT_MINUTES} phút: ${value}`
      );
    }
  }

  function buildSlots(startTime, endTime, stepMinutes) {
    const step = Number(stepMinutes || SLOT_MINUTES);
    if (!Number.isFinite(step) || step <= 0 || step % SLOT_MINUTES !== 0) {
      throw new PricingError('INVALID_STEP', 'Bước chia khung giờ không hợp lệ');
    }
    const start = timeToMinutes(startTime);
    const end = timeToMinutes(endTime);
    if (start >= end) {
      throw new PricingError('INVALID_RANGE', 'Giờ kết thúc phải sau giờ bắt đầu');
    }
    assertAligned(start, startTime);
    assertAligned(end, endTime);

    const slots = [];
    for (let cursor = start; cursor < end; cursor += step) {
      if (cursor + step > end) {
        throw new PricingError(
          'NOT_ALIGNED',
          'Khoảng thời gian phải chia hết theo bước khung giờ'
        );
      }
      slots.push({
        startTime: minutesToTime(cursor),
        endTime: minutesToTime(cursor + step),
      });
    }
    return slots;
  }

  function ruleMatches(rule, slotStartMinutes, dayOfWeek) {
    if (!rule) return false;
    if (rule.dayOfWeek !== null && rule.dayOfWeek !== undefined && rule.dayOfWeek !== '') {
      if (dayOfWeek === null || dayOfWeek === undefined) return false;
      if (Number(rule.dayOfWeek) !== Number(dayOfWeek)) return false;
    }
    const ruleStart = timeToMinutes(rule.startTime);
    const ruleEnd = timeToMinutes(rule.endTime);
    return slotStartMinutes >= ruleStart && slotStartMinutes < ruleEnd;
  }

  function findPriceRule(priceRules, slotStartMinutes, dayOfWeek) {
    if (!Array.isArray(priceRules) || priceRules.length === 0) return null;
    const sorted = priceRules
      .slice()
      .sort((a, b) => timeToMinutes(b.startTime) - timeToMinutes(a.startTime));
    return sorted.find((rule) => ruleMatches(rule, slotStartMinutes, dayOfWeek)) || null;
  }

  function calculatePrice(params) {
    const options = params || {};
    const priceRules = options.priceRules || [];
    const startTime = options.startTime;
    const endTime = options.endTime;
    const dayOfWeek =
      options.dayOfWeek === undefined || options.dayOfWeek === null
        ? null
        : Number(options.dayOfWeek);

    const startMinutes = timeToMinutes(startTime);
    const endMinutes = timeToMinutes(endTime);

    if (options.openTime) {
      const openMinutes = timeToMinutes(options.openTime);
      if (startMinutes < openMinutes) {
        throw new PricingError(
          'OUTSIDE_OPEN_HOURS',
          `Giờ bắt đầu phải từ ${options.openTime} trở đi`
        );
      }
    }
    if (options.closeTime) {
      const closeMinutes = timeToMinutes(options.closeTime);
      if (endMinutes > closeMinutes) {
        throw new PricingError(
          'OUTSIDE_OPEN_HOURS',
          `Giờ kết thúc phải trước ${options.closeTime}`
        );
      }
    }

    const slots = buildSlots(startTime, endTime, SLOT_MINUTES).map((slot) => {
      const slotMinutes = timeToMinutes(slot.startTime);
      const rule = findPriceRule(priceRules, slotMinutes, dayOfWeek);
      if (!rule) {
        throw new PricingError(
          'NO_PRICE_RULE',
          `Chưa cấu hình giá cho khung giờ ${slot.startTime} - ${slot.endTime}`
        );
      }
      const hourlyPrice = Number(rule.price);
      if (!Number.isFinite(hourlyPrice) || hourlyPrice < 0) {
        throw new PricingError('INVALID_PRICE', `Giá không hợp lệ cho khung ${slot.startTime}`);
      }
      const slotDuration = timeToMinutes(slot.endTime) - timeToMinutes(slot.startTime);
      return {
        startTime: slot.startTime,
        endTime: slot.endTime,
        price: Math.round((hourlyPrice * slotDuration) / 60),
        hourlyPrice: Math.round(hourlyPrice),
        isPeak: Boolean(rule.isPeak),
      };
    });

    const subtotal = slots.reduce((sum, slot) => sum + slot.price, 0);
    return {
      slots,
      subtotal: Math.round(subtotal),
      durationMinutes: endMinutes - startMinutes,
    };
  }

  function isCouponUsable(coupon, subtotal, now) {
    if (!coupon || coupon.isActive === false || coupon.isActive === 0) {
      throw new PricingError('COUPON_INACTIVE', 'Mã giảm giá không tồn tại hoặc đã ngừng áp dụng');
    }
    const current = now ? new Date(now) : new Date();
    if (coupon.validFrom && current < new Date(coupon.validFrom)) {
      throw new PricingError('COUPON_NOT_STARTED', 'Mã giảm giá chưa đến thời gian sử dụng');
    }
    if (coupon.validUntil && current > new Date(coupon.validUntil)) {
      throw new PricingError('COUPON_EXPIRED', 'Mã giảm giá đã hết hạn sử dụng');
    }
    if (
      coupon.usageLimit !== null &&
      coupon.usageLimit !== undefined &&
      Number(coupon.usedCount || 0) >= Number(coupon.usageLimit)
    ) {
      throw new PricingError('COUPON_LIMIT', 'Mã giảm giá đã hết lượt sử dụng');
    }
    if (
      coupon.minOrderAmount !== null &&
      coupon.minOrderAmount !== undefined &&
      Number(subtotal) < Number(coupon.minOrderAmount)
    ) {
      throw new PricingError(
        'COUPON_MIN_ORDER',
        `Đơn đặt sân cần tối thiểu ${Number(coupon.minOrderAmount).toLocaleString()}đ để áp dụng mã này`
      );
    }
    return true;
  }

  function calculateCouponDiscount(params) {    const options = params || {};
    const subtotal = Math.max(0, Math.round(Number(options.subtotal) || 0));
    const coupon = options.coupon;
    if (!coupon) {
      return { discountAmount: 0, finalAmount: subtotal };
    }
    isCouponUsable(coupon, subtotal, options.now);

    const percent = Number(coupon.discountPercent);
    if (!Number.isFinite(percent) || percent < 0 || percent > 100) {
      throw new PricingError('COUPON_INVALID', 'Phần trăm giảm giá không hợp lệ');
    }
    let discountAmount = Math.floor((subtotal * percent) / 100);
    if (
      coupon.maxDiscount !== null &&
      coupon.maxDiscount !== undefined &&
      discountAmount > Number(coupon.maxDiscount)
    ) {
      discountAmount = Math.round(Number(coupon.maxDiscount));
    }
    discountAmount = Math.max(0, Math.min(subtotal, Math.round(discountAmount)));
    return {
      discountAmount,
      finalAmount: Math.max(0, subtotal - discountAmount),
    };
  }

  /**
   * Giá hiển thị cho một ô 30 phút. Trả null nếu chưa cấu hình rule (không fallback).
   */
  function getSlotPrice(priceRules, slotStart, dayOfWeek) {
    const day = dayOfWeek === undefined || dayOfWeek === null ? null : Number(dayOfWeek);
    const rule = findPriceRule(priceRules, timeToMinutes(slotStart), day);
    if (!rule) return null;
    const hourlyPrice = Number(rule.price);
    if (!Number.isFinite(hourlyPrice) || hourlyPrice < 0) return null;
    const slotMinutes = SLOT_MINUTES;
    return {
      price: Math.round((hourlyPrice * slotMinutes) / 60),
      hourlyPrice: Math.round(hourlyPrice),
      isPeak: Boolean(rule.isPeak),
    };
  }

  return {
    SLOT_MINUTES,
    PricingError,
    timeToMinutes,
    minutesToTime,
    buildSlots,
    calculatePrice,
    calculateCouponDiscount,
    isCouponUsable,
    getSlotPrice,
  };
});
