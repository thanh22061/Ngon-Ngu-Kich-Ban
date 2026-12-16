const prisma = require('../config/db');
const ApiError = require('../utils/apiError');
const ApiResponse = require('../utils/apiResponse');
const bookingService = require('../services/bookingService');
const pricing = require('../../shared/pricing');

/**
 * GET /api/v1/coupons
 * Danh sách mã giảm giá đang hoạt động
 */
async function list(req, res, next) {
  try {
    const coupons = await prisma.coupon.findMany({
      where: { isActive: true },
      orderBy: { createdAt: 'desc' },
    });

    return ApiResponse.success(res, { coupons }, 'Lấy danh sách mã giảm giá thành công');
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/v1/coupons/apply
 * Tính giảm giá trên giá server tự tính từ khung giờ; KHÔNG nhận orderAmount từ client.
 */
async function applyCoupon(req, res, next) {
  try {
    const { code, courtId, bookingDate, startTime, endTime } = req.body || {};

    if (!code) {
      return next(ApiError.badRequest('Vui lòng nhập mã giảm giá'));
    }
    if (!courtId || !bookingDate || !startTime || !endTime) {
      return next(
        ApiError.badRequest(
          'Vui lòng gửi kèm sân, ngày và khung giờ để server tính giá trị đơn trước khi áp mã'
        )
      );
    }

    const quote = await bookingService.getQuote({
      courtId,
      bookingDate,
      startTime,
      endTime,
      couponCode: code,
    });

    return ApiResponse.success(
      res,
      {
        coupon: quote.coupon,
        subtotal: quote.subtotal,
        discountAmount: quote.discountAmount,
        finalAmount: quote.totalAmount,
      },
      'Áp dụng mã giảm giá thành công'
    );
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/v1/coupons
 * Tạo mã giảm giá mới (ADMIN)
 */
async function create(req, res, next) {
  try {
    const {
      code,
      discountType,
      discountPercent,
      discountAmount,
      maxDiscount,
      minOrderAmount,
      validFrom,
      validUntil,
      usageLimit,
    } = req.body;

    if (!code || !validUntil) {
      return next(ApiError.badRequest('Vui lòng nhập mã code và ngày hết hạn'));
    }

    const type =
      String(discountType || '').trim().toUpperCase() === pricing.COUPON_DISCOUNT_TYPES.FIXED
        ? pricing.COUPON_DISCOUNT_TYPES.FIXED
        : pricing.COUPON_DISCOUNT_TYPES.PERCENT;
    const percent = Number(discountPercent);
    const fixed = Number(discountAmount);
    if (type === pricing.COUPON_DISCOUNT_TYPES.PERCENT && (!Number.isFinite(percent) || percent <= 0 || percent > 100)) {
      return next(ApiError.badRequest('Phần trăm giảm giá phải trong khoảng 1 - 100'));
    }
    if (type === pricing.COUPON_DISCOUNT_TYPES.FIXED && (!Number.isFinite(fixed) || fixed <= 0)) {
      return next(ApiError.badRequest('Số tiền giảm giá phải lớn hơn 0'));
    }

    const normalizedCode = code.trim().toUpperCase();
    const existing = await prisma.coupon.findUnique({ where: { code: normalizedCode } });
    if (existing) {
      return next(ApiError.conflict('Mã giảm giá này đã tồn tại'));
    }

    const parsedValidUntil = pricing.parseBusinessMoment(validUntil, true);
    if (!parsedValidUntil) {
      return next(ApiError.badRequest('Ngày hết hạn (validUntil) không hợp lệ'));
    }
    const parsedValidFrom = validFrom ? pricing.parseBusinessMoment(validFrom, false) : new Date();
    if (!parsedValidFrom) {
      return next(ApiError.badRequest('Ngày bắt đầu (validFrom) không hợp lệ'));
    }

    const coupon = await prisma.coupon.create({
      data: {
        code: normalizedCode,
        discountType: type,
        discountPercent: type === pricing.COUPON_DISCOUNT_TYPES.FIXED ? 0 : Math.round(percent),
        discountAmount: type === pricing.COUPON_DISCOUNT_TYPES.FIXED ? Math.round(fixed) : null,
        maxDiscount: maxDiscount ? Number(maxDiscount) : null,
        minOrderAmount: minOrderAmount ? Number(minOrderAmount) : null,
        validFrom: parsedValidFrom,
        validUntil: parsedValidUntil,
        usageLimit: usageLimit ? parseInt(usageLimit) : 100,
        isActive: true,
      },
    });

    return ApiResponse.created(res, { coupon }, 'Tạo mã giảm giá thành công');
  } catch (error) {
    next(error);
  }
}

/**
 * DELETE /api/v1/coupons/:id
 * Xóa hoặc vô hiệu hóa mã giảm giá (ADMIN)
 */
async function remove(req, res, next) {
  try {
    const { id } = req.params;
    await prisma.coupon.update({
      where: { id: parseInt(id) },
      data: { isActive: false },
    });

    return ApiResponse.success(res, null, 'Đã vô hiệu hóa mã giảm giá');
  } catch (error) {
    next(error);
  }
}

module.exports = { list, applyCoupon, create, remove };

