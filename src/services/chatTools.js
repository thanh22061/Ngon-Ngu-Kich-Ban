const prisma = require('../config/db');
const { isAdmin } = require('../config/roles');
const paymentPolicy = require('../../shared/paymentPolicy');
const pricing = require('../../shared/pricing');
const bookingService = require('./bookingService');
const { isActiveVenue, extractVenueAmenities, buildRefundPolicyText } = require('./chatContext');

const MAX_RESULTS = 10;

const PUBLIC_TOOLS = [
  {
    name: 'searchVenues',
    description: 'Tìm kiếm cụm sân theo môn thể thao, quận, tiện ích hoặc từ khóa.',
    parameters: {
      type: 'object',
      properties: {
        sport: { type: 'string' },
        district: { type: 'string' },
        amenity: { type: 'string' },
        keyword: { type: 'string' },
      },
    },
  },
  {
    name: 'getVenueDetail',
    description: 'Xem chi tiết cụm sân và danh sách sân con theo venueId hoặc slug.',
    parameters: {
      type: 'object',
      properties: {
        venueId: { type: 'number' },
        slug: { type: 'string' },
      },
    },
  },
  {
    name: 'checkAvailability',
    description: 'Kiểm tra các khung giờ đã đặt/trống của cụm sân hoặc sân con theo ngày (YYYY-MM-DD).',
    parameters: {
      type: 'object',
      properties: {
        venueId: { type: 'number' },
        courtId: { type: 'number' },
        date: { type: 'string' },
      },
      required: ['date'],
    },
  },
  {
    name: 'quotePrice',
    description: 'Tính báo giá chính xác cho sân con theo ngày, giờ bắt đầu, giờ kết thúc và mã giảm giá.',
    parameters: {
      type: 'object',
      properties: {
        courtId: { type: 'number' },
        date: { type: 'string' },
        startTime: { type: 'string' },
        endTime: { type: 'string' },
        couponCode: { type: 'string' },
      },
      required: ['courtId', 'date', 'startTime', 'endTime'],
    },
  },
  {
    name: 'getPolicies',
    description: 'Lấy chính sách giữ chỗ, thanh toán, hủy và hoàn tiền của SportZone.',
    parameters: { type: 'object', properties: {} },
  },
];

const USER_TOOLS = [
  {
    name: 'getMyBookings',
    description: 'Xem danh sách đơn đặt sân gần đây của người dùng hiện tại.',
    parameters: {
      type: 'object',
      properties: {
        status: { type: 'string' },
        limit: { type: 'number' },
      },
    },
  },
  {
    name: 'getBookingStatus',
    description: 'Kiểm tra trạng thái chi tiết một đơn đặt sân của người dùng hiện tại.',
    parameters: {
      type: 'object',
      properties: {
        bookingId: { type: 'number' },
      },
      required: ['bookingId'],
    },
  },
];

const ADMIN_TOOLS = [
  {
    name: 'getAdminSummary',
    description: 'Lấy thống kê tóm tắt hệ thống (chỉ dành cho ADMIN).',
    parameters: { type: 'object', properties: {} },
  },
];

function createChatTools(deps = {}) {
  const db = deps.db || prisma;
  const quoteFn = deps.getQuote || bookingService.getQuote;

  function getToolDefinitions({ user } = {}) {
    const defs = [...PUBLIC_TOOLS];
    if (user && user.id) {
      defs.push(...USER_TOOLS);
      if (isAdmin(user)) {
        defs.push(...ADMIN_TOOLS);
      }
    }
    return defs;
  }

  async function executeTool(name, args = {}, { user } = {}) {
    if (name === 'searchVenues') {
      const allVenues = await db.venue.findMany({ include: { venueFacilities: true } });
      const venues = (allVenues || []).filter(isActiveVenue);
      const sports =
        db.sport && typeof db.sport.findMany === 'function'
          ? await db.sport.findMany({}).catch(() => [])
          : [];
      const sportMap = new Map((sports || []).map((s) => [Number(s.id), s]));

      const sportQ = args.sport ? String(args.sport).toLowerCase() : '';
      const districtQ = args.district ? String(args.district).toLowerCase() : '';
      const amenityQ = args.amenity ? String(args.amenity).toLowerCase() : '';
      const kwQ = args.keyword ? String(args.keyword).toLowerCase() : '';

      const filtered = venues.filter((v) => {
        const sp = sportMap.get(Number(v.sportId));
        const sportText = `${v.sportName || ''} ${sp?.name || ''} ${sp?.slug || ''}`.toLowerCase();
        const amenitiesText = extractVenueAmenities(v).join(' ').toLowerCase();
        if (districtQ && !String(v.district || '').toLowerCase().includes(districtQ)) return false;
        if (amenityQ && !amenitiesText.includes(amenityQ)) return false;
        if (sportQ && !String(v.name || '').toLowerCase().includes(sportQ) && !sportText.includes(sportQ)) {
          return false;
        }
        if (kwQ) {
          const hay = `${v.name || ''} ${v.address || ''} ${v.district || ''} ${sportText}`.toLowerCase();
          if (!hay.includes(kwQ)) return false;
        }
        return true;
      });

      return {
        venues: filtered.slice(0, MAX_RESULTS).map((v) => {
          const sp = sportMap.get(Number(v.sportId));
          return {
            id: v.id,
            name: v.name,
            slug: v.slug,
            sportName: sp?.name || v.sportName || '',
            district: v.district,
            address: v.address,
            openTime: v.openTime,
            closeTime: v.closeTime,
            ratingAvg: v.ratingAvg,
            link: `/#venue/${v.slug || v.id}`,
          };
        }),
      };
    }

    if (name === 'getVenueDetail') {
      const where = args.venueId ? { id: Number(args.venueId) } : { slug: String(args.slug || '') };
      const venue = await db.venue.findUnique({
        where,
        include: { courts: { include: { priceRules: true } } },
      });
      if (!venue) return { error: 'NOT_FOUND' };
      return {
        id: venue.id,
        name: venue.name,
        slug: venue.slug,
        sportId: venue.sportId,
        district: venue.district,
        address: venue.address,
        openTime: venue.openTime,
        closeTime: venue.closeTime,
        courts: (venue.courts || []).slice(0, MAX_RESULTS).map((c) => ({
          id: c.id,
          name: c.name,
          sportId: venue.sportId,
          pricePerHour:
            c.pricePerHour ?? (Array.isArray(c.priceRules) ? pricing.getMinHourlyPrice(c.priceRules) : null),
        })),
        link: `/#venue/${venue.slug || venue.id}`,
      };
    }

    if (name === 'checkAvailability') {
      if (!args.date) return { error: 'INVALID_DATE' };
      const parsedDate = new Date(args.date);
      if (Number.isNaN(parsedDate.getTime())) return { error: 'INVALID_DATE' };

      let allowedCourtIds = null;
      if (!args.courtId && args.venueId && db.court && typeof db.court.findMany === 'function') {
        const venueCourts = await db.court.findMany({ where: { venueId: Number(args.venueId) } }).catch(() => []);
        allowedCourtIds = new Set((venueCourts || []).map((c) => Number(c.id)));
      }

      const bookings = await db.booking.findMany({
        where: {
          bookingDate: parsedDate,
          ...(args.courtId ? { courtId: Number(args.courtId) } : {}),
        },
      });
      const active = (bookings || []).filter((b) => {
        if (allowedCourtIds && !allowedCourtIds.has(Number(b.courtId))) return false;
        return [paymentPolicy.BOOKING_STATUS.PENDING, paymentPolicy.BOOKING_STATUS.CONFIRMED].includes(b.status);
      });
      return {
        date: args.date,
        bookedSlots: active.slice(0, 20).map((b) => ({
          courtId: b.courtId,
          startTime: b.startTime,
          endTime: b.endTime,
          status: b.status,
        })),
      };
    }

    if (name === 'quotePrice') {
      return quoteFn({
        courtId: Number(args.courtId),
        bookingDate: args.date,
        startTime: args.startTime,
        endTime: args.endTime,
        couponCode: args.couponCode || undefined,
      });
    }

    if (name === 'getPolicies') {
      return {
        holdMinutes: paymentPolicy.HOLD_MINUTES,
        refundMinHours: paymentPolicy.REFUND_MIN_HOURS,
        paymentMethods: paymentPolicy.PAYMENT_METHOD,
        bookingStatuses: paymentPolicy.BOOKING_STATUS,
        refundPolicy: buildRefundPolicyText(),
      };
    }

    if (name === 'getMyBookings') {
      if (!user || !user.id) return { error: 'FORBIDDEN' };
      const limit = Math.min(Number(args.limit) || 5, MAX_RESULTS);
      const where = { userId: user.id };
      if (args.status) where.status = String(args.status);
      const bookings = await db.booking.findMany({
        where,
        include: { payment: true },
        orderBy: { createdAt: 'desc' },
        take: limit,
      });
      return {
        bookings: (bookings || []).slice(0, limit).map((b) => ({
          id: b.id,
          bookingCode: b.bookingCode,
          status: b.status,
          paymentStatus: b.payment?.status || b.paymentStatus || null,
          bookingDate: b.bookingDate,
          startTime: b.startTime,
          endTime: b.endTime,
          totalAmount: b.totalAmount,
        })),
      };
    }

    if (name === 'getBookingStatus') {
      if (!user || !user.id) return { error: 'FORBIDDEN' };
      const booking = await db.booking.findUnique({
        where: { id: Number(args.bookingId) },
        include: { payment: true },
      });
      if (!booking || booking.userId !== user.id) {
        return { error: 'NOT_FOUND' };
      }
      return {
        id: booking.id,
        bookingCode: booking.bookingCode,
        status: booking.status,
        paymentStatus: booking.payment?.status || booking.paymentStatus || null,
        bookingDate: booking.bookingDate,
        startTime: booking.startTime,
        endTime: booking.endTime,
        totalAmount: booking.totalAmount,
      };
    }

    if (name === 'getAdminSummary') {
      if (!isAdmin(user)) return { error: 'FORBIDDEN' };
      const [totalUsers, totalVenues, totalBookings] = await Promise.all([
        db.user.count(),
        db.venue.count(),
        db.booking.count(),
      ]);
      return { totalUsers, totalVenues, totalBookings };
    }

    return { error: 'UNKNOWN_TOOL' };
  }

  return {
    getToolDefinitions,
    executeTool,
  };
}

module.exports = {
  createChatTools,
};
