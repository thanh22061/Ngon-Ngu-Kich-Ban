/**
 * Vai trò người dùng dùng chung cho Backend (require) và Frontend (<script>).
 * Chỉ còn 2 vai trò: CUSTOMER và ADMIN.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.SZRoles = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  const ROLES = Object.freeze({
    CUSTOMER: 'CUSTOMER',
    ADMIN: 'ADMIN',
  });

  function hasRole(user, role) {
    if (!user || !user.role) return false;
    const roleName = typeof user.role === 'string' ? user.role : user.role.name;
    return roleName === role;
  }

  function isAdmin(user) {
    return hasRole(user, ROLES.ADMIN);
  }

  return { ROLES, hasRole, isAdmin };
});
