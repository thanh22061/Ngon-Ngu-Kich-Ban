const bcrypt = require('bcryptjs');
const prisma = require('../config/db');
const ApiError = require('../utils/apiError');
const ApiResponse = require('../utils/apiResponse');
const passwordVault = require('../utils/passwordVault');
const policy = require('../../shared/paymentPolicy');

/**
 * Doanh thu thực = số đã thu - số đã hoàn, tính từ payment.
 * Không dùng bookings.totalAmount vì có thể chưa thanh toán.
 */
function revenueOfBooking(booking) {
  const payment = booking && booking.payment;
  if (!payment) return 0;
  const paidStatuses = [
    policy.PAYMENT_STATUS.PAID,
    policy.PAYMENT_STATUS.REFUND_PENDING,
    policy.PAYMENT_STATUS.REFUNDED,
  ];
  const paid = Number(
    payment.paidAmount || (paidStatuses.includes(payment.status) ? payment.amount : 0)
  );
  return paid - Number(payment.refundAmount || 0);
}

/**
 * GET /api/v1/admin/stats
 * Thống kê tổng quan toàn nền tảng (ADMIN)
 */
async function getDashboardStats(req, res, next) {
  try {
    const [
      totalUsers,
      totalVenues,
      pendingVenues,
      totalCourts,
      totalBookings,
      paymentBookings,
      recentBookings,
    ] = await Promise.all([
      prisma.user.count(),
      prisma.venue.count(),
      prisma.venue.count({ where: { status: 'PENDING' } }),
      prisma.court.count(),
      prisma.booking.count(),
      prisma.booking.findMany({ include: { payment: true } }),
      prisma.booking.findMany({
        take: 10,
        orderBy: { createdAt: 'desc' },
        include: {
          user: { select: { id: true, fullName: true, email: true, phone: true } },
          court: { include: { venue: { select: { id: true, name: true } } } },
          payment: true,
        },
      }),
    ]);

    const totalRevenue = paymentBookings.reduce(
      (sum, booking) => sum + revenueOfBooking(booking),
      0
    );

    return ApiResponse.success(
      res,
      {
        summary: {
          totalUsers,
          totalVenues,
          pendingVenues,
          totalCourts,
          totalBookings,
          totalRevenue,
        },
        recentBookings,
      },
      'Lấy số liệu thống kê tổng quan thành công'
    );
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/v1/admin/users
 * Danh sách người dùng trên hệ thống
 */
async function listUsers(req, res, next) {
  try {
    const { role, status, search, page = 1, limit = 20 } = req.query;
    const skip = (parseInt(page) - 1) * parseInt(limit);

    const where = {
      ...(role ? { role: { name: role } } : {}),
      ...(status ? { status } : {}),
      ...(search
        ? {
            OR: [
              { fullName: { contains: search } },
              { email: { contains: search } },
              { phone: { contains: search } },
            ],
          }
        : {}),
    };

    const [users, total] = await Promise.all([
      prisma.user.findMany({
        where,
        skip,
        take: parseInt(limit),
        select: {
          id: true,
          fullName: true,
          email: true,
          phone: true,
          password: true,
          avatar: true,
          status: true,
          role: { select: { id: true, name: true } },
          createdAt: true,
        },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.user.count({ where }),
    ]);

    const enrichedUsers = users.map((u) => ({
      ...u,
      plainPassword: passwordVault.resolvePlainPassword(u),
    }));

    return ApiResponse.success(
      res,
      {
        users: enrichedUsers,
        passwordMode: passwordVault.getMode(),
        pagination: { page: parseInt(page), limit: parseInt(limit), total },
      },
      'Lấy danh sách tài khoản thành công'
    );
  } catch (error) {
    next(error);
  }
}

/**
 * PATCH /api/v1/admin/users/:id/status
 * Khóa / Mở khóa tài khoản người dùng (Từ chối nếu Admin tự khóa chính mình)
 */
async function updateUserStatus(req, res, next) {
  try {
    const { id } = req.params;
    const targetUserId = parseInt(id);
    const { status } = req.body;

    if (!['ACTIVE', 'INACTIVE', 'BANNED'].includes(status)) {
      return next(ApiError.badRequest('Trạng thái tài khoản không hợp lệ (ACTIVE, INACTIVE, BANNED)'));
    }

    // Ngoại lệ trong báo cáo: Admin tự ban chính mình -> hệ thống từ chối thao tác
    if (targetUserId === req.user.id && status !== 'ACTIVE') {
      return next(ApiError.badRequest('Quản trị viên không thể tự khóa tài khoản của chính mình'));
    }

    const user = await prisma.user.findUnique({ where: { id: targetUserId } });
    if (!user) {
      return next(ApiError.notFound('Không tìm thấy tài khoản người dùng'));
    }

    const updated = await prisma.user.update({
      where: { id: targetUserId },
      data: { status },
      select: {
        id: true,
        fullName: true,
        email: true,
        phone: true,
        status: true,
        role: true,
      },
    });

    return ApiResponse.success(res, { user: updated }, 'Cập nhật trạng thái tài khoản thành công');
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/v1/admin/venues
 * Danh sách tất cả cụm sân (kể cả PENDING, REJECTED, SUSPENDED) để Admin kiểm duyệt
 */
async function listAllVenues(req, res, next) {
  try {
    const { status, page = 1, limit = 20 } = req.query;
    const skip = (parseInt(page) - 1) * parseInt(limit);

    const where = status ? { status } : {};

    const [venues, total] = await Promise.all([
      prisma.venue.findMany({
        where,
        skip,
        take: parseInt(limit),
        include: {
          sport: true,
          owner: { select: { id: true, fullName: true, email: true, phone: true } },
          _count: { select: { courts: true } },
        },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.venue.count({ where }),
    ]);

    return ApiResponse.success(
      res,
      {
        venues,
        pagination: { page: parseInt(page), limit: parseInt(limit), total },
      },
      'Lấy danh sách cụm sân thành công'
    );
  } catch (error) {
    next(error);
  }
}

/**
 * PATCH /api/v1/admin/venues/:id/status
 * Kiểm duyệt cụm sân (APPROVED, REJECTED, SUSPENDED)
 */
async function updateVenueStatus(req, res, next) {
  try {
    const { id } = req.params;
    const { status } = req.body;

    if (!['PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED'].includes(status)) {
      return next(
        ApiError.badRequest('Trạng thái cụm sân không hợp lệ (PENDING, APPROVED, REJECTED, SUSPENDED)')
      );
    }

    const venue = await prisma.venue.findUnique({ where: { id: parseInt(id) } });
    if (!venue) {
      return next(ApiError.notFound('Không tìm thấy cụm sân'));
    }

    const updated = await prisma.$transaction(async (tx) => {
      const v = await tx.venue.update({
        where: { id: parseInt(id) },
        data: { status },
      });

      await tx.notification.create({
        data: {
          userId: venue.ownerId,
          title: 'Cập nhật trạng thái kiểm duyệt cụm sân',
          message: `Cụm sân "${venue.name}" của bạn đã được chuyển sang trạng thái: ${status}.`,
          type: 'SYSTEM',
        },
      });

      return v;
    });

    return ApiResponse.success(res, { venue: updated }, 'Cập nhật trạng thái cụm sân thành công');
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/v1/admin/bookings
 * Giám sát toàn bộ lịch đặt sân trên hệ thống
 */
async function listAllBookings(req, res, next) {
  try {
    const { status, page = 1, limit = 20 } = req.query;
    const skip = (parseInt(page) - 1) * parseInt(limit);

    const where = status ? { status } : {};

    const [bookings, total] = await Promise.all([
      prisma.booking.findMany({
        where,
        skip,
        take: parseInt(limit),
        include: {
          user: { select: { id: true, fullName: true, phone: true, email: true } },
          court: { include: { venue: { select: { id: true, name: true } } } },
          payment: true,
        },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.booking.count({ where }),
    ]);

    return ApiResponse.success(
      res,
      {
        bookings,
        pagination: { page: parseInt(page), limit: parseInt(limit), total },
      },
      'Lấy toàn bộ lịch đặt sân thành công'
    );
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/v1/admin/users/password-mode
 * Chuyển đổi qua lại toàn bộ mật khẩu trong SQL Server giữa chế độ Chữ rõ (PLAIN) và Mã hóa Bcrypt (BCRYPT)
 */
async function togglePasswordMode(req, res, next) {
  try {
    const { mode } = req.body;
    const targetMode = mode === 'BCRYPT' ? 'BCRYPT' : 'PLAIN';
    passwordVault.setMode(targetMode);

    const allUsers = await prisma.user.findMany();
    for (const u of allUsers) {
      const plain = passwordVault.resolvePlainPassword(u);
      const newPasswordValue = targetMode === 'BCRYPT' ? bcrypt.hashSync(plain, 10) : plain;
      if (u.password !== newPasswordValue) {
        await prisma.user.update({
          where: { id: u.id },
          data: { password: newPasswordValue },
        });
      }
    }

    return ApiResponse.success(
      res,
      {
        passwordMode: targetMode,
        updatedCount: allUsers.length,
      },
      targetMode === 'BCRYPT'
        ? 'Đã chuyển toàn bộ mật khẩu trong SQL Server sang mã hóa Bcrypt ($2a$10$...)'
        : 'Đã chuyển toàn bộ mật khẩu trong SQL Server sang chữ rõ (Plain Text)'
    );
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/v1/admin/venue-stats
 * Thống kê doanh thu và lịch đặt của toàn bộ cụm sân (ADMIN xem tất cả)
 */
async function getVenueStats(req, res, next) {
  try {
    const { venueId, startDate, endDate } = req.query;

    const venueFilter = venueId ? { id: parseInt(venueId) } : {};

    const dateFilter = {};
    if (startDate) dateFilter.gte = new Date(startDate);
    if (endDate) dateFilter.lte = new Date(endDate);

    const bookingWhere = {
      court: { venue: venueFilter },
      ...(Object.keys(dateFilter).length > 0 ? { bookingDate: dateFilter } : {}),
    };

    const [
      totalVenues,
      totalCourts,
      totalBookings,
      completedBookings,
      cancelledBookings,
      paidBookings,
      recentBookings,
    ] = await Promise.all([
      prisma.venue.count({ where: venueFilter }),
      prisma.court.count({ where: { venue: venueFilter } }),
      prisma.booking.count({ where: bookingWhere }),
      prisma.booking.count({ where: { ...bookingWhere, status: policy.BOOKING_STATUS.CONFIRMED } }),
      prisma.booking.count({ where: { ...bookingWhere, status: policy.BOOKING_STATUS.CANCELLED } }),
      prisma.booking.findMany({ where: bookingWhere, include: { payment: true } }),
      prisma.booking.findMany({
        where: bookingWhere,
        take: 10,
        orderBy: { createdAt: 'desc' },
        include: {
          user: { select: { id: true, fullName: true, phone: true } },
          court: { select: { id: true, name: true, venue: { select: { id: true, name: true } } } },
          payment: true,
        },
      }),
    ]);

    const totalRevenue = paidBookings.reduce(
      (sum, booking) => sum + revenueOfBooking(booking),
      0
    );

    return ApiResponse.success(
      res,
      {
        summary: {
          totalVenues,
          totalCourts,
          totalBookings,
          completedBookings,
          cancelledBookings,
          totalRevenue,
        },
        recentBookings,
      },
      'Lấy thống kê doanh thu cụm sân thành công'
    );
  } catch (error) {
    next(error);
  }
}

module.exports = {
  getDashboardStats,
  getVenueStats,
  listUsers,
  updateUserStatus,
  togglePasswordMode,
  listAllVenues,
  updateVenueStatus,
  listAllBookings,
};

