/**
 * Chính sách thanh toán dùng chung cho Backend (require) và Frontend (<script>).
 * Mọi trạng thái, mốc thời gian và quy tắc hoàn tiền chỉ khai báo ở đây.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./pricing'));
  } else {
    root.SZPaymentPolicy = factory(root.SZPricing);
  }
})(typeof self !== 'undefined' ? self : this, function (pricing) {
  const BOOKING_STATUS = Object.freeze({
    PENDING: 'PENDING',
    CONFIRMED: 'CONFIRMED',
    CANCELLED: 'CANCELLED',
    EXPIRED: 'EXPIRED',
  });

  const PAYMENT_STATUS = Object.freeze({
    PENDING: 'PENDING',
    PAID: 'PAID',
    FAILED: 'FAILED',
    REFUND_PENDING: 'REFUND_PENDING',
    REFUNDED: 'REFUNDED',
  });

  // Các trạng thái giao dịch đã ghi nhận thu tiền thành công
  const COLLECTED_PAYMENT_STATUSES = Object.freeze([
    PAYMENT_STATUS.PAID,
    PAYMENT_STATUS.REFUND_PENDING,
    PAYMENT_STATUS.REFUNDED,
  ]);

  const PAYMENT_METHOD = Object.freeze({
    VNPAY: 'VNPAY',
    VIETQR: 'VIETQR',
    CASH: 'CASH',
  });

  const DEFAULT_HOLD_MINUTES = 10;

  /**
   * Đọc từ env ở backend, mặc định 10 phút. Trình duyệt không có `process`
   * nên luôn dùng giá trị mặc định; server trả holdMinutes trong quote/availability
   * để UI hiển thị đúng cấu hình thực tế.
   */
  function readHoldMinutes() {
    if (typeof process === 'undefined' || !process.env) return DEFAULT_HOLD_MINUTES;
    const parsed = Number(process.env.HOLD_MINUTES);
    if (!Number.isFinite(parsed) || parsed <= 0) return DEFAULT_HOLD_MINUTES;
    return Math.round(parsed);
  }

  const HOLD_MINUTES = readHoldMinutes();
  const REFUND_MIN_HOURS = 2;
  const MS_PER_HOUR = 60 * 60 * 1000;
  // Múi giờ nghiệp vụ khai báo một lần ở shared/pricing.js.
  const GMT7_OFFSET_MINUTES = pricing.GMT7_OFFSET_MINUTES;

  const BOOKING_TRANSITIONS = Object.freeze({
    [BOOKING_STATUS.PENDING]: [
      BOOKING_STATUS.CONFIRMED,
      BOOKING_STATUS.CANCELLED,
      BOOKING_STATUS.EXPIRED,
    ],
    [BOOKING_STATUS.CONFIRMED]: [BOOKING_STATUS.CANCELLED],
    [BOOKING_STATUS.CANCELLED]: [],
    [BOOKING_STATUS.EXPIRED]: [],
  });

  const PAYMENT_TRANSITIONS = Object.freeze({
    [PAYMENT_STATUS.PENDING]: [PAYMENT_STATUS.PAID, PAYMENT_STATUS.FAILED],
    // FAILED -> PAID: khách hoàn tất thanh toán muộn sau khi phiên trước lỗi/hết hạn.
    [PAYMENT_STATUS.FAILED]: [PAYMENT_STATUS.PENDING, PAYMENT_STATUS.PAID],
    [PAYMENT_STATUS.PAID]: [PAYMENT_STATUS.REFUND_PENDING],
    [PAYMENT_STATUS.REFUND_PENDING]: [PAYMENT_STATUS.REFUNDED],
    [PAYMENT_STATUS.REFUNDED]: [],
  });

  const BOOKING_STATUS_LABELS = Object.freeze({
    PENDING: 'Chờ thanh toán',
    CONFIRMED: 'Đã xác nhận',
    CANCELLED: 'Đã hủy',
    EXPIRED: 'Hết hạn giữ chỗ',
  });

  const PAYMENT_STATUS_LABELS = Object.freeze({
    PENDING: 'Chờ thanh toán',
    PAID: 'Đã thanh toán',
    FAILED: 'Thanh toán thất bại',
    REFUND_PENDING: 'Chờ hoàn tiền',
    REFUNDED: 'Đã hoàn tiền',
  });

  const PAYMENT_METHOD_LABELS = Object.freeze({
    VNPAY: 'VNPay Sandbox',
    VIETQR: 'Chuyển khoản VietQR',
    CASH: 'Tiền mặt tại sân',
  });

  function canTransition(map, from, to) {
    const allowed = map[from];
    return Boolean(allowed && allowed.indexOf(to) !== -1);
  }

  function canTransitionBooking(from, to) {
    return canTransition(BOOKING_TRANSITIONS, from, to);
  }

  function canTransitionPayment(from, to) {
    return canTransition(PAYMENT_TRANSITIONS, from, to);
  }

  /**
   * Danh sách trạng thái nguồn được phép đi tới `to`, suy ra từ bảng chuyển.
   * Service dùng danh sách này cho UPDATE ... WHERE status IN (...) thay vì hard-code.
   */
  function sourcesForTransition(map, to) {
    return Object.keys(map).filter((from) => canTransition(map, from, to));
  }

  function bookingSourcesFor(to) {
    return sourcesForTransition(BOOKING_TRANSITIONS, to);
  }

  function paymentSourcesFor(to) {
    return sourcesForTransition(PAYMENT_TRANSITIONS, to);
  }

  function isValidPaymentMethod(method) {
    return Object.prototype.hasOwnProperty.call(PAYMENT_METHOD, method);
  }

  function requiresAdminConfirm(method) {
    return method === PAYMENT_METHOD.VIETQR || method === PAYMENT_METHOD.CASH;
  }

  function isHoldExpired(holdExpiresAt, now) {
    if (!holdExpiresAt) return false;
    const hold = new Date(holdExpiresAt).getTime();
    if (!Number.isFinite(hold)) return false;
    return hold <= (now ? new Date(now).getTime() : Date.now());
  }

  /**
   * Đổi ngày + giờ nghiệp vụ GMT+7 thành một thời điểm UTC tuyệt đối.
   * Không phụ thuộc múi giờ của máy chủ.
   */
  function toGmt7Instant(bookingDate, startTime) {
    const dateParts = String(bookingDate).slice(0, 10).split('-').map(Number);
    const timeParts = String(startTime || '00:00').split(':').map(Number);
    if (dateParts.length !== 3 || dateParts.some((n) => !Number.isFinite(n))) {
      return null;
    }
    const [year, month, day] = dateParts;
    const hours = timeParts[0] || 0;
    const minutes = timeParts[1] || 0;
    return new Date(
      Date.UTC(year, month - 1, day, hours, minutes, 0, 0) - GMT7_OFFSET_MINUTES * 60 * 1000
    );
  }

  // Một nguồn duy nhất cho lịch GMT+7 nằm ở shared/pricing.js.
  function getGmt7DayOfWeek(bookingDate) {
    return pricing.getGmt7DayOfWeek(bookingDate);
  }

  function hoursUntil(startAt, now) {
    if (!startAt) return null;
    const diff = new Date(startAt).getTime() - (now ? new Date(now).getTime() : Date.now());
    if (!Number.isFinite(diff)) return null;
    return diff / MS_PER_HOUR;
  }

  function normalizeAmount(value) {
    const amount = Number(value);
    if (!Number.isFinite(amount) || amount <= 0) return 0;
    return Math.round(amount);
  }

  function calculateRefund(params) {
    const paidAmount = normalizeAmount(params && params.paidAmount);
    const startAt = params && params.startAt;
    const now = params && params.now ? params.now : new Date();
    if (paidAmount <= 0) {
      return { eligible: false, refundAmount: 0, reason: 'NO_PAID_AMOUNT' };
    }
    const remainingHours = hoursUntil(startAt, now);
    if (remainingHours === null) {
      return { eligible: false, refundAmount: 0, reason: 'INVALID_START_AT' };
    }
    if (remainingHours >= REFUND_MIN_HOURS) {
      return { eligible: true, refundAmount: paidAmount, reason: 'BEFORE_REFUND_DEADLINE' };
    }
    return { eligible: false, refundAmount: 0, reason: 'AFTER_REFUND_DEADLINE' };
  }

  function isRefundEligible(params) {
    return calculateRefund(params).eligible;
  }

  return {
    BOOKING_STATUS,
    PAYMENT_STATUS,
    COLLECTED_PAYMENT_STATUSES,
    PAYMENT_METHOD,
    DEFAULT_HOLD_MINUTES,
    HOLD_MINUTES,
    REFUND_MIN_HOURS,
    BOOKING_TRANSITIONS,
    PAYMENT_TRANSITIONS,
    BOOKING_STATUS_LABELS,
    PAYMENT_STATUS_LABELS,
    PAYMENT_METHOD_LABELS,
    canTransitionBooking,
    canTransitionPayment,
    bookingSourcesFor,
    paymentSourcesFor,
    isValidPaymentMethod,
    requiresAdminConfirm,
    isHoldExpired,
    toGmt7Instant,
    getGmt7DayOfWeek,
    hoursUntil,
    calculateRefund,
    isRefundEligible,
  };
});
