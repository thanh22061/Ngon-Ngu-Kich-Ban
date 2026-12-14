const express = require('express');
const router = express.Router();
const {
  quote,
  create,
  mine,
  listVenueBookings,
  detail,
  cancel,
} = require('../controllers/booking.controller');
const authenticate = require('../middleware/auth.middleware');
const authorize = require('../middleware/role.middleware');
const ensureBookingAccess = require('../middleware/ensureBookingAccess');
const { ROLES } = require('../config/roles');

router.post('/quote', authenticate, quote);
router.post('/', authenticate, create);
router.get('/me', authenticate, mine);
router.get('/owner', authenticate, authorize(ROLES.ADMIN), listVenueBookings);
router.get('/:id', authenticate, ensureBookingAccess, detail);
router.post('/:id/cancel', authenticate, cancel);

module.exports = router;
