const defaultDb = require('../config/db');
const defaultHelpers = require('../utils/dbHelpers');
const policy = require('../../shared/paymentPolicy');
const pricing = require('../../shared/pricing');
const ApiError = require('../utils/apiError');
const { ROLES } = require('../config/roles');
const { generateBookingCode } = require('../utils/dateTime');
const couponService = require('./couponService');
const paymentService = require('./paymentService');
const notificationService = require('./notificationService');

const SLOT_TAKEN_MESSAGE =
  'Khung giờ bạn chọn vừa có người đặt trước. Vui lòng chọn khung giờ khác!';

function resolve(deps) {
  return {
    prisma: (deps && deps.prisma) || defaultDb,
    helpers: (deps && deps.helpers) || defaultHelpers,
    notify: (deps && deps.notify) || notificationService.notify,
    notifyAdmins: (deps && deps.notifyAdmins) || notificationService.notifyAdmins,
    now: deps && deps.now ? new Date(deps.now) : new Date(),
  };
}

function isAdmin(actor) {
  return Boolean(actor && actor.role === ROLES.ADMIN);
}

function assertAccess(booking, actor) {
  if (!booking) throw ApiError.notFound('Không tìm thấy đơn đặt sân');
  if (!isAdmin(actor) && booking.userId !== (actor && actor.id)) {
    throw ApiError.forbidden('Bạn không phải chủ đơn đặt sân này');
  }
}

function mapPricingError(error) {
  if (error && error.code) {
    return ApiError.badRequest(error.message);
  }
  return error;
}

function addDays(dateString, days) {
  const date = new Date(`${dateString}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + (Number(days) || 0));
  return date;
}

/**
 * Server tính toàn bộ tiền cho một khung giờ. Đây là nguồn duy nhất của giá.
 */
async function getQuote(input, deps) {
  const ctx = resolve(deps);
  const { courtId, bookingDate, startTime, endTime, couponId, couponCode } = input || {};

  if (!courtId || !bookingDate || !startTime || !endTime) {
    throw ApiError.badRequest('Vui lòng cung cấp đầy đủ thông tin sân, ngày và khung giờ đặt');
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(bookingDate))) {
    throw ApiError.badRequest('Ngày đặt sân không hợp lệ (định dạng YYYY-MM-DD)');
  }

  const court = await ctx.prisma.court.findUnique({
    where: { id: Number(courtId) },
    include: { priceRules: true, venue: true },
  });
  if (!court) throw ApiError.notFound('Không tìm thấy sân con');
  if (court.status !== 'ACTIVE' || !court.venue || court.venue.status !== 'APPROVED') {
    throw ApiError.badRequest('Sân hiện đang bảo trì hoặc ngừng nhận lịch');
  }

  const startAt = policy.toGmt7Instant(bookingDate, startTime);
  if (!startAt || startAt.getTime() <= ctx.now.getTime()) {
    throw ApiError.badRequest('Khung giờ đặt phải nằm trong tương lai');
  }

  let coupon = null;
  if (couponId || couponCode) {
    coupon = await couponService.findCoupon({ couponId, code: couponCode }, ctx);
  }

  let priced;
  try {
    priced = pricing.calculatePrice({
      court: {
        priceRules: court.priceRules,
        openTime: court.venue ? court.venue.openTime : null,
        closeTime: court.venue ? court.venue.closeTime : null,
      },
      date: bookingDate,
      startTime,
      endTime,
      coupon,
      now: ctx.now,
    });
  } catch (error) {
    if (error && error.code === 'COUPON_INACTIVE') {
      throw ApiError.notFound(error.message);
    }
    throw mapPricingError(error);
  }

  return {
    courtId: court.id,
    courtName: court.name,
    venueId: court.venueId,
    venueName: court.venue ? court.venue.name : null,
    bookingDate: String(bookingDate),
    startTime,
    endTime,
    startAt,
    items: priced.items,
    slots: priced.slots,
    durationMinutes: priced.durationMinutes,
    subtotal: priced.subtotal,
    // Tên chuẩn lấy từ shared/pricing.
    discount: priced.discount,
    total: priced.total,
    // Alias tương thích cho client/test cũ.
    discountAmount: priced.discount,
    totalAmount: priced.total,
    coupon: priced.coupon,
    holdMinutes: policy.HOLD_MINUTES,
  };
}

async function cleanupBooking(ctx, bookingId, paymentId) {
  try {
    if (paymentId) {
      await ctx.prisma.payment.delete({ where: { id: paymentId } });
    }
  } catch (error) {
    console.warn('[booking] không xóa được payment tạm:', error.message);
  }
  try {
    await ctx.prisma.bookingSlot.deleteMany({ where: { bookingId } });
  } catch (error) {
    console.warn('[booking] không xóa được slot tạm:', error.message);
  }
  try {
    await ctx.prisma.booking.delete({ where: { id: bookingId } });
  } catch (error) {
    console.warn('[booking] không xóa được booking tạm:', error.message);
  }
}

/**
 * Tạo booking PENDING + payment PENDING + slot 30 phút. Không đọc bất kỳ số tiền nào từ client.
 */
async function createBooking(input, deps) {
  const ctx = resolve(deps);
  const data = input || {};
  const paymentMethod = data.paymentMethod || policy.PAYMENT_METHOD.VNPAY;
  if (!policy.isValidPaymentMethod(paymentMethod)) {
    throw ApiError.badRequest(`Phương thức thanh toán không hợp lệ: ${paymentMethod}`);
  }

  // Kiểm tra lười: nhả slot của các đơn PENDING đã quá hạn trước khi tính giá/giữ chỗ.
  await expireStaleBookings(ctx);

  const quote = await getQuote(data, ctx);

  const slotRows = quote.slots.map((slot) => ({
    courtId: quote.courtId,
    // Khung giờ qua nửa đêm thuộc ngày kế tiếp, để UNIQUE chặn trùng đúng ngày.
    slotDate: addDays(quote.bookingDate, slot.startDayOffset),
    slotStart: slot.startTime,
    price: slot.price,
  }));

  // Kiểm tra overlap sớm để trả 409 thân thiện; UNIQUE ở DB vẫn là trọng tài cuối cùng.
  for (const slot of slotRows) {
    const taken = await ctx.prisma.bookingSlot.findFirst({
      where: {
        courtId: slot.courtId,
        slotDate: slot.slotDate,
        slotStart: slot.slotStart,
      },
    });
    if (taken) throw ApiError.conflict(SLOT_TAKEN_MESSAGE);
  }

  const holdExpiresAt = new Date(ctx.now.getTime() + policy.HOLD_MINUTES * 60 * 1000);
  let booking;
  try {
    booking = await ctx.prisma.booking.create({
      data: {
        bookingCode: generateBookingCode(),
        userId: data.userId,
        courtId: quote.courtId,
        bookingDate: new Date(`${quote.bookingDate}T00:00:00Z`),
        startTime: quote.startTime,
        endTime: quote.endTime,
        startAt: quote.startAt,
        totalAmount: quote.totalAmount,
        subtotalAmount: quote.subtotal,
        discountAmount: quote.discountAmount,
        depositAmount: 0,
        paidAmount: 0,
        refundAmount: 0,
        holdExpiresAt,
        status: policy.BOOKING_STATUS.PENDING,
        note: data.note || null,
        couponId: quote.coupon ? quote.coupon.id : null,
      },
    });
  } catch (error) {
    if (defaultHelpers.isDuplicateKeyError(error)) {
      throw ApiError.conflict(SLOT_TAKEN_MESSAGE);
    }
    throw error;
  }

  const rowsWithBooking = slotRows.map((slot) => ({ ...slot, bookingId: booking.id }));
  const slotResult = ctx.helpers.insertRows('booking_slots', rowsWithBooking, ctx);
  if (slotResult.conflict) {
    await cleanupBooking(ctx, booking.id);
    throw ApiError.conflict(SLOT_TAKEN_MESSAGE);
  }

  let payment;
  try {
    payment = await ctx.prisma.payment.create({
      data: {
        bookingId: booking.id,
        paymentCode: `SZ${booking.id}-1`,
        amount: quote.totalAmount,
        paymentMethod,
        status: policy.PAYMENT_STATUS.PENDING,
      },
    });
  } catch (error) {
    await cleanupBooking(ctx, booking.id);
    throw error;
  }

  // Coupon chỉ bị trừ lượt khi thanh toán thành công (paymentService.markPaid),
  // nên đơn chưa thanh toán/hủy/hết hạn không đốt lượt của mã.

  await ctx.notify(data.userId, 'BOOKING_CREATED', { booking });
  await ctx.notifyAdmins('BOOKING_CREATED_ADMIN', { booking });

  return { booking: { ...booking, payment }, payment, quote };
}

/**
 * Hủy booking và tính hoàn tiền trên số thực trả.
 */
async function cancelBooking(bookingId, actor, reason, deps) {
  const ctx = resolve(deps);
  const booking = await ctx.prisma.booking.findUnique({
    where: { id: Number(bookingId) },
    include: { payment: true },
  });
  assertAccess(booking, actor);

  const cancellableStatuses = policy.bookingSourcesFor(policy.BOOKING_STATUS.CANCELLED);
  if (!cancellableStatuses.includes(booking.status)) {
    throw ApiError.conflict(`Không thể hủy đơn đang ở trạng thái ${booking.status}`);
  }

  const startAt =
    booking.startAt || policy.toGmt7Instant(booking.bookingDate, booking.startTime);
  const payment = booking.payment;
  const wasPaid = Boolean(payment && payment.status === policy.PAYMENT_STATUS.PAID);
  const paidAmount = wasPaid ? Number(payment.paidAmount || payment.amount || 0) : 0;
  const refund = policy.calculateRefund({ paidAmount, startAt, now: ctx.now });

  const changed = ctx.helpers.updateWhereStatus(
    'bookings',
    booking.id,
    cancellableStatuses,
    {
      status: policy.BOOKING_STATUS.CANCELLED,
      cancelledAt: ctx.now,
      cancelledBy: actor ? actor.id : null,
      cancelReason: reason || null,
    }
  );
  if (!changed) {
    throw ApiError.conflict('Đơn vừa được cập nhật bởi người khác, vui lòng tải lại');
  }

  // Nhả slot 30 phút để người khác đặt được.
  try {
    await ctx.prisma.bookingSlot.deleteMany({ where: { bookingId: booking.id } });
  } catch (error) {
    console.warn('[booking] không nhả được slot:', error.message);
  }

  // Đơn chưa thanh toán: đóng giao dịch PENDING để không còn phiên treo.
  if (payment && payment.status === policy.PAYMENT_STATUS.PENDING) {
    ctx.helpers.updateWhereStatus(
      'payments',
      payment.id,
      policy.paymentSourcesFor(policy.PAYMENT_STATUS.FAILED),
      { status: policy.PAYMENT_STATUS.FAILED, failureReason: 'Đơn đã bị hủy' }
    );
  }

  if (refund.eligible && refund.refundAmount > 0) {
    await paymentService.requestRefund(booking.id, refund.refundAmount, ctx);
  }

  // Chỉ hoàn lượt coupon nếu đơn đã từng thanh toán (lượt đã bị trừ trong markPaid).
  if (booking.couponId && wasPaid) {
    await couponService.releaseCoupon(booking.couponId, ctx);
  }

  const updated = await ctx.prisma.booking.findUnique({ where: { id: booking.id } });
  await ctx.notify(booking.userId, 'BOOKING_CANCELLED', {
    booking,
    refundAmount: refund.refundAmount,
    refundable: refund.eligible,
  });
  await ctx.notifyAdmins('BOOKING_CANCELLED_ADMIN', { booking });

  return {
    booking: updated,
    refund: {
      eligible: refund.eligible,
      refundAmount: refund.refundAmount,
      reason: refund.reason,
    },
  };
}

/**
 * Quét booking PENDING quá hạn giữ chỗ. Guard từng bản ghi nên chạy lặp an toàn.
 */
async function expireStaleBookings(deps) {
  const ctx = resolve(deps);
  const pending = await ctx.prisma.booking.findMany({
    where: { status: policy.BOOKING_STATUS.PENDING },
    include: { payment: true },
  });

  const expireSources = policy.bookingSourcesFor(policy.BOOKING_STATUS.EXPIRED);
  const failSources = policy.paymentSourcesFor(policy.PAYMENT_STATUS.FAILED);
  let expired = 0;
  for (const booking of pending) {
    if (!policy.isHoldExpired(booking.holdExpiresAt, ctx.now)) continue;

    const changed = ctx.helpers.updateWhereStatus(
      'bookings',
      booking.id,
      expireSources,
      { status: policy.BOOKING_STATUS.EXPIRED }
    );
    if (!changed) continue;
    expired += 1;

    try {
      await ctx.prisma.bookingSlot.deleteMany({ where: { bookingId: booking.id } });
    } catch (error) {
      console.warn('[booking] không nhả được slot hết hạn:', error.message);
    }

    const payment = booking.payment;
    if (payment && payment.status === policy.PAYMENT_STATUS.PENDING) {
      ctx.helpers.updateWhereStatus(
        'payments',
        payment.id,
        failSources,
        { status: policy.PAYMENT_STATUS.FAILED, failureReason: 'Hết hạn giữ chỗ' }
      );
    } else if (payment && payment.status === policy.PAYMENT_STATUS.PAID) {
      // Trường hợp tiền đã vào nhưng booking chưa kịp chuyển CONFIRMED: hoàn lại theo chính sách.
      const paid = Number(payment.paidAmount || payment.amount || 0);
      await paymentService.requestRefund(booking.id, paid, ctx);
      if (booking.couponId) {
        // Lượt coupon đã bị trừ khi payment PAID, nên đơn hết hạn phải trả lại lượt.
        await couponService.releaseCoupon(booking.couponId, ctx);
      }
    }

    await ctx.notify(booking.userId, 'BOOKING_EXPIRED', { booking });
  }

  return expired;
}

module.exports = {
  getQuote,
  createBooking,
  cancelBooking,
  expireStaleBookings,
  assertAccess,
};
