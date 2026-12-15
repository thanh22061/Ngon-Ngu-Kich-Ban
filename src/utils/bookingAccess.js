const ApiError = require('./apiError');
const { isAdmin } = require('../config/roles');

/**
 * Kiểm tra quyền truy cập đơn đặt sân: chủ đơn hoặc ADMIN.
 * @param {object|null} booking
 * @param {object|null} actor
 * @param {string} [forbiddenMessage]
 */
function assertBookingAccess(booking, actor, forbiddenMessage = 'Bạn không có quyền truy cập đơn đặt sân này') {
  if (!booking) throw ApiError.notFound('Không tìm thấy đơn đặt sân');
  if (!isAdmin(actor) && booking.userId !== (actor && actor.id)) {
    throw ApiError.forbidden(forbiddenMessage);
  }
}

module.exports = { assertBookingAccess };
