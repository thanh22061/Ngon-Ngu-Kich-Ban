const express = require('express');
const router = express.Router();
const {
  getDashboardStats,
  getVenueStats,
  listUsers,
  updateUserStatus,
  togglePasswordMode,
  listAllVenues,
  updateVenueStatus,
  listAllBookings,
} = require('../controllers/admin.controller');
const { expireStale } = require('../controllers/booking.controller');
const authenticate = require('../middleware/auth.middleware');
const authorize = require('../middleware/role.middleware');
const { ROLES } = require('../config/roles');

router.use(authenticate, authorize(ROLES.ADMIN));

router.get('/stats', getDashboardStats);
router.get('/venue-stats', getVenueStats);
router.get('/users', listUsers);
router.post('/users/password-mode', togglePasswordMode);
router.patch('/users/:id/status', updateUserStatus);
router.get('/venues', listAllVenues);
router.patch('/venues/:id/status', updateVenueStatus);
router.get('/bookings', listAllBookings);
router.post('/bookings/expire', expireStale);

module.exports = router;

