// Nạp biến môi trường trước mọi module khác để shared/paymentPolicy đọc đúng HOLD_MINUTES.
const { PORT, NODE_ENV } = require('./config/environment');
const app = require('./app');
const prisma = require('./config/db');
const bookingService = require('./services/bookingService');

const EXPIRE_INTERVAL_MS = 60 * 1000;

function startExpiryJob() {
  const timer = setInterval(async () => {
    try {
      const expired = await bookingService.expireStaleBookings();
      if (expired > 0) {
        console.log(`⏰ Đã hủy ${expired} đơn hết hạn giữ chỗ`);
      }
    } catch (error) {
      console.warn('⚠️ Không quét được đơn hết hạn:', error.message);
    }
  }, EXPIRE_INTERVAL_MS);
  timer.unref();
  return timer;
}

async function startServer() {
  try {
    // Test SQL Server database connection
    await prisma.$connect();
    console.log('✅ Connected to Microsoft SQL Server via Prisma successfully!');

    app.listen(PORT, () => {
      console.log(`🚀 SportZone Backend Server is running in [${NODE_ENV}] mode on port ${PORT}`);
      console.log(`🌐 Frontend Web UI:  http://localhost:${PORT}`);
      console.log(`📡 Health Check URL: http://localhost:${PORT}/api/health`);
      console.log(`📚 API Base URL:     http://localhost:${PORT}/api/v1`);
    });
    startExpiryJob();
  } catch (error) {
    console.error('❌ SQL Server connection warning:', error.message);
    app.listen(PORT, () => {
      console.warn(`⚠️ Server listening on port ${PORT} (SQL Server pending connection: ${error.message})`);
      console.log(`🌐 Frontend Web UI:  http://localhost:${PORT}`);
    });
    startExpiryJob();
  }
}

startServer();
