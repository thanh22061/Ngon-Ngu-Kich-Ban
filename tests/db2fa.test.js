const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('environment exposes SMTP configuration keys', () => {
  const env = require('../src/config/environment');
  for (const key of ['SMTP_HOST', 'SMTP_PORT', 'SMTP_SECURE', 'SMTP_USER', 'SMTP_PASS', 'SMTP_FROM']) {
    assert.ok(key in env, `Missing ${key} in environment`);
  }
});

test('db.js COLUMN_MAPS.users maps all 2FA fields', () => {
  const dbSource = fs.readFileSync(path.join(__dirname, '../src/config/db.js'), 'utf8');
  for (const field of [
    'twoFactorEnabled',
    'twoFactorOtpHash',
    'twoFactorOtpExpires',
    'twoFactorOtpAttempts',
    'twoFactorOtpSentAt',
  ]) {
    assert.match(dbSource, new RegExp(`\\b${field}\\b`), `Missing ${field} in db.js`);
  }
});

test('prisma schema and sqlserver script define all 2FA columns on users', () => {
  const prismaSchema = fs.readFileSync(path.join(__dirname, '../prisma/schema.prisma'), 'utf8');
  const sqlScript = fs.readFileSync(path.join(__dirname, '../prisma/sportzone_sqlserver.sql'), 'utf8');
  for (const col of [
    'two_factor_enabled',
    'two_factor_otp_hash',
    'two_factor_otp_expires',
    'two_factor_otp_attempts',
    'two_factor_otp_sent_at',
  ]) {
    assert.match(prismaSchema, new RegExp(col), `Missing ${col} in schema.prisma`);
    assert.match(sqlScript, new RegExp(col), `Missing ${col} in sportzone_sqlserver.sql`);
  }
});
