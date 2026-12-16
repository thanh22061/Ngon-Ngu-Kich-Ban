const test = require('node:test');
const assert = require('node:assert/strict');

const prisma = require('../src/config/db');
const dbHelpers = require('../src/utils/dbHelpers');
const { createChatContext } = require('../src/services/chatContext');
const { createChatTools } = require('../src/services/chatTools');
const courtController = require('../src/controllers/court.controller');
const authController = require('../src/controllers/auth.controller');
const venueController = require('../src/controllers/venue.controller');
const notificationService = require('../src/services/notificationService');
const pricing = require('../shared/pricing');
const { stripVietnameseAccents } = require('../src/utils/text');

test('B1: populateDoc lọc đúng select và không rò rỉ password/2FA ở include owner/user', () => {
  const prevUsers = prisma.tables.users;
  const prevVenues = prisma.tables.venues;
  const prevReviews = prisma.tables.reviews;

  try {
    prisma.tables.users = [
      {
        id: 9991,
        fullName: 'Chủ Sân Test',
        email: 'owner@test.vn',
        phone: '0900000001',
        password: '$2a$10$secretHashPassword',
        refreshTokenHash: 'secret-refresh-hash',
        twoFactorOtpHash: 'secret-otp-hash',
        twoFactorBackupCodes: '["secret-code"]',
      },
    ];
    prisma.tables.venues = [{ id: 8881, name: 'Sân Test', ownerId: 9991 }];
    prisma.tables.reviews = [{ id: 7771, userId: 9991, courtId: 1, rating: 5, comment: 'Tốt' }];

    const venue = prisma.populateDoc(
      prisma.tables.venues[0],
      { owner: { select: { id: true, fullName: true, phone: true } } },
      null,
      'venues'
    );
    assert.equal(venue.owner.fullName, 'Chủ Sân Test');
    assert.equal(venue.owner.password, undefined);
    assert.equal(venue.owner.refreshTokenHash, undefined);
    assert.equal(venue.owner.twoFactorOtpHash, undefined);
    assert.equal(venue.owner.twoFactorBackupCodes, undefined);

    const review = prisma.populateDoc(
      prisma.tables.reviews[0],
      { user: { select: { id: true, fullName: true } } },
      null,
      'reviews'
    );
    assert.equal(review.user.fullName, 'Chủ Sân Test');
    assert.equal(review.user.password, undefined);
    assert.equal(review.user.refreshTokenHash, undefined);

    // Kể cả khi dùng top-level select trên bảng users
    const userSelected = prisma.populateDoc(
      prisma.tables.users[0],
      null,
      { id: true, fullName: true, email: true },
      'users'
    );
    assert.equal(userSelected.email, 'owner@test.vn');
    assert.equal(userSelected.password, undefined);
  } finally {
    prisma.tables.users = prevUsers;
    prisma.tables.venues = prevVenues;
    prisma.tables.reviews = prevReviews;
  }
});

test('B2: updateWhereStatus và updateCouponUsage đồng bộ lại cache sau khi cập nhật DB', () => {
  let syncCalls = 0;
  const fakeDeps = {
    columnMaps: prisma.COLUMN_MAPS,
    sqlLiteral: (v) => (typeof v === 'string' ? `'${v}'` : String(v)),
    executeRaw: () => 'affected\n--------\n1\n',
    sync: (force) => {
      if (force) syncCalls += 1;
    },
  };

  const affected1 = dbHelpers.updateWhereStatus(
    'payments',
    10,
    ['PENDING'],
    { status: 'PAID' },
    fakeDeps
  );
  assert.equal(affected1, 1);
  assert.equal(syncCalls, 1, 'updateWhereStatus phải gọi sync(true) khi affected > 0');

  const affected2 = dbHelpers.updateCouponUsage(5, 1, new Date(), fakeDeps);
  assert.equal(affected2, 1);
  assert.equal(syncCalls, 2, 'updateCouponUsage phải gọi sync(true) khi affected > 0');
});

test('B3: normalizeSqlTimestamp gắn hậu tố Z cho startAt, confirmedAt, paymentTime', () => {
  const mapped = prisma.rowToCamel('bookings', {
    id: 1,
    start_at: '2026-12-20T12:00:00',
    confirmed_at: '2026-12-16T03:00:00',
  });
  assert.equal(mapped.startAt, '2026-12-20T12:00:00Z');
  assert.equal(mapped.confirmedAt, '2026-12-16T03:00:00Z');

  const mappedPayment = prisma.rowToCamel('payments', {
    id: 1,
    payment_time: '2026-12-16T03:05:00',
  });
  assert.equal(mappedPayment.paymentTime, '2026-12-16T03:05:00Z');
});

test('B5: addPriceRule và updatePriceRule giữ nguyên dayOfWeek = 0 (Chủ nhật)', async () => {
  const prevFindUnique = prisma.court.findUnique;
  const prevCreate = prisma.priceRule.create;
  const prevRuleFindUnique = prisma.priceRule.findUnique;
  const prevRuleUpdate = prisma.priceRule.update;

  let createdData = null;
  let updatedData = null;

  try {
    prisma.court.findUnique = async () => ({ id: 1, venue: { id: 1 } });
    prisma.priceRule.create = async ({ data }) => {
      createdData = data;
      return { id: 100, ...data };
    };

    const res1 = {
      statusCode: 200,
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(body) {
        this.body = body;
        return this;
      },
    };
    await courtController.addPriceRule(
      {
        params: { id: '1' },
        body: { name: 'Chủ nhật', startTime: '08:00', endTime: '12:00', price: 200000, dayOfWeek: 0 },
      },
      res1,
      (err) => {
        throw err;
      }
    );
    assert.equal(createdData.dayOfWeek, 0);

    prisma.priceRule.findUnique = async () => ({ id: 100, court: { venue: { id: 1 } } });
    prisma.priceRule.update = async ({ data }) => {
      updatedData = data;
      return { id: 100, ...data };
    };
    await courtController.updatePriceRule(
      {
        params: { ruleId: '100' },
        body: { dayOfWeek: 0 },
      },
      res1,
      (err) => {
        throw err;
      }
    );
    assert.equal(updatedData.dayOfWeek, 0);
  } finally {
    prisma.court.findUnique = prevFindUnique;
    prisma.priceRule.create = prevCreate;
    prisma.priceRule.findUnique = prevRuleFindUnique;
    prisma.priceRule.update = prevRuleUpdate;
  }
});

test('B6: chatContext & chatTools đọc đúng coupon, paymentMethods, refundPolicy, venueId và paymentStatus', async () => {
  const fakeDb = {
    sport: { findMany: async () => [{ id: 1, name: 'Cầu lông', slug: 'cau-long' }] },
    venue: {
      findMany: async () => [
        {
          id: 1,
          name: 'Sân Cầu Lông A',
          slug: 'san-a',
          sportId: 1,
          district: 'Quận 1',
          status: 'APPROVED',
          venueFacilities: [{ facility: { name: 'Bãi đỗ xe' } }],
        },
      ],
      findUnique: async () => ({
        id: 1,
        name: 'Sân Cầu Lông A',
        slug: 'san-a',
        sportId: 1,
        courts: [{ id: 11, name: 'Sân 1', priceRules: [{ price: 120000, isActive: true }] }],
      }),
    },
    court: {
      findMany: async ({ where }) =>
        where && where.venueId === 1 ? [{ id: 11, venueId: 1 }] : [{ id: 11, venueId: 1 }, { id: 22, venueId: 2 }],
    },
    coupon: {
      findMany: async () => [
        {
          code: 'GIAM10',
          isActive: true,
          discountPercent: 10,
          discountAmount: null,
          validUntil: '2099-12-31T23:59:59Z',
        },
        {
          code: 'HETHAN',
          isActive: true,
          discountPercent: 20,
          validUntil: '2020-01-01T00:00:00Z',
        },
      ],
    },
    booking: {
      findMany: async ({ where }) => {
        const all = [
          {
            id: 1,
            bookingCode: 'SZ001',
            userId: 5,
            courtId: 11,
            status: 'CONFIRMED',
            payment: { status: 'PAID' },
            bookingDate: '2026-12-20',
            startTime: '18:00',
            endTime: '19:00',
            totalAmount: 150000,
          },
          {
            id: 2,
            bookingCode: 'SZ002',
            userId: 6,
            courtId: 22,
            status: 'CONFIRMED',
            payment: { status: 'PAID' },
            bookingDate: '2026-12-20',
            startTime: '18:00',
            endTime: '19:00',
            totalAmount: 150000,
          },
        ];
        if (where && where.userId) return all.filter((b) => b.userId === where.userId);
        return all;
      },
      findUnique: async () => ({
        id: 1,
        bookingCode: 'SZ001',
        userId: 5,
        status: 'CONFIRMED',
        payment: { status: 'PAID' },
      }),
    },
  };

  const ctx = createChatContext({ db: fakeDb, ttlMinutes: 0 });
  const prompt = await ctx.buildSystemPrompt({ isAuthenticated: false });
  assert.match(prompt, /GIAM10 \(10%\)/);
  assert.doesNotMatch(prompt, /HETHAN/);
  assert.doesNotMatch(prompt, /undefined/);
  assert.match(prompt, /VNPAY/);

  const tools = createChatTools({ db: fakeDb });
  const avail = await tools.executeTool('checkAvailability', { venueId: 1, date: '2026-12-20' });
  assert.equal(avail.bookedSlots.length, 1);
  assert.equal(avail.bookedSlots[0].courtId, 11);

  const myBookings = await tools.executeTool('getMyBookings', {}, { user: { id: 5 } });
  assert.equal(myBookings.bookings[0].paymentStatus, 'PAID');

  const statusRes = await tools.executeTool('getBookingStatus', { bookingId: 1 }, { user: { id: 5 } });
  assert.equal(statusRes.paymentStatus, 'PAID');

  const policies = await tools.executeTool('getPolicies', {});
  assert.ok(policies.refundMinHours >= 1);
});

test('B7: register chuẩn hóa email trước khi kiểm tra trùng (không phân biệt hoa/thường)', async () => {
  const prevRoleFind = prisma.role.findUnique;
  const prevUserFindFirst = prisma.user.findFirst;
  let capturedWhere = null;
  let nextErr = null;

  try {
    prisma.role.findUnique = async () => ({ id: 2, name: 'CUSTOMER' });
    prisma.user.findFirst = async ({ where }) => {
      capturedWhere = where;
      return { id: 1, email: 'user@gmail.com' };
    };

    await authController.register(
      {
        body: {
          fullName: 'Nguyen Van A',
          email: '  User@Gmail.com  ',
          phone: ' 0901234567 ',
          password: 'Password123',
        },
      },
      {},
      (err) => {
        nextErr = err;
      }
    );

    assert.equal(capturedWhere.OR[0].email, 'user@gmail.com');
    assert.equal(capturedWhere.OR[1].phone, '0901234567');
    assert.equal(nextErr.statusCode, 409);
  } finally {
    prisma.role.findUnique = prevRoleFind;
    prisma.user.findFirst = prevUserFindFirst;
  }
});

test('B14: getAvailability từ chối date sai định dạng với 400; BOOKING_CANCELLED phân biệt NO_PAID_AMOUNT; todayGmt7Iso & stripVietnameseAccents', async () => {
  let err400 = null;
  await venueController.getAvailability(
    { params: { id: '1' }, query: { date: 'not-a-date' } },
    {},
    (err) => {
      err400 = err;
    }
  );
  assert.equal(err400.statusCode, 400);

  const msgUnpaid = notificationService.renderTemplate('BOOKING_CANCELLED', {
    booking: { bookingCode: 'SZ100' },
    refundAmount: 0,
    refundable: false,
    refundReason: 'NO_PAID_AMOUNT',
  });
  assert.doesNotMatch(msgUnpaid.message, /2 giờ/);

  const msgLate = notificationService.renderTemplate('BOOKING_CANCELLED', {
    booking: { bookingCode: 'SZ100' },
    refundAmount: 0,
    refundable: false,
    refundReason: 'AFTER_REFUND_DEADLINE',
  });
  assert.match(msgLate.message, /2 giờ/);

  // 2026-12-15T18:30:00Z tương ứng 2026-12-16 01:30 GMT+7
  assert.equal(pricing.todayGmt7Iso(new Date('2026-12-15T18:30:00Z')), '2026-12-16');
  assert.equal(stripVietnameseAccents('Sân Cầu Lông Đống Đa'), 'san cau long dong da');
});

test('SQL Server bridge: buildSqlcmdInvocation hỗ trợ Windows (-E), SQL Auth (-U/-P) và Docker exec', () => {
  const win = prisma.buildSqlcmdInvocation({
    sqlServer: '.\\SQLEXPRESS',
    sqlDb: 'sportzone_db',
    sqlUser: '',
    sqlPassword: '',
    dockerContainer: '',
    sqlcmdBin: 'sqlcmd',
    inputFile: '/tmp/q.sql',
    useDb: true,
  });
  assert.equal(win.command, 'sqlcmd');
  assert.ok(win.args.includes('-E'));
  assert.ok(win.args.includes('-d'));
  assert.ok(win.args.includes('-i'));

  const sqlAuth = prisma.buildSqlcmdInvocation({
    sqlServer: 'localhost,1433',
    sqlDb: 'sportzone_db',
    sqlUser: 'sa',
    sqlPassword: 'Secret',
    dockerContainer: '',
    sqlcmdBin: 'sqlcmd',
    inputFile: '/tmp/q.sql',
    useDb: false,
  });
  assert.equal(sqlAuth.command, 'sqlcmd');
  assert.ok(sqlAuth.args.includes('-U'));
  assert.ok(sqlAuth.args.includes('-P'));
  assert.ok(!sqlAuth.args.includes('-d'));

  const dockerInv = prisma.buildSqlcmdInvocation({
    sqlServer: 'localhost,1433',
    sqlDb: 'sportzone_db',
    sqlUser: 'sa',
    sqlPassword: 'Secret',
    dockerContainer: 'sportzone-sqlserver',
    useDb: true,
  });
  assert.equal(dockerInv.command, 'docker');
  assert.deepEqual(dockerInv.args.slice(0, 4), ['exec', '-i', 'sportzone-sqlserver', '/opt/mssql-tools18/bin/sqlcmd']);
  assert.equal(dockerInv.viaStdin, true);
  assert.ok(dockerInv.args.includes('-U'));
});
