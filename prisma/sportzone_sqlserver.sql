-- =========================================================================
-- KỊCH BẢN KHỞI TẠO CƠ SỞ DỮ LIỆU & DỮ LIỆU MẪU MICROSOFT SQL SERVER (SSMS)
-- ĐỀ TÀI: WEBSITE ĐẶT SÂN THỂ THAO TRỰC TUYẾN (SPORTZONE)
-- Server: .\SQLEXPRESS
-- =========================================================================

IF NOT EXISTS (SELECT name FROM sys.databases WHERE name = N'sportzone_db')
BEGIN
    CREATE DATABASE [sportzone_db];
END 
GO

USE [sportzone_db];
GO

-- 1. Bảng ROLES (Vai trò người dùng)
IF OBJECT_ID('dbo.roles', 'U') IS NULL
CREATE TABLE [dbo].[roles] (
    [id] INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
    [name] VARCHAR(50) NOT NULL UNIQUE,
    [description] NVARCHAR(255) NULL,
    [created_at] DATETIME2 NOT NULL DEFAULT CURRENT_TIMESTAMP
);
GO

-- 2. Bảng USERS (Tài khoản người dùng)
IF OBJECT_ID('dbo.users', 'U') IS NULL
CREATE TABLE [dbo].[users] (
    [id] INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
    [role_id] INT NOT NULL,
    [full_name] NVARCHAR(100) NOT NULL,
    [email] VARCHAR(100) NOT NULL UNIQUE,
    [phone] VARCHAR(20) NOT NULL UNIQUE,
    [password] VARCHAR(255) NOT NULL,
    [avatar] VARCHAR(255) NULL,
    [status] VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
    [two_factor_enabled] BIT NOT NULL DEFAULT 0,
    [two_factor_otp_hash] VARCHAR(255) NULL,
    [two_factor_otp_expires] DATETIME2 NULL,
    [two_factor_otp_attempts] INT NOT NULL DEFAULT 0,
    [two_factor_otp_sent_at] DATETIME2 NULL,
    [two_factor_backup_codes] NVARCHAR(MAX) NULL,
    [refresh_token_hash] VARCHAR(255) NULL,
    [created_at] DATETIME2 NOT NULL DEFAULT CURRENT_TIMESTAMP,
    [updated_at] DATETIME2 NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [FK_users_roles] FOREIGN KEY ([role_id]) REFERENCES [dbo].[roles]([id])
);
GO

-- 3. Bảng SPORTS (Danh mục môn thể thao)
IF OBJECT_ID('dbo.sports', 'U') IS NULL
CREATE TABLE [dbo].[sports] (
    [id] INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
    [name] NVARCHAR(100) NOT NULL UNIQUE,
    [slug] VARCHAR(100) NOT NULL UNIQUE,
    [description] NVARCHAR(1000) NULL,
    [icon] NVARCHAR(255) NULL,
    [created_at] DATETIME2 NOT NULL DEFAULT CURRENT_TIMESTAMP
);
GO

-- 4. Bảng FACILITIES (Tiện ích cụm sân)
IF OBJECT_ID('dbo.facilities', 'U') IS NULL
CREATE TABLE [dbo].[facilities] (
    [id] INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
    [name] NVARCHAR(100) NOT NULL UNIQUE,
    [icon] VARCHAR(100) NULL,
    [created_at] DATETIME2 NOT NULL DEFAULT CURRENT_TIMESTAMP
);
GO

-- 5. Bảng VENUES (Cơ sở cụm sân thể thao)
IF OBJECT_ID('dbo.venues', 'U') IS NULL
CREATE TABLE [dbo].[venues] (
    [id] INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
    [owner_id] INT NOT NULL,
    [sport_id] INT NOT NULL,
    [name] NVARCHAR(150) NOT NULL,
    [slug] VARCHAR(150) NOT NULL UNIQUE,
    [address] NVARCHAR(255) NOT NULL,
    [district] NVARCHAR(100) NOT NULL,
    [city] NVARCHAR(100) NOT NULL DEFAULT N'Hà Nội',
    [description] NVARCHAR(2000) NULL,
    [phone] VARCHAR(20) NOT NULL,
    [open_time] VARCHAR(10) NOT NULL DEFAULT '06:00',
    [close_time] VARCHAR(10) NOT NULL DEFAULT '23:00',
    [latitude] FLOAT NULL,
    [longitude] FLOAT NULL,
    [rating_avg] FLOAT NOT NULL DEFAULT 5.0,
    [review_count] INT NOT NULL DEFAULT 0,
    [status] VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    [created_at] DATETIME2 NOT NULL DEFAULT CURRENT_TIMESTAMP,
    [updated_at] DATETIME2 NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [FK_venues_owner] FOREIGN KEY ([owner_id]) REFERENCES [dbo].[users]([id]) ON DELETE CASCADE,
    CONSTRAINT [FK_venues_sport] FOREIGN KEY ([sport_id]) REFERENCES [dbo].[sports]([id])
);
GO

-- 6. Bảng VENUE_FACILITIES (Liên kết Cụm sân - Tiện ích)
IF OBJECT_ID('dbo.venue_facilities', 'U') IS NULL
CREATE TABLE [dbo].[venue_facilities] (
    [id] INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
    [venue_id] INT NOT NULL,
    [facility_id] INT NOT NULL,
    CONSTRAINT [UQ_venue_facility] UNIQUE ([venue_id], [facility_id]),
    CONSTRAINT [FK_vf_venue] FOREIGN KEY ([venue_id]) REFERENCES [dbo].[venues]([id]) ON DELETE CASCADE,
    CONSTRAINT [FK_vf_facility] FOREIGN KEY ([facility_id]) REFERENCES [dbo].[facilities]([id]) ON DELETE CASCADE
);
GO

-- 7. Bảng COURTS (Sân con)
IF OBJECT_ID('dbo.courts', 'U') IS NULL
CREATE TABLE [dbo].[courts] (
    [id] INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
    [venue_id] INT NOT NULL,
    [name] NVARCHAR(100) NOT NULL,
    [court_type] NVARCHAR(100) NOT NULL DEFAULT N'Standard',
    [is_covered] BIT NOT NULL DEFAULT 1,
    [status] VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
    [created_at] DATETIME2 NOT NULL DEFAULT CURRENT_TIMESTAMP,
    [updated_at] DATETIME2 NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [FK_courts_venue] FOREIGN KEY ([venue_id]) REFERENCES [dbo].[venues]([id]) ON DELETE CASCADE
);
GO

-- 8. Bảng COURT_IMAGES (Hình ảnh sân con)
IF OBJECT_ID('dbo.court_images', 'U') IS NULL
CREATE TABLE [dbo].[court_images] (
    [id] INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
    [court_id] INT NULL,
    [image_url] VARCHAR(255) NOT NULL,
    [is_primary] BIT NOT NULL DEFAULT 0,
    [created_at] DATETIME2 NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [FK_images_court] FOREIGN KEY ([court_id]) REFERENCES [dbo].[courts]([id]) ON DELETE CASCADE
);
GO

-- 9. Bảng PRICE_RULES (Bảng giá theo khung giờ)
IF OBJECT_ID('dbo.price_rules', 'U') IS NULL
CREATE TABLE [dbo].[price_rules] (
    [id] INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
    [court_id] INT NOT NULL,
    [name] NVARCHAR(100) NOT NULL DEFAULT N'Khung giờ thường',
    [start_time] VARCHAR(10) NOT NULL,
    [end_time] VARCHAR(10) NOT NULL,
    [price] DECIMAL(10, 2) NOT NULL,
    [is_peak] BIT NOT NULL DEFAULT 0,
    [day_of_week] INT NULL,
    [created_at] DATETIME2 NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [FK_pricerules_court] FOREIGN KEY ([court_id]) REFERENCES [dbo].[courts]([id]) ON DELETE CASCADE
);
GO

-- 10. Bảng COUPONS (Mã giảm giá)
IF OBJECT_ID('dbo.coupons', 'U') IS NULL
CREATE TABLE [dbo].[coupons] (
    [id] INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
    [code] VARCHAR(50) NOT NULL UNIQUE,
    [discount_type] VARCHAR(20) NOT NULL DEFAULT 'PERCENT',
    [discount_percent] INT NOT NULL,
    [discount_amount] DECIMAL(10, 2) NULL,
    [max_discount] DECIMAL(10, 2) NULL,
    [min_order_amount] DECIMAL(10, 2) NULL,
    [valid_from] DATETIME2 NOT NULL DEFAULT CURRENT_TIMESTAMP,
    [valid_until] DATETIME2 NOT NULL,
    [usage_limit] INT NOT NULL DEFAULT 100,
    [used_count] INT NOT NULL DEFAULT 0,
    [is_active] BIT NOT NULL DEFAULT 1,
    [created_at] DATETIME2 NOT NULL DEFAULT CURRENT_TIMESTAMP
);
GO

-- 11. Bảng BOOKINGS (Đơn đặt sân)
IF OBJECT_ID('dbo.bookings', 'U') IS NULL
CREATE TABLE [dbo].[bookings] (
    [id] INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
    [booking_code] VARCHAR(50) NOT NULL UNIQUE,
    [user_id] INT NOT NULL,
    [court_id] INT NOT NULL,
    [booking_date] DATE NOT NULL,
    [start_time] VARCHAR(10) NOT NULL,
    [end_time] VARCHAR(10) NOT NULL,
    [total_amount] DECIMAL(10, 2) NOT NULL,
    [deposit_amount] DECIMAL(10, 2) NOT NULL,
    [subtotal_amount] DECIMAL(10, 2) NOT NULL DEFAULT 0,
    [discount_amount] DECIMAL(10, 2) NOT NULL DEFAULT 0,
    [paid_amount] DECIMAL(10, 2) NOT NULL DEFAULT 0,
    [refund_amount] DECIMAL(10, 2) NOT NULL DEFAULT 0,
    [hold_expires_at] DATETIME2 NULL,
    [start_at] DATETIME2 NULL,
    [confirmed_at] DATETIME2 NULL,
    [cancelled_at] DATETIME2 NULL,
    [cancelled_by] INT NULL,
    [cancel_reason] NVARCHAR(500) NULL,
    [note] NVARCHAR(1000) NULL,
    [status] VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    [coupon_id] INT NULL,
    [created_at] DATETIME2 NOT NULL DEFAULT CURRENT_TIMESTAMP,
    [updated_at] DATETIME2 NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [UQ_booking_slot] UNIQUE ([court_id], [booking_date], [start_time]),
    CONSTRAINT [FK_bookings_user] FOREIGN KEY ([user_id]) REFERENCES [dbo].[users]([id]),
    CONSTRAINT [FK_bookings_court] FOREIGN KEY ([court_id]) REFERENCES [dbo].[courts]([id]),
    CONSTRAINT [FK_bookings_coupon] FOREIGN KEY ([coupon_id]) REFERENCES [dbo].[coupons]([id])
);
GO

-- 12. Bảng PAYMENTS (Giao dịch thanh toán)
IF OBJECT_ID('dbo.payments', 'U') IS NULL
CREATE TABLE [dbo].[payments] (
    [id] INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
    [booking_id] INT NOT NULL UNIQUE,
    [amount] DECIMAL(10, 2) NOT NULL,
    [payment_method] VARCHAR(30) NOT NULL DEFAULT 'VNPAY',
    [transaction_id] VARCHAR(100) NULL,
    [payment_code] VARCHAR(50) NULL,
    [status] VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    [payment_time] DATETIME2 NULL,
    [paid_amount] DECIMAL(10, 2) NULL,
    [refund_amount] DECIMAL(10, 2) NULL,
    [refunded_at] DATETIME2 NULL,
    [confirmed_by] INT NULL,
    [vnp_transaction_no] VARCHAR(100) NULL,
    [vnp_response_code] VARCHAR(10) NULL,
    [vnp_bank_code] VARCHAR(30) NULL,
    [failure_reason] NVARCHAR(500) NULL,
    [raw_response] NVARCHAR(MAX) NULL,
    [created_at] DATETIME2 NOT NULL DEFAULT CURRENT_TIMESTAMP,
    [updated_at] DATETIME2 NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [FK_payments_booking] FOREIGN KEY ([booking_id]) REFERENCES [dbo].[bookings]([id]) ON DELETE CASCADE
);
GO

-- 12b. Bảng BOOKING_SLOTS (ô 30 phút, chống trùng lịch ở mức DB)
IF OBJECT_ID('dbo.booking_slots', 'U') IS NULL
CREATE TABLE [dbo].[booking_slots] (
    [id] INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
    [booking_id] INT NOT NULL,
    [court_id] INT NOT NULL,
    [slot_date] DATE NOT NULL,
    [slot_start] CHAR(5) NOT NULL,
    [price] DECIMAL(10, 2) NOT NULL DEFAULT 0,
    CONSTRAINT [UQ_booking_slots] UNIQUE ([court_id], [slot_date], [slot_start]),
    CONSTRAINT [FK_booking_slots_booking] FOREIGN KEY ([booking_id]) REFERENCES [dbo].[bookings]([id]) ON DELETE CASCADE
);
GO

-- 12c. Bảng PAYMENT_EVENTS (audit callback, chống xử lý lặp)
IF OBJECT_ID('dbo.payment_events', 'U') IS NULL
CREATE TABLE [dbo].[payment_events] (
    [id] BIGINT IDENTITY(1,1) NOT NULL PRIMARY KEY,
    [payment_id] INT NOT NULL,
    [booking_id] INT NOT NULL,
    [source] VARCHAR(10) NOT NULL,
    [event_key] VARCHAR(100) NOT NULL,
    [response_code] VARCHAR(10) NULL,
    [amount] DECIMAL(10, 2) NULL,
    [raw] NVARCHAR(MAX) NULL,
    [processed_at] DATETIME2 NULL,
    [created_at] DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
    CONSTRAINT [UQ_payment_events_key] UNIQUE ([event_key])
);
GO

-- 13. Bảng REVIEWS (Đánh giá sân)
IF OBJECT_ID('dbo.reviews', 'U') IS NULL
CREATE TABLE [dbo].[reviews] (
    [id] INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
    [booking_id] INT NOT NULL UNIQUE,
    [user_id] INT NOT NULL,
    [court_id] INT NOT NULL,
    [rating] INT NOT NULL DEFAULT 5,
    [comment] NVARCHAR(1000) NOT NULL,
    [reply] NVARCHAR(1000) NULL,
    [reply_at] DATETIME2 NULL,
    [created_at] DATETIME2 NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [FK_reviews_booking] FOREIGN KEY ([booking_id]) REFERENCES [dbo].[bookings]([id]) ON DELETE CASCADE,
    CONSTRAINT [FK_reviews_user] FOREIGN KEY ([user_id]) REFERENCES [dbo].[users]([id]),
    CONSTRAINT [FK_reviews_court] FOREIGN KEY ([court_id]) REFERENCES [dbo].[courts]([id])
);
GO

-- 14. Bảng NOTIFICATIONS (Thông báo người dùng)
IF OBJECT_ID('dbo.notifications', 'U') IS NULL
CREATE TABLE [dbo].[notifications] (
    [id] INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
    [user_id] INT NOT NULL,
    [title] NVARCHAR(150) NOT NULL,
    [message] NVARCHAR(1000) NOT NULL,
    [type] VARCHAR(50) NOT NULL DEFAULT 'BOOKING',
    [is_read] BIT NOT NULL DEFAULT 0,
    [created_at] DATETIME2 NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [FK_notifications_user] FOREIGN KEY ([user_id]) REFERENCES [dbo].[users]([id]) ON DELETE CASCADE
);
GO

-- =========================================================================
-- NẠP DỮ LIỆU MẪU BAN ĐẦU (SEED DATA)
-- =========================================================================
IF NOT EXISTS (SELECT 1 FROM [dbo].[roles])
BEGIN
    INSERT INTO [dbo].[roles] ([name], [description]) VALUES
    ('CUSTOMER', N'Khách hàng đặt sân'),
    ('ADMIN', N'Quản trị viên hệ thống');

    -- Mật khẩu mặc định chữ rõ 'password123'
    DECLARE @pwd VARCHAR(255) = 'password123';

    INSERT INTO [dbo].[users] ([role_id], [full_name], [email], [phone], [password], [status]) VALUES
    (2, N'Quản Trị Viên SportZone', 'thanh220906@gmail.com', '0901000001', '123456', 'ACTIVE'),
    (2, N'Quản Trị CLB Hồ Tùng Mậu', 'hotungmau.badminton@gmail.com', '0912345678', @pwd, 'ACTIVE'),
    (1, N'Nguyễn Công Sơn', 'son.nguyen@gmail.com', '0981031010', @pwd, 'ACTIVE'),
    (1, N'Nguyễn Văn Quang', 'quang.nguyen@gmail.com', '0981031020', @pwd, 'ACTIVE');

    INSERT INTO [dbo].[sports] ([name], [slug], [description], [icon]) VALUES
    (N'Pickleball', 'pickleball', N'Môn thể thao vợt phát triển nhanh nhất thế giới, kết hợp giữa quần vợt, bóng bàn và cầu lông.', N'🏓'),
    (N'Cầu lông', 'cau-long', N'Cầu lông phong trào và thi đấu chuyên nghiệp với thảm PVC Taraflex đạt chuẩn.', N'🏸'),
    (N'Bóng đá mini', 'bong-da-mini', N'Sân bóng cỏ nhân tạo 5 người và 7 người, hệ thống thoát nước hiện đại.', N'⚽');

    INSERT INTO [dbo].[facilities] ([name], [icon]) VALUES
    (N'Đèn chiếu sáng tiêu chuẩn 800 Lux', 'Lightbulb'),
    (N'Wifi tốc độ cao miễn phí', 'Wifi'),
    (N'Bãi đỗ ô tô rộng rãi', 'Car'),
    (N'Căn tin máy lạnh & nước uống', 'Coffee'),
    (N'Phòng thay đồ & tắm nóng lạnh', 'Bath');

    INSERT INTO [dbo].[venues] ([owner_id], [sport_id], [name], [slug], [address], [district], [city], [description], [phone], [open_time], [close_time], [rating_avg], [review_count], [status]) VALUES
    (2, 1, N'Cụm Sân Pickleball Điện Lực (EPU Arena)', 'epu-arena-pickleball', N'235 Hoàng Quốc Việt, Cổ Nhuế 1', N'Bắc Từ Liêm', N'Hà Nội', N'Cụm 6 sân Pickleball tiêu chuẩn quốc tế USAPA, thảm thi đấu giảm chấn cao cấp, có mái che vòm thép.', '0987654321', '06:00', '23:00', 4.9, 48, 'APPROVED'),
    (3, 2, N'CLB Cầu Lông Hồ Tùng Mậu', 'clb-cau-long-ho-tung-mau', N'126 Hồ Tùng Mậu, Mai Dịch', N'Cầu Giấy', N'Hà Nội', N'8 sân thảm Taraflex dày 4.5mm, trần cao 11m thoáng mát, không chói đèn, đỗ ô tô thoải mái.', '0912345678', '05:30', '23:00', 4.8, 35, 'APPROVED');

    INSERT INTO [dbo].[venue_facilities] ([venue_id], [facility_id]) VALUES
    (1, 1), (1, 2), (1, 3), (1, 4), (1, 5),
    (2, 1), (2, 2), (2, 3);

    INSERT INTO [dbo].[courts] ([venue_id], [name], [court_type], [is_covered], [status]) VALUES
    (1, N'Sân 1 (VIP - Có mái che)', N'Thảm Cushion chuyên dụng', 1, 'ACTIVE'),
    (1, N'Sân 2 (Tiêu chuẩn ngoài trời)', N'Mặt sơn Acrylic', 0, 'ACTIVE'),
    (2, N'Sân A1 (Thảm Taraflex Đỏ)', N'Taraflex 4.5mm', 1, 'ACTIVE');

    INSERT INTO [dbo].[price_rules] ([court_id], [name], [start_time], [end_time], [price], [is_peak]) VALUES
    (1, N'Giờ thường ban ngày', '06:00', '17:00', 150000, 0),
    (1, N'Giờ vàng cao điểm', '17:00', '22:00', 220000, 1),
    (1, N'Giờ đêm', '22:00', '23:00', 140000, 0),
    (2, N'Giờ thường ban ngày', '06:00', '17:00', 130000, 0),
    (2, N'Giờ vàng cao điểm', '17:00', '22:00', 190000, 1),
    (3, N'Giờ hành chính', '06:00', '17:00', 110000, 0),
    (3, N'Giờ vàng tối', '17:00', '22:00', 160000, 1);

    INSERT INTO [dbo].[coupons] ([code], [discount_type], [discount_percent], [discount_amount], [max_discount], [min_order_amount], [valid_until], [usage_limit], [is_active]) VALUES
    ('CHAOBANMOI', 'PERCENT', 10, NULL, 50000, 100000, '2027-12-31', 500, 1),
    ('GIAM50K', 'FIXED', 0, 50000, NULL, 200000, '2027-12-31', 200, 1);
END
GO

-- =========================================================================
-- PHẦN MỞ RỘNG: ĐẦY ĐỦ 5 MÔN THỂ THAO, 100 CỤM SÂN (20 SÂN MỖI MÔN), 201 SÂN CON,
-- TỌA ĐỘ BẢN ĐỒ (LAT/LNG), BẢNG GIÁ, ẢNH SÂN & ĐƠN ĐẶT MẪU
-- =========================================================================
SET NOCOUNT ON;

IF COL_LENGTH('dbo.venues', 'latitude') IS NULL
  ALTER TABLE dbo.venues ADD latitude FLOAT NULL;
IF COL_LENGTH('dbo.venues', 'longitude') IS NULL
  ALTER TABLE dbo.venues ADD longitude FLOAT NULL;
GO

IF NOT EXISTS (SELECT 1 FROM dbo.sports WHERE slug = 'tennis')
  INSERT INTO dbo.sports (name, slug, description, icon)
  VALUES (N'Tennis', 'tennis', N'Sân quần vợt tiêu chuẩn mặt cứng Acrylic trong nhà và ngoài trời', N'🎾');

IF NOT EXISTS (SELECT 1 FROM dbo.sports WHERE slug = 'bong-ro')
  INSERT INTO dbo.sports (name, slug, description, icon)
  VALUES (N'Bóng rổ', 'bong-ro', N'Sân bóng rổ 3x3 và 5x5 mặt sàn gỗ và Acrylic tiêu chuẩn FIBA', N'🏀');
GO

DECLARE @owner1 INT = (SELECT TOP 1 id FROM dbo.users WHERE email = 'epu.arena@gmail.com');
IF @owner1 IS NULL SELECT TOP 1 @owner1 = id FROM dbo.users WHERE role_id = (SELECT TOP 1 id FROM dbo.roles WHERE name = 'ADMIN');
IF @owner1 IS NULL SELECT TOP 1 @owner1 = id FROM dbo.users ORDER BY id;
IF @owner1 IS NULL SET @owner1 = 1;

DECLARE @owner2 INT = (SELECT TOP 1 id FROM dbo.users WHERE email = 'hotungmau.badminton@gmail.com');
IF @owner2 IS NULL SELECT TOP 1 @owner2 = id FROM dbo.users WHERE id <> @owner1;
IF @owner2 IS NULL SET @owner2 = @owner1;

DECLARE @cust1  INT = ISNULL((SELECT TOP 1 id FROM dbo.users WHERE email = 'son.nguyen@gmail.com'), 4);
DECLARE @cust2  INT = ISNULL((SELECT TOP 1 id FROM dbo.users WHERE email = 'quang.nguyen@gmail.com'), 5);

DECLARE @spPick   INT = ISNULL((SELECT TOP 1 id FROM dbo.sports WHERE slug = 'pickleball'), 1);
DECLARE @spBad    INT = ISNULL((SELECT TOP 1 id FROM dbo.sports WHERE slug = 'cau-long'), 2);
DECLARE @spFoot   INT = ISNULL((SELECT TOP 1 id FROM dbo.sports WHERE slug IN ('bong-da-mini', 'bong-da')), 3);
DECLARE @spTennis INT = ISNULL((SELECT TOP 1 id FROM dbo.sports WHERE slug = 'tennis'), 4);
DECLARE @spBasket INT = ISNULL((SELECT TOP 1 id FROM dbo.sports WHERE slug = 'bong-ro'), 5);

DECLARE @v TABLE (
  owner_id INT, sport_id INT, name NVARCHAR(150), slug VARCHAR(150),
  address NVARCHAR(255), district NVARCHAR(100), description NVARCHAR(2000),
  phone VARCHAR(20), open_time VARCHAR(10), close_time VARCHAR(10),
  lat FLOAT, lng FLOAT, rating FLOAT, reviews INT
);

-- =========================================================================
-- DANH SÁCH 100 CỤM SÂN THỂ THAO ĐẦY ĐỦ 5 MÔN (MỖI MÔN 20 ĐỊA ĐIỂM)
-- =========================================================================
INSERT INTO @v VALUES (@owner1, @spPick, N'Cụm Sân Pickleball Điện Lực (EPU Arena)', 'epu-arena-pickleball', N'235 Hoàng Quốc Việt, Cổ Nhuế 1', N'Bắc Từ Liêm', N'Cụm 6 sân Pickleball tiêu chuẩn quốc tế USAPA, thảm thi đấu giảm chấn cao cấp, có mái che vòm thép.', '0987654321', '06:00', '23:00', 21.0468, 105.7852, 4.9, 48);
INSERT INTO @v VALUES (@owner2, @spPick, N'Pickleball Sunrise Cầu Giấy', 'pickleball-sunrise-cau-giay', N'88 Trần Thái Tông, Dịch Vọng Hậu', N'Cầu Giấy', N'4 sân Pickleball trong nhà điều hòa mát lạnh quanh năm, sàn chống trượt, có HLV chuyên nghiệp.', '0912345678', '06:00', '22:30', 21.0328, 105.7896, 4.8, 36);
INSERT INTO @v VALUES (@owner1, @spPick, N'Pickleball Mỹ Đình Arena', 'pickleball-my-dinh-arena', N'15 Lê Đức Thọ, Mỹ Đình 2', N'Nam Từ Liêm', N'6 sân Pickleball ngoài trời và có mái che, khán đài mini, bãi đỗ xe máy và ô tô cực rộng.', '0988776655', '05:30', '23:00', 21.0285, 105.7682, 4.7, 42);
INSERT INTO @v VALUES (@owner2, @spPick, N'Tây Hồ Pickleball & Social Club', 'tay-ho-pickleball-social-club', N'68 Đặng Thai Mai, Quảng An', N'Tây Hồ', N'5 sân Pickleball view hồ Tây lộng gió, mặt sân Cushion 8 lớp chuẩn PPA Tour, có quầy cafe cao cấp.', '0988112233', '05:30', '23:00', 21.0645, 105.824, 4.9, 64);
INSERT INTO @v VALUES (@owner1, @spPick, N'Pickleball Bách Khoa Arena', 'pickleball-bach-khoa-arena', N'40 Tạ Quang Bửu, Bách Khoa', N'Hai Bà Trưng', N'6 sân Pickleball mái che vòm thép cao 9m, đèn LED không chói, điểm giao lưu sôi động nhất khu Bách - Kinh - Xây.', '0977665544', '06:00', '23:00', 21.0042, 105.8476, 4.8, 52);
INSERT INTO @v VALUES (@owner2, @spPick, N'Pickleball Royal Hà Đông', 'pickleball-royal-ha-dong', N'210 Quang Trung, Hà Cầu', N'Hà Đông', N'5 sân thi đấu chuẩn quốc tế, phòng chờ máy lạnh, đỗ ô tô miễn phí ngay cửa sân.', '0966554433', '06:00', '22:30', 20.9685, 105.772, 4.6, 29);
INSERT INTO @v VALUES (@owner1, @spPick, N'The D7 Pickleball Club Mễ Trì', 'the-d7-pickleball-club-me-tri', N'KĐT Mễ Trì Hạ, Mễ Trì', N'Nam Từ Liêm', N'Cụm 4 sân thiết kế chuẩn giải đấu, có camera bắt lỗi vạch line tự động, phòng tắm nước nóng hiện đại.', '0934567890', '06:00', '23:00', 21.0145, 105.7812, 4.8, 38);
INSERT INTO @v VALUES (@owner2, @spPick, N'D-Pickleball Complex Trung Hòa', 'd-pickleball-complex-trung-hoa', N'117 Trần Duy Hưng, Trung Hòa', N'Cầu Giấy', N'Vị trí đắc địa ngay trung tâm Cầu Giấy, 4 sân thảm chuyên dụng êm chân, phù hợp giao lưu sau giờ làm việc.', '0945678901', '06:00', '23:00', 21.0085, 105.7995, 4.7, 45);
INSERT INTO @v VALUES (@owner1, @spPick, N'Pickleball Keng Club Ba Đình', 'pickleball-keng-club-ba-dinh', N'10 Trấn Vũ, Quán Thánh', N'Ba Đình', N'Sân chơi thể thao phong cách trẻ trung bên hồ Trúc Bạch, có cho thuê vợt xịn Selkirk, Franklin.', '0922334455', '06:00', '22:30', 21.0425, 105.839, 4.9, 56);
INSERT INTO @v VALUES (@owner2, @spPick, N'Sân Pickleball Thăng Long Đống Đa', 'san-pickleball-thang-long-dong-da', N'102 Thái Thịnh, Thịnh Quang', N'Đống Đa', N'3 sân trong nhà trần cao thoáng, ánh sáng LED chuẩn 750 Lux, dịch vụ giải khát và căng vợt tại chỗ.', '0911223388', '06:00', '23:00', 21.0115, 105.8195, 4.6, 31);
INSERT INTO @v VALUES (@owner1, @spPick, N'Pickleball Thanh Xuân Central', 'pickleball-thanh-xuan-central', N'282 Nguyễn Huy Tưởng, Thanh Xuân Trung', N'Thanh Xuân', N'Cụm sân có mái che di động hiện đại, không gian rộng rãi, bảo vệ trông xe chu đáo.', '0933221100', '05:30', '23:00', 20.9982, 105.8042, 4.7, 34);
INSERT INTO @v VALUES (@owner2, @spPick, N'Sân Pickleball Eco Green Nguyễn Xiển', 'san-pickleball-eco-green-nguyen-xien', N'286 Nguyễn Xiển, Tân Triều', N'Thanh Xuân', N'Nằm trong khuôn viên xanh mát, 4 sân thi đấu thoáng đãng, mặt sân Acrylic 8 lớp cao cấp.', '0989001122', '06:00', '22:30', 20.9855, 105.8085, 4.8, 41);
INSERT INTO @v VALUES (@owner1, @spPick, N'Pickleball Gamuda City Hoàng Mai', 'pickleball-gamuda-city-hoang-mai', N'KĐT Gamuda Gardens, Trần Phú', N'Hoàng Mai', N'Không gian resort xanh mát, cụm 5 sân tiêu chuẩn quốc tế, hồ bơi và khu ẩm thực liền kề.', '0901234567', '06:00', '22:00', 20.9712, 105.8645, 4.9, 55);
INSERT INTO @v VALUES (@owner2, @spPick, N'Vinhomes Riverside Pickleball Club', 'vinhomes-riverside-pickleball-club', N'KĐT Vinhomes Riverside, Việt Hưng', N'Long Biên', N'Cụm sân đẳng cấp 5 sao bên kênh đào sinh thái, trang thiết bị tối tân, dịch vụ chuyên nghiệp.', '0912999888', '06:00', '22:30', 21.0515, 105.908, 5, 72);
INSERT INTO @v VALUES (@owner1, @spPick, N'Sân Pickleball An Khánh Golden Silk', 'san-pickleball-an-khanh-golden-silk', N'KĐT Nam An Khánh, An Khánh', N'Hoài Đức', N'Cụm 4 sân rộng rãi không gian mở, bãi đỗ xe không giới hạn, giá thuê cực kỳ hợp lý cho hội nhóm.', '0978112233', '05:30', '22:30', 20.9995, 105.7315, 4.6, 25);
INSERT INTO @v VALUES (@owner2, @spPick, N'Sân Pickleball Công Viên Cầu Giấy', 'san-pickleball-cong-vien-cau-giay', N'Phố Thành Thái, Dịch Vọng', N'Cầu Giấy', N'Nằm ngay cạnh công viên hồ điều hòa, không khí trong lành, mặt sân mới nâng cấp năm 2026.', '0967889900', '05:30', '23:00', 21.0298, 105.7925, 4.8, 49);
INSERT INTO @v VALUES (@owner1, @spPick, N'Sân Pickleball Ocean Park Gia Lâm', 'san-pickleball-ocean-park-gia-lam', N'KĐT Vinhomes Ocean Park, Đa Tốn', N'Gia Lâm', N'Hệ thống sân Pickleball phong cách biển hồ, đầy đủ tiện ích thể thao gym, bơi, cafe xung quanh.', '0983445566', '06:00', '22:30', 20.9935, 105.9455, 4.9, 67);
INSERT INTO @v VALUES (@owner2, @spPick, N'Sân Pickleball Đảo Ngọc Trúc Bạch', 'san-pickleball-dao-ngoc-truc-bach', N'18 Ngũ Xã, Trúc Bạch', N'Ba Đình', N'Vị trí độc đáo giữa lòng phố cổ Ba Đình, mặt sân êm ái, câu lạc bộ quy tụ nhiều tay vợt phong trào kỳ cựu.', '0904556677', '06:00', '22:00', 21.0455, 105.842, 4.7, 39);
INSERT INTO @v VALUES (@owner1, @spPick, N'Smart City Pickleball Hub', 'smart-city-pickleball-hub', N'KĐT Vinhomes Smart City, Tây Mỗ', N'Nam Từ Liêm', N'Công viên thể thao quy mô lớn nhất phía Tây, 6 sân Pickleball đèn LED cao áp chuẩn thi đấu.', '0915667788', '05:30', '23:00', 21.0055, 105.7485, 4.9, 58);
INSERT INTO @v VALUES (@owner2, @spPick, N'Sân Pickleball Ciputra Club Nam Thăng Long', 'san-pickleball-ciputra-club-nam-thang-long', N'KĐT Ciputra, Xuân Đỉnh', N'Bắc Từ Liêm', N'Sân bóng nằm trong khuôn viên Ciputra Club sang trọng, mặt sân Cushion chống chấn động bảo vệ khớp gối.', '0926778899', '06:00', '22:30', 21.0825, 105.7945, 4.9, 43);
INSERT INTO @v VALUES (@owner1, @spBad, N'CLB Cầu Lông Hồ Tùng Mậu', 'clb-cau-long-ho-tung-mau', N'126 Hồ Tùng Mậu, Mai Dịch', N'Cầu Giấy', N'8 sân thảm Taraflex dày 4.5mm, trần cao 11m thoáng mát, không chói đèn, đỗ ô tô thoải mái.', '0912345678', '05:30', '23:00', 21.0375, 105.7745, 4.8, 35);
INSERT INTO @v VALUES (@owner2, @spBad, N'CLB Cầu Lông Thanh Xuân Smash', 'clb-cau-long-thanh-xuan-smash', N'72 Nguyễn Trãi, Thượng Đình', N'Thanh Xuân', N'6 sân cầu lông thảm PVC, đèn LED chống chói, có cho thuê vợt và bán cầu thi đấu tại chỗ.', '0987654321', '06:00', '23:00', 20.9988, 105.8145, 4.5, 40);
INSERT INTO @v VALUES (@owner1, @spBad, N'Nhà Thi Đấu Cầu Lông Hoàng Cầu', 'nha-thi-dau-cau-long-hoang-cau', N'25 Hoàng Cầu, Ô Chợ Dừa', N'Đống Đa', N'5 sân tiêu chuẩn thi đấu, trần cao 10m, thông gió tốt, thường xuyên tổ chức giải phong trào.', '0912345678', '06:00', '22:30', 21.0168, 105.8224, 4.8, 33);
INSERT INTO @v VALUES (@owner2, @spBad, N'CLB Cầu Lông Ciputra Tây Hồ', 'clb-cau-long-ciputra-tay-ho', N'Khu đô thị Nam Thăng Long, Phú Thượng', N'Tây Hồ', N'6 sân thảm Yonex tiêu chuẩn quốc tế BWF, hệ thống điều hòa trung tâm và phòng tắm nóng lạnh.', '0933445566', '06:00', '22:30', 21.0795, 105.8035, 4.9, 51);
INSERT INTO @v VALUES (@owner1, @spBad, N'Sân Cầu Lông Đền Lừ Arena', 'san-cau-long-den-lu-arena', N'Công viên Hồ Đền Lừ, Hoàng Văn Thụ', N'Hoàng Mai', N'5 sân cầu lông trong nhà thoáng rộng, mặt thảm Taraflex êm chân, giá ưu đãi cho học sinh sinh viên.', '0944556677', '05:30', '22:30', 20.984, 105.8585, 4.6, 28);
INSERT INTO @v VALUES (@owner2, @spBad, N'CLB Cầu Lông ĐH Sư Phạm Hà Nội', 'clb-cau-long-dh-su-pham-ha-noi', N'136 Xuân Thủy, Dịch Vọng Hậu', N'Cầu Giấy', N'Nhà thi đấu trường ĐH Sư Phạm, 6 sân thảm chống trượt chuẩn, khán đài 500 chỗ, gửi xe tiện lợi.', '0912001144', '06:00', '22:30', 21.0365, 105.783, 4.7, 44);
INSERT INTO @v VALUES (@owner1, @spBad, N'Sân Cầu Lông Victor Nghĩa Tân', 'san-cau-long-victor-nghia-tan', N'10 Tô Hiệu, Nghĩa Tân', N'Cầu Giấy', N'Sân cầu lông chuyên nghiệp thương hiệu Victor, mặt thảm chính hãng đàn hồi cao, có căn tin mát lạnh.', '0978990011', '05:30', '23:00', 21.042, 105.794, 4.8, 39);
INSERT INTO @v VALUES (@owner2, @spBad, N'CLB Cầu Lông Nhà Thi Đấu Cầu Giấy', 'clb-cau-long-ntd-cau-giay', N'35 Trần Quý Kiên, Dịch Vọng', N'Cầu Giấy', N'Trung tâm thể dục thể thao quận Cầu Giấy, 8 sân thảm Taraflex đạt chuẩn thi đấu quốc gia.', '0903221199', '06:00', '22:30', 21.035, 105.7915, 4.9, 62);
INSERT INTO @v VALUES (@owner1, @spBad, N'Sân Cầu Lông Cung Điền Kinh Mỹ Đình', 'san-cau-long-cung-dien-kinh-my-dinh', N'Trần Hữu Dực, Mỹ Đình 1', N'Nam Từ Liêm', N'Cung thi đấu đỉnh cao trong nhà, trần vòm cao 15m không gió lùa, hệ thống đèn chiếu chuẩn Olympic.', '0944112233', '06:00', '22:00', 21.0265, 105.761, 4.9, 54);
INSERT INTO @v VALUES (@owner2, @spBad, N'CLB Cầu Lông Học Viện Báo Chí', 'clb-cau-long-hoc-vien-bao-chi', N'36 Xuân Thủy, Dịch Vọng Hậu', N'Cầu Giấy', N'4 sân trong nhà không gian ấm cúng, hội tụ các bạn trẻ đam mê cầu lông và câu lạc bộ sinh viên.', '0988665544', '06:00', '22:00', 21.0358, 105.7875, 4.6, 31);
INSERT INTO @v VALUES (@owner1, @spBad, N'Sân Cầu Lông Đại Học Ngoại Thương', 'san-cau-long-dh-ngoai-thuong', N'91 Chùa Láng, Láng Thượng', N'Đống Đa', N'Nhà thi đấu FTU khang trang sạch đẹp, sàn thảm mới, quạt công nghiệp mát rượi, đỗ xe an toàn.', '0933556677', '06:00', '22:30', 21.0235, 105.8055, 4.7, 40);
INSERT INTO @v VALUES (@owner2, @spBad, N'CLB Cầu Lông Nhà Thi Đấu Ba Đình', 'clb-cau-long-ntd-ba-dinh', N'115 Quán Thánh, Quán Thánh', N'Ba Đình', N'Sân cầu lông trung tâm quận Ba Đình, cơ sở vật chất hiện đại, có lớp dạy cầu lông từ cơ bản đến nâng cao.', '0904112288', '05:30', '22:30', 21.041, 105.836, 4.8, 47);
INSERT INTO @v VALUES (@owner1, @spBad, N'Sân Cầu Lông Phúc Xá Ba Đình', 'san-cau-long-phuc-xa-ba-dinh', N'33 Tân Ấp, Phúc Xá', N'Ba Đình', N'4 sân cầu lông giá bình dân gần cầu Long Biên, không gian thoáng đãng, phục vụ nhiệt tình.', '0966443322', '06:00', '22:00', 21.0485, 105.848, 4.5, 26);
INSERT INTO @v VALUES (@owner2, @spBad, N'Sân Cầu Lông Hai Bà Trưng Minh Khai', 'san-cau-long-hbt-minh-khai', N'458 Minh Khai, Vĩnh Tuy', N'Hai Bà Trưng', N'Khu liên hợp thể thao gần Times City, 5 sân thảm mới coong, phòng tắm nước nóng đầy đủ.', '0915223344', '06:00', '23:00', 20.9985, 105.867, 4.8, 43);
INSERT INTO @v VALUES (@owner1, @spBad, N'Sân Cầu Lông ĐH Bách Khoa Hà Nội', 'san-cau-long-dh-bach-khoa', N'1 Đại Cồ Việt, Bách Khoa', N'Hai Bà Trưng', N'Nhà thi đấu Bách Khoa huyền thoại, 8 sân chuẩn thi đấu sinh viên toàn quốc, giá cực tốt.', '0977119988', '06:00', '22:30', 21.0055, 105.845, 4.7, 59);
INSERT INTO @v VALUES (@owner2, @spBad, N'Sân Cầu Lông KĐT Định Công', 'san-cau-long-kdt-dinh-cong', N'Trần Điền, Định Công', N'Hoàng Mai', N'Cụm 4 sân cầu lông trong khu đô thị yên tĩnh, mặt sân bảo dưỡng định kỳ hàng tháng.', '0922889900', '05:30', '22:30', 20.9875, 105.8365, 4.6, 33);
INSERT INTO @v VALUES (@owner1, @spBad, N'Sân Cầu Lông Nhà Thi Đấu Hà Đông', 'san-cau-long-ntd-ha-dong', N'182 Quang Trung, Hà Cầu', N'Hà Đông', N'Nhà thi đấu trung tâm Hà Đông, trần vòm thép cao ráo, hệ thống đèn led bảo vệ mắt vận động viên.', '0984556677', '06:00', '22:30', 20.9715, 105.7765, 4.7, 41);
INSERT INTO @v VALUES (@owner2, @spBad, N'Sân Cầu Lông Văn Quán Badminton Club', 'san-cau-long-van-quan-club', N'KĐT Văn Quán, Phúc La', N'Hà Đông', N'5 sân thảm đỏ Taraflex cao cấp quanh hồ Văn Quán mát mẻ, có phòng thay đồ và quầy nước ngọt ngào.', '0919334455', '05:30', '23:00', 20.9785, 105.791, 4.8, 48);
INSERT INTO @v VALUES (@owner1, @spBad, N'Sân Cầu Lông Bồ Đề Long Biên', 'san-cau-long-bo-de-long-bien', N'128 Bồ Đề, Bồ Đề', N'Long Biên', N'Sân cầu lông ven đê thoáng gió, 4 sân thảm chuyên dụng, chỗ đỗ xe thoải mái cho cả ô tô.', '0906223311', '06:00', '22:30', 21.0345, 105.8715, 4.6, 30);
INSERT INTO @v VALUES (@owner2, @spBad, N'Sân Cầu Lông Thạch Bàn Arena', 'san-cau-long-thach-ban-arena', N'68 Cổ Linh, Thạch Bàn', N'Long Biên', N'Gần Aeon Mall Long Biên, 6 sân thảm thi đấu chuẩn Yonex, cơ sở vật chất mới tinh, phục vụ tận tâm.', '0938778899', '05:30', '23:00', 21.0185, 105.9035, 4.9, 53);
INSERT INTO @v VALUES (@owner1, @spFoot, N'Tổ Hợp Sân Bóng Mini Thành Phát', 'san-bong-mini-thanh-phat', N'2 Hoàng Minh Giám, Trung Hòa', N'Cầu Giấy', N'4 sân cỏ nhân tạo 5 và 7 người, đèn LED chống lóa, có phòng thay đồ và dịch vụ quay phát trực tiếp.', '0987654321', '06:00', '23:30', 21.0065, 105.7982, 4.7, 52);
INSERT INTO @v VALUES (@owner2, @spFoot, N'Sân Bóng Mini Mỹ Đình Stadium', 'san-bong-mini-my-dinh-stadium', N'Đường Lê Quang Đạo, Mỹ Đình 1', N'Nam Từ Liêm', N'5 sân cỏ nhân tạo chuẩn FIFA, mặt cỏ êm, hệ thống thoát nước ngầm siêu tốc không đọng vũng.', '0912345678', '06:00', '23:30', 21.0188, 105.7642, 4.8, 68);
INSERT INTO @v VALUES (@owner1, @spFoot, N'Sân Bóng Mini Khâm Thiên', 'san-bong-mini-kham-thien', N'120 Khâm Thiên, Trung Phụng', N'Đống Đa', N'3 sân cỏ nhân tạo 5 người giữa trung tâm phố cổ, giá mềm, phù hợp đá giao lưu sau giờ làm việc.', '0987654321', '16:00', '23:30', 21.0182, 105.8365, 4.5, 27);
INSERT INTO @v VALUES (@owner2, @spFoot, N'Sân Bóng Cỏ Nhân Tạo Nguyễn Trãi', 'san-bong-co-nhan-tao-nguyen-trai', N'300 Nguyễn Trãi, Thanh Xuân Trung', N'Thanh Xuân', N'4 sân cỏ nhân tạo 7 người, hệ thống đèn 6 cột cao áp, có bãi giữ xe máy và ô tô an toàn miễn phí.', '0912345678', '06:00', '23:00', 20.9922, 105.8045, 4.6, 36);
INSERT INTO @v VALUES (@owner1, @spFoot, N'Tổ Hợp Sân Bóng Đầm Hồng', 'to-hop-san-bong-dam-hong', N'93 Hoàng Văn Thái, Khương Trung', N'Thanh Xuân', N'5 sân bóng 7 người mặt cỏ kim cương mới thay 100%, hệ thống thoát nước siêu tốc, khán đài có mái che.', '0911223344', '06:00', '23:30', 20.9965, 105.8255, 4.8, 55);
INSERT INTO @v VALUES (@owner2, @spFoot, N'Sân Bóng Mini Đại Học Thủy Lợi', 'san-bong-mini-dh-thuy-loi', N'175 Tây Sơn, Trung Liệt', N'Đống Đa', N'Sân bóng vận động ĐH Thủy Lợi, mặt cỏ chất lượng thi đấu SV-League, đèn chiếu sáng cực mạnh.', '0943221100', '06:00', '23:00', 21.0085, 105.8245, 4.7, 48);
INSERT INTO @v VALUES (@owner1, @spFoot, N'Sân Bóng Cỏ Nhân Tạo KTX Mễ Trì', 'san-bong-ktx-me-tri', N'182 Lương Thế Vinh, Thanh Xuân Bắc', N'Thanh Xuân', N'Cụm 3 sân 7 người nằm trong khuôn viên KTX Mễ Trì, không khí thể thao náo nhiệt, giá hợp lý.', '0975667788', '06:00', '23:00', 20.9955, 105.794, 4.6, 39);
INSERT INTO @v VALUES (@owner2, @spFoot, N'Sân Bóng Mini Cầu Giấy Dịch Vọng', 'san-bong-mini-cg-dich-vong', N'Đường Trần Thái Tông, Dịch Vọng', N'Cầu Giấy', N'Vị trí thuận tiện giữa lòng Cầu Giấy, cỏ mới thay xanh mướt, lưới chắn bóng cao đảm bảo an toàn.', '0988223399', '06:00', '23:30', 21.0315, 105.791, 4.7, 46);
INSERT INTO @v VALUES (@owner1, @spFoot, N'Sân Bóng Cỏ Nhân Tạo Trung Kính Hạ', 'san-bong-trung-kinh-ha', N'Ngõ 43 Trung Kính, Trung Hòa', N'Cầu Giấy', N'4 sân 7 người rộng rãi, có khán đài mini cho cổ động viên, căn tin phục vụ giải khát chu đáo.', '0912445566', '06:00', '23:00', 21.0165, 105.796, 4.6, 34);
INSERT INTO @v VALUES (@owner2, @spFoot, N'Sân Bóng Mini Mic An Khánh', 'san-bong-mini-mic-an-khanh', N'KĐT Nam An Khánh, An Khánh', N'Hoài Đức', N'Không gian ngoại thành thoáng mát, cụm 6 sân cỏ nhân tạo chuẩn kích thước, bãi đỗ ô tô bao la.', '0966778811', '06:00', '23:00', 20.996, 105.735, 4.8, 42);
INSERT INTO @v VALUES (@owner1, @spFoot, N'Sân Bóng Cỏ Nhân Tạo Cổ Nhuế', 'san-bong-co-nhan-tao-co-nhue', N'Đường Cổ Nhuế, Cổ Nhuế 2', N'Bắc Từ Liêm', N'Sân bóng cỏ nhân tạo chất lượng tốt khu vực Bắc Từ Liêm, giá cả cạnh tranh, cho mượn áo pitch miễn phí.', '0904889911', '06:00', '23:00', 21.0615, 105.7725, 4.5, 29);
INSERT INTO @v VALUES (@owner2, @spFoot, N'Sân Bóng Mini Học Viện Cảnh Sát', 'san-bong-hv-canh-sat', N'Cổ Nhuế 2, Bắc Từ Liêm', N'Bắc Từ Liêm', N'Sân bóng sạch đẹp trong khuôn viên Học Viện Cảnh Sát Nhân Dân, an ninh trật tự tuyệt đối an toàn.', '0979334422', '06:00', '22:30', 21.0665, 105.768, 4.7, 37);
INSERT INTO @v VALUES (@owner1, @spFoot, N'Sân Bóng Mini Phúc Xá Ven Sông Hồng', 'san-bong-phuc-xa-song-hong', N'Ngõ 1 Phúc Xá, Ba Đình', N'Ba Đình', N'Tận hưởng gió sông Hồng mát rượi khi chơi bóng, 3 sân cỏ nhân tạo 7 người đèn chiếu sáng hiện đại.', '0936112288', '06:00', '23:30', 21.046, 105.852, 4.6, 33);
INSERT INTO @v VALUES (@owner2, @spFoot, N'Sân Bóng Cỏ Nhân Tạo Hồ Tây Nhật Chiêu', 'san-bong-nhat-chieu-tay-ho', N'Nhật Chiêu, Nhật Tân', N'Tây Hồ', N'Cụm sân bóng sát mép nước Hồ Tây thơ mộng, mặt sân êm ái, bãi gửi xe thông thoáng.', '0918776655', '06:00', '23:30', 21.0725, 105.819, 4.9, 63);
INSERT INTO @v VALUES (@owner1, @spFoot, N'Sân Bóng Mini An Dương Ba Đình', 'san-bong-an-duong-ba-dinh', N'Ngõ 76 An Dương, Yên Phụ', N'Tây Hồ', N'Sân bóng mini mặt cỏ chuẩn, hạt cao su trải đều chống lật cổ chân, dịch vụ nước đá chu đáo.', '0981556633', '06:00', '23:00', 21.0545, 105.8385, 4.6, 30);
INSERT INTO @v VALUES (@owner2, @spFoot, N'Sân Bóng Mini Vĩnh Tuy Times City', 'san-bong-vinh-tuy-times-city', N'Ngõ 622 Minh Khai, Vĩnh Tuy', N'Hai Bà Trưng', N'4 sân 7 người nằm liền kề KĐT Times City, địa điểm đá bóng quen thuộc của giới văn phòng quận HBT.', '0902446688', '06:00', '23:30', 20.997, 105.869, 4.7, 49);
INSERT INTO @v VALUES (@owner1, @spFoot, N'Sân Bóng Cỏ Nhân Tạo ĐH Y Hà Nội', 'san-bong-dh-y-ha-noi', N'1 Tôn Thất Tùng, Kim Liên', N'Đống Đa', N'Sân bóng trung tâm ĐH Y Hà Nội, mặt sân cỏ nhân tạo mới thay, đèn LED sáng trưng không góc chết.', '0974889955', '06:00', '23:00', 21.004, 105.832, 4.8, 57);
INSERT INTO @v VALUES (@owner2, @spFoot, N'Sân Bóng Mini Kim Giang Hoàng Mai', 'san-bong-kim-giang-hoang-mai', N'Ngõ 120 Kim Giang, Đại Kim', N'Hoàng Mai', N'Cụm 4 sân 7 người mặt cỏ dày dặn, giá mềm, phục vụ trà đá miễn phí cho các đội bóng giao hữu.', '0963112277', '06:00', '23:00', 20.978, 105.8185, 4.5, 35);
INSERT INTO @v VALUES (@owner1, @spFoot, N'Sân Bóng Cỏ Nhân Tạo Tân Triều', 'san-bong-tan-trieu-ha-dong', N'Đường Chiến Thắng, Tân Triều', N'Hà Đông', N'Khu vực giáp ranh Thanh Xuân và Hà Đông, giao thông thuận tiện, cỏ nhân tạo đạt chuẩn châu Âu.', '0985221144', '06:00', '23:30', 20.9765, 105.7965, 4.7, 44);
INSERT INTO @v VALUES (@owner2, @spFoot, N'Sân Bóng Mini Sài Đồng Long Biên', 'san-bong-sai-dong-long-bien', N'Phố Sài Đồng, Phúc Đồng', N'Long Biên', N'5 sân bóng cỏ nhân tạo 7 người mặt cỏ mịn êm, có hệ thống phun sương làm mát vào mùa hè.', '0914332211', '06:00', '23:00', 21.038, 105.9015, 4.8, 50);
INSERT INTO @v VALUES (@owner1, @spTennis, N'Cụm Sân Tennis Quần Ngựa Ba Đình', 'cum-san-tennis-quan-ngua-ba-dinh', N'30 Văn Cao, Liễu Giai', N'Ba Đình', N'4 sân Tennis tiêu chuẩn ATP mặt cứng US Open, có mái che và dàn đèn cao áp chống lóa mắt.', '0909123123', '06:00', '22:30', 21.0382, 105.8152, 4.8, 37);
INSERT INTO @v VALUES (@owner2, @spTennis, N'Sân Tennis Vinhomes Long Biên Club', 'san-tennis-vinhomes-long-bien-club', N'KĐT Việt Hưng, Phúc Lợi', N'Long Biên', N'4 sân Tennis ngoài trời không gian sinh thái mát rượi, có máy bắn bóng tự động và phòng thay đồ 5 sao.', '0909456456', '06:00', '22:00', 21.0525, 105.9085, 4.9, 31);
INSERT INTO @v VALUES (@owner1, @spTennis, N'Cụm Sân Quần Vợt Dịch Vọng Cầu Giấy', 'cum-san-quan-vot-dich-vong', N'Phố Dịch Vọng Hậu, Dịch Vọng', N'Cầu Giấy', N'Cụm 4 sân quần vợt mặt sân chuẩn giải Grand Slam, đội ngũ nhặt bóng (ball boy) chuyên nghiệp chu đáo.', '0981002233', '05:30', '22:30', 21.0345, 105.787, 4.8, 45);
INSERT INTO @v VALUES (@owner2, @spTennis, N'Sân Tennis Quan Hoa Cầu Giấy', 'san-tennis-quan-hoa-cau-giay', N'Ngõ 165 Cầu Giấy, Quan Hoa', N'Cầu Giấy', N'Sân quần vợt có mái che kiên cố, không ngại mưa nắng, có quầy giải khát và căng cước vợt lấy ngay.', '0912334466', '06:00', '22:30', 21.036, 105.8015, 4.7, 38);
INSERT INTO @v VALUES (@owner1, @spTennis, N'Sân Tennis Khách Sạn Thắng Lợi Tây Hồ', 'san-tennis-ks-thang-loi', N'200 Yên Phụ, Yên Phụ', N'Tây Hồ', N'Sân tennis ven hồ Tây view cực đẹp, thoáng mát, dịch vụ chuẩn khách sạn quốc tế cao cấp.', '0934112288', '06:00', '22:00', 21.0585, 105.8335, 4.9, 52);
INSERT INTO @v VALUES (@owner2, @spTennis, N'Sân Tennis Công Viên Nước Hồ Tây', 'san-tennis-cong-vien-nuoc-ho-tay', N'614 Lạc Long Quân, Nhật Tân', N'Tây Hồ', N'3 sân tennis ngoài trời không khí trong lành lộng gió, đèn chiếu cao áp đêm phục vụ các tay vợt.', '0966442211', '05:30', '22:30', 21.0715, 105.816, 4.7, 36);
INSERT INTO @v VALUES (@owner1, @spTennis, N'Sân Tennis Ciputra Hà Nội', 'san-tennis-ciputra-ha-noi', N'KĐT Nam Thăng Long, Phú Thượng', N'Tây Hồ', N'Sân quần vợt chuẩn quốc tế trong KĐT Ciputra, thảm nảy chuẩn đều, bãi đỗ xe an toàn.', '0977885544', '06:00', '22:30', 21.081, 105.801, 4.9, 59);
INSERT INTO @v VALUES (@owner2, @spTennis, N'Sân Tennis Khu Thể Thao Mỹ Đình', 'san-tennis-khu-the-thao-my-dinh', N'Lê Đức Thọ, Mỹ Đình 1', N'Nam Từ Liêm', N'Cụm 6 sân quần vợt thi đấu SEA Games, mặt sân chuẩn quốc tế nảy bóng tuyệt đỉnh.', '0903889922', '05:30', '23:00', 21.0235, 105.7655, 4.8, 63);
INSERT INTO @v VALUES (@owner1, @spTennis, N'Sân Tennis KĐT Mễ Trì Sông Đà', 'san-tennis-me-tri-song-da', N'Phạm Hùng, Mễ Trì', N'Nam Từ Liêm', N'Đối diện tòa nhà Keangnam 72 tầng, 3 sân tennis mặt cứng hiện đại, có giáo viên dạy bài bản.', '0915334477', '06:00', '22:30', 21.016, 105.7805, 4.7, 40);
INSERT INTO @v VALUES (@owner2, @spTennis, N'Sân Tennis Trường ĐH Thể Dục Thể Thao', 'san-tennis-dh-tdtt', N'Cổ Nhuế 1, Bắc Từ Liêm', N'Bắc Từ Liêm', N'Cơ sở đào tạo thể thao chuyên nghiệp, mặt sân nảy êm tay, giá thuê cực tốt cho phong trào.', '0948221199', '05:30', '22:00', 21.049, 105.779, 4.6, 32);
INSERT INTO @v VALUES (@owner1, @spTennis, N'Sân Tennis Bộ Công An Phạm Văn Đồng', 'san-tennis-bca-pham-van-dong', N'47 Phạm Văn Đồng, Mai Dịch', N'Cầu Giấy', N'Sân thể thao kiên cố có mái che, an ninh trật tự tuyệt đối, mặt sân vừa phủ sơn mới.', '0989556611', '06:00', '22:30', 21.0425, 105.778, 4.8, 47);
INSERT INTO @v VALUES (@owner2, @spTennis, N'Sân Tennis Nhà Khách Bộ Quốc Phòng', 'san-tennis-bqp-pham-ngu-lao', N'33A Phạm Ngũ Lão, Phan Chu Trinh', N'Hoàn Kiếm', N'Vị trí hiếm hoi ngay trung tâm quận Hoàn Kiếm gần Nhà Hát Lớn, sân đẹp, cây xanh râm mát.', '0904332277', '06:00', '22:00', 21.0245, 105.859, 4.9, 54);
INSERT INTO @v VALUES (@owner1, @spTennis, N'Sân Tennis Cung Hữu Nghị Việt Xô', 'san-tennis-cung-viet-xo', N'91 Trần Hưng Đạo, Hoàn Kiếm', N'Hoàn Kiếm', N'Điểm đến quen thuộc của các tay vợt phố cổ, giao thông thuận tiện, có chỗ đỗ ô tô rộng rãi.', '0913889900', '06:00', '22:30', 21.0225, 105.8455, 4.7, 41);
INSERT INTO @v VALUES (@owner2, @spTennis, N'Sân Tennis Công Viên Tuổi Trẻ', 'san-tennis-cv-tuoi-tre-hbt', N'99 Võ Thị Sáu, Thanh Nhàn', N'Hai Bà Trưng', N'4 sân tennis ven hồ Tuổi Trẻ, không gian rộng rãi trong lành, dàn đèn led mới thay sáng rực.', '0968112233', '05:30', '23:00', 21.0065, 105.854, 4.8, 48);
INSERT INTO @v VALUES (@owner1, @spTennis, N'Sân Tennis TT Văn Hóa Đống Đa', 'san-tennis-ttvh-dong-da', N'22 Đặng Tiến Đông, Trung Liệt', N'Đống Đa', N'Nằm cạnh gò Đống Đa, 3 sân tennis mặt cứng chất lượng cao, có phòng tắm nóng lạnh đầy đủ.', '0973445588', '06:00', '22:30', 21.014, 105.821, 4.6, 35);
INSERT INTO @v VALUES (@owner2, @spTennis, N'Sân Tennis Đại Học Thủy Lợi', 'san-tennis-dh-thuy-loi', N'175 Tây Sơn, Trung Liệt', N'Đống Đa', N'Sân tennis có mái che vòm cao 12m, không bị chói nắng, thoát gió tự nhiên rất mát.', '0925778899', '06:00', '22:30', 21.009, 105.825, 4.8, 43);
INSERT INTO @v VALUES (@owner1, @spTennis, N'Sân Tennis Bệnh Viện Bạch Mai', 'san-tennis-bv-bach-mai', N'78 Giải Phóng, Phương Mai', N'Đống Đa', N'Sân tennis khuôn viên rộng, không gian yên tĩnh, mặt sân bảo trì thường xuyên đạt chuẩn.', '0984112266', '05:30', '22:00', 21.0015, 105.8395, 4.6, 28);
INSERT INTO @v VALUES (@owner2, @spTennis, N'Sân Tennis TT Thể Thao Thanh Xuân', 'san-tennis-tt-thanh-xuan', N'166 Khuất Duy Tiến, Nhân Chính', N'Thanh Xuân', N'4 sân tennis tiêu chuẩn thi đấu nằm tại ngã tư Khuất Duy Tiến, bãi đỗ xe ô tô cực rộng rãi.', '0908221144', '05:30', '23:00', 20.9975, 105.7985, 4.7, 49);
INSERT INTO @v VALUES (@owner1, @spTennis, N'Sân Tennis Nhà Thi Đấu Hà Đông', 'san-tennis-ntd-ha-dong', N'182 Quang Trung, Hà Cầu', N'Hà Đông', N'3 sân tennis mặt cứng hiện đại của trung tâm Hà Đông, phục vụ câu lạc bộ và khách vãng lai.', '0919445588', '06:00', '22:30', 20.972, 105.7755, 4.6, 34);
INSERT INTO @v VALUES (@owner2, @spTennis, N'Sân Tennis Bán Đảo Linh Đàm', 'san-tennis-linh-dam-hoang-mai', N'KĐT Bán Đảo Linh Đàm, Hoàng Liệt', N'Hoàng Mai', N'4 sân tennis bốn bề lộng gió hồ Linh Đàm, không khí cực kỳ trong lành, giá thuê hợp lý.', '0937667799', '05:30', '22:30', 20.9675, 105.829, 4.8, 51);
INSERT INTO @v VALUES (@owner1, @spBasket, N'Hanoi Hoop Arena - Bóng Rổ Chuyên Nghiệp', 'hanoi-hoop-arena-bong-ro', N'18 Phạm Hùng, Mỹ Đình 2', N'Nam Từ Liêm', N'3 sân bóng rổ trong nhà sàn gỗ Maple tiêu chuẩn FIBA, bảng điểm điện tử, máy lạnh 24/7.', '0988776655', '07:00', '22:30', 21.0298, 105.7795, 4.9, 58);
INSERT INTO @v VALUES (@owner2, @spBasket, N'Sân Bóng Rổ Streetball Bách Khoa', 'san-bong-ro-streetball-bach-khoa', N'1 Đại Cồ Việt, Bách Khoa', N'Hai Bà Trưng', N'4 sân bóng rổ 3x3 và 5x5 mặt sơn Acrylic ngoài trời cực chất, đèn chiếu sáng đêm phục vụ giao lưu.', '0977889900', '06:00', '23:00', 21.0068, 105.8435, 4.7, 34);
INSERT INTO @v VALUES (@owner1, @spBasket, N'Sân Bóng Rổ Cung Điền Kinh Mỹ Đình', 'san-bong-ro-cung-dien-kinh-my-dinh', N'Trần Hữu Dực, Mỹ Đình 1', N'Nam Từ Liêm', N'Sân bóng rổ trong nhà sàn gỗ nhập khẩu cao cấp, rổ bóng thủy tinh cường lực điều chỉnh độ cao.', '0944889911', '06:30', '22:30', 21.027, 105.762, 4.9, 50);
INSERT INTO @v VALUES (@owner2, @spBasket, N'Sân Bóng Rổ Nhà Thi Đấu Cầu Giấy', 'san-bong-ro-ntd-cau-giay', N'35 Trần Quý Kiên, Dịch Vọng', N'Cầu Giấy', N'Sân bóng rổ tiêu chuẩn thi đấu quận Cầu Giấy, tổ chức nhiều giải bóng rổ học sinh sinh viên Hà Nội.', '0903112244', '06:00', '22:30', 21.0355, 105.792, 4.8, 46);
INSERT INTO @v VALUES (@owner1, @spBasket, N'CLB Bóng Rổ Dịch Vọng Thăng Long', 'clb-bong-ro-dich-vong-thang-long', N'Phố Thành Thái, Dịch Vọng', N'Cầu Giấy', N'Sân bóng rổ ngoài trời mặt sân Acrylic tiêu chuẩn NBA, cộng đồng chơi bóng văn minh nhiệt tình.', '0966551122', '06:00', '22:30', 21.0285, 105.7935, 4.7, 38);
INSERT INTO @v VALUES (@owner2, @spBasket, N'Sân Bóng Rổ ĐH Ngoại Ngữ ĐHQG', 'san-bong-ro-dh-ngoai-ngu', N'2 Phạm Văn Đồng, Dịch Vọng Hậu', N'Cầu Giấy', N'Sân bóng rổ trường Ngoại Ngữ, mặt sân sạch sẽ, nhiều bóng và có trụ bóng rổ đạt chuẩn chiều cao.', '0912889933', '06:00', '22:00', 21.0395, 105.782, 4.6, 35);
INSERT INTO @v VALUES (@owner1, @spBasket, N'Sân Bóng Rổ Tây Hồ Court', 'san-bong-ro-tay-ho-court', N'101 Xuân Diệu, Quảng An', N'Tây Hồ', N'Sân bóng rổ phong cách đường phố quốc tế view hồ Tây, giao lưu với nhiều bạn bè quốc tế.', '0983119955', '06:00', '23:00', 21.062, 105.8285, 4.9, 61);
INSERT INTO @v VALUES (@owner2, @spBasket, N'Sân Bóng Rổ THPT Chu Văn An', 'san-bong-ro-chu-van-an-tay-ho', N'10 Thụy Khuê, Thụy Khuê', N'Tây Hồ', N'Sân bóng rổ rợp bóng cây cổ thụ trường Bưởi ven hồ Tây, mặt sân bê tông sơn Acrylic chống trơn trượt.', '0904778811', '06:00', '21:30', 21.0435, 105.834, 4.8, 42);
INSERT INTO @v VALUES (@owner1, @spBasket, N'Sân Bóng Rổ TT Văn Hóa Ba Đình', 'san-bong-ro-ttvh-ba-dinh', N'115 Quán Thánh, Quán Thánh', N'Ba Đình', N'Sân bóng rổ trong nhà có mái che, mặt sân cao su giảm chấn, có lớp học bóng rổ trẻ em hàng tuần.', '0936224488', '06:00', '22:00', 21.0405, 105.8355, 4.7, 36);
INSERT INTO @v VALUES (@owner2, @spBasket, N'Sân Bóng Rổ Nhà Thi Đấu Hoàng Cầu', 'san-bong-ro-ntd-hoang-cau', N'25 Hoàng Cầu, Ô Chợ Dừa', N'Đống Đa', N'Nhà thi đấu Đống Đa, 2 sân bóng rổ tiêu chuẩn quốc gia, trần cao thoáng mát, đỗ xe ô tô thoải mái.', '0918335577', '06:30', '22:30', 21.0175, 105.823, 4.8, 44);
INSERT INTO @v VALUES (@owner1, @spBasket, N'Sân Bóng Rổ SVĐ Hàng Đẫy', 'san-bong-ro-hang-day-dong-da', N'9 Trịnh Hoài Đức, Cát Linh', N'Đống Đa', N'Sân bóng rổ ngoài trời cạnh sân vận động Hàng Đẫy, không khí cuồng nhiệt, đèn đêm sáng như ban ngày.', '0975112266', '06:00', '23:00', 21.028, 105.8315, 4.7, 40);
INSERT INTO @v VALUES (@owner2, @spBasket, N'Sân Bóng Rổ Đại Học Y Hà Nội', 'san-bong-ro-dh-y-ha-noi', N'1 Tôn Thất Tùng, Kim Liên', N'Đống Đa', N'Cụm 3 sân bóng rổ nửa sân và cả sân trong khuôn viên ĐH Y, bảng rổ kính cường lực mới thay.', '0987445511', '06:00', '22:30', 21.0035, 105.8315, 4.8, 49);
INSERT INTO @v VALUES (@owner1, @spBasket, N'Sân Bóng Rổ Công Viên Tuổi Trẻ', 'san-bong-ro-cv-tuoi-tre-hbt', N'99 Võ Thị Sáu, Thanh Nhàn', N'Hai Bà Trưng', N'Sân bóng rổ công viên xanh mát, mặt sân sơn epoxy thể thao ma sát tốt, có quầy giải khát tiện ích.', '0906334499', '05:30', '22:30', 21.0075, 105.855, 4.7, 37);
INSERT INTO @v VALUES (@owner2, @spBasket, N'Sân Bóng Rổ Trường ĐH Xây Dựng', 'san-bong-ro-dh-xay-dung', N'55 Giải Phóng, Đồng Tâm', N'Hai Bà Trưng', N'Cái nôi bóng rổ sinh viên Hà Nội, không khí giao lưu cọ xát đỉnh cao, trụ rổ tiêu chuẩn thi đấu.', '0945889922', '06:00', '22:30', 21.001, 105.8425, 4.8, 55);
INSERT INTO @v VALUES (@owner1, @spBasket, N'Sân Bóng Rổ Nhà Thi Đấu Thanh Xuân', 'san-bong-ro-ntd-thanh-xuan', N'166 Khuất Duy Tiến, Nhân Chính', N'Thanh Xuân', N'Nhà thi đấu đa năng quận Thanh Xuân, sàn gỗ Maple có điều hòa trung tâm, bảng điện tử full chức năng.', '0919223366', '06:00', '22:30', 20.998, 105.799, 4.9, 52);
INSERT INTO @v VALUES (@owner2, @spBasket, N'Sân Bóng Rổ THPT Chuyên Hà Nội - Amsterdam', 'san-bong-ro-ams-cau-giay', N'1 Hoàng Minh Giám, Trung Hòa', N'Cầu Giấy', N'Cụm sân bóng rổ trường Ams nổi tiếng, mặt sân Acrylic màu xanh bắt mắt, cộng đồng bóng rổ tài năng.', '0981992244', '06:00', '21:30', 21.0095, 105.7975, 4.9, 65);
INSERT INTO @v VALUES (@owner1, @spBasket, N'Sân Bóng Rổ KĐT Linh Đàm Court', 'san-bong-ro-linh-dam-hoang-mai', N'Bán Đảo Linh Đàm, Hoàng Liệt', N'Hoàng Mai', N'Sân bóng rổ công cộng có thu phí quản lý, không gian thoáng mát quanh hồ nước, nhiều giải 3x3 đường phố.', '0967332211', '05:30', '22:30', 20.968, 105.8305, 4.6, 33);
INSERT INTO @v VALUES (@owner2, @spBasket, N'Sân Bóng Rổ Nhà Thi Đấu Hoàng Mai', 'san-bong-ro-ntd-hoang-mai', N'104 Định Công, Phương Liệt', N'Hoàng Mai', N'Sân bóng rổ trong nhà trần cao, sàn cao su giảm chấn, dịch vụ tắm nóng lạnh và giữ xe cẩn thận.', '0928445577', '06:00', '22:00', 20.989, 105.841, 4.7, 39);
INSERT INTO @v VALUES (@owner1, @spBasket, N'Sân Bóng Rổ TT Thể Thao Hà Đông', 'san-bong-ro-tt-the-thao-ha-dong', N'Tô Hiệu, Hà Cầu', N'Hà Đông', N'Cụm 3 sân bóng rổ ngoài trời mặt sân sơn sần chống trơn, đèn pha led công suất lớn chơi đêm đã mắt.', '0972118833', '05:30', '22:30', 20.969, 105.778, 4.6, 32);
INSERT INTO @v VALUES (@owner2, @spBasket, N'Vinhomes Riverside Basketball Club', 'vinhomes-riverside-basketball-club', N'Việt Hưng, Long Biên', N'Long Biên', N'Sân bóng rổ cao cấp phong cách resort sinh thái, trang thiết bị Spalding nhập khẩu, quầy cafe sang trọng.', '0935889900', '06:00', '22:30', 21.0535, 105.9095, 5, 68);

INSERT INTO dbo.venues (owner_id, sport_id, name, slug, address, district, city, description, phone, open_time, close_time, latitude, longitude, rating_avg, review_count, status)
SELECT owner_id, sport_id, name, slug, address, district, N'Hà Nội', description, phone, open_time, close_time, lat, lng, rating, reviews, 'APPROVED'
FROM @v x WHERE NOT EXISTS (SELECT 1 FROM dbo.venues WHERE slug = x.slug);

UPDATE v SET v.latitude = x.lat, v.longitude = x.lng
FROM dbo.venues v JOIN @v x ON v.slug = x.slug;

UPDATE dbo.venues SET latitude = 21.0468, longitude = 105.7852 WHERE slug = 'epu-arena-pickleball';
UPDATE dbo.venues SET latitude = 21.0375, longitude = 105.7745 WHERE slug = 'clb-cau-long-ho-tung-mau';

INSERT INTO dbo.venue_facilities (venue_id, facility_id)
SELECT v.id, f.id
FROM dbo.venues v
CROSS JOIN dbo.facilities f
WHERE f.id IN (1, 2, 3, 5)
  AND NOT EXISTS (SELECT 1 FROM dbo.venue_facilities vf WHERE vf.venue_id = v.id AND vf.facility_id = f.id);

DECLARE @c TABLE (slug VARCHAR(150), name NVARCHAR(100), ctype NVARCHAR(100), covered BIT, normal_price DECIMAL(10,2), peak_price DECIMAL(10,2));
INSERT INTO @c VALUES
('epu-arena-pickleball', N'Sân 1 (VIP - Mái che)', N'Thảm Cushion chuyên dụng', 1, 150000, 220000),
('epu-arena-pickleball', N'Sân 2 (Mái che)', N'Thảm Cushion chuyên dụng', 1, 140000, 210000),
('epu-arena-pickleball', N'Sân 3 (Ngoài trời)', N'Mặt sơn Acrylic', 0, 120000, 180000),
('pickleball-sunrise-cau-giay', N'Sân 1 (Trong nhà)', N'Sàn chống trượt', 1, 160000, 230000),
('pickleball-sunrise-cau-giay', N'Sân 2 (Trong nhà)', N'Sàn chống trượt', 1, 160000, 230000),
('pickleball-my-dinh-arena', N'Sân MD 1 (Mái che)', N'Thảm Cushion', 1, 150000, 210000),
('pickleball-my-dinh-arena', N'Sân MD 2 (Ngoài trời)', N'Sơn Acrylic 7 lớp', 0, 120000, 170000),
('tay-ho-pickleball-social-club', N'Court 1 (Lake View VIP)', N'Cushion PPA 8 lớp', 1, 190000, 280000),
('tay-ho-pickleball-social-club', N'Court 2 (Lake View VIP)', N'Cushion PPA 8 lớp', 1, 190000, 280000),
('pickleball-bach-khoa-arena', N'Sân BK1 (Mái che)', N'Thảm Cushion', 1, 140000, 200000),
('pickleball-bach-khoa-arena', N'Sân BK2 (Mái che)', N'Thảm Cushion', 1, 140000, 200000),
('pickleball-royal-ha-dong', N'Sân R1 (Trong nhà)', N'Thảm Cushion Pro', 1, 130000, 190000),
('pickleball-royal-ha-dong', N'Sân R2 (VIP)', N'Thảm Cushion Pro', 1, 150000, 220000),
('the-d7-pickleball-club-me-tri', N'Sân D7-1', N'Cushion 7 lớp', 1, 150000, 220000),
('the-d7-pickleball-club-me-tri', N'Sân D7-2', N'Cushion 7 lớp', 1, 150000, 220000),
('d-pickleball-complex-trung-hoa', N'Sân VIP 1', N'Thảm Cushion cao cấp', 1, 160000, 240000),
('d-pickleball-complex-trung-hoa', N'Sân VIP 2', N'Thảm Cushion cao cấp', 1, 160000, 240000),
('pickleball-keng-club-ba-dinh', N'Sân Keng 1', N'Acrylic chống lóa', 1, 170000, 250000),
('pickleball-keng-club-ba-dinh', N'Sân Keng 2', N'Acrylic chống lóa', 1, 170000, 250000),
('san-pickleball-thang-long-dong-da', N'Sân TL-A', N'Sàn cao su giảm chấn', 1, 140000, 200000),
('san-pickleball-thang-long-dong-da', N'Sân TL-B', N'Sàn cao su giảm chấn', 1, 140000, 200000),
('pickleball-thanh-xuan-central', N'Sân TX 1', N'Cushion USAPA', 1, 140000, 210000),
('pickleball-thanh-xuan-central', N'Sân TX 2', N'Cushion USAPA', 1, 140000, 210000),
('san-pickleball-eco-green-nguyen-xien', N'Sân Eco 1', N'Acrylic 8 lớp', 1, 150000, 220000),
('san-pickleball-eco-green-nguyen-xien', N'Sân Eco 2', N'Acrylic 8 lớp', 0, 120000, 180000),
('pickleball-gamuda-city-hoang-mai', N'Gamuda Court 1', N'Thảm Cushion US Open', 1, 160000, 240000),
('pickleball-gamuda-city-hoang-mai', N'Gamuda Court 2', N'Thảm Cushion US Open', 0, 130000, 190000),
('vinhomes-riverside-pickleball-club', N'Riverside Court A', N'Cushion Pro Tournament', 1, 180000, 260000),
('vinhomes-riverside-pickleball-club', N'Riverside Court B', N'Cushion Pro Tournament', 1, 180000, 260000),
('san-pickleball-an-khanh-golden-silk', N'Sân AK 1', N'Mặt sân Acrylic', 1, 120000, 180000),
('san-pickleball-an-khanh-golden-silk', N'Sân AK 2', N'Mặt sân Acrylic', 0, 100000, 150000),
('san-pickleball-cong-vien-cau-giay', N'Sân CV 1', N'Thảm Cushion cao cấp', 1, 150000, 220000),
('san-pickleball-cong-vien-cau-giay', N'Sân CV 2', N'Thảm Cushion cao cấp', 1, 150000, 220000),
('san-pickleball-ocean-park-gia-lam', N'Ocean Court 1', N'Mặt sơn Acrylic', 1, 150000, 220000),
('san-pickleball-ocean-park-gia-lam', N'Ocean Court 2', N'Mặt sơn Acrylic', 0, 120000, 170000),
('san-pickleball-dao-ngoc-truc-bach', N'Sân Đảo Ngọc 1', N'Cushion 7 lớp', 1, 170000, 250000),
('san-pickleball-dao-ngoc-truc-bach', N'Sân Đảo Ngọc 2', N'Cushion 7 lớp', 1, 170000, 250000),
('smart-city-pickleball-hub', N'Smart Court 1', N'Acrylic tiêu chuẩn US', 1, 150000, 220000),
('smart-city-pickleball-hub', N'Smart Court 2', N'Acrylic tiêu chuẩn US', 0, 120000, 180000),
('san-pickleball-ciputra-club-nam-thang-long', N'Ciputra P1', N'Cushion Pro cao cấp', 1, 180000, 260000),
('san-pickleball-ciputra-club-nam-thang-long', N'Ciputra P2', N'Cushion Pro cao cấp', 1, 180000, 260000),
('clb-cau-long-ho-tung-mau', N'Sân A1 (Thảm Taraflex Đỏ)', N'Taraflex 4.5mm', 1, 110000, 160000),
('clb-cau-long-ho-tung-mau', N'Sân A2 (Thảm Taraflex Xanh)', N'Taraflex 4.5mm', 1, 110000, 160000),
('clb-cau-long-thanh-xuan-smash', N'Sân 1', N'Thảm PVC tiêu chuẩn', 1, 90000, 130000),
('clb-cau-long-thanh-xuan-smash', N'Sân 2', N'Thảm PVC tiêu chuẩn', 1, 90000, 130000),
('nha-thi-dau-cau-long-hoang-cau', N'Sân T1 (Thi đấu)', N'Taraflex 6mm', 1, 130000, 190000),
('nha-thi-dau-cau-long-hoang-cau', N'Sân T2 (Thi đấu)', N'Taraflex 6mm', 1, 130000, 190000),
('clb-cau-long-ciputra-tay-ho', N'Sân Yonex 1 (VIP)', N'Thảm Yonex BWF', 1, 150000, 220000),
('clb-cau-long-ciputra-tay-ho', N'Sân Yonex 2 (VIP)', N'Thảm Yonex BWF', 1, 150000, 220000),
('san-cau-long-den-lu-arena', N'Sân ĐL 1', N'Taraflex 4.5mm', 1, 95000, 145000),
('san-cau-long-den-lu-arena', N'Sân ĐL 2', N'Taraflex 4.5mm', 1, 95000, 145000),
('clb-cau-long-dh-su-pham-ha-noi', N'Sân SP 1', N'Thảm Taraflex', 1, 100000, 150000),
('clb-cau-long-dh-su-pham-ha-noi', N'Sân SP 2', N'Thảm Taraflex', 1, 100000, 150000),
('san-cau-long-victor-nghia-tan', N'Victor 1', N'Thảm Victor Pro', 1, 110000, 160000),
('san-cau-long-victor-nghia-tan', N'Victor 2', N'Thảm Victor Pro', 1, 110000, 160000),
('clb-cau-long-ntd-cau-giay', N'Sân CG 1', N'Taraflex 6mm Quốc Gia', 1, 120000, 180000),
('clb-cau-long-ntd-cau-giay', N'Sân CG 2', N'Taraflex 6mm Quốc Gia', 1, 120000, 180000),
('san-cau-long-cung-dien-kinh-my-dinh', N'Sân Olympic 1', N'Thảm Yonex BWF Tour', 1, 140000, 200000),
('san-cau-long-cung-dien-kinh-my-dinh', N'Sân Olympic 2', N'Thảm Yonex BWF Tour', 1, 140000, 200000),
('clb-cau-long-hoc-vien-bao-chi', N'Sân BC 1', N'Thảm PVC chất lượng', 1, 95000, 140000),
('clb-cau-long-hoc-vien-bao-chi', N'Sân BC 2', N'Thảm PVC chất lượng', 1, 95000, 140000),
('san-cau-long-dh-ngoai-thuong', N'FTU Court 1', N'Thảm Taraflex 4.5mm', 1, 110000, 160000),
('san-cau-long-dh-ngoai-thuong', N'FTU Court 2', N'Thảm Taraflex 4.5mm', 1, 110000, 160000),
('clb-cau-long-ntd-ba-dinh', N'Sân BĐ 1', N'Thảm Taraflex thi đấu', 1, 120000, 170000),
('clb-cau-long-ntd-ba-dinh', N'Sân BĐ 2', N'Thảm Taraflex thi đấu', 1, 120000, 170000),
('san-cau-long-phuc-xa-ba-dinh', N'Sân PX 1', N'Thảm PVC giảm chấn', 1, 90000, 130000),
('san-cau-long-phuc-xa-ba-dinh', N'Sân PX 2', N'Thảm PVC giảm chấn', 1, 90000, 130000),
('san-cau-long-hbt-minh-khai', N'Sân MK 1', N'Taraflex 5mm', 1, 110000, 160000),
('san-cau-long-hbt-minh-khai', N'Sân MK 2', N'Taraflex 5mm', 1, 110000, 160000),
('san-cau-long-dh-bach-khoa', N'Sân BK-CL1', N'Taraflex BWF', 1, 100000, 150000),
('san-cau-long-dh-bach-khoa', N'Sân BK-CL2', N'Taraflex BWF', 1, 100000, 150000),
('san-cau-long-kdt-dinh-cong', N'Sân ĐC 1', N'Thảm PVC cao cấp', 1, 95000, 140000),
('san-cau-long-kdt-dinh-cong', N'Sân ĐC 2', N'Thảm PVC cao cấp', 1, 95000, 140000),
('san-cau-long-ntd-ha-dong', N'Sân HĐ 1', N'Taraflex 5mm', 1, 105000, 155000),
('san-cau-long-ntd-ha-dong', N'Sân HĐ 2', N'Taraflex 5mm', 1, 105000, 155000),
('san-cau-long-van-quan-club', N'Sân VQ 1', N'Taraflex Red Edition', 1, 110000, 160000),
('san-cau-long-van-quan-club', N'Sân VQ 2', N'Taraflex Red Edition', 1, 110000, 160000),
('san-cau-long-bo-de-long-bien', N'Sân BĐ-LB 1', N'Thảm PVC chuẩn', 1, 95000, 145000),
('san-cau-long-bo-de-long-bien', N'Sân BĐ-LB 2', N'Thảm PVC chuẩn', 1, 95000, 145000),
('san-cau-long-thach-ban-arena', N'Sân TB 1', N'Taraflex 6mm', 1, 115000, 165000),
('san-cau-long-thach-ban-arena', N'Sân TB 2', N'Taraflex 6mm', 1, 115000, 165000),
('san-bong-mini-thanh-phat', N'Sân 7 người số 1', N'Cỏ nhân tạo 50mm', 0, 350000, 600000),
('san-bong-mini-thanh-phat', N'Sân 5 người số 1', N'Cỏ nhân tạo 40mm', 0, 250000, 400000),
('san-bong-mini-my-dinh-stadium', N'Sân C (7 người)', N'Cỏ nhân tạo FIFA', 0, 380000, 650000),
('san-bong-mini-my-dinh-stadium', N'Sân A (5 người)', N'Cỏ nhân tạo FIFA', 0, 280000, 450000),
('san-bong-mini-kham-thien', N'Sân 1 (5 người)', N'Cỏ nhân tạo 30mm', 0, 220000, 350000),
('san-bong-mini-kham-thien', N'Sân 2 (5 người)', N'Cỏ nhân tạo 30mm', 0, 220000, 350000),
('san-bong-co-nhan-tao-nguyen-trai', N'Sân 1 (7 người)', N'Cỏ nhân tạo 50mm', 0, 330000, 550000),
('san-bong-co-nhan-tao-nguyen-trai', N'Sân 2 (7 người)', N'Cỏ nhân tạo 50mm', 0, 330000, 550000),
('to-hop-san-bong-dam-hong', N'Sân ĐH 1 (7 người)', N'Cỏ kim cương 50mm', 0, 350000, 600000),
('to-hop-san-bong-dam-hong', N'Sân ĐH 2 (7 người)', N'Cỏ kim cương 50mm', 0, 350000, 600000),
('san-bong-mini-dh-thuy-loi', N'Sân Thủy Lợi 1 (7 người)', N'Cỏ nhân tạo 50mm', 0, 350000, 580000),
('san-bong-mini-dh-thuy-loi', N'Sân Thủy Lợi 2 (7 người)', N'Cỏ nhân tạo 50mm', 0, 350000, 580000),
('san-bong-ktx-me-tri', N'Sân Mễ Trì A', N'Cỏ nhân tạo FIFA', 0, 320000, 530000),
('san-bong-ktx-me-tri', N'Sân Mễ Trì B', N'Cỏ nhân tạo FIFA', 0, 320000, 530000),
('san-bong-mini-cg-dich-vong', N'Sân DV 1 (7 người)', N'Cỏ nhân tạo 50mm', 0, 360000, 600000),
('san-bong-mini-cg-dich-vong', N'Sân DV 2 (7 người)', N'Cỏ nhân tạo 50mm', 0, 360000, 600000),
('san-bong-trung-kinh-ha', N'Sân TK 1', N'Cỏ nhân tạo 45mm', 0, 340000, 560000),
('san-bong-trung-kinh-ha', N'Sân TK 2', N'Cỏ nhân tạo 45mm', 0, 340000, 560000),
('san-bong-mini-mic-an-khanh', N'Sân Mic 1 (7 người)', N'Cỏ nhân tạo cao cấp', 0, 300000, 500000),
('san-bong-mini-mic-an-khanh', N'Sân Mic 2 (7 người)', N'Cỏ nhân tạo cao cấp', 0, 300000, 500000),
('san-bong-co-nhan-tao-co-nhue', N'Sân CN 1 (7 người)', N'Cỏ nhân tạo 40mm', 0, 300000, 500000),
('san-bong-co-nhan-tao-co-nhue', N'Sân CN 2 (7 người)', N'Cỏ nhân tạo 40mm', 0, 300000, 500000),
('san-bong-hv-canh-sat', N'Sân CS 1 (7 người)', N'Cỏ nhân tạo FIFA', 0, 320000, 520000),
('san-bong-hv-canh-sat', N'Sân CS 2 (7 người)', N'Cỏ nhân tạo FIFA', 0, 320000, 520000),
('san-bong-phuc-xa-song-hong', N'Sân Sông Hồng 1', N'Cỏ nhân tạo 50mm', 0, 330000, 550000),
('san-bong-phuc-xa-song-hong', N'Sân Sông Hồng 2', N'Cỏ nhân tạo 50mm', 0, 330000, 550000),
('san-bong-nhat-chieu-tay-ho', N'Sân Nhật Chiêu 1', N'Cỏ nhân tạo kim cương', 0, 360000, 620000),
('san-bong-nhat-chieu-tay-ho', N'Sân Nhật Chiêu 2', N'Cỏ nhân tạo kim cương', 0, 360000, 620000),
('san-bong-an-duong-ba-dinh', N'Sân AD 1', N'Cỏ nhân tạo 45mm', 0, 320000, 520000),
('san-bong-an-duong-ba-dinh', N'Sân AD 2', N'Cỏ nhân tạo 45mm', 0, 320000, 520000),
('san-bong-vinh-tuy-times-city', N'Sân Times 1 (7 người)', N'Cỏ nhân tạo 50mm', 0, 350000, 580000),
('san-bong-vinh-tuy-times-city', N'Sân Times 2 (7 người)', N'Cỏ nhân tạo 50mm', 0, 350000, 580000),
('san-bong-dh-y-ha-noi', N'Sân Y Hà Nội 1', N'Cỏ nhân tạo FIFA', 0, 350000, 600000),
('san-bong-dh-y-ha-noi', N'Sân Y Hà Nội 2', N'Cỏ nhân tạo FIFA', 0, 350000, 600000),
('san-bong-kim-giang-hoang-mai', N'Sân KG 1', N'Cỏ nhân tạo 40mm', 0, 300000, 500000),
('san-bong-kim-giang-hoang-mai', N'Sân KG 2', N'Cỏ nhân tạo 40mm', 0, 300000, 500000),
('san-bong-tan-trieu-ha-dong', N'Sân TT 1 (7 người)', N'Cỏ nhân tạo 50mm', 0, 320000, 540000),
('san-bong-tan-trieu-ha-dong', N'Sân TT 2 (7 người)', N'Cỏ nhân tạo 50mm', 0, 320000, 540000),
('san-bong-sai-dong-long-bien', N'Sân Sài Đồng 1', N'Cỏ nhân tạo kim cương', 0, 330000, 550000),
('san-bong-sai-dong-long-bien', N'Sân Sài Đồng 2', N'Cỏ nhân tạo kim cương', 0, 330000, 550000),
('cum-san-tennis-quan-ngua-ba-dinh', N'Sân Trung Tâm A1 (Mái che)', N'Hard Court US Open', 1, 250000, 380000),
('cum-san-tennis-quan-ngua-ba-dinh', N'Sân B1 (Ngoài trời)', N'Plexipave Acrylic', 0, 190000, 300000),
('san-tennis-vinhomes-long-bien-club', N'Court T1 (River View)', N'Plexipave US Open', 0, 220000, 340000),
('san-tennis-vinhomes-long-bien-club', N'Court T3 (Trong nhà)', N'Hard Court Cushion', 1, 280000, 420000),
('cum-san-quan-vot-dich-vong', N'Sân DV-T1', N'Mặt cứng Acrylic', 0, 200000, 320000),
('cum-san-quan-vot-dich-vong', N'Sân DV-T2', N'Mặt cứng Acrylic', 0, 200000, 320000),
('san-tennis-quan-hoa-cau-giay', N'Sân QH 1 (Mái che)', N'Hard Court Cushion', 1, 240000, 360000),
('san-tennis-quan-hoa-cau-giay', N'Sân QH 2 (Mái che)', N'Hard Court Cushion', 1, 240000, 360000),
('san-tennis-ks-thang-loi', N'Thắng Lợi 1', N'Plexipave US Open', 0, 230000, 350000),
('san-tennis-ks-thang-loi', N'Thắng Lợi 2', N'Plexipave US Open', 0, 230000, 350000),
('san-tennis-cong-vien-nuoc-ho-tay', N'Sân CVN 1', N'Acrylic 7 lớp', 0, 200000, 310000),
('san-tennis-cong-vien-nuoc-ho-tay', N'Sân CVN 2', N'Acrylic 7 lớp', 0, 200000, 310000),
('san-tennis-ciputra-ha-noi', N'Ciputra T1', N'Plexicushion Tournament', 1, 260000, 400000),
('san-tennis-ciputra-ha-noi', N'Ciputra T2', N'Plexicushion Tournament', 0, 210000, 330000),
('san-tennis-khu-the-thao-my-dinh', N'Mỹ Đình T1', N'Hard Court Australian Open', 1, 260000, 390000),
('san-tennis-khu-the-thao-my-dinh', N'Mỹ Đình T2', N'Hard Court Australian Open', 0, 200000, 310000),
('san-tennis-me-tri-song-da', N'Sân Sông Đà 1', N'Acrylic tiêu chuẩn', 0, 210000, 320000),
('san-tennis-me-tri-song-da', N'Sân Sông Đà 2', N'Acrylic tiêu chuẩn', 0, 210000, 320000),
('san-tennis-dh-tdtt', N'Sân TDTT 1', N'Mặt sân Acrylic', 0, 180000, 280000),
('san-tennis-dh-tdtt', N'Sân TDTT 2', N'Mặt sân Acrylic', 0, 180000, 280000),
('san-tennis-bca-pham-van-dong', N'Sân BCA 1 (Mái che)', N'Hard Court Cushion', 1, 250000, 370000),
('san-tennis-bca-pham-van-dong', N'Sân BCA 2 (Mái che)', N'Hard Court Cushion', 1, 250000, 370000),
('san-tennis-bqp-pham-ngu-lao', N'Sân BQP 1', N'Plexipave US Open', 0, 250000, 390000),
('san-tennis-bqp-pham-ngu-lao', N'Sân BQP 2', N'Plexipave US Open', 0, 250000, 390000),
('san-tennis-cung-viet-xo', N'Sân Việt Xô 1', N'Acrylic 7 lớp', 0, 240000, 370000),
('san-tennis-cung-viet-xo', N'Sân Việt Xô 2', N'Acrylic 7 lớp', 0, 240000, 370000),
('san-tennis-cv-tuoi-tre-hbt', N'Sân Tuổi Trẻ 1', N'Hard Court Acrylic', 0, 220000, 340000),
('san-tennis-cv-tuoi-tre-hbt', N'Sân Tuổi Trẻ 2', N'Hard Court Acrylic', 0, 220000, 340000),
('san-tennis-ttvh-dong-da', N'Sân Đống Đa 1', N'Acrylic tiêu chuẩn', 0, 210000, 330000),
('san-tennis-ttvh-dong-da', N'Sân Đống Đa 2', N'Acrylic tiêu chuẩn', 0, 210000, 330000),
('san-tennis-dh-thuy-loi', N'Sân Thủy Lợi T1 (Mái che)', N'Hard Court Cushion', 1, 250000, 380000),
('san-tennis-dh-thuy-loi', N'Sân Thủy Lợi T2 (Mái che)', N'Hard Court Cushion', 1, 250000, 380000),
('san-tennis-bv-bach-mai', N'Sân BM 1', N'Mặt sân Acrylic', 0, 200000, 310000),
('san-tennis-bv-bach-mai', N'Sân BM 2', N'Mặt sân Acrylic', 0, 200000, 310000),
('san-tennis-tt-thanh-xuan', N'Sân TX-T1', N'Plexipave US Open', 0, 220000, 340000),
('san-tennis-tt-thanh-xuan', N'Sân TX-T2', N'Plexipave US Open', 0, 220000, 340000),
('san-tennis-ntd-ha-dong', N'Sân HĐ-T1', N'Mặt cứng Acrylic', 0, 200000, 310000),
('san-tennis-ntd-ha-dong', N'Sân HĐ-T2', N'Mặt cứng Acrylic', 0, 200000, 310000),
('san-tennis-linh-dam-hoang-mai', N'Linh Đàm T1', N'Plexipave Acrylic', 0, 210000, 320000),
('san-tennis-linh-dam-hoang-mai', N'Linh Đàm T2', N'Plexipave Acrylic', 0, 210000, 320000),
('hanoi-hoop-arena-bong-ro', N'Sân FIBA 1 (Full Court 5x5)', N'Sàn gỗ Maple FIBA', 1, 350000, 550000),
('hanoi-hoop-arena-bong-ro', N'Sân Half-Court 3x3', N'Sàn gỗ Maple FIBA', 1, 200000, 320000),
('san-bong-ro-streetball-bach-khoa', N'Sân Streetball 1 (5x5)', N'Mặt sơn Acrylic', 0, 220000, 350000),
('san-bong-ro-streetball-bach-khoa', N'Sân 3x3 Số 1', N'Mặt sơn Acrylic', 0, 140000, 220000),
('san-bong-ro-cung-dien-kinh-my-dinh', N'Sân Gỗ Mỹ Đình 1', N'Sàn gỗ chuyên dụng', 1, 340000, 530000),
('san-bong-ro-cung-dien-kinh-my-dinh', N'Sân Gỗ Mỹ Đình 2', N'Sàn gỗ chuyên dụng', 1, 340000, 530000),
('san-bong-ro-ntd-cau-giay', N'Sân CG Basketball 1', N'Sàn gỗ thi đấu', 1, 320000, 500000),
('san-bong-ro-ntd-cau-giay', N'Sân CG Basketball 2', N'Sàn gỗ thi đấu', 1, 320000, 500000),
('clb-bong-ro-dich-vong-thang-long', N'Sân TL-BB 1 (5x5)', N'Acrylic NBA Standard', 0, 200000, 320000),
('clb-bong-ro-dich-vong-thang-long', N'Sân TL-BB 2 (3x3)', N'Acrylic NBA Standard', 0, 130000, 200000),
('san-bong-ro-dh-ngoai-ngu', N'Sân ULIS 1', N'Mặt sơn Acrylic', 0, 180000, 290000),
('san-bong-ro-dh-ngoai-ngu', N'Sân ULIS 2', N'Mặt sơn Acrylic', 0, 180000, 290000),
('san-bong-ro-tay-ho-court', N'Westlake Hoop 1', N'Mặt sân Acrylic Pro', 0, 230000, 360000),
('san-bong-ro-tay-ho-court', N'Westlake Hoop 2', N'Mặt sân Acrylic Pro', 0, 230000, 360000),
('san-bong-ro-chu-van-an-tay-ho', N'Sân CVA 1', N'Sơn Acrylic thể thao', 0, 190000, 300000),
('san-bong-ro-chu-van-an-tay-ho', N'Sân CVA 2', N'Sơn Acrylic thể thao', 0, 190000, 300000),
('san-bong-ro-ttvh-ba-dinh', N'Sân BĐ-BR 1 (Mái che)', N'Sàn cao su chuyên dụng', 1, 260000, 400000),
('san-bong-ro-ttvh-ba-dinh', N'Sân BĐ-BR 2 (Mái che)', N'Sàn cao su chuyên dụng', 1, 260000, 400000),
('san-bong-ro-ntd-hoang-cau', N'Sân HC Basketball 1', N'Sàn gỗ thể thao', 1, 300000, 480000),
('san-bong-ro-ntd-hoang-cau', N'Sân HC Basketball 2', N'Sàn gỗ thể thao', 1, 300000, 480000),
('san-bong-ro-hang-day-dong-da', N'Sân Hàng Đẫy 1', N'Acrylic tiêu chuẩn', 0, 200000, 320000),
('san-bong-ro-hang-day-dong-da', N'Sân Hàng Đẫy 2', N'Acrylic tiêu chuẩn', 0, 200000, 320000),
('san-bong-ro-dh-y-ha-noi', N'Sân Y-BB 1 (5x5)', N'Mặt sơn Acrylic', 0, 210000, 330000),
('san-bong-ro-dh-y-ha-noi', N'Sân Y-BB 2 (3x3)', N'Mặt sơn Acrylic', 0, 130000, 210000),
('san-bong-ro-cv-tuoi-tre-hbt', N'Sân Tuổi Trẻ Hoop 1', N'Mặt sơn Acrylic', 0, 190000, 300000),
('san-bong-ro-cv-tuoi-tre-hbt', N'Sân Tuổi Trẻ Hoop 2', N'Mặt sơn Acrylic', 0, 190000, 300000),
('san-bong-ro-dh-xay-dung', N'Sân NUCE 1', N'Acrylic chuyên dụng', 0, 190000, 310000),
('san-bong-ro-dh-xay-dung', N'Sân NUCE 2', N'Acrylic chuyên dụng', 0, 190000, 310000),
('san-bong-ro-ntd-thanh-xuan', N'Sân Gỗ TX 1', N'Sàn gỗ Maple FIBA', 1, 350000, 550000),
('san-bong-ro-ntd-thanh-xuan', N'Sân Gỗ TX 2', N'Sàn gỗ Maple FIBA', 1, 350000, 550000),
('san-bong-ro-ams-cau-giay', N'Sân Ams 1 (5x5)', N'Acrylic NBA Pro', 0, 220000, 340000),
('san-bong-ro-ams-cau-giay', N'Sân Ams 2 (3x3)', N'Acrylic NBA Pro', 0, 140000, 220000),
('san-bong-ro-linh-dam-hoang-mai', N'Linh Đàm Hoop 1', N'Mặt sơn thể thao', 0, 180000, 280000),
('san-bong-ro-linh-dam-hoang-mai', N'Linh Đàm Hoop 2', N'Mặt sơn thể thao', 0, 180000, 280000),
('san-bong-ro-ntd-hoang-mai', N'Sân HM-BR 1', N'Sàn cao su tổng hợp', 1, 260000, 420000),
('san-bong-ro-ntd-hoang-mai', N'Sân HM-BR 2', N'Sàn cao su tổng hợp', 1, 260000, 420000),
('san-bong-ro-tt-the-thao-ha-dong', N'Sân HĐ-BB 1', N'Acrylic tiêu chuẩn', 0, 190000, 300000),
('san-bong-ro-tt-the-thao-ha-dong', N'Sân HĐ-BB 2', N'Acrylic tiêu chuẩn', 0, 190000, 300000),
('vinhomes-riverside-basketball-club', N'Riverside Hoop VIP 1', N'Sàn Acrylic Spalding', 1, 280000, 450000),
('vinhomes-riverside-basketball-club', N'Riverside Hoop 2', N'Sàn Acrylic Spalding', 0, 220000, 350000);

INSERT INTO dbo.courts (venue_id, name, court_type, is_covered, status)
SELECT v.id, x.name, x.ctype, x.covered, 'ACTIVE'
FROM @c x JOIN dbo.venues v ON v.slug = x.slug
WHERE NOT EXISTS (SELECT 1 FROM dbo.courts c WHERE c.venue_id = v.id AND c.name = x.name);

INSERT INTO dbo.price_rules (court_id, name, start_time, end_time, price, is_peak)
SELECT c.id, N'Giờ thường', '05:30', '17:00', x.normal_price, 0
FROM @c x JOIN dbo.venues v ON v.slug = x.slug JOIN dbo.courts c ON c.venue_id = v.id AND c.name = x.name
WHERE NOT EXISTS (SELECT 1 FROM dbo.price_rules p WHERE p.court_id = c.id);

INSERT INTO dbo.price_rules (court_id, name, start_time, end_time, price, is_peak)
SELECT c.id, N'Giờ vàng cao điểm', '17:00', '23:30', x.peak_price, 1
FROM @c x JOIN dbo.venues v ON v.slug = x.slug JOIN dbo.courts c ON c.venue_id = v.id AND c.name = x.name
WHERE NOT EXISTS (SELECT 1 FROM dbo.price_rules p WHERE p.court_id = c.id AND p.is_peak = 1)
  AND (SELECT COUNT(*) FROM dbo.price_rules p WHERE p.court_id = c.id) = 1;

INSERT INTO dbo.court_images (court_id, image_url, is_primary)
SELECT c.id,
  CASE s.slug
    WHEN 'pickleball' THEN
      CASE (v.id % 10)
        WHEN 0 THEN 'https://images.unsplash.com/photo-1554068865-24cecd4e34b8?auto=format&fit=crop&w=900&q=80'
        WHEN 1 THEN 'https://images.unsplash.com/photo-1599474924187-334a4ae5bd3c?auto=format&fit=crop&w=900&q=80'
        WHEN 2 THEN 'https://images.unsplash.com/photo-1622279457486-62dcc4a431d6?auto=format&fit=crop&w=900&q=80'
        WHEN 3 THEN 'https://images.unsplash.com/photo-1595435934249-5df7ed86e1c0?auto=format&fit=crop&w=900&q=80'
        WHEN 4 THEN 'https://images.unsplash.com/photo-1560012057-4372e14c5085?auto=format&fit=crop&w=900&q=80'
        WHEN 5 THEN 'https://images.unsplash.com/photo-1511067007398-7e4b90cfa4bc?auto=format&fit=crop&w=900&q=80'
        WHEN 6 THEN 'https://images.unsplash.com/photo-1587280501635-68a0e82cd5ff?auto=format&fit=crop&w=900&q=80'
        WHEN 7 THEN 'https://images.unsplash.com/photo-1530915365347-e35b749a0381?auto=format&fit=crop&w=900&q=80'
        WHEN 8 THEN 'https://images.unsplash.com/photo-1542144582-1ba00456b5e3?auto=format&fit=crop&w=900&q=80'
        ELSE        'https://images.unsplash.com/photo-1612534847738-b3af9bc31f0c?auto=format&fit=crop&w=900&q=80'
      END
    WHEN 'cau-long' THEN
      CASE (v.id % 10)
        WHEN 0 THEN 'https://images.unsplash.com/photo-1626224583764-f87db24ac4ea?auto=format&fit=crop&w=900&q=80'
        WHEN 1 THEN 'https://images.unsplash.com/photo-1613918431703-aa50889e3be9?auto=format&fit=crop&w=900&q=80'
        WHEN 2 THEN 'https://images.unsplash.com/photo-1521537634581-0dced2fee2ef?auto=format&fit=crop&w=900&q=80'
        WHEN 3 THEN 'https://images.unsplash.com/photo-1599474924187-334a4ae5bd3c?auto=format&fit=crop&w=900&q=80'
        WHEN 4 THEN 'https://images.unsplash.com/photo-1554068865-24cecd4e34b8?auto=format&fit=crop&w=900&q=80'
        WHEN 5 THEN 'https://images.unsplash.com/photo-1577471488278-16eec37ffcc2?auto=format&fit=crop&w=900&q=80'
        WHEN 6 THEN 'https://images.unsplash.com/photo-1574680096145-d05b474e2155?auto=format&fit=crop&w=900&q=80'
        WHEN 7 THEN 'https://images.unsplash.com/photo-1534438327276-14e5300c3a48?auto=format&fit=crop&w=900&q=80'
        WHEN 8 THEN 'https://images.unsplash.com/photo-1517649763962-0c623066013b?auto=format&fit=crop&w=900&q=80'
        ELSE        'https://images.unsplash.com/photo-1526232761682-d26e03ac148e?auto=format&fit=crop&w=900&q=80'
      END
    WHEN 'tennis' THEN
      CASE (v.id % 10)
        WHEN 0 THEN 'https://images.unsplash.com/photo-1622279457486-62dcc4a431d6?auto=format&fit=crop&w=900&q=80'
        WHEN 1 THEN 'https://images.unsplash.com/photo-1595435934249-5df7ed86e1c0?auto=format&fit=crop&w=900&q=80'
        WHEN 2 THEN 'https://images.unsplash.com/photo-1554068865-24cecd4e34b8?auto=format&fit=crop&w=900&q=80'
        WHEN 3 THEN 'https://images.unsplash.com/photo-1560012057-4372e14c5085?auto=format&fit=crop&w=900&q=80'
        WHEN 4 THEN 'https://images.unsplash.com/photo-1511067007398-7e4b90cfa4bc?auto=format&fit=crop&w=900&q=80'
        WHEN 5 THEN 'https://images.unsplash.com/photo-1587280501635-68a0e82cd5ff?auto=format&fit=crop&w=900&q=80'
        WHEN 6 THEN 'https://images.unsplash.com/photo-1530915365347-e35b749a0381?auto=format&fit=crop&w=900&q=80'
        WHEN 7 THEN 'https://images.unsplash.com/photo-1542144582-1ba00456b5e3?auto=format&fit=crop&w=900&q=80'
        WHEN 8 THEN 'https://images.unsplash.com/photo-1612534847738-b3af9bc31f0c?auto=format&fit=crop&w=900&q=80'
        ELSE        'https://images.unsplash.com/photo-1576610616656-d3aa5d1f4534?auto=format&fit=crop&w=900&q=80'
      END
    WHEN 'bong-ro' THEN
      CASE (v.id % 10)
        WHEN 0 THEN 'https://images.unsplash.com/photo-1546519638-68e109498ffc?auto=format&fit=crop&w=900&q=80'
        WHEN 1 THEN 'https://images.unsplash.com/photo-1505666287802-931dc83948e9?auto=format&fit=crop&w=900&q=80'
        WHEN 2 THEN 'https://images.unsplash.com/photo-1519861531473-9200262188bf?auto=format&fit=crop&w=900&q=80'
        WHEN 3 THEN 'https://images.unsplash.com/photo-1504450758481-7338eba7524a?auto=format&fit=crop&w=900&q=80'
        WHEN 4 THEN 'https://images.unsplash.com/photo-1577471488278-16eec37ffcc2?auto=format&fit=crop&w=900&q=80'
        WHEN 5 THEN 'https://images.unsplash.com/photo-1518063319789-7217e6706b04?auto=format&fit=crop&w=900&q=80'
        WHEN 6 THEN 'https://images.unsplash.com/photo-1574623452334-1e0ac2b3ccb4?auto=format&fit=crop&w=900&q=80'
        WHEN 7 THEN 'https://images.unsplash.com/photo-1608245449230-4ac19066d2d0?auto=format&fit=crop&w=900&q=80'
        WHEN 8 THEN 'https://images.unsplash.com/photo-1515523110800-9415d13b84a8?auto=format&fit=crop&w=900&q=80'
        ELSE        'https://images.unsplash.com/photo-1521412644187-c49fa049e84d?auto=format&fit=crop&w=900&q=80'
      END
    ELSE
      CASE (v.id % 10)
        WHEN 0 THEN 'https://images.unsplash.com/photo-1529900748604-07564a03e7a6?auto=format&fit=crop&w=900&q=80'
        WHEN 1 THEN 'https://images.unsplash.com/photo-1574629810360-7efbbe195018?auto=format&fit=crop&w=900&q=80'
        WHEN 2 THEN 'https://images.unsplash.com/photo-1459865264687-595d652de67e?auto=format&fit=crop&w=900&q=80'
        WHEN 3 THEN 'https://images.unsplash.com/photo-1518604666860-9ed391f76460?auto=format&fit=crop&w=900&q=80'
        WHEN 4 THEN 'https://images.unsplash.com/photo-1508098682722-e99c43a406b2?auto=format&fit=crop&w=900&q=80'
        WHEN 5 THEN 'https://images.unsplash.com/photo-1431324155629-1a6deb1dec8d?auto=format&fit=crop&w=900&q=80'
        WHEN 6 THEN 'https://images.unsplash.com/photo-1551958219-acbc608c6377?auto=format&fit=crop&w=900&q=80'
        WHEN 7 THEN 'https://images.unsplash.com/photo-1579952363873-27f3bade9f55?auto=format&fit=crop&w=900&q=80'
        WHEN 8 THEN 'https://images.unsplash.com/photo-1560272564-c83b66b1ad12?auto=format&fit=crop&w=900&q=80'
        ELSE        'https://images.unsplash.com/photo-1522778119026-d647f0596c20?auto=format&fit=crop&w=900&q=80'
      END
  END, 1
FROM dbo.courts c JOIN dbo.venues v ON v.id = c.venue_id JOIN dbo.sports s ON s.id = v.sport_id
WHERE NOT EXISTS (SELECT 1 FROM dbo.court_images i WHERE i.court_id = c.id);

IF NOT EXISTS (SELECT 1 FROM dbo.bookings WHERE booking_code = 'SZ-DEMO-001')
BEGIN
  DECLARE @cEpu1 INT = (SELECT TOP 1 c.id FROM dbo.courts c JOIN dbo.venues v ON v.id = c.venue_id WHERE v.slug = 'epu-arena-pickleball' ORDER BY c.id);
  DECLARE @cBad1 INT = (SELECT TOP 1 c.id FROM dbo.courts c JOIN dbo.venues v ON v.id = c.venue_id WHERE v.slug = 'clb-cau-long-ho-tung-mau' ORDER BY c.id);
  DECLARE @cFoot1 INT = (SELECT TOP 1 c.id FROM dbo.courts c JOIN dbo.venues v ON v.id = c.venue_id WHERE v.slug = 'san-bong-mini-thanh-phat' ORDER BY c.id);

  INSERT INTO dbo.bookings (booking_code, user_id, court_id, booking_date, start_time, end_time, total_amount, deposit_amount, subtotal_amount, paid_amount, hold_expires_at, start_at, status, note)
  VALUES
  ('SZ-DEMO-001', @cust1, @cEpu1, CAST(DATEADD(DAY, -2, GETDATE()) AS DATE), '18:00', '20:00', 396000, 118800, 396000, 396000, DATEADD(MINUTE, 10, GETDATE()), DATEADD(MINUTE, -420, CONVERT(DATETIME2, CONCAT(CONVERT(VARCHAR(10), DATEADD(DAY, -2, GETDATE()), 120), 'T18:00:00'))), 'CONFIRMED', N'Thuê thêm 4 vợt Pickleball Carbon'),
  ('SZ-DEMO-002', @cust1, @cBad1, CAST(DATEADD(DAY, 1, GETDATE()) AS DATE),  '19:00', '21:00', 320000, 96000, 320000, 320000, DATEADD(MINUTE, 10, GETDATE()), DATEADD(MINUTE, -420, CONVERT(DATETIME2, CONCAT(CONVERT(VARCHAR(10), DATEADD(DAY, 1, GETDATE()), 120), 'T19:00:00'))), 'CONFIRMED', N'Đặt sân giao lưu CLB sinh viên EPU'),
  ('SZ-DEMO-003', @cust2, @cFoot1, CAST(DATEADD(DAY, 2, GETDATE()) AS DATE), '17:00', '19:00', 750000, 225000, 750000, 750000, DATEADD(MINUTE, 10, GETDATE()), DATEADD(MINUTE, -420, CONVERT(DATETIME2, CONCAT(CONVERT(VARCHAR(10), DATEADD(DAY, 2, GETDATE()), 120), 'T17:00:00'))), 'CONFIRMED', N'Đá giải nội bộ công ty');

  DECLARE @b1 INT = (SELECT id FROM dbo.bookings WHERE booking_code = 'SZ-DEMO-001');
  DECLARE @b2 INT = (SELECT id FROM dbo.bookings WHERE booking_code = 'SZ-DEMO-002');
  DECLARE @b3 INT = (SELECT id FROM dbo.bookings WHERE booking_code = 'SZ-DEMO-003');

  INSERT INTO dbo.payments (booking_id, transaction_id, payment_method, payment_code, amount, paid_amount, status, payment_time)
  VALUES
  (@b1, 'VNP-DEMO-001', 'VNPAY', CONCAT('SZ', @b1, '-1'), 396000, 396000, 'PAID', DATEADD(DAY, -2, GETDATE())),
  (@b2, 'VNP-DEMO-002', 'VNPAY', CONCAT('SZ', @b2, '-1'), 320000, 320000, 'PAID', GETDATE()),
  (@b3, 'VNP-DEMO-003', 'VNPAY', CONCAT('SZ', @b3, '-1'), 750000, 750000, 'PAID', GETDATE());

  ;WITH demo_slots AS (
    SELECT @b1 AS booking_id, @cEpu1 AS court_id, CAST(DATEADD(DAY, -2, GETDATE()) AS DATE) AS slot_date, CAST('18:00' AS time) AS slot_t, CAST('20:00' AS time) AS end_t
    UNION ALL SELECT @b2, @cBad1, CAST(DATEADD(DAY, 1, GETDATE()) AS DATE), '19:00', '21:00'
    UNION ALL SELECT @b3, @cFoot1, CAST(DATEADD(DAY, 2, GETDATE()) AS DATE), '17:00', '19:00'
  ),
  expanded AS (
    SELECT booking_id, court_id, slot_date, slot_t, end_t FROM demo_slots
    UNION ALL
    SELECT booking_id, court_id, slot_date, DATEADD(MINUTE, 30, slot_t), end_t
    FROM expanded WHERE DATEADD(MINUTE, 30, slot_t) < end_t
  )
  INSERT INTO dbo.booking_slots (booking_id, court_id, slot_date, slot_start, price)
  SELECT e.booking_id, e.court_id, e.slot_date, CONVERT(CHAR(5), e.slot_t, 108),
         ISNULL((SELECT TOP 1 pr.price FROM dbo.price_rules pr WHERE pr.court_id = e.court_id AND CONVERT(CHAR(5), e.slot_t, 108) >= pr.start_time AND CONVERT(CHAR(5), e.slot_t, 108) < pr.end_time ORDER BY pr.start_time DESC), 0)
  FROM expanded e
  WHERE NOT EXISTS (SELECT 1 FROM dbo.booking_slots s WHERE s.court_id = e.court_id AND s.slot_date = e.slot_date AND s.slot_start = CONVERT(CHAR(5), e.slot_t, 108))
  OPTION (MAXRECURSION 100);

  INSERT INTO dbo.reviews (booking_id, user_id, court_id, rating, comment, reply, reply_at)
  VALUES
  (@b1, @cust1, @cEpu1, 5, N'Mặt sân Cushion mới tinh, độ nảy chuẩn thi đấu, đèn LED sáng không bị chói mắt. Sẽ quay lại hàng tuần!', N'Cảm ơn bạn Sơn đã ủng hộ EPU Arena! Hẹn gặp lại đội bạn tuần tới nhé.', GETDATE());
END;
GO

