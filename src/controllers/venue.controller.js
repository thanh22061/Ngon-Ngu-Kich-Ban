const prisma = require('../config/db');
const ApiError = require('../utils/apiError');
const ApiResponse = require('../utils/apiResponse');
const pricing = require('../../shared/pricing');
const policy = require('../../shared/paymentPolicy');
const bookingService = require('../services/bookingService');
const { stripVietnameseAccents } = require('../utils/text');

/**
 * Helper tạo slug từ tên tiếng Việt
 */
function slugify(str) {
  return stripVietnameseAccents(str)
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-');
}

/**
 * GET /api/v1/venues
 * Danh sách sân đã duyệt (public) hỗ trợ tìm kiếm & lọc
 */
async function list(req, res, next) {
  try {
    const { search, sport, sportId, district, city } = req.query;
    const { page, limit, skip } = ApiResponse.parsePagination(req.query, 200);

    const where = {
      status: 'APPROVED',
      ...(sport ? { sport: { slug: sport } } : {}),
      ...(sportId ? { sportId: parseInt(sportId) } : {}),
      ...(district ? { district: { contains: district } } : {}),
      ...(city ? { city: { contains: city } } : {}),
      ...(search
        ? {
            OR: [
              { name: { contains: search } },
              { address: { contains: search } },
              { district: { contains: search } },
            ],
          }
        : {}),
    };

    const [venues, total] = await Promise.all([
      prisma.venue.findMany({
        where,
        skip,
        take: limit,
        include: {
          sport: true,
          courts: {
            where: { status: 'ACTIVE' },
            include: {
              priceRules: { orderBy: { price: 'asc' } },
              images: true,
            },
          },
          venueFacilities: { include: { facility: true } },
        },
        orderBy: { ratingAvg: 'desc' },
      }),
      prisma.venue.count({ where }),
    ]);

    return ApiResponse.success(
      res,
      {
        venues,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit),
        },
      },
      'Lấy danh sách sân thành công'
    );
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/v1/venues/owner/me
 * ADMIN lấy toàn bộ cụm sân để quản lý (không lọc theo chủ sở hữu)
 */
async function listManagedVenues(req, res, next) {
  try {
    const venues = await prisma.venue.findMany({
      where: {},
      include: {
        sport: true,
        courts: {
          include: {
            priceRules: true,
            images: true,
            _count: { select: { bookings: true } },
          },
        },
        venueFacilities: { include: { facility: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    return ApiResponse.success(res, { venues }, 'Lấy danh sách cụm sân của bạn thành công');
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/v1/venues/:slug
 * Chi tiết một cụm sân theo slug hoặc id (public)
 */
async function detail(req, res, next) {
  try {
    const { slug } = req.params;
    const isNumericId = /^\d+$/.test(slug);

    const venue = await prisma.venue.findFirst({
      where: isNumericId ? { id: parseInt(slug) } : { slug },
      include: {
        sport: true,
        courts: {
          include: {
            priceRules: { orderBy: { startTime: 'asc' } },
            images: true,
            reviews: {
              include: {
                user: { select: { id: true, fullName: true, avatar: true } },
              },
              orderBy: { createdAt: 'desc' },
              take: 10,
            },
          },
        },
        venueFacilities: { include: { facility: true } },
        owner: {
          select: { id: true, fullName: true, phone: true, email: true },
        },
      },
    });

    if (!venue) {
      return next(ApiError.notFound('Không tìm thấy cụm sân'));
    }

    return ApiResponse.success(res, { venue }, 'Lấy chi tiết cụm sân thành công');
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/v1/venues/:id/availability?date=YYYY-MM-DD
 * Lấy ma trận khung giờ trống/đã đặt của tất cả sân con thuộc cụm sân trong ngày
 */
async function getAvailability(req, res, next) {
  try {
    const { id } = req.params;
    const { date } = req.query;

    const targetDateStr = date || pricing.todayGmt7Iso();
    const targetDate = new Date(`${targetDateStr}T00:00:00Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(targetDateStr)) || Number.isNaN(targetDate.getTime())) {
      return next(ApiError.badRequest('Định dạng ngày không hợp lệ (YYYY-MM-DD)'));
    }
    const now = new Date();

    // Kiểm tra lười: đơn PENDING quá hạn phải được nhả slot trước khi tính lịch trống.
    try {
      await bookingService.expireStaleBookings();
    } catch (error) {
      console.warn('[availability] không quét được đơn hết hạn:', error.message);
    }

    const venue = await prisma.venue.findUnique({
      where: { id: parseInt(id) },
      include: {
        courts: {
          where: { status: 'ACTIVE' },
          include: {
            priceRules: true,
            bookings: {
              where: {
                bookingDate: targetDate,
                status: {
                  in: [policy.BOOKING_STATUS.PENDING, policy.BOOKING_STATUS.CONFIRMED],
                },
              },
              select: {
                id: true,
                courtId: true,
                bookingDate: true,
                startTime: true,
                endTime: true,
                status: true,
                holdExpiresAt: true,
              },
            },
          },
        },
      },
    });

    if (!venue) {
      return next(ApiError.notFound('Không tìm thấy cụm sân'));
    }

    const openTime = venue.openTime || '06:00';
    const closeTime = venue.closeTime || '23:00';
    const dayOfWeek = policy.getGmt7DayOfWeek(targetDateStr);

    // Booking đêm hôm trước còn chiếm giờ sáng hôm nay.
    const previousDate = new Date(targetDate.getTime() - 24 * 60 * 60 * 1000);
    const carryoverBookings = await prisma.booking.findMany({
      where: {
        bookingDate: previousDate,
        status: {
          in: [policy.BOOKING_STATUS.PENDING, policy.BOOKING_STATUS.CONFIRMED],
        },
      },
      select: {
        id: true,
        courtId: true,
        bookingDate: true,
        startTime: true,
        endTime: true,
        status: true,
        holdExpiresAt: true,
      },
    });

    // Slot hiển thị 30 phút, cùng nguồn công thức với lúc chốt giá.
    let displaySlots = [];
    try {
      displaySlots = pricing.buildSlots(openTime, closeTime, pricing.SLOT_MINUTES);
    } catch (error) {
      return next(ApiError.badRequest(error.message));
    }

    const isActiveBooking = (booking) =>
      booking.status === policy.BOOKING_STATUS.CONFIRMED ||
      (booking.status === policy.BOOKING_STATUS.PENDING &&
        !policy.isHoldExpired(booking.holdExpiresAt, now));

    const courtsAvailability = venue.courts.map((court) => {
      const activeBookings = [
        ...(court.bookings || []),
        ...carryoverBookings.filter((booking) => Number(booking.courtId) === Number(court.id)),
      ].filter(isActiveBooking);

      const slots = displaySlots.map((slot) => {
        const bookedItem = activeBookings.find((booking) =>
          pricing
            .getOccupiedRangesOnDate(
              booking.bookingDate,
              booking.startTime,
              booking.endTime,
              targetDateStr
            )
            .some((range) => pricing.rangesOverlap(slot, range))
        );
        const rulePrice = pricing.getSlotPrice(court.priceRules, slot.startTime, dayOfWeek);

        return {
          startTime: slot.startTime,
          endTime: slot.endTime,
          price: rulePrice ? rulePrice.price : null,
          hourlyPrice: rulePrice ? rulePrice.hourlyPrice : null,
          isPeak: rulePrice ? rulePrice.isPeak : false,
          isBooked: Boolean(bookedItem),
          bookingStatus: bookedItem ? bookedItem.status : null,
        };
      });

      return {
        courtId: court.id,
        courtName: court.name,
        courtType: court.courtType,
        isCovered: court.isCovered,
        slots,
      };
    });

    return ApiResponse.success(
      res,
      {
        venueId: venue.id,
        venueName: venue.name,
        date: targetDateStr,
        openTime,
        closeTime,
        holdMinutes: policy.HOLD_MINUTES,
        slotMinutes: pricing.SLOT_MINUTES,
        courts: courtsAvailability,
      },
      'Lấy lịch trống của cụm sân thành công'
    );
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/v1/venues
 * Tạo cụm sân mới (ADMIN tạo thì duyệt luôn)
 */
async function create(req, res, next) {
  try {
    const {
      sportId,
      name,
      slug,
      address,
      district,
      city,
      description,
      phone,
      openTime,
      closeTime,
      latitude,
      longitude,
      facilityIds,
    } = req.body;

    if (!sportId || !name || !address || !district || !phone) {
      return next(ApiError.badRequest('Vui lòng nhập đầy đủ thông tin bắt buộc của cụm sân'));
    }

    const finalSlug = slug ? slugify(slug) : `${slugify(name)}-${Date.now().toString().slice(-4)}`;
    const existingSlug = await prisma.venue.findUnique({ where: { slug: finalSlug } });
    if (existingSlug) {
      return next(ApiError.conflict('Slug cụm sân đã tồn tại'));
    }

    const venue = await prisma.venue.create({
      data: {
        ownerId: req.user.id,
        sportId: parseInt(sportId),
        name: name.trim(),
        slug: finalSlug,
        address: address.trim(),
        district: district.trim(),
        city: city || 'Hà Nội',
        description,
        phone: phone.trim(),
        openTime: openTime || '06:00',
        closeTime: closeTime || '23:00',
        latitude: latitude !== undefined && latitude !== '' ? parseFloat(latitude) : 21.0285,
        longitude: longitude !== undefined && longitude !== '' ? parseFloat(longitude) : 105.8048,
        status: 'APPROVED',
        ...(Array.isArray(facilityIds) && facilityIds.length > 0
          ? {
              venueFacilities: {
                create: facilityIds.map((fid) => ({ facilityId: parseInt(fid) })),
              },
            }
          : {}),
      },
      include: {
        sport: true,
        venueFacilities: { include: { facility: true } },
      },
    });

    return ApiResponse.created(res, { venue }, 'Tạo cụm sân thành công');
  } catch (error) {
    next(error);
  }
}

/**
 * PUT /api/v1/venues/:id
 * Cập nhật thông tin cụm sân (ADMIN)
 */
async function update(req, res, next) {
  try {
    const { id } = req.params;
    const venueId = parseInt(id);
    const {
      sportId,
      name,
      address,
      district,
      city,
      description,
      phone,
      openTime,
      closeTime,
      latitude,
      longitude,
      facilityIds,
    } = req.body;

    const venue = await prisma.venue.findUnique({ where: { id: venueId } });
    if (!venue) {
      return next(ApiError.notFound('Không tìm thấy cụm sân'));
    }

    const updated = await prisma.$transaction(async (tx) => {
      if (Array.isArray(facilityIds)) {
        await tx.venueFacility.deleteMany({ where: { venueId } });
        if (facilityIds.length > 0) {
          await tx.venueFacility.createMany({
            data: facilityIds.map((fid) => ({
              venueId,
              facilityId: parseInt(fid),
            })),
          });
        }
      }

      return tx.venue.update({
        where: { id: venueId },
        data: {
          ...(sportId !== undefined && { sportId: parseInt(sportId) }),
          ...(name !== undefined && { name: name.trim() }),
          ...(address !== undefined && { address: address.trim() }),
          ...(district !== undefined && { district: district.trim() }),
          ...(city !== undefined && { city }),
          ...(description !== undefined && { description }),
          ...(phone !== undefined && { phone: phone.trim() }),
          ...(openTime !== undefined && { openTime }),
          ...(closeTime !== undefined && { closeTime }),
          ...(latitude !== undefined && latitude !== '' && { latitude: parseFloat(latitude) }),
          ...(longitude !== undefined && longitude !== '' && { longitude: parseFloat(longitude) }),
        },
        include: {
          sport: true,
          venueFacilities: { include: { facility: true } },
        },
      });
    });

    return ApiResponse.success(res, { venue: updated }, 'Cập nhật cụm sân thành công');
  } catch (error) {
    next(error);
  }
}

/**
 * DELETE /api/v1/venues/:id
 * Xoá cụm sân (ADMIN) - Từ chối nếu còn lịch đặt đang hoạt động
 */
async function remove(req, res, next) {
  try {
    const { id } = req.params;
    const venueId = parseInt(id);

    const venue = await prisma.venue.findUnique({ where: { id: venueId } });
    if (!venue) {
      return next(ApiError.notFound('Không tìm thấy cụm sân'));
    }

    // Kiểm tra xem cụm sân còn lịch đặt đang active không
    const activeBookingsCount = await prisma.booking.count({
      where: {
        court: { venueId },
        status: {
          in: [policy.BOOKING_STATUS.PENDING, policy.BOOKING_STATUS.CONFIRMED],
        },
      },
    });

    if (activeBookingsCount > 0) {
      return next(
        ApiError.badRequest(
          `Không thể xóa cụm sân vì đang có ${activeBookingsCount} lịch đặt chưa hoàn tất`
        )
      );
    }

    await prisma.venue.delete({ where: { id: venueId } });

    return ApiResponse.success(res, null, 'Xoá cụm sân thành công');
  } catch (error) {
    next(error);
  }
}

module.exports = {
  list,
  listManagedVenues,
  detail,
  getAvailability,
  create,
  update,
  remove,
};
