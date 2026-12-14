const defaultDb = require('../config/db');
const dbHelpers = require('../utils/dbHelpers');
const ApiError = require('../utils/apiError');
const pricing = require('../../shared/pricing');

/**
 * Dịch lỗi PricingError (shared) thành ApiError để controller trả đúng HTTP.
 */
function toApiError(error) {
  if (error && error.code) {
    return ApiError.badRequest(error.message);
  }
  return error;
}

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
 * Kiểm tra coupon trên subtotal do server tính. Không bao giờ nhận số tiền từ client.
 */
async function validateCoupon({ couponId, code, subtotal, now }, deps) {
  const db = getDb(deps);
  const coupon = await findCoupon({ couponId, code }, deps);
  try {
    pricing.isCouponUsable(coupon, subtotal, now || new Date());
  } catch (error) {
    if (error && error.code === 'COUPON_INACTIVE') {
      throw ApiError.notFound(error.message);
    }
    throw toApiError(error);
  }
  void db;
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

async function applyCoupon({ code, subtotal, now }, deps) {
  const coupon = await validateCoupon({ code, subtotal, now }, deps);
  try {
    const result = pricing.calculateCouponDiscount({ subtotal, coupon, now });
    return { coupon, ...result };
  } catch (error) {
    throw toApiError(error);
  }
}

module.exports = {
  findCoupon,
  validateCoupon,
  consumeCoupon,
  releaseCoupon,
  applyCoupon,
  toApiError,
};
