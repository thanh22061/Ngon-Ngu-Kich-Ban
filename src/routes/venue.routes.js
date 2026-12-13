const express = require('express');
const router = express.Router();
const {
  list,
  listManagedVenues,
  detail,
  getAvailability,
  create,
  update,
  remove,
} = require('../controllers/venue.controller');
const authenticate = require('../middleware/auth.middleware');
const authorize = require('../middleware/role.middleware');
const { ROLES } = require('../config/roles');

// Quản lý cụm sân (phải đặt trước /:slug)
router.get('/owner/me', authenticate, authorize(ROLES.ADMIN), listManagedVenues);

// Public routes
router.get('/', list);
router.get('/:id/availability', getAvailability);
router.get('/:slug', detail);

// Admin CRUD
router.post('/', authenticate, authorize(ROLES.ADMIN), create);
router.put('/:id', authenticate, authorize(ROLES.ADMIN), update);
router.delete('/:id', authenticate, authorize(ROLES.ADMIN), remove);

module.exports = router;
