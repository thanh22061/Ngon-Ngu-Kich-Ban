const db = require('../config/db');

/**
 * Các helper ghi DB có guard. Vì SqlServerBridge không có transaction thật,
 * mọi chuyển trạng thái phải dùng UPDATE ... WHERE status = ... và kiểm tra số dòng.
 */

function resolveDeps(deps) {
  return {
    executeRaw: (deps && deps.executeRaw) || db.executeRaw,
    columnMaps: (deps && deps.columnMaps) || db.COLUMN_MAPS,
    sqlLiteral: (deps && deps.sqlLiteral) || db.sqlLiteral,
    sync: (deps && deps.sync) || ((force) => db.syncFromSqlServer(force)),
  };
}

function assertTable(table, columnMaps) {
  const map = columnMaps && columnMaps[table];
  if (!map) throw new Error(`Bảng không được hỗ trợ: ${table}`);
  return map;
}

function parseAffected(output) {
  const text = String(output || '');
  const labelled = /affected\s*[\r\n-]+\s*(\d+)/i.exec(text);
  if (labelled) return Number(labelled[1]);
  const numbers = text.match(/\b\d+\b/g);
  return numbers && numbers.length ? Number(numbers[numbers.length - 1]) : 0;
}

function isDuplicateKeyError(error) {
  const text = `${error && error.message ? error.message : ''} ${
    error && error.stderr ? error.stderr : ''
  } ${error && error.stdout ? error.stdout : ''}`;
  return /2627|2601|duplicate key|UNIQUE constraint|vi phạm ràng buộc UNIQUE/i.test(text);
}

function buildSetClause(data, map, sqlLiteral) {
  const sets = [];
  for (const [camelKey, value] of Object.entries(data || {})) {
    if (value === undefined) continue;
    const column = map[camelKey];
    if (!column || column === 'id') continue;
    sets.push(`[${column}] = ${sqlLiteral(value)}`);
  }
  return sets;
}

function updateWhereStatus(table, id, expectedStatuses, data, deps) {
  const helpers = resolveDeps(deps);
  const map = assertTable(table, helpers.columnMaps);
  if (!map.status) throw new Error(`Bảng ${table} không có cột status`);
  const statuses = (Array.isArray(expectedStatuses) ? expectedStatuses : [expectedStatuses]).filter(
    (value) => value !== undefined && value !== null
  );
  if (statuses.length === 0) throw new Error('expectedStatuses không được rỗng');

  const numericId = Number(id);
  if (!Number.isFinite(numericId)) throw new Error(`id không hợp lệ: ${id}`);

  const sets = buildSetClause(data, map, helpers.sqlLiteral);
  if (sets.length === 0) return 0;

  const statusList = statuses.map((status) => helpers.sqlLiteral(String(status))).join(', ');
  const sql = `
    SET NOCOUNT ON;
    UPDATE dbo.[${table}]
    SET ${sets.join(', ')}
    WHERE [id] = ${numericId} AND [status] IN (${statusList});
    SELECT @@ROWCOUNT AS affected;
  `;
  const output = helpers.executeRaw(sql);
  const affected = parseAffected(output);
  if (affected > 0 && typeof helpers.sync === 'function') {
    helpers.sync(true);
  }
  return affected;
}

function insertRows(table, rows, deps) {
  const helpers = resolveDeps(deps);
  const map = assertTable(table, helpers.columnMaps);
  const list = (rows || []).filter(Boolean);
  if (list.length === 0) return { inserted: 0, conflict: false };

  const columns = [];
  for (const key of Object.keys(list[0])) {
    if (key === 'id') continue;
    if (map[key]) columns.push({ key, column: map[key] });
  }
  if (columns.length === 0) throw new Error(`Không có cột hợp lệ để insert vào ${table}`);

  const values = list
    .map(
      (row) =>
        `(${columns
          .map(({ key }) => helpers.sqlLiteral(row[key] === undefined ? null : row[key]))
          .join(', ')})`
    )
    .join(',\n');

  const sql = `
    SET NOCOUNT ON;
    INSERT INTO dbo.[${table}] (${columns.map(({ column }) => `[${column}]`).join(', ')})
    VALUES ${values};
    SELECT @@ROWCOUNT AS affected;
  `;

  try {
    const output = helpers.executeRaw(sql);
    helpers.sync(true);
    return { inserted: parseAffected(output), conflict: false };
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      return { inserted: 0, conflict: true };
    }
    throw error;
  }
}

function insertOrConflict(table, row, deps) {
  const result = insertRows(table, [row], deps);
  if (result.conflict) return { conflict: true, inserted: 0 };
  return { conflict: false, inserted: result.inserted };
}

/**
 * Tăng/giảm lượt dùng coupon bằng một câu UPDATE có guard.
 * delta = +1 để giữ chỗ, -1 để nhả.
 */
function updateCouponUsage(couponId, delta, now, deps) {
  const helpers = resolveDeps(deps);
  const numericId = Number(couponId);
  if (!Number.isFinite(numericId)) throw new Error(`couponId không hợp lệ: ${couponId}`);
  const amount = Number(delta) === -1 ? -1 : 1;
  const nowLiteral = helpers.sqlLiteral(now || new Date());

  const sql =
    amount === 1
      ? `
    SET NOCOUNT ON;
    UPDATE dbo.[coupons]
    SET [used_count] = [used_count] + 1
    WHERE [id] = ${numericId}
      AND [is_active] = 1
      AND ([usage_limit] IS NULL OR [used_count] < [usage_limit])
      AND [valid_from] <= ${nowLiteral}
      AND [valid_until] >= ${nowLiteral};
    SELECT @@ROWCOUNT AS affected;
  `
      : `
    SET NOCOUNT ON;
    UPDATE dbo.[coupons]
    SET [used_count] = CASE WHEN [used_count] > 0 THEN [used_count] - 1 ELSE 0 END
    WHERE [id] = ${numericId};
    SELECT @@ROWCOUNT AS affected;
  `;

  const affected = parseAffected(helpers.executeRaw(sql));
  if (affected > 0 && typeof helpers.sync === 'function') {
    helpers.sync(true);
  }
  return affected;
}

module.exports = {
  updateWhereStatus,
  insertRows,
  insertOrConflict,
  updateCouponUsage,
  parseAffected,
  isDuplicateKeyError,
};
