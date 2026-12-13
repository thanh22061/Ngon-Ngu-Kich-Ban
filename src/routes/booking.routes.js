const express = require('express');
const router = express.Router();
const {
  create,
  mine,
  listVenueBookings,
  detail,
  cancel,
  updateStatus,
} = require('../controllers/booking.controller');
const authenticate = require('../middleware/auth.middleware');
const authorize = require('../middleware/role.middleware');
const { ROLES } = require('../config/roles');

router.post('/', authenticate, create);
router.get('/me', authenticate, mine);
router.get('/owner', authenticate, authorize(ROLES.ADMIN), listVenueBookings);
router.get('/:id', authenticate, detail);
router.post('/:id/cancel', authenticate, cancel);
router.patch('/:id/status', authenticate, authorize(ROLES.ADMIN), updateStatus);

module.exports = router;
