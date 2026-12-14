const paymentService = require('../services/paymentService');
const prisma = require('../config/db');
const ApiError = require('../utils/apiError');
const ApiResponse = require('../utils/apiResponse');
const { BASE_URL } = require('../config/environment');

/**
 * POST /api/v1/payments/:bookingId/vnpay
 */
async function createVnpayUrl(req, res, next) {
  try {
    const result = await paymentService.createVnpayUrl(
      req.params.bookingId,
      req.user,
      { ipAddr: req.ip || '127.0.0.1' }
    );
    return ApiResponse.success(res, result, 'Tạo đường dẫn thanh toán VNPay thành công');
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/v1/payments/vnpay-ipn
 * VNPay gọi server-to-server. Luôn trả HTTP 200 với RspCode chuẩn.
 */
async function vnpayIpn(req, res) {
  try {
    const result = await paymentService.handleVnpayCallback(req.query, 'IPN');
    return res.status(200).json({
      RspCode: result.RspCode,
      Message: result.Message,
    });
  } catch (error) {
    console.error('[vnpay-ipn]', error.message);
    return res.status(200).json({ RspCode: '99', Message: 'Unknown error' });
  }
}

/**
 * GET /api/v1/payments/vnpay-return
 * Trình duyệt quay về sau khi thanh toán; không tin query để set trạng thái nếu chữ ký sai.
 */
async function vnpayReturn(req, res) {
  let status = 'failed';
  let code = '';
  try {
    const result = await paymentService.handleVnpayCallback(req.query, 'RETURN');
    status = result.redirectStatus === 'success' ? 'success' : 'failed';
    code = result.bookingCode || '';
  } catch (error) {
    console.error('[vnpay-return]', error.message);
  }
  const query = new URLSearchParams({ payment: status, code, source: 'vnpay' });
  return res.redirect(302, `${BASE_URL}/?${query.toString()}`);
}

/**
 * POST /api/v1/payments/:bookingId/confirm
 * ADMIN xác nhận đã thu tiền (VietQR / tiền mặt).
 */
async function confirm(req, res, next) {
  try {
    const result = await paymentService.confirmPaymentByAdmin(
      req.params.bookingId,
      req.body || {},
      req.user.id
    );
    return ApiResponse.success(res, result, 'Xác nhận thanh toán thành công');
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/v1/payments/:bookingId/refund/confirm
 * ADMIN xác nhận đã chuyển tiền hoàn cho khách.
 */
async function confirmRefund(req, res, next) {
  try {
    const bookingId = Number(req.params.bookingId);
    const payment = await prisma.payment.findFirst({ where: { bookingId } });
    if (!payment) {
      return next(ApiError.notFound('Không tìm thấy giao dịch thanh toán của đơn này'));
    }
    const result = await paymentService.confirmRefund(payment.id, req.user.id);
    return ApiResponse.success(res, result, 'Xác nhận hoàn tiền thành công');
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/v1/payments/:bookingId/transfer-notice
 * Khách báo đã chuyển khoản; chỉ tạo thông báo cho ADMIN, không đổi trạng thái.
 */
async function transferNotice(req, res, next) {
  try {
    const result = await paymentService.recordTransferNotice(req.params.bookingId, req.user);
    return ApiResponse.success(res, result, 'Đã ghi nhận, vui lòng chờ ADMIN xác nhận thanh toán');
  } catch (error) {
    next(error);
  }
}

module.exports = {
  createVnpayUrl,
  vnpayIpn,
  vnpayReturn,
  confirm,
  confirmRefund,
  transferNotice,
};
