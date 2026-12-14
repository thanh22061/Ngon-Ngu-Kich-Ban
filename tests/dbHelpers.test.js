const test = require('node:test');
const assert = require('node:assert/strict');

const {
  updateWhereStatus,
  insertRows,
  insertOrConflict,
  updateCouponUsage,
  parseAffected,
} = require('../src/utils/dbHelpers');

const COLUMN_MAPS = {
  payments: { id: 'id', status: 'status', paidAmount: 'paid_amount', paymentTime: 'payment_time' },
  booking_slots: { id: 'id', bookingId: 'booking_id', courtId: 'court_id', slotStart: 'slot_start' },
  coupons: { id: 'id', usedCount: 'used_count' },
};

function createDeps(output = 'affected\n-----------\n1\n\n(1 rows affected)\n', error) {
  const calls = [];
  return {
    calls,
    deps: {
      columnMaps: COLUMN_MAPS,
      sqlLiteral(value) {
        if (value === null || value === undefined) return 'NULL';
        if (value instanceof Date) return `'${value.toISOString()}'`;
        if (typeof value === 'number') return String(value);
        return `N'${String(value).replace(/'/g, "''")}'`;
      },
      executeRaw(sql) {
        calls.push(sql);
        if (error) throw error;
        return output;
      },
      sync() {},
    },
  };
}

test('updateWhereStatus dựng đúng câu UPDATE có guard status', () => {
  const { deps, calls } = createDeps();
  const affected = updateWhereStatus(
    'payments',
    5,
    ['PENDING'],
    { status: 'PAID', paidAmount: 440000 },
    deps
  );
  assert.equal(affected, 1);
  assert.match(calls[0], /UPDATE dbo\.\[payments\]/);
  assert.match(calls[0], /\[status\] = N'PAID'/);
  assert.match(calls[0], /\[paid_amount\] = 440000/);
  assert.match(calls[0], /\[id\] = 5 AND \[status\] IN \(N'PENDING'\)/);
});

test('updateWhereStatus nhận nhiều trạng thái và trả 0 khi không đổi', () => {
  const { deps, calls } = createDeps('affected\n-----------\n0\n');
  const affected = updateWhereStatus('payments', 5, ['PENDING', 'FAILED'], { status: 'PAID' }, deps);
  assert.equal(affected, 0);
  assert.match(calls[0], /IN \(N'PENDING', N'FAILED'\)/);
});

test('updateWhereStatus từ chối bảng lạ, id sai và status rỗng', () => {
  const { deps } = createDeps();
  assert.throws(() => updateWhereStatus('unknown', 1, ['PENDING'], { status: 'PAID' }, deps));
  assert.throws(() => updateWhereStatus('payments', 'x', ['PENDING'], { status: 'PAID' }, deps));
  assert.throws(() => updateWhereStatus('payments', 1, [], { status: 'PAID' }, deps));
});

test('insertRows trả conflict khi SQL báo trùng khóa', () => {
  const error = new Error('Cannot insert duplicate key row');
  error.stderr = 'Msg 2627, Level 14, State 1';
  const { deps } = createDeps('', error);
  const result = insertRows(
    'booking_slots',
    [{ bookingId: 1, courtId: 2, slotStart: '19:00' }],
    deps
  );
  assert.equal(result.conflict, true);
});

test('insertOrConflict và updateCouponUsage dùng câu lệnh đúng', () => {
  const { deps, calls } = createDeps();
  assert.deepEqual(
    insertOrConflict('booking_slots', { bookingId: 1, courtId: 2, slotStart: '19:00' }, deps),
    { conflict: false, inserted: 1 }
  );
  assert.equal(updateCouponUsage(3, 1, new Date('2026-12-13T00:00:00Z'), deps), 1);
  assert.match(calls[1], /\[used_count\] = \[used_count\] \+ 1/);
  assert.match(calls[1], /\[used_count\] < \[usage_limit\]/);
  assert.equal(updateCouponUsage(3, -1, new Date(), deps), 1);
  assert.match(calls[2], /CASE WHEN \[used_count\] > 0/);
});

test('parseAffected đọc được output sqlcmd', () => {
  assert.equal(parseAffected('affected\n-----------\n12\n\n(1 rows affected)'), 12);
  assert.equal(parseAffected(''), 0);
});
