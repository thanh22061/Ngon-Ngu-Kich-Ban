const defaultDb = require('../config/db');
const dbHelpers = require('../utils/dbHelpers');
const ApiError = require('../utils/apiError');

function getDb(deps) {
  return (deps && deps.prisma) || defaultDb;
}

function getHelpers(deps) {
  return (deps && deps.helpers) || dbHelpers;
}

async function findCoupon({ couponId, code }, deps) {
  const db = getDb(deps);
  const where = couponId ? { id: Number(couponId) } : { code: String(code || '').trim().toUpperCase() };
  if (!couponId && !where.code) {
    throw ApiError.badRequest('Vui lòng nhập mã giảm giá');
  }
  const coupon = await db.coupon.findFirst({ where });
  if (!coupon) {
    throw ApiError.notFound('Mã giảm giá không tồn tại hoặc đã ngừng kích hoạt');
  }
  return coupon;
}

/**
 * Tiêu thụ một lượt coupon bằng UPDATE có guard; trả false nếu hết lượt/không còn hiệu lực.
 * Chỉ gọi khi đơn thực sự được xác nhận thanh toán, nhờ vậy đơn PENDING/hủy không đốt lượt.
 */
async function consumeCoupon(couponId, now, deps) {
  const changed = getHelpers(deps).updateCouponUsage(couponId, 1, now || new Date(), deps);
  return changed > 0;
}

/**
 * Hoàn lại lượt coupon khi đơn đã tiêu thụ lượt đó bị hủy.
 */
async function releaseCoupon(couponId, deps) {
  if (!couponId) return false;
  const changed = getHelpers(deps).updateCouponUsage(couponId, -1, new Date(), deps);
  return changed > 0;
}

module.exports = {
  findCoupon,
  consumeCoupon,
  releaseCoupon,
};
