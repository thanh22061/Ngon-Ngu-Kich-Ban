const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('environment exposes SMTP and JWT refresh configuration keys', () => {
  const env = require('../src/config/environment');
  for (const key of [
    'SMTP_HOST',
    'SMTP_PORT',
    'SMTP_SECURE',
    'SMTP_USER',
    'SMTP_PASS',
    'SMTP_FROM',
    'JWT_ACCESS_EXPIRES_IN',
    'JWT_REFRESH_SECRET',
    'JWT_REFRESH_EXPIRES_IN',
  ]) {
    assert.ok(key in env, `Missing ${key} in environment`);
  }
});

test('db.js COLUMN_MAPS.users maps all 2FA and refresh token fields', () => {
  const dbSource = fs.readFileSync(path.join(__dirname, '../src/config/db.js'), 'utf8');
  for (const field of [
    'twoFactorEnabled',
    'twoFactorOtpHash',
    'twoFactorOtpExpires',
    'twoFactorOtpAttempts',
    'twoFactorOtpSentAt',
    'twoFactorBackupCodes',
    'refreshTokenHash',
  ]) {
    assert.match(dbSource, new RegExp(`\\b${field}\\b`), `Missing ${field} in db.js`);
  }
});

test('prisma schema, migrations.js and sqlserver script define all 2FA and refresh token columns on users', () => {
  const prismaSchema = fs.readFileSync(path.join(__dirname, '../prisma/schema.prisma'), 'utf8');
  const sqlScript = fs.readFileSync(path.join(__dirname, '../prisma/sportzone_sqlserver.sql'), 'utf8');
  const migrationsSource = fs.readFileSync(path.join(__dirname, '../src/config/migrations.js'), 'utf8');
  for (const col of [
    'two_factor_enabled',
    'two_factor_otp_hash',
    'two_factor_otp_expires',
    'two_factor_otp_attempts',
    'two_factor_otp_sent_at',
    'two_factor_backup_codes',
    'refresh_token_hash',
  ]) {
    assert.match(prismaSchema, new RegExp(col), `Missing ${col} in schema.prisma`);
    assert.match(sqlScript, new RegExp(col), `Missing ${col} in sportzone_sqlserver.sql`);
    assert.match(migrationsSource, new RegExp(col), `Missing ${col} in migrations.js`);
  }
});

test('rowToCamel gắn hậu tố Z cho timestamp UTC từ SQL Server nhưng giữ nguyên ngày nghiệp vụ', () => {
  const db = require('../src/config/db');
  const userRow = db.rowToCamel('users', {
    id: 1,
    two_factor_otp_expires: '2026-12-14T07:40:00',
    two_factor_otp_sent_at: '2026-12-14T07:35:00.123',
  });
  assert.equal(userRow.twoFactorOtpExpires, '2026-12-14T07:40:00Z');
  assert.equal(userRow.twoFactorOtpSentAt, '2026-12-14T07:35:00.123Z');
  assert.equal(new Date(userRow.twoFactorOtpExpires).toISOString(), '2026-12-14T07:40:00.000Z');

  const bookingRow = db.rowToCamel('bookings', {
    id: 10,
    booking_date: '2026-12-14T00:00:00',
    hold_expires_at: '2026-12-14T07:45:00',
  });
  assert.equal(bookingRow.bookingDate, '2026-12-14T00:00:00');
  assert.equal(bookingRow.holdExpiresAt, '2026-12-14T07:45:00Z');
});
