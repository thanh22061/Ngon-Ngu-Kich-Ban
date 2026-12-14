/**
 * DB giả lập tối thiểu cho test service. Không dùng SQL Server.
 * Hỗ trợ các thao tác mà bookingService/paymentService gọi tới.
 */
function createFakeDb(seed = {}) {
  const tables = {
    courts: [],
    venues: [],
    price_rules: [],
    bookings: [],
    booking_slots: [],
    payments: [],
    payment_events: [],
    coupons: [],
    notifications: [],
    users: [],
    roles: [],
    ...JSON.parse(JSON.stringify(seed)),
  };
  const counters = {};
  let notificationSeq = 1;

  Object.keys(tables).forEach((name) => {
    counters[name] = tables[name].reduce((max, row) => Math.max(max, Number(row.id) || 0), 0) + 1;
  });

  function nextId(name) {
    const id = counters[name] || 1;
    counters[name] = id + 1;
    return id;
  }

  function find(table, id) {
    return tables[table].find((row) => Number(row.id) === Number(id));
  }

  function nested(doc, table, key) {
    if (key === 'court') return find('courts', doc.courtId);
    if (key === 'venue') return find('venues', doc.venueId);
    if (key === 'role') return find('roles', doc.roleId);
    if (key === 'payment') return tables.payments.find((p) => p.bookingId === doc.id);
    if (key === 'review') return undefined;
    if (key === 'coupon') return find('coupons', doc.couponId);
    if (key === 'user') return find('users', doc.userId);
    if (key === 'booking') return find('bookings', doc.bookingId);
    if (key === 'priceRules') return tables.price_rules.filter((r) => r.courtId === doc.id);
    if (key === 'slots') return tables.booking_slots.filter((s) => s.bookingId === doc.id);
    void table;
    return undefined;
  }

  function matches(doc, where) {
    if (!where) return true;
    for (const [key, cond] of Object.entries(where)) {
      if (cond === undefined) continue;
      const related = nested(doc, null, key);
      if (related !== undefined && cond && typeof cond === 'object' && !(cond instanceof Date)) {
        if (!related || !matches(related, cond)) return false;
        continue;
      }
      const value = doc[key];
      // Cột ngày so sánh theo ngày, giống matchWhere của bridge thật.
      if (key === 'slotDate' && cond instanceof Date) {
        const valueDate = value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10);
        if (valueDate !== cond.toISOString().slice(0, 10)) return false;
        continue;
      }
      if (cond && typeof cond === 'object' && !(cond instanceof Date)) {
        if (cond.in && !cond.in.includes(value)) return false;
        if (cond.notIn && cond.notIn.includes(value)) return false;
        if (cond.not !== undefined && value === cond.not) return false;
        if (cond.gte !== undefined && new Date(value) < new Date(cond.gte)) return false;
        if (cond.lte !== undefined && new Date(value) > new Date(cond.lte)) return false;
      } else if (value !== cond) {
        return false;
      }
    }
    return true;
  }

  function populate(doc, include) {
    if (!doc) return null;
    const out = { ...doc };
    if (!include) return out;
    for (const [key, spec] of Object.entries(include)) {
      if (!spec) continue;
      const related = nested(doc, null, key);
      if (Array.isArray(related)) {
        out[key] = related.map((row) => populate(row, spec.include));
      } else if (Array.isArray(nested(doc, null, key))) {
        out[key] = related;
      } else if (related !== undefined) {
        out[key] = populate(related, spec.include);
      }
    }
    return out;
  }

  function delegate(name) {
    return {
      async findUnique(args = {}) {
        return populate(tables[name].find((row) => matches(row, args.where)), args.include);
      },
      async findFirst(args = {}) {
        return populate(tables[name].find((row) => matches(row, args.where)), args.include);
      },
      async findMany(args = {}) {
        return tables[name]
          .filter((row) => matches(row, args.where))
          .map((row) => populate(row, args.include));
      },
      async count(args = {}) {
        return tables[name].filter((row) => matches(row, args.where)).length;
      },
      async create(args = {}) {
        const row = { id: nextId(name), ...args.data };
        tables[name].push(row);
        return populate(row, args.include);
      },
      async update(args = {}) {
        const row = tables[name].find((item) => matches(item, args.where));
        if (!row) throw new Error(`Record not found in ${name}`);
        for (const [key, value] of Object.entries(args.data)) {
          row[key] = value && typeof value === 'object' && value.increment !== undefined
            ? Number(row[key] || 0) + Number(value.increment)
            : value;
        }
        return populate(row, args.include);
      },
      async delete(args = {}) {
        const index = tables[name].findIndex((item) => matches(item, args.where));
        if (index === -1) throw new Error(`Record not found in ${name}`);
        return tables[name].splice(index, 1)[0];
      },
      async deleteMany(args = {}) {
        const removed = tables[name].filter((item) => matches(item, args.where));
        tables[name] = tables[name].filter((item) => !matches(item, args.where));
        return { count: removed.length };
      },
    };
  }

  const db = {};
  Object.keys(tables).forEach((name) => {
    db[name] = delegate(name);
  });

  const aliases = {
    role: 'roles',
    user: 'users',
    venue: 'venues',
    court: 'courts',
    priceRule: 'price_rules',
    booking: 'bookings',
    bookingSlot: 'booking_slots',
    payment: 'payments',
    paymentEvent: 'payment_events',
    coupon: 'coupons',
    notification: 'notifications',
  };
  Object.entries(aliases).forEach(([alias, table]) => {
    db[alias] = delegate(table);
  });

  db.notification.create = async (args) => {
    const row = { id: notificationSeq++, ...args.data };
    tables.notifications.push(row);
    return row;
  };
  db.tables = tables;
  db.nextNotificationId = () => notificationSeq;
  return db;
}

/**
 * Helpers giả lập đúng ngữ nghĩa updateWhereStatus/insertRows của dbHelpers.
 */
function createFakeHelpers(db) {
  return {
    updateWhereStatus(table, id, expectedStatuses, data) {
      const statuses = Array.isArray(expectedStatuses) ? expectedStatuses : [expectedStatuses];
      const row = db.tables[table].find(
        (item) => Number(item.id) === Number(id) && statuses.includes(item.status)
      );
      if (!row) return 0;
      Object.assign(row, data);
      return 1;
    },
    insertRows(table, rows) {
      const list = rows || [];
      const uniqueKey = (row) => `${row.courtId}|${String(row.slotDate).slice(0, 10)}|${row.slotStart}`;
      const existing = new Set(db.tables[table].map(uniqueKey));
      for (const row of list) {
        if (table === 'booking_slots' && existing.has(uniqueKey(row))) {
          return { inserted: 0, conflict: true };
        }
        db.tables[table].push({ id: (db.tables[table].length || 0) + 1000, ...row });
      }
      return { inserted: list.length, conflict: false };
    },
    updateCouponUsage(couponId, delta) {
      const coupon = db.tables.coupons.find((row) => Number(row.id) === Number(couponId));
      if (!coupon) return 0;
      if (delta === 1) {
        if (coupon.isActive === false) return 0;
        if (coupon.usedCount >= coupon.usageLimit) return 0;
        coupon.usedCount += 1;
      } else {
        coupon.usedCount = Math.max(0, coupon.usedCount - 1);
      }
      return 1;
    },
    isDuplicateKeyError() {
      return false;
    },
  };
}

module.exports = { createFakeDb, createFakeHelpers };
