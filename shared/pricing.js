/**
 * Nguồn duy nhất của công thức tiền cho Backend (require) và Frontend (<script>).
 *
 * Quy ước:
 * - Tiền là số nguyên VND; mọi phép làm tròn đi qua toVnd().
 * - Thời gian là giờ nghiệp vụ GMT+7. Ngày dạng YYYY-MM-DD được hiểu là ngày GMT+7,
 *   không phụ thuộc TZ của máy chủ.
 * - Khoảng giá là [start, end): bắt đầu tính, kết thúc không tính.
 * - endTime <= startTime nghĩa là khung giờ vắt qua nửa đêm (sang ngày hôm sau).
 * - Giá rule là giá theo giờ; một đoạn dài N phút có giá = giá giờ * N / 60.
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
  const GMT7_OFFSET_MINUTES = 7 * 60;
  const COUPON_DISCOUNT_TYPES = Object.freeze({ PERCENT: 'PERCENT', FIXED: 'FIXED' });

  class PricingError extends Error {
    constructor(code, message) {
      super(message);
      this.name = 'PricingError';
      this.code = code;
    }
  }

  /**
   * Đọc số từ JSON của sqlcmd: có thể là 100000, "100000", "100000.0000", "1,000".
   * Trả fallback khi rỗng/không hợp lệ.
   */
  function toNumber(value, fallback) {
    if (value === null || value === undefined || value === '') return fallback;
    const normalized = typeof value === 'string' ? value.replace(/[,\s]/g, '') : value;
    const parsed = Number(normalized);
    return Number.isFinite(parsed) ? parsed : fallback;
  }

  /**
   * Điểm làm tròn duy nhất của module. Mọi số tiền trả ra ngoài đều đã đi qua đây.
   */
  function toVnd(value) {
    const amount = toNumber(value, 0);
    return Math.round(amount);
  }

  function mod(value, divisor) {
    return ((value % divisor) + divisor) % divisor;
  }

  function parseTimeToMinutes(value, options) {
    const allowEndOfDay = Boolean(options && options.allowEndOfDay);
    const text = String(value === null || value === undefined ? '' : value).trim();
    const match = /^(\d{1,2}):(\d{2})$/.exec(text);
    if (!match) {
      throw new PricingError('INVALID_TIME', `Giờ không hợp lệ: ${value}`);
    }
    const hours = Number(match[1]);
    const minutes = Number(match[2]);
    if (minutes > 59) {
      throw new PricingError('INVALID_TIME', `Giờ không hợp lệ: ${value}`);
    }
    if (hours === 24 && minutes === 0 && allowEndOfDay) return MINUTES_PER_DAY;
    if (hours > 23) {
      throw new PricingError('INVALID_TIME', `Giờ không hợp lệ: ${value}`);
    }
    return hours * 60 + minutes;
  }

  function timeToMinutes(value) {
    return parseTimeToMinutes(value);
  }

  function clockOf(value) {
    const minutes = mod(Number(value), MINUTES_PER_DAY);
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    return `${String(hours).padStart(2, '0')}:${String(rest).padStart(2, '0')}`;
  }

  function minutesToTime(value) {
    const minutes = Number(value);
    if (!Number.isFinite(minutes) || minutes < 0 || minutes >= MINUTES_PER_DAY) {
      throw new PricingError('INVALID_TIME', `Số phút không hợp lệ: ${value}`);
    }
    return clockOf(minutes);
  }

  function assertAligned(minutes, label) {
    if (minutes % SLOT_MINUTES !== 0) {
      throw new PricingError(
        'NOT_ALIGNED',
        `Khung giờ phải chia hết cho ${SLOT_MINUTES} phút: ${label}`
      );
    }
  }

  function normalizeEndMinutes(startMinutes, endMinutes, label) {
    let end = endMinutes;
    if (end <= startMinutes) {
      if (end === startMinutes) {
        throw new PricingError('INVALID_RANGE', 'Giờ kết thúc phải sau giờ bắt đầu');
      }
      // Qua nửa đêm: 22:00 -> 02:00 = 22:00 -> 26:00.
      end += MINUTES_PER_DAY;
    }
    if (end - startMinutes > MINUTES_PER_DAY) {
      throw new PricingError('INVALID_RANGE', `Khung giờ dài quá 24 giờ: ${label}`);
    }
    return end;
  }

  function buildSlots(startTime, endTime, stepMinutes) {
    const step = toNumber(stepMinutes, SLOT_MINUTES);
    if (!Number.isFinite(step) || step <= 0 || step % SLOT_MINUTES !== 0) {
      throw new PricingError('INVALID_STEP', 'Bước chia khung giờ không hợp lệ');
    }
    const start = parseTimeToMinutes(startTime);
    const rawEnd = parseTimeToMinutes(endTime, { allowEndOfDay: true });
    const end = normalizeEndMinutes(start, rawEnd, `${startTime}-${endTime}`);
    assertAligned(start, startTime);
    assertAligned(end, endTime);

    const slots = [];
    for (let cursor = start; cursor < end; cursor += step) {
      const slotEnd = Math.min(cursor + step, end);
      slots.push({
        startTime: clockOf(cursor),
        endTime: clockOf(slotEnd),
        startDayOffset: Math.floor(cursor / MINUTES_PER_DAY),
        endDayOffset: Math.floor(slotEnd / MINUTES_PER_DAY),
        startMinutes: cursor,
        endMinutes: slotEnd,
      });
    }
    return slots;
  }

  function normalizeDayOfWeek(value) {
    if (value === null || value === undefined || value === '') return null;
    const day = Number(value);
    if (!Number.isFinite(day)) return null;
    if (day === 7) return 0; // Chủ nhật có thể là 0 hoặc 7.
    if (day < 0 || day > 6) return null;
    return Math.trunc(day);
  }

  function ymdParts(value) {
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value || '').trim());
    if (!match) return null;
    const parts = [Number(match[1]), Number(match[2]), Number(match[3])];
    if (parts.some((part) => !Number.isFinite(part))) return null;
    return parts;
  }

  /**
   * Thứ trong tuần theo lịch GMT+7. date là ngày nghiệp vụ (YYYY-MM-DD) nên chỉ cần
   * đọc các thành phần ngày, không phụ thuộc TZ của máy chủ.
   */
  function getGmt7DayOfWeek(value) {
    if (value instanceof Date) {
      if (Number.isNaN(value.getTime())) return null;
      const shifted = new Date(value.getTime() + GMT7_OFFSET_MINUTES * 60 * 1000);
      return shifted.getUTCDay();
    }
    const parts = ymdParts(value);
    if (!parts) return null;
    return new Date(Date.UTC(parts[0], parts[1] - 1, parts[2])).getUTCDay();
  }

  function isRuleActive(rule) {
    if (!rule) return false;
    if (rule.isActive === false || rule.isActive === 0) return false;
    if (rule.is_active === false || rule.is_active === 0) return false;
    if (rule.disabled === true) return false;
    if (typeof rule.isActive === 'string') {
      const flag = rule.isActive.trim().toLowerCase();
      if (flag === '0' || flag === 'false') return false;
    }
    if (typeof rule.is_active === 'string') {
      const flag = rule.is_active.trim().toLowerCase();
      if (flag === '0' || flag === 'false') return false;
    }
    const status = String(rule.status || '').trim().toUpperCase();
    return !['INACTIVE', 'DISABLED', 'DELETED', 'OFF'].includes(status);
  }

  function normalizePriceRule(rawRule, index) {
    if (!rawRule) return null;
    const startTime = rawRule.startTime !== undefined ? rawRule.startTime : rawRule.start_time;
    const endTime = rawRule.endTime !== undefined ? rawRule.endTime : rawRule.end_time;
    const price = toNumber(
      rawRule.price !== undefined ? rawRule.price : rawRule.hourlyPrice,
      NaN
    );
    const startMinutes = parseTimeToMinutes(startTime);
    const rawEnd = parseTimeToMinutes(endTime, { allowEndOfDay: true });
    const endMinutes = normalizeEndMinutes(
      startMinutes,
      rawEnd,
      `${rawRule.name || startTime}-${endTime}`
    );
    const dayValue =
      rawRule.dayOfWeek !== undefined ? rawRule.dayOfWeek : rawRule.day_of_week;
    return {
      index,
      id: rawRule.id,
      name: rawRule.name || null,
      startTime,
      endTime,
      startMinutes,
      endMinutes,
      price,
      isPeak: Boolean(
        rawRule.isPeak !== undefined ? rawRule.isPeak : rawRule.is_peak
      ),
      dayOfWeek: normalizeDayOfWeek(dayValue),
      priority: toNumber(rawRule.priority, 0),
      // Rule qua nửa đêm (22:00-02:00) áp cho ngày bắt đầu của rule.
      spansMidnight: rawEnd <= startMinutes,
      active: isRuleActive(rawRule),
    };
  }

  function normalizePriceRules(priceRules) {
    if (!Array.isArray(priceRules)) return [];
    return priceRules
      .map((rule, index) => {
        try {
          return normalizePriceRule(rule, index);
        } catch (error) {
          // Rule hỏng không được phá cả lưới giá; rule tốt khác vẫn dùng được.
          return null;
        }
      })
      .filter(Boolean);
  }

  function ruleMatchesDay(rule, targetDay) {
    if (targetDay === null || targetDay === undefined) return rule.dayOfWeek === null;
    return rule.dayOfWeek === null || rule.dayOfWeek === Number(targetDay);
  }

  /**
   * Trải rule ra các cửa sổ ±1 ngày để xử lý khung giờ qua nửa đêm và rule 00:00-06:00.
   */
  function buildRuleWindows(rules, rangeStart, rangeEnd, baseDay) {
    const windows = [];
    rules.forEach((rule) => {
      if (!rule.active) return;
      for (let dayShift = -1; dayShift <= 1; dayShift += 1) {
        const start = rule.startMinutes + dayShift * MINUTES_PER_DAY;
        const end = rule.endMinutes + dayShift * MINUTES_PER_DAY;
        if (end <= rangeStart || start >= rangeEnd) continue;
        const targetDay =
          baseDay === null || baseDay === undefined
            ? null
            : mod(Number(baseDay) + dayShift, 7);
        if (!ruleMatchesDay(rule, targetDay)) continue;
        windows.push({
          rule,
          start: Math.max(start, rangeStart),
          end: Math.min(end, rangeEnd),
          dayShift,
        });
      }
    });
    return windows;
  }

  /**
   * Phần thời gian một booking chiếm trên một ngày cụ thể (dùng cho lịch trống).
   * Trả mảng đoạn [startMinutes, endMinutes) trong ngày, đã xử lý qua nửa đêm.
   */
  function getOccupiedRangesOnDate(bookingDate, startTime, endTime, targetDate) {
    const base = ymdParts(bookingDate);
    const target = ymdParts(targetDate);
    if (!base || !target) return [];
    const start = parseTimeToMinutes(startTime);
    const rawEnd = parseTimeToMinutes(endTime, { allowEndOfDay: true });
    const end = normalizeEndMinutes(start, rawEnd, `${startTime}-${endTime}`);
    const dayDiff = Math.round(
      (Date.UTC(target[0], target[1] - 1, target[2]) -
        Date.UTC(base[0], base[1] - 1, base[2])) /
        (24 * 60 * 60 * 1000)
    );
    const dayStart = dayDiff * MINUTES_PER_DAY;
    const from = Math.max(start, dayStart);
    const to = Math.min(end, dayStart + MINUTES_PER_DAY);
    if (to <= from) return [];
    return [
      {
        startTime: clockOf(from),
        endTime: clockOf(to),
        startMinutes: from - dayStart,
        endMinutes: to - dayStart,
      },
    ];
  }

  function rangesOverlap(slot, range) {
    return slot.startMinutes < range.endMinutes && slot.endMinutes > range.startMinutes;
  }

  /**
   * Ưu tiên rule: priority cao hơn -> rule có dayOfWeek cụ thể hơn -> khung giờ bắt đầu
   * muộn hơn (hẹp hơn) -> thứ tự khai báo.
   */
  function compareRuleWindows(left, right) {
    const a = left.rule;
    const b = right.rule;
    if (a.priority !== b.priority) return b.priority - a.priority;
    const aSpecific = a.dayOfWeek === null ? 0 : 1;
    const bSpecific = b.dayOfWeek === null ? 0 : 1;
    if (aSpecific !== bSpecific) return bSpecific - aSpecific;
    if (a.startMinutes !== b.startMinutes) return b.startMinutes - a.startMinutes;
    return a.index - b.index;
  }

  function resolveRuleAt(windows, minute) {
    let best = null;
    windows.forEach((window) => {
      if (minute < window.start || minute >= window.end) return;
      if (!best || compareRuleWindows(window, best) < 0) best = window;
    });
    return best;
  }

  function assertPriceRule(rule) {
    if (!Number.isFinite(rule.price) || rule.price < 0) {
      throw new PricingError(
        'INVALID_PRICE',
        `Giá không hợp lệ cho khung ${clockOf(rule.startMinutes)} - ${clockOf(rule.endMinutes)}`
      );
    }
  }

  /**
   * Chia [start, end) thành các đoạn liên tiếp cùng một rule và cộng tiền từng đoạn.
   */
  function priceRange(priceRules, start, end, baseDay) {
    const rules = Array.isArray(priceRules)
      ? priceRules
      : normalizePriceRules(priceRules);
    if (!rules.length) {
      throw new PricingError(
        'NO_PRICE_RULE',
        `Chưa cấu hình giá cho khung giờ ${clockOf(start)} - ${clockOf(end)}`
      );
    }
    const windows = buildRuleWindows(rules, start, end, baseDay);
    const boundaries = new Set([start, end]);
    windows.forEach((window) => {
      if (window.start > start && window.start < end) boundaries.add(window.start);
      if (window.end > start && window.end < end) boundaries.add(window.end);
    });
    const points = Array.from(boundaries).sort((a, b) => a - b);

    const items = [];
    for (let index = 0; index < points.length - 1; index += 1) {
      const segmentStart = points[index];
      const segmentEnd = points[index + 1];
      if (segmentEnd <= segmentStart) continue;
      const matched = resolveRuleAt(windows, (segmentStart + segmentEnd) / 2);
      if (!matched) {
        throw new PricingError(
          'NO_PRICE_RULE',
          `Chưa cấu hình giá cho khung giờ ${clockOf(segmentStart)} - ${clockOf(segmentEnd)}`
        );
      }
      assertPriceRule(matched.rule);
      const minutes = segmentEnd - segmentStart;
      const price = toVnd((matched.rule.price * minutes) / 60);
      const previous = items[items.length - 1];
      if (previous && previous.ruleIndex === matched.rule.index) {
        previous.endMinutes = segmentEnd;
        previous.minutes += minutes;
        previous.price = toVnd((matched.rule.price * previous.minutes) / 60);
        continue;
      }
      items.push({
        ruleIndex: matched.rule.index,
        ruleId: matched.rule.id,
        name: matched.rule.name,
        isPeak: matched.rule.isPeak,
        hourlyPrice: toVnd(matched.rule.price),
        startMinutes: segmentStart,
        endMinutes: segmentEnd,
        minutes,
        price,
      });
    }

    const subtotal = items.reduce((sum, item) => sum + item.price, 0);
    return { items, subtotal: toVnd(subtotal) };
  }

  function optionValue(options, key, aliases) {
    if (options && options[key] !== undefined && options[key] !== null) return options[key];
    if (!aliases) return undefined;
    for (let index = 0; index < aliases.length; index += 1) {
      const alias = aliases[index];
      if (options && options[alias] !== undefined && options[alias] !== null) {
        return options[alias];
      }
    }
    return undefined;
  }

  function resolveOpenHours(options, court) {
    const venue = (court && court.venue) || {};
    const openTime = optionValue(options, 'openTime', ['open_time']) ||
      (court && (court.openTime || court.open_time)) ||
      venue.openTime ||
      null;
    const closeTime = optionValue(options, 'closeTime', ['close_time']) ||
      (court && (court.closeTime || court.close_time)) ||
      venue.closeTime ||
      null;
    return { openTime, closeTime };
  }

  function assertWithinOpenHours(start, end, openTime, closeTime) {
    if (!openTime || !closeTime) return;
    const open = parseTimeToMinutes(openTime);
    let close = parseTimeToMinutes(closeTime, { allowEndOfDay: true });
    if (close <= open) close += MINUTES_PER_DAY; // Giờ mở cửa qua nửa đêm.
    if (start < open) {
      throw new PricingError(
        'OUTSIDE_OPEN_HOURS',
        `Giờ bắt đầu phải từ ${openTime} trở đi`
      );
    }
    if (end > close) {
      throw new PricingError(
        'OUTSIDE_OPEN_HOURS',
        `Giờ kết thúc phải trước ${closeTime}`
      );
    }
  }

  function endOfGmt7Day(instant) {
    const shifted = new Date(instant.getTime() + GMT7_OFFSET_MINUTES * 60 * 1000);
    return new Date(
      Date.UTC(
        shifted.getUTCFullYear(),
        shifted.getUTCMonth(),
        shifted.getUTCDate(),
        23,
        59,
        59,
        999
      ) - GMT7_OFFSET_MINUTES * 60 * 1000
    );
  }

  function isGmt7Midnight(instant) {
    const shifted = new Date(instant.getTime() + GMT7_OFFSET_MINUTES * 60 * 1000);
    return (
      shifted.getUTCHours() === 0 &&
      shifted.getUTCMinutes() === 0 &&
      shifted.getUTCSeconds() === 0 &&
      shifted.getUTCMilliseconds() === 0
    );
  }

  /**
   * Đọc mốc thời gian coupon. Chuỗi không có timezone được hiểu là GMT+7.
   * Nếu chỉ có ngày (hoặc mốc đúng 00:00 GMT+7) và là hạn cuối, lấy 23:59:59.999
   * của ngày GMT+7 đó — để mã còn dùng được hết ngày.
   */
  function parseBusinessMoment(value, endOfDay) {
    if (value === null || value === undefined || value === '') return null;
    let parsed;
    if (value instanceof Date) {
      parsed = value;
    } else {
      const text = String(value).trim();
      const ymd = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
      const local = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/.exec(text);
      if (ymd) {
        parsed = new Date(
          Date.UTC(Number(ymd[1]), Number(ymd[2]) - 1, Number(ymd[3])) -
            GMT7_OFFSET_MINUTES * 60 * 1000
        );
      } else if (local) {
        parsed = new Date(
          Date.UTC(
            Number(local[1]),
            Number(local[2]) - 1,
            Number(local[3]),
            Number(local[4]),
            Number(local[5]),
            Number(local[6] || 0)
          ) -
            GMT7_OFFSET_MINUTES * 60 * 1000
        );
      } else {
        parsed = new Date(text);
      }
    }
    if (Number.isNaN(parsed.getTime())) return null;
    if (endOfDay && isGmt7Midnight(parsed)) return endOfGmt7Day(parsed);
    return parsed;
  }

  function couponTypeOf(coupon) {
    const raw = String(
      coupon.discountType || coupon.discount_type || coupon.type || ''
    ).trim().toUpperCase();
    if (raw === COUPON_DISCOUNT_TYPES.FIXED || raw === 'AMOUNT') {
      return COUPON_DISCOUNT_TYPES.FIXED;
    }
    if (raw === COUPON_DISCOUNT_TYPES.PERCENT || raw === 'PERCENTAGE') {
      return COUPON_DISCOUNT_TYPES.PERCENT;
    }
    const hasFixed =
      coupon.discountAmount !== undefined ||
      coupon.discount_amount !== undefined ||
      coupon.fixedDiscount !== undefined ||
      coupon.fixedAmount !== undefined;
    return hasFixed ? COUPON_DISCOUNT_TYPES.FIXED : COUPON_DISCOUNT_TYPES.PERCENT;
  }

  function couponPercentOf(coupon) {
    return toNumber(
      coupon.discountPercent !== undefined ? coupon.discountPercent : coupon.discount_percent,
      NaN
    );
  }

  function couponFixedOf(coupon) {
    const value =
      coupon.discountAmount !== undefined
        ? coupon.discountAmount
        : coupon.discount_amount !== undefined
          ? coupon.discount_amount
          : coupon.fixedDiscount !== undefined
            ? coupon.fixedDiscount
            : coupon.fixedAmount;
    return toNumber(value, NaN);
  }

  function assertCouponUsable(coupon, subtotal, now) {
    if (!coupon) {
      throw new PricingError('COUPON_INVALID', 'Mã giảm giá không hợp lệ');
    }
    if (coupon.isActive === false || coupon.isActive === 0 || coupon.is_active === false || coupon.is_active === 0) {
      throw new PricingError('COUPON_INACTIVE', 'Mã giảm giá không tồn tại hoặc đã ngừng áp dụng');
    }
    if (typeof coupon.isActive === 'string' && ['0', 'false'].includes(coupon.isActive.trim().toLowerCase())) {
      throw new PricingError('COUPON_INACTIVE', 'Mã giảm giá không tồn tại hoặc đã ngừng áp dụng');
    }

    const current = now ? new Date(now) : new Date();
    const validFrom = parseBusinessMoment(
      coupon.validFrom !== undefined ? coupon.validFrom : coupon.valid_from,
      false
    );
    const validUntil = parseBusinessMoment(
      coupon.validUntil !== undefined ? coupon.validUntil : coupon.valid_until,
      true
    );
    if (validFrom && current.getTime() < validFrom.getTime()) {
      throw new PricingError('COUPON_NOT_STARTED', 'Mã giảm giá chưa đến thời gian sử dụng');
    }
    if (validUntil && current.getTime() > validUntil.getTime()) {
      throw new PricingError('COUPON_EXPIRED', 'Mã giảm giá đã hết hạn sử dụng');
    }

    const usageLimit = toNumber(
      coupon.usageLimit !== undefined ? coupon.usageLimit : coupon.usage_limit,
      null
    );
    const usedCount = toNumber(
      coupon.usedCount !== undefined ? coupon.usedCount : coupon.used_count,
      0
    );
    if (usageLimit !== null && usageLimit > 0 && usedCount >= usageLimit) {
      throw new PricingError('COUPON_LIMIT', 'Mã giảm giá đã hết lượt sử dụng');
    }

    const minOrder = toNumber(
      coupon.minOrderAmount !== undefined ? coupon.minOrderAmount : coupon.min_order_amount,
      null
    );
    if (minOrder !== null && subtotal < minOrder) {
      throw new PricingError(
        'COUPON_MIN_ORDER',
        `Đơn đặt sân cần tối thiểu ${toVnd(minOrder).toLocaleString('vi-VN')}đ để áp dụng mã này`
      );
    }

    const type = couponTypeOf(coupon);
    if (type === COUPON_DISCOUNT_TYPES.PERCENT) {
      const percent = couponPercentOf(coupon);
      if (!Number.isFinite(percent) || percent < 0 || percent > 100) {
        throw new PricingError('COUPON_INVALID', 'Phần trăm giảm giá không hợp lệ');
      }
    } else {
      const fixed = couponFixedOf(coupon);
      if (!Number.isFinite(fixed) || fixed < 0) {
        throw new PricingError('COUPON_INVALID', 'Số tiền giảm giá không hợp lệ');
      }
    }
    return true;
  }

  function isCouponUsable(coupon, subtotal, now) {
    return assertCouponUsable(coupon, toVnd(subtotal), now);
  }

  /**
   * Tính giảm giá trên subtotal do server tự tính.
   * %: floor(subtotal * percent / 100), chặn maxDiscount.
   * Tiền cố định: chặn trên bởi subtotal để tổng không âm.
   */
  function calculateCouponDiscount(params) {
    const options = params || {};
    const subtotal = Math.max(0, toVnd(options.subtotal));
    const coupon = options.coupon;
    if (!coupon) {
      return { discountAmount: 0, finalAmount: subtotal };
    }
    assertCouponUsable(coupon, subtotal, options.now);

    const type = couponTypeOf(coupon);
    let discountAmount;
    if (type === COUPON_DISCOUNT_TYPES.FIXED) {
      discountAmount = toVnd(couponFixedOf(coupon));
    } else {
      const percent = couponPercentOf(coupon);
      discountAmount = Math.floor((subtotal * percent) / 100);
      const maxDiscount = toNumber(
        coupon.maxDiscount !== undefined ? coupon.maxDiscount : coupon.max_discount,
        null
      );
      if (maxDiscount !== null && maxDiscount >= 0 && discountAmount > maxDiscount) {
        discountAmount = toVnd(maxDiscount);
      }
    }
    discountAmount = Math.max(0, Math.min(subtotal, toVnd(discountAmount)));
    return {
      discountAmount,
      finalAmount: Math.max(0, subtotal - discountAmount),
    };
  }

  function summarizeCoupon(coupon) {
    if (!coupon) return null;
    return {
      id: coupon.id !== undefined ? coupon.id : null,
      code: coupon.code || null,
      discountType: couponTypeOf(coupon),
      discountPercent:
        couponTypeOf(coupon) === COUPON_DISCOUNT_TYPES.PERCENT
          ? couponPercentOf(coupon)
          : null,
      discountAmount:
        couponTypeOf(coupon) === COUPON_DISCOUNT_TYPES.FIXED
          ? toVnd(couponFixedOf(coupon))
          : null,
    };
  }

  function mapItem(item) {
    return {
      startTime: clockOf(item.startMinutes),
      endTime: clockOf(item.endMinutes),
      startDayOffset: Math.floor(item.startMinutes / MINUTES_PER_DAY),
      endDayOffset: Math.floor(item.endMinutes / MINUTES_PER_DAY),
      minutes: item.minutes,
      hourlyPrice: item.hourlyPrice,
      price: item.price,
      isPeak: item.isPeak,
      ruleId: item.ruleId,
      name: item.name,
    };
  }

  /**
   * API chính của module.
   *
   * calculatePrice({
   *   court, date, startTime, endTime, priceRules, coupon,
   *   openTime, closeTime, dayOfWeek, now
   * }) -> { items, subtotal, discount, total, slots, durationMinutes, ... }
   */
  function calculatePrice(params) {
    const options = params || {};
    const court = options.court || {};
    const priceRules = normalizePriceRules(
      Array.isArray(options.priceRules) ? options.priceRules : court.priceRules
    );
    const date = optionValue(options, 'date', ['bookingDate', 'booking_date']);
    const baseDay =
      options.dayOfWeek !== undefined && options.dayOfWeek !== null
        ? normalizeDayOfWeek(options.dayOfWeek)
        : getGmt7DayOfWeek(date);
    const { openTime, closeTime } = resolveOpenHours(options, court);

    const startMinutes = parseTimeToMinutes(options.startTime);
    const rawEnd = parseTimeToMinutes(options.endTime, { allowEndOfDay: true });
    const endMinutes = normalizeEndMinutes(
      startMinutes,
      rawEnd,
      `${options.startTime}-${options.endTime}`
    );
    assertAligned(startMinutes, options.startTime);
    assertAligned(endMinutes, options.endTime);
    assertWithinOpenHours(startMinutes, endMinutes, openTime, closeTime);

    const priced = priceRange(priceRules, startMinutes, endMinutes, baseDay);
    const subtotal = priced.subtotal;

    let discount = 0;
    let couponSummary = null;
    if (options.coupon) {
      const applied = calculateCouponDiscount({
        subtotal,
        coupon: options.coupon,
        now: options.now,
      });
      discount = applied.discountAmount;
      couponSummary = summarizeCoupon(options.coupon);
    }

    const total = Math.max(0, toVnd(subtotal - discount));
    const slotRanges = buildSlots(options.startTime, options.endTime, SLOT_MINUTES);
    const slots = slotRanges.map((slot) => {
      const slotPriced = priceRange(priceRules, slot.startMinutes, slot.endMinutes, baseDay);
      return {
        startTime: slot.startTime,
        endTime: slot.endTime,
        startDayOffset: slot.startDayOffset,
        endDayOffset: slot.endDayOffset,
        price: slotPriced.subtotal,
        isPeak: slotPriced.items.some((item) => item.isPeak),
      };
    });

    return {
      items: priced.items.map(mapItem),
      subtotal,
      discount,
      total,
      coupon: couponSummary,
      slots,
      durationMinutes: endMinutes - startMinutes,
      // Alias tương thích cho các caller cũ; giá trị luôn lấy từ một nguồn ở trên.
      discountAmount: discount,
      totalAmount: total,
    };
  }

  /**
   * Giá hiển thị cho một ô 30 phút. Trả null nếu chưa cấu hình rule (không fallback).
   */
  function getSlotPrice(priceRules, slotStart, dayOfWeek) {
    const rules = normalizePriceRules(priceRules);
    if (!rules.length) return null;
    const start = parseTimeToMinutes(slotStart);
    const day = normalizeDayOfWeek(dayOfWeek);
    const windows = buildRuleWindows(rules, start, start + SLOT_MINUTES, day);
    const matched = resolveRuleAt(windows, start + SLOT_MINUTES / 2);
    if (!matched) return null;
    assertPriceRule(matched.rule);
    return {
      price: toVnd((matched.rule.price * SLOT_MINUTES) / 60),
      hourlyPrice: toVnd(matched.rule.price),
      isPeak: matched.rule.isPeak,
      ruleId: matched.rule.id,
      name: matched.rule.name,
    };
  }

  /**
   * Giá giờ thấp nhất đang hoạt động, dùng cho nhãn "Giá từ ..." ở UI.
   * Trả null nếu sân chưa có rule hợp lệ.
   */
  function getMinHourlyPrice(priceRules, dayOfWeek) {
    const day = normalizeDayOfWeek(dayOfWeek);
    const prices = normalizePriceRules(priceRules)
      .filter((rule) => rule.active && ruleMatchesDay(rule, day))
      .filter((rule) => Number.isFinite(rule.price) && rule.price >= 0)
      .map((rule) => toVnd(rule.price));
    if (!prices.length) return null;
    return Math.min.apply(null, prices);
  }

  function todayGmt7Iso(now) {
    const base = now ? new Date(now) : new Date();
    const gmt7 = new Date(base.getTime() + GMT7_OFFSET_MINUTES * 60 * 1000);
    return gmt7.toISOString().slice(0, 10);
  }

  return {
    SLOT_MINUTES,
    GMT7_OFFSET_MINUTES,
    COUPON_DISCOUNT_TYPES,
    PricingError,
    toVnd,
    timeToMinutes,
    minutesToTime,
    buildSlots,
    getOccupiedRangesOnDate,
    rangesOverlap,
    normalizeDayOfWeek,
    getGmt7DayOfWeek,
    todayGmt7Iso,
    parseBusinessMoment,
    normalizePriceRules,
    calculatePrice,
    priceRange,
    calculateCouponDiscount,
    isCouponUsable,
    assertCouponUsable,
    getSlotPrice,
    getMinHourlyPrice,
  };
});
