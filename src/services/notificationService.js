const { ROLES } = require('../config/roles');
const defaultDb = require('../config/db');
const policy = require('../../shared/paymentPolicy');

/**
 * Notification là best-effort: lỗi gửi thông báo không được làm hỏng giao dịch chính.
 * Toàn bộ template tập trung ở đây, controller/service khác không tự soạn chuỗi.
 */
const TEMPLATES = {
  BOOKING_CREATED: ({ booking }) => ({
    title: 'Đặt sân thành công',
    message: `Đơn ${booking.bookingCode} đã được giữ chỗ. Vui lòng thanh toán trong thời gian giữ chỗ để xác nhận lịch.`,
    type: 'BOOKING',
  }),
  BOOKING_CREATED_ADMIN: ({ booking }) => ({
    title: 'Có lịch đặt sân mới',
    message: `Đơn ${booking.bookingCode} vừa được tạo, đang chờ thanh toán.`,
    type: 'BOOKING',
  }),
  PAYMENT_PAID: ({ booking }) => ({
    title: 'Thanh toán thành công',
    message: `Đơn ${booking.bookingCode} đã được thanh toán. Lịch đặt đã được xác nhận.`,
    type: 'PAYMENT',
  }),
  PAYMENT_FAILED: ({ booking, reason }) => ({
    title: 'Thanh toán thất bại',
    message: `Thanh toán cho đơn ${booking.bookingCode} không thành công${reason ? `: ${reason}` : ''}.`,
    type: 'PAYMENT',
  }),
  BOOKING_EXPIRED: ({ booking }) => ({
    title: 'Hết hạn giữ chỗ',
    message: `Đơn ${booking.bookingCode} đã hết thời gian giữ chỗ và bị hủy tự động.`,
    type: 'BOOKING',
  }),
  BOOKING_CANCELLED: ({ booking, refundAmount, refundable, refundReason }) => ({
    title: 'Hủy đơn đặt sân',
    message: refundable
      ? `Đơn ${booking.bookingCode} đã hủy. Số tiền ${refundAmount.toLocaleString('vi-VN')}đ sẽ được hoàn trong thời gian sớm nhất.`
      : refundReason === 'NO_PAID_AMOUNT'
        ? `Đơn ${booking.bookingCode} đã được hủy.`
        : `Đơn ${booking.bookingCode} đã hủy và không đủ điều kiện hoàn tiền (hủy trong vòng ${policy.REFUND_MIN_HOURS} giờ trước giờ chơi).`,
    type: 'BOOKING',
  }),
  BOOKING_CANCELLED_ADMIN: ({ booking }) => ({
    title: 'Khách hủy lịch đặt sân',
    message: `Đơn ${booking.bookingCode} đã bị hủy.`,
    type: 'BOOKING',
  }),
  REFUND_CONFIRMED: ({ booking, refundAmount }) => ({
    title: 'Đã hoàn tiền',
    message: `Đơn ${booking.bookingCode} đã được hoàn ${refundAmount.toLocaleString('vi-VN')}đ.`,
    type: 'PAYMENT',
  }),
  VENUE_STATUS_UPDATED: ({ venueName, status }) => ({
    title: 'Cập nhật trạng thái kiểm duyệt cụm sân',
    message: `Cụm sân "${venueName}" của bạn đã được chuyển sang trạng thái: ${status}.`,
    type: 'SYSTEM',
  }),
  REVIEW_SUBMITTED: ({ rating, courtName }) => ({
    title: 'Cảm ơn bạn đã đánh giá',
    message: `Bạn đã gửi đánh giá ${rating} sao cho ${courtName}.`,
    type: 'SYSTEM',
  }),
  REFUND_NEEDED: ({ booking, refundAmount }) => ({
    title: 'Cần hoàn tiền cho khách',
    message: `Đơn ${booking.bookingCode} cần hoàn ${refundAmount.toLocaleString('vi-VN')}đ, vui lòng đối chiếu và xác nhận.`,
    type: 'PAYMENT',
  }),
  TRANSFER_NOTICE: ({ booking }) => ({
    title: 'Khách báo đã chuyển khoản',
    message: `Khách báo đã chuyển khoản cho đơn ${booking.bookingCode}. Vui lòng kiểm tra sao kê và xác nhận.`,
    type: 'PAYMENT',
  }),
};

function renderTemplate(type, params) {
  const factory = TEMPLATES[type];
  if (!factory) {
    throw new Error(`Không có template thông báo: ${type}`);
  }
  return factory(params || {});
}

async function notify(userId, type, params, deps) {
  if (!userId) return null;
  const db = (deps && deps.prisma) || defaultDb;
  let payload;
  try {
    payload = renderTemplate(type, params);
  } catch (error) {
    if (deps && deps.strict) throw error;
    console.warn('[notification]', error.message);
    return null;
  }

  try {
    return await db.notification.create({
      data: {
        userId,
        title: payload.title,
        message: payload.message,
        type: payload.type,
        isRead: false,
      },
    });
  } catch (error) {
    if (deps && deps.strict) throw error;
    console.warn('[notification] Không gửi được thông báo:', error.message);
    return null;
  }
}

/**
 * Gửi cho toàn bộ ADMIN (dùng khi cần chủ sân/admin xử lý).
 */
async function notifyAdmins(type, params, deps) {
  const db = (deps && deps.prisma) || defaultDb;
  try {
    const admins = await db.user.findMany({
      where: { role: { name: ROLES.ADMIN } },
      include: { role: true },
    });
    await Promise.all(admins.map((admin) => notify(admin.id, type, params, deps)));
    return admins.length;
  } catch (error) {
    if (deps && deps.strict) throw error;
    console.warn('[notification] Không gửi được thông báo ADMIN:', error.message);
    return 0;
  }
}

module.exports = { TEMPLATES, renderTemplate, notify, notifyAdmins };
