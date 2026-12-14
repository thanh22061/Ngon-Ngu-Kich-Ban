const defaultDb = require('../config/db');
const defaultHelpers = require('../utils/dbHelpers');
const vnpay = require('../utils/vnpay');
const policy = require('../../shared/paymentPolicy');
const ApiError = require('../utils/apiError');
const { ROLES } = require('../config/roles');
const notificationService = require('./notificationService');
const couponService = require('./couponService');

function configFromEnv() {
  return {
    tmnCode: process.env.VNP_TMN_CODE || '',
    secret: process.env.VNP_HASH_SECRET || '',
    url: process.env.VNP_URL || 'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html',
    returnUrl: process.env.VNP_RETURN_URL || '',
  };
}

function resolve(deps) {
  const env = configFromEnv();
  return {
    prisma: (deps && deps.prisma) || defaultDb,
    helpers: (deps && deps.helpers) || defaultHelpers,
    vnpay: (deps && deps.vnpay) || vnpay,
    notify: (deps && deps.notify) || notificationService.notify,
    notifyAdmins: (deps && deps.notifyAdmins) || notificationService.notifyAdmins,
    now: deps && deps.now ? new Date(deps.now) : new Date(),
    tmnCode: (deps && deps.tmnCode) || env.tmnCode,
    secret: (deps && deps.secret) || env.secret,
    url: (deps && deps.url) || env.url,
    returnUrl: (deps && deps.returnUrl) || env.returnUrl,
  };
}

function isAdmin(actor) {
  return Boolean(actor && actor.role === ROLES.ADMIN);
}

function assertOwnerOrAdmin(booking, actor) {
  if (!booking) throw ApiError.notFound('Không tìm thấy đơn đặt sân');
  if (!isAdmin(actor) && booking.userId !== (actor && actor.id)) {
    throw ApiError.forbidden('Bạn không có quyền thanh toán đơn này');
  }
}

function paymentPage(bookingId, deps) {
  return deps.prisma.payment.findFirst({ where: { bookingId } });
}

/**
 * Ghi nhận đã thanh toán. Guard PENDING|FAILED -> PAID, sau đó guard booking.
 * Idempotent: gọi lại khi đã PAID chỉ trả trạng thái hiện tại, không nhân đôi thông báo.
 */
async function markPaid(paymentId, info, deps) {
  const ctx = resolve(deps);
  const data = {
    status: policy.PAYMENT_STATUS.PAID,
    paymentTime: ctx.now,
    paidAmount: info && info.paidAmount !== undefined ? Math.round(Number(info.paidAmount)) : undefined,
    paymentMethod: info && info.method,
    confirmedBy: info && info.confirmedBy,
    vnpTransactionNo: info && info.transactionNo,
    vnpResponseCode: info && info.responseCode,
    vnpBankCode: info && info.bankCode,
    rawResponse: info && info.rawResponse,
    transactionId: info && info.transactionNo,
  };

  const changed = ctx.helpers.updateWhereStatus(
    'payments',
    paymentId,
    policy.paymentSourcesFor(policy.PAYMENT_STATUS.PAID),
    data
  );

  const payment = await ctx.prisma.payment.findFirst({ where: { id: paymentId } });
  if (!payment) throw ApiError.notFound('Không tìm thấy giao dịch thanh toán');

  if (!changed) {
    if ([policy.PAYMENT_STATUS.PAID, policy.PAYMENT_STATUS.REFUND_PENDING, policy.PAYMENT_STATUS.REFUNDED].includes(payment.status)) {
      return { changed: false, status: payment.status, payment };
    }
    throw ApiError.conflict('Giao dịch đã ở trạng thái không thể xác nhận thanh toán');
  }

  const booking = await ctx.prisma.booking.findUnique({ where: { id: payment.bookingId } });
  let bookingStatus = booking ? booking.status : null;
  let refundPending = false;
  let bookingConfirmed = false;

  if (booking) {
    const confirmed = ctx.helpers.updateWhereStatus(
      'bookings',
      booking.id,
      policy.bookingSourcesFor(policy.BOOKING_STATUS.CONFIRMED),
      {
        status: policy.BOOKING_STATUS.CONFIRMED,
        confirmedAt: ctx.now,
        paidAmount: Number(payment.paidAmount || payment.amount || 0),
      }
    );

    if (!confirmed) {
      const latest = await ctx.prisma.booking.findUnique({ where: { id: booking.id } });
      bookingStatus = latest ? latest.status : booking.status;
      if (
        latest &&
        [policy.BOOKING_STATUS.CANCELLED, policy.BOOKING_STATUS.EXPIRED].includes(latest.status)
      ) {
        const refunded = ctx.helpers.updateWhereStatus(
          'payments',
          paymentId,
          policy.paymentSourcesFor(policy.PAYMENT_STATUS.REFUND_PENDING),
          {
            status: policy.PAYMENT_STATUS.REFUND_PENDING,
            refundAmount: Number(payment.paidAmount || payment.amount || 0),
          }
        );
        if (refunded) {
          refundPending = true;
          const refundAmount = Number(payment.paidAmount || payment.amount || 0);
          ctx.helpers.updateWhereStatus(
            'bookings',
            latest.id,
            [policy.BOOKING_STATUS.CANCELLED, policy.BOOKING_STATUS.EXPIRED],
            { refundAmount }
          );
          await ctx.notifyAdmins('REFUND_NEEDED', { booking: latest, refundAmount });
        }
        bookingStatus = latest.status;
      }
    } else {
      bookingConfirmed = true;
      bookingStatus = policy.BOOKING_STATUS.CONFIRMED;
    }
  }

  // Chỉ trừ lượt coupon khi đơn thực sự được xác nhận; đơn đã hủy/hết hạn không tiêu thụ lượt.
  if (bookingConfirmed && booking.couponId) {
    const consumed = await couponService.consumeCoupon(booking.couponId, ctx.now, ctx);
    if (!consumed) {
      console.warn(`[payment] không trừ được lượt coupon ${booking.couponId} cho đơn ${booking.id}`);
    }
  }

  if (!refundPending) {
    await ctx.notify(payment.userId || (booking && booking.userId), 'PAYMENT_PAID', { booking });
  }

  return { changed: true, status: policy.PAYMENT_STATUS.PAID, payment, refundPending, bookingStatus };
}

async function markFailed(paymentId, reason, deps) {
  const ctx = resolve(deps);
  const changed = ctx.helpers.updateWhereStatus(
    'payments',
    paymentId,
    policy.paymentSourcesFor(policy.PAYMENT_STATUS.FAILED),
    {
      status: policy.PAYMENT_STATUS.FAILED,
      failureReason: reason || 'Thanh toán thất bại',
    }
  );
  if (!changed) return { changed: false };
  const payment = await ctx.prisma.payment.findFirst({ where: { id: paymentId } });
  const booking = payment
    ? await ctx.prisma.booking.findUnique({ where: { id: payment.bookingId } })
    : null;
  await ctx.notify(booking && booking.userId, 'PAYMENT_FAILED', { booking, reason });
  return { changed: true };
}

/**
 * Tạo URL VNPay cho booking PENDING còn hạn giữ chỗ.
 */
async function createVnpayUrl(bookingId, actor, deps) {
  const ctx = resolve(deps);
  const booking = await ctx.prisma.booking.findUnique({
    where: { id: Number(bookingId) },
    include: { payment: true },
  });
  assertOwnerOrAdmin(booking, actor);

  if (!ctx.secret || !ctx.tmnCode) {
    throw ApiError.internal('Chưa cấu hình VNPay (VNP_TMN_CODE/VNP_HASH_SECRET)');
  }
  if (booking.status !== policy.BOOKING_STATUS.PENDING) {
    throw ApiError.conflict(`Đơn đang ở trạng thái ${booking.status}, không thể thanh toán`);
  }
  if (policy.isHoldExpired(booking.holdExpiresAt, ctx.now)) {
    throw ApiError.gone('Đơn đã hết thời gian giữ chỗ, vui lòng đặt lại');
  }

  const payment = booking.payment || (await paymentPage(booking.id, ctx));
  if (!payment) throw ApiError.notFound('Không tìm thấy giao dịch thanh toán của đơn');
  if (
    [policy.PAYMENT_STATUS.PAID, policy.PAYMENT_STATUS.REFUND_PENDING, policy.PAYMENT_STATUS.REFUNDED].includes(
      payment.status
    )
  ) {
    throw ApiError.conflict('Đơn đặt sân này đã được thanh toán');
  }

  const amount = Math.round(Number(booking.totalAmount));
  const paymentCode = payment.paymentCode || `SZ${booking.id}-1`;

  ctx.helpers.updateWhereStatus(
    'payments',
    payment.id,
    [policy.PAYMENT_STATUS.PENDING, policy.PAYMENT_STATUS.FAILED],
    {
      status: policy.PAYMENT_STATUS.PENDING,
      paymentMethod: policy.PAYMENT_METHOD.VNPAY,
      paymentCode,
      amount,
    }
  );

  const paymentUrl = ctx.vnpay.buildPaymentUrl({
    amount,
    txnRef: paymentCode,
    orderInfo: `Thanh toan don dat san ${booking.bookingCode}`,
    ipAddr: (deps && deps.ipAddr) || '127.0.0.1',
    createdAt: ctx.now,
    expiresAt: booking.holdExpiresAt || undefined,
    returnUrl: ctx.returnUrl || undefined,
    tmnCode: ctx.tmnCode,
    secret: ctx.secret,
    url: ctx.url,
  });

  return {
    bookingId: booking.id,
    bookingCode: booking.bookingCode,
    amount,
    paymentUrl,
    expiresAt: booking.holdExpiresAt || null,
  };
}

async function recordEvent(payment, query, source, deps) {
  const ctx = resolve(deps);
  const eventKey = `${query.vnp_TxnRef || payment.paymentCode}:${query.vnp_TransactionNo || query.vnp_ResponseCode || 'NA'}`;
  try {
    await ctx.prisma.paymentEvent.create({
      data: {
        paymentId: payment.id,
        bookingId: payment.bookingId,
        source: source || 'IPN',
        eventKey,
        responseCode: query.vnp_ResponseCode || null,
        amount: query.vnp_Amount ? Number(query.vnp_Amount) / 100 : null,
        raw: JSON.stringify(query),
        processedAt: ctx.now,
      },
    });
  } catch (error) {
    // Trùng event_key nghĩa là callback đã được ghi nhận; không chặn xử lý idempotent.
    if (!defaultHelpers.isDuplicateKeyError(error)) {
      console.warn('[vnpay] không ghi được payment_event:', error.message);
    }
  }
}

/**
 * Xử lý IPN/return dùng chung. Trả mã chuẩn VNPay: 97/01/04/02/00.
 */
async function handleVnpayCallback(query, source, deps) {
  const ctx = resolve(deps);
  if (!ctx.secret) {
    throw ApiError.internal('Chưa cấu hình VNP_HASH_SECRET');
  }
  if (!ctx.vnpay.verifySignature(query, ctx.secret)) {
    return { RspCode: '97', Message: 'Invalid signature', redirectStatus: 'failed' };
  }
  if (ctx.tmnCode && query.vnp_TmnCode && query.vnp_TmnCode !== ctx.tmnCode) {
    return { RspCode: '01', Message: 'Invalid TmnCode', redirectStatus: 'failed' };
  }

  const txnRef = query.vnp_TxnRef;
  if (!txnRef) {
    return { RspCode: '01', Message: 'Order not found', redirectStatus: 'failed' };
  }

  let payment = await ctx.prisma.payment.findFirst({ where: { paymentCode: txnRef } });
  if (!payment) {
    payment = await ctx.prisma.payment.findFirst({ where: { transactionId: txnRef } });
  }
  if (!payment) {
    return { RspCode: '01', Message: 'Order not found', redirectStatus: 'failed' };
  }

  const callbackAmount = Math.round(Number(query.vnp_Amount || 0) / 100);
  if (callbackAmount !== Math.round(Number(payment.amount))) {
    return { RspCode: '04', Message: 'Invalid amount', redirectStatus: 'failed', paymentId: payment.id };
  }

  const booking = await ctx.prisma.booking.findUnique({ where: { id: payment.bookingId } });
  await recordEvent(payment, query, source, ctx);

  const success = query.vnp_ResponseCode === '00' && query.vnp_TransactionStatus === '00';
  if (!success) {
    await markFailed(payment.id, `VNPay response ${query.vnp_ResponseCode || 'N/A'}`, ctx);
    return {
      RspCode: '00',
      Message: 'Confirm Success',
      redirectStatus: 'failed',
      bookingCode: booking && booking.bookingCode,
      responseCode: query.vnp_ResponseCode,
    };
  }

  const result = await markPaid(
    payment.id,
    {
      paidAmount: callbackAmount,
      method: policy.PAYMENT_METHOD.VNPAY,
      transactionNo: query.vnp_TransactionNo,
      responseCode: query.vnp_ResponseCode,
      bankCode: query.vnp_BankCode,
      rawResponse: JSON.stringify(query),
    },
    ctx
  );

  return {
    RspCode: result.changed ? '00' : '02',
    Message: result.changed ? 'Confirm Success' : 'Order already confirmed',
    redirectStatus: 'success',
    bookingCode: booking && booking.bookingCode,
    paymentId: payment.id,
  };
}

async function confirmPaymentByAdmin(bookingId, body, adminId, deps) {
  const ctx = resolve(deps);
  const booking = await ctx.prisma.booking.findUnique({
    where: { id: Number(bookingId) },
    include: { payment: true },
  });
  if (!booking) throw ApiError.notFound('Không tìm thấy đơn đặt sân');
  if (booking.status !== policy.BOOKING_STATUS.PENDING) {
    throw ApiError.conflict(`Đơn đang ở trạng thái ${booking.status}, không thể xác nhận thanh toán`);
  }
  const payment = booking.payment || (await paymentPage(booking.id, ctx));
  if (!payment) throw ApiError.notFound('Không tìm thấy giao dịch thanh toán của đơn');

  const requested = (body && body.method) || payment.paymentMethod || policy.PAYMENT_METHOD.CASH;
  if (!policy.isValidPaymentMethod(requested)) {
    throw ApiError.badRequest(`Phương thức thanh toán không hợp lệ: ${requested}`);
  }
  // ADMIN chỉ xác nhận được kênh thu tay; VNPay phải đi qua IPN/return có chữ ký.
  if (!policy.requiresAdminConfirm(requested)) {
    throw ApiError.badRequest('ADMIN chỉ xác nhận được thanh toán VietQR hoặc tiền mặt');
  }
  const method = requested;

  const paidAmount = Math.round(Number(booking.totalAmount));
  return markPaid(
    payment.id,
    {
      paidAmount,
      method,
      confirmedBy: adminId,
      responseCode: 'ADMIN_CONFIRM',
      rawResponse: JSON.stringify(body || {}),
    },
    ctx
  );
}

async function requestRefund(bookingId, refundAmount, deps) {
  const ctx = resolve(deps);
  const payment = await paymentPage(Number(bookingId), ctx);
  if (!payment || payment.status !== policy.PAYMENT_STATUS.PAID) {
    return { changed: false, refundAmount: 0 };
  }
  const amount = Math.max(0, Math.round(Number(refundAmount) || 0));
  if (amount <= 0) return { changed: false, refundAmount: 0 };

  const changed = ctx.helpers.updateWhereStatus(
    'payments',
    payment.id,
    [policy.PAYMENT_STATUS.PAID],
    { status: policy.PAYMENT_STATUS.REFUND_PENDING, refundAmount: amount }
  );
  if (!changed) return { changed: false, refundAmount: 0 };

  const booking = await ctx.prisma.booking.findUnique({ where: { id: Number(bookingId) } });
  ctx.helpers.updateWhereStatus(
    'bookings',
    Number(bookingId),
    [policy.BOOKING_STATUS.CANCELLED, policy.BOOKING_STATUS.EXPIRED],
    { refundAmount: amount }
  );
  await ctx.notifyAdmins('REFUND_NEEDED', { booking, refundAmount: amount });
  return { changed: true, refundAmount: amount };
}

async function confirmRefund(paymentId, adminId, deps) {
  const ctx = resolve(deps);
  const payment = await ctx.prisma.payment.findFirst({ where: { id: Number(paymentId) } });
  if (!payment) throw ApiError.notFound('Không tìm thấy giao dịch thanh toán');

  if (payment.status === policy.PAYMENT_STATUS.REFUNDED) {
    return { changed: false, status: payment.status, payment };
  }

  const changed = ctx.helpers.updateWhereStatus(
    'payments',
    payment.id,
    [policy.PAYMENT_STATUS.REFUND_PENDING],
    { status: policy.PAYMENT_STATUS.REFUNDED, refundedAt: ctx.now, confirmedBy: adminId }
  );
  if (!changed) {
    throw ApiError.conflict('Giao dịch chưa ở trạng thái chờ hoàn tiền');
  }

  const updated = await ctx.prisma.payment.findFirst({ where: { id: payment.id } });
  const booking = await ctx.prisma.booking.findUnique({ where: { id: payment.bookingId } });
  ctx.helpers.updateWhereStatus(
    'bookings',
    payment.bookingId,
    [
      policy.BOOKING_STATUS.PENDING,
      policy.BOOKING_STATUS.CONFIRMED,
      policy.BOOKING_STATUS.CANCELLED,
      policy.BOOKING_STATUS.EXPIRED,
    ],
    { refundAmount: Number(updated.refundAmount || 0) }
  );
  await ctx.notify(booking && booking.userId, 'REFUND_CONFIRMED', {
    booking,
    refundAmount: Number(updated.refundAmount || 0),
  });
  return { changed: true, status: policy.PAYMENT_STATUS.REFUNDED, payment: updated };
}

async function recordTransferNotice(bookingId, actor, deps) {
  const ctx = resolve(deps);
  const booking = await ctx.prisma.booking.findUnique({ where: { id: Number(bookingId) } });
  assertOwnerOrAdmin(booking, actor);
  await ctx.notifyAdmins('TRANSFER_NOTICE', { booking });
  return { bookingId: booking.id, bookingCode: booking.bookingCode };
}

module.exports = {
  markPaid,
  markFailed,
  createVnpayUrl,
  handleVnpayCallback,
  confirmPaymentByAdmin,
  requestRefund,
  confirmRefund,
  recordTransferNotice,
  resolve,
};
