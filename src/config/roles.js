/**
 * Nguồn duy nhất định nghĩa vai trò người dùng ở Backend.
 * Dùng lại module UMD trong shared/ để Frontend và Backend không lệch nhau.
 */
const { ROLES, hasRole, isAdmin } = require('../../shared/roles');

module.exports = { ROLES, hasRole, isAdmin };
