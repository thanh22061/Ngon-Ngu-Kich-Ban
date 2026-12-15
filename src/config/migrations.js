/**
 * Các bước migration idempotent dùng chung cho self-heal trong $connect()
 * và khi chạy tay qua script. Mỗi câu lệnh phải chạy lại nhiều lần không lỗi.
 */

const TWO_FACTOR_COLUMNS_SQL = `
  IF COL_LENGTH('dbo.users', 'two_factor_enabled') IS NULL
    ALTER TABLE dbo.users ADD [two_factor_enabled] BIT NOT NULL CONSTRAINT [DF_users_2fa_enabled] DEFAULT 0;
  IF COL_LENGTH('dbo.users', 'two_factor_otp_hash') IS NULL
    ALTER TABLE dbo.users ADD [two_factor_otp_hash] VARCHAR(255) NULL;
  IF COL_LENGTH('dbo.users', 'two_factor_otp_expires') IS NULL
    ALTER TABLE dbo.users ADD [two_factor_otp_expires] DATETIME2 NULL;
  IF COL_LENGTH('dbo.users', 'two_factor_otp_attempts') IS NULL
    ALTER TABLE dbo.users ADD [two_factor_otp_attempts] INT NOT NULL CONSTRAINT [DF_users_2fa_attempts] DEFAULT 0;
  IF COL_LENGTH('dbo.users', 'two_factor_otp_sent_at') IS NULL
    ALTER TABLE dbo.users ADD [two_factor_otp_sent_at] DATETIME2 NULL;
  IF COL_LENGTH('dbo.users', 'two_factor_backup_codes') IS NULL
    ALTER TABLE dbo.users ADD [two_factor_backup_codes] NVARCHAR(MAX) NULL;
  IF COL_LENGTH('dbo.users', 'refresh_token_hash') IS NULL
    ALTER TABLE dbo.users ADD [refresh_token_hash] VARCHAR(255) NULL;
`;

/**
 * Chuyển toàn bộ user role OWNER sang ADMIN rồi xóa role OWNER.
 * - venues.owner_id giữ nguyên dữ liệu, vẫn trỏ tới các user đã thành ADMIN.
 * - Nếu DB đã sạch (không còn OWNER) thì không làm gì.
 */
const REMOVE_OWNER_ROLE_SQL = `
  SET NOCOUNT ON;
  IF OBJECT_ID('dbo.roles', 'U') IS NOT NULL AND OBJECT_ID('dbo.users', 'U') IS NOT NULL
  BEGIN
    DECLARE @ownerRoleId INT = (SELECT TOP 1 id FROM dbo.roles WHERE name = 'OWNER');
    IF @ownerRoleId IS NOT NULL
    BEGIN
      DECLARE @adminRoleId INT = (SELECT TOP 1 id FROM dbo.roles WHERE name = 'ADMIN');
      IF @adminRoleId IS NULL
      BEGIN
        INSERT INTO dbo.roles (name, description) VALUES ('ADMIN', N'Quản trị viên hệ thống');
        SET @adminRoleId = SCOPE_IDENTITY();
      END
      UPDATE dbo.users SET role_id = @adminRoleId WHERE role_id = @ownerRoleId;
      DELETE FROM dbo.roles WHERE id = @ownerRoleId;
    END
  END
`;

const PAYMENT_REWRITE_SQL = `
  SET NOCOUNT ON;

  /* ---------- bookings: cột mới ---------- */
  IF OBJECT_ID('dbo.bookings', 'U') IS NOT NULL
  BEGIN
    IF COL_LENGTH('dbo.bookings', 'subtotal_amount') IS NULL
      ALTER TABLE dbo.bookings ADD [subtotal_amount] DECIMAL(10,2) NOT NULL CONSTRAINT [DF_bookings_subtotal] DEFAULT 0;
    IF COL_LENGTH('dbo.bookings', 'discount_amount') IS NULL
      ALTER TABLE dbo.bookings ADD [discount_amount] DECIMAL(10,2) NOT NULL CONSTRAINT [DF_bookings_discount] DEFAULT 0;
    IF COL_LENGTH('dbo.bookings', 'paid_amount') IS NULL
      ALTER TABLE dbo.bookings ADD [paid_amount] DECIMAL(10,2) NOT NULL CONSTRAINT [DF_bookings_paid] DEFAULT 0;
    IF COL_LENGTH('dbo.bookings', 'refund_amount') IS NULL
      ALTER TABLE dbo.bookings ADD [refund_amount] DECIMAL(10,2) NOT NULL CONSTRAINT [DF_bookings_refund] DEFAULT 0;
    IF COL_LENGTH('dbo.bookings', 'hold_expires_at') IS NULL
      ALTER TABLE dbo.bookings ADD [hold_expires_at] DATETIME2 NULL;
    IF COL_LENGTH('dbo.bookings', 'start_at') IS NULL
      ALTER TABLE dbo.bookings ADD [start_at] DATETIME2 NULL;
    IF COL_LENGTH('dbo.bookings', 'confirmed_at') IS NULL
      ALTER TABLE dbo.bookings ADD [confirmed_at] DATETIME2 NULL;
    IF COL_LENGTH('dbo.bookings', 'cancelled_at') IS NULL
      ALTER TABLE dbo.bookings ADD [cancelled_at] DATETIME2 NULL;
    IF COL_LENGTH('dbo.bookings', 'cancelled_by') IS NULL
      ALTER TABLE dbo.bookings ADD [cancelled_by] INT NULL;
    IF COL_LENGTH('dbo.bookings', 'cancel_reason') IS NULL
      ALTER TABLE dbo.bookings ADD [cancel_reason] NVARCHAR(500) NULL;

    UPDATE dbo.bookings
    SET subtotal_amount = total_amount
    WHERE subtotal_amount = 0 AND total_amount > 0;

    /* Chuẩn hóa tiền cũ về số nguyên VND. Chỉ sửa dữ liệu vi phạm bất biến,
       không tự đoán lại giá của đơn cũ (giá phụ thuộc bảng giá từng thời điểm). */
    UPDATE dbo.bookings
    SET subtotal_amount = ROUND(subtotal_amount, 0),
        discount_amount = ROUND(discount_amount, 0),
        total_amount = ROUND(total_amount, 0),
        paid_amount = ROUND(paid_amount, 0),
        refund_amount = ROUND(refund_amount, 0)
    WHERE subtotal_amount <> ROUND(subtotal_amount, 0)
       OR discount_amount <> ROUND(discount_amount, 0)
       OR total_amount <> ROUND(total_amount, 0)
       OR paid_amount <> ROUND(paid_amount, 0)
       OR refund_amount <> ROUND(refund_amount, 0);

    UPDATE dbo.bookings
    SET discount_amount = subtotal_amount
    WHERE subtotal_amount > 0 AND discount_amount > subtotal_amount;

    UPDATE dbo.bookings
    SET total_amount = subtotal_amount - discount_amount
    WHERE subtotal_amount > 0
      AND total_amount <> subtotal_amount - discount_amount;

    UPDATE dbo.bookings
    SET start_at = DATEADD(MINUTE, -420,
      CONVERT(DATETIME2, CONCAT(CONVERT(VARCHAR(10), booking_date, 120), 'T', start_time, ':00')))
    WHERE start_at IS NULL;

    /* Mặc định mới của HOLD_MINUTES là 10; đơn cũ thiếu hạn giữ chỗ dùng cùng mốc. */
    UPDATE dbo.bookings
    SET hold_expires_at = DATEADD(MINUTE, 10, created_at)
    WHERE status = 'PENDING' AND hold_expires_at IS NULL;

    UPDATE dbo.bookings SET status = 'CANCELLED' WHERE status = 'REJECTED';
    UPDATE dbo.bookings SET status = 'CONFIRMED' WHERE status = 'COMPLETED';
  END

  /* ---------- payments: cột mới ---------- */
  IF OBJECT_ID('dbo.payments', 'U') IS NOT NULL
  BEGIN
    IF COL_LENGTH('dbo.payments', 'payment_code') IS NULL
      ALTER TABLE dbo.payments ADD [payment_code] VARCHAR(50) NULL;
    IF COL_LENGTH('dbo.payments', 'paid_amount') IS NULL
      ALTER TABLE dbo.payments ADD [paid_amount] DECIMAL(10,2) NULL;
    IF COL_LENGTH('dbo.payments', 'refund_amount') IS NULL
      ALTER TABLE dbo.payments ADD [refund_amount] DECIMAL(10,2) NULL;
    IF COL_LENGTH('dbo.payments', 'refunded_at') IS NULL
      ALTER TABLE dbo.payments ADD [refunded_at] DATETIME2 NULL;
    IF COL_LENGTH('dbo.payments', 'confirmed_by') IS NULL
      ALTER TABLE dbo.payments ADD [confirmed_by] INT NULL;
    IF COL_LENGTH('dbo.payments', 'vnp_transaction_no') IS NULL
      ALTER TABLE dbo.payments ADD [vnp_transaction_no] VARCHAR(100) NULL;
    IF COL_LENGTH('dbo.payments', 'vnp_response_code') IS NULL
      ALTER TABLE dbo.payments ADD [vnp_response_code] VARCHAR(10) NULL;
    IF COL_LENGTH('dbo.payments', 'vnp_bank_code') IS NULL
      ALTER TABLE dbo.payments ADD [vnp_bank_code] VARCHAR(30) NULL;
    IF COL_LENGTH('dbo.payments', 'failure_reason') IS NULL
      ALTER TABLE dbo.payments ADD [failure_reason] NVARCHAR(500) NULL;
    IF COL_LENGTH('dbo.payments', 'raw_response') IS NULL
      ALTER TABLE dbo.payments ADD [raw_response] NVARCHAR(MAX) NULL;

    UPDATE dbo.payments SET status = 'PENDING' WHERE status = 'UNPAID';
    UPDATE dbo.payments SET status = 'PAID' WHERE status = 'SUCCESS';

    UPDATE dbo.payments
    SET payment_code = CONCAT('SZ', booking_id, '-1')
    WHERE payment_code IS NULL;

    UPDATE dbo.payments
    SET paid_amount = amount, payment_time = ISNULL(payment_time, GETDATE())
    WHERE status IN ('PAID', 'REFUND_PENDING', 'REFUNDED') AND paid_amount IS NULL;

    UPDATE dbo.payments
    SET refund_amount = amount, refunded_at = ISNULL(refunded_at, GETDATE())
    WHERE status = 'REFUNDED' AND refund_amount IS NULL;
  END

  /* ---------- coupons: mã giảm theo % hoặc số tiền cố định ---------- */
  IF OBJECT_ID('dbo.coupons', 'U') IS NOT NULL
  BEGIN
    IF COL_LENGTH('dbo.coupons', 'discount_type') IS NULL
      ALTER TABLE dbo.coupons ADD [discount_type] VARCHAR(20) NOT NULL CONSTRAINT [DF_coupons_discount_type] DEFAULT 'PERCENT';
    IF COL_LENGTH('dbo.coupons', 'discount_amount') IS NULL
      ALTER TABLE dbo.coupons ADD [discount_amount] DECIMAL(10,2) NULL;

    UPDATE dbo.coupons
    SET discount_type = 'PERCENT'
    WHERE discount_type IS NULL OR discount_type = '';

    UPDATE dbo.coupons
    SET discount_type = 'FIXED', discount_percent = 0
    WHERE discount_type = 'FIXED' AND discount_percent <> 0;
  END

  /* ---------- booking_slots ---------- */
  IF OBJECT_ID('dbo.booking_slots', 'U') IS NULL AND OBJECT_ID('dbo.bookings', 'U') IS NOT NULL
  CREATE TABLE dbo.booking_slots (
    [id] INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
    [booking_id] INT NOT NULL,
    [court_id] INT NOT NULL,
    [slot_date] DATE NOT NULL,
    [slot_start] CHAR(5) NOT NULL,
    [price] DECIMAL(10,2) NOT NULL DEFAULT 0,
    CONSTRAINT [UQ_booking_slots] UNIQUE ([court_id], [slot_date], [slot_start]),
    CONSTRAINT [FK_booking_slots_booking] FOREIGN KEY ([booking_id]) REFERENCES dbo.bookings([id]) ON DELETE CASCADE
  );

  /* ---------- payment_events ---------- */
  IF OBJECT_ID('dbo.payment_events', 'U') IS NULL
  CREATE TABLE dbo.payment_events (
    [id] BIGINT IDENTITY(1,1) NOT NULL PRIMARY KEY,
    [payment_id] INT NOT NULL,
    [booking_id] INT NOT NULL,
    [source] VARCHAR(10) NOT NULL,
    [event_key] VARCHAR(100) NOT NULL,
    [response_code] VARCHAR(10) NULL,
    [amount] DECIMAL(10,2) NULL,
    [raw] NVARCHAR(MAX) NULL,
    [processed_at] DATETIME2 NULL,
    [created_at] DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
    CONSTRAINT [UQ_payment_events_key] UNIQUE ([event_key])
  );

  /* ---------- index ---------- */
  IF OBJECT_ID('dbo.bookings', 'U') IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_bookings_status_hold' AND object_id = OBJECT_ID('dbo.bookings'))
    CREATE INDEX [IX_bookings_status_hold] ON dbo.bookings([status], [hold_expires_at]);

  IF OBJECT_ID('dbo.payments', 'U') IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_payments_status' AND object_id = OBJECT_ID('dbo.payments'))
    CREATE INDEX [IX_payments_status] ON dbo.payments([status]);

  IF OBJECT_ID('dbo.payments', 'U') IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UQ_payments_code' AND object_id = OBJECT_ID('dbo.payments'))
    CREATE UNIQUE INDEX [UQ_payments_code] ON dbo.payments([payment_code]) WHERE [payment_code] IS NOT NULL;

  IF OBJECT_ID('dbo.payment_events', 'U') IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_payment_events_payment' AND object_id = OBJECT_ID('dbo.payment_events'))
    CREATE INDEX [IX_payment_events_payment] ON dbo.payment_events([payment_id]);

  /* ---------- backfill booking_slots cho dữ liệu cũ ---------- */
  IF OBJECT_ID('dbo.booking_slots', 'U') IS NOT NULL AND OBJECT_ID('dbo.bookings', 'U') IS NOT NULL
  BEGIN
    BEGIN TRY
      ;WITH slot_source AS (
        SELECT b.id AS booking_id, b.court_id, b.booking_date,
               CAST(b.start_time AS time) AS start_t, CAST(b.end_time AS time) AS end_t
        FROM dbo.bookings b
        WHERE b.status IN ('PENDING', 'CONFIRMED')
          AND NOT EXISTS (SELECT 1 FROM dbo.booking_slots s WHERE s.booking_id = b.id)
      ),
      expanded AS (
        SELECT booking_id, court_id, booking_date, start_t, end_t, start_t AS slot_t
        FROM slot_source
        UNION ALL
        SELECT booking_id, court_id, booking_date, start_t, end_t, DATEADD(MINUTE, 30, slot_t)
        FROM expanded
        WHERE DATEADD(MINUTE, 30, slot_t) < end_t
      )
      INSERT INTO dbo.booking_slots (booking_id, court_id, slot_date, slot_start, price)
      SELECT e.booking_id, e.court_id, e.booking_date,
             CONVERT(CHAR(5), e.slot_t, 108),
             ISNULL((
               SELECT TOP 1 pr.price FROM dbo.price_rules pr
               WHERE pr.court_id = e.court_id
                 AND CONVERT(CHAR(5), e.slot_t, 108) >= pr.start_time
                 AND CONVERT(CHAR(5), e.slot_t, 108) < pr.end_time
               ORDER BY pr.start_time DESC
             ), 0)
      FROM expanded e
      WHERE NOT EXISTS (
        SELECT 1 FROM dbo.booking_slots s
        WHERE s.court_id = e.court_id
          AND s.slot_date = e.booking_date
          AND s.slot_start = CONVERT(CHAR(5), e.slot_t, 108)
      )
      OPTION (MAXRECURSION 100);
    END TRY
    BEGIN CATCH
      PRINT 'Bỏ qua backfill booking_slots do dữ liệu cũ bị trùng khung giờ.';
    END CATCH
  END
`;

const MIGRATION_STATEMENTS = [TWO_FACTOR_COLUMNS_SQL, REMOVE_OWNER_ROLE_SQL, PAYMENT_REWRITE_SQL];

/**
 * @param {(sql: string) => unknown} executor Hàm thực thi T-SQL (VD: runTSQL trong db.js)
 */
function runMigrations(executor) {
  for (const sql of MIGRATION_STATEMENTS) {
    executor(sql);
  }
}

module.exports = { MIGRATION_STATEMENTS, runMigrations };
