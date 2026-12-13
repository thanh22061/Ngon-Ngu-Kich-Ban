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

const MIGRATION_STATEMENTS = [TWO_FACTOR_COLUMNS_SQL, REMOVE_OWNER_ROLE_SQL];

/**
 * @param {(sql: string) => unknown} executor Hàm thực thi T-SQL (VD: runTSQL trong db.js)
 */
function runMigrations(executor) {
  for (const sql of MIGRATION_STATEMENTS) {
    executor(sql);
  }
}

module.exports = { MIGRATION_STATEMENTS, runMigrations };
