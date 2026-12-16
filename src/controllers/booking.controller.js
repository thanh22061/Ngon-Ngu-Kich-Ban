const prisma = require('../config/db');
const ApiError = require('../utils/apiError');
const ApiResponse = require('../utils/apiResponse');
const bookingService = require('../services/bookingService');

/**
 * POST /api/v1/bookings/quote
 * Server tính giá/giảm giá/tổng tiền cho màn checkout. Không nhận số tiền từ client.
 */
async function quote(req, res, next) {
  try {
    const result = await bookingService.getQuote(req.body || {});
    return ApiResponse.success(res, { quote: result }, 'Tính giá đặt sân thành công');
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/v1/bookings
 * Tạo đơn đặt sân (PENDING, giữ chỗ có thời hạn).
 */
async function create(req, res, next) {
  try {
    const result = await bookingService.createBooking({
      ...(req.body || {}),
      userId: req.user.id,
    });
    return ApiResponse.created(
      res,
      {
        booking: result.booking,
        payment: result.payment,
        quote: result.quote,
      },
      'Tạo đơn đặt sân thành công, vui lòng thanh toán trong thời gian giữ chỗ'
    );
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/v1/bookings/me
 */
async function mine(req, res, next) {
  try {
    const { status } = req.query;
    const { page, limit, skip } = ApiResponse.parsePagination(req.query, 10);

    const where = {
      userId: req.user.id,
      ...(status ? { status } : {}),
    };

    const [bookings, total] = await Promise.all([
      prisma.booking.findMany({
        where,
        skip,
        take: limit,
        include: {
          court: { include: { venue: true } },
          payment: true,
          review: true,
        },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.booking.count({ where }),
    ]);

    return ApiResponse.success(
      res,
      {
        bookings,
        pagination: { page, limit, total },
      },
      'Lấy danh sách đơn đặt sân thành công'
    );
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/v1/bookings/owner
 */
async function listVenueBookings(req, res, next) {
  try {
    const { venueId, status, date } = req.query;
    const { page, limit, skip } = ApiResponse.parsePagination(req.query, 20);

    let parsedBookingDate;
    if (date) {
      parsedBookingDate = new Date(date);
      if (Number.isNaN(parsedBookingDate.getTime())) {
        return next(ApiError.badRequest('Định dạng ngày không hợp lệ (YYYY-MM-DD)'));
      }
    }

    const where = {
      court: {
        venue: {
          ...(venueId ? { id: parseInt(venueId) } : {}),
        },
      },
      ...(status ? { status } : {}),
      ...(parsedBookingDate ? { bookingDate: parsedBookingDate } : {}),
    };

    const [bookings, total] = await Promise.all([
      prisma.booking.findMany({
        where,
        skip,
        take: limit,
        include: {
          user: { select: { id: true, fullName: true, phone: true, email: true } },
          court: { include: { venue: { select: { id: true, name: true, slug: true } } } },
          payment: true,
          review: true,
        },
        orderBy: [{ bookingDate: 'desc' }, { startTime: 'asc' }],
      }),
      prisma.booking.count({ where }),
    ]);

    return ApiResponse.success(
      res,
      {
        bookings,
        pagination: { page, limit, total },
      },
      'Lấy danh sách lịch đặt của cơ sở thành công'
    );
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/v1/bookings/:id
 */
async function detail(req, res, next) {
  try {
    const { id } = req.params;

    const booking = await prisma.booking.findUnique({
      where: { id: parseInt(id) },
      include: {
        court: { include: { venue: true } },
        payment: true,
        review: true,
        coupon: true,
        slots: true,
        user: { select: { id: true, fullName: true, phone: true, email: true } },
      },
    });

    if (!booking) {
      return next(ApiError.notFound('Không tìm thấy đơn đặt sân'));
    }

    return ApiResponse.success(res, { booking }, 'Lấy chi tiết đơn đặt sân thành công');
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/v1/bookings/:id/cancel
 */
async function cancel(req, res, next) {
  try {
    const result = await bookingService.cancelBooking(
      req.params.id,
      req.user,
      (req.body && req.body.reason) || null
    );
    const message = result.refund.eligible
      ? `Hủy đơn thành công. Số tiền hoàn dự kiến: ${result.refund.refundAmount.toLocaleString('vi-VN')}đ`
      : 'Hủy đơn thành công. Đơn không đủ điều kiện hoàn tiền.';
    return ApiResponse.success(res, result, message);
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/v1/admin/bookings/expire
 */
async function expireStale(req, res, next) {
  try {
    const expired = await bookingService.expireStaleBookings();
    return ApiResponse.success(res, { expired }, `Đã xử lý ${expired} đơn hết hạn giữ chỗ`);
  } catch (error) {
    next(error);
  }
}

module.exports = {
  quote,
  create,
  mine,
  listVenueBookings,
  detail,
  cancel,
  expireStale,
};
