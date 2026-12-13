const express = require('express');
const router = express.Router();
const {
  listSports,
  createSport,
  updateSport,
  deleteSport,
  listFacilities,
  createFacility,
} = require('../controllers/sport.controller');
const authenticate = require('../middleware/auth.middleware');
const authorize = require('../middleware/role.middleware');
const { ROLES } = require('../config/roles');

router.get('/', listSports);
router.get('/facilities', listFacilities);

router.post('/', authenticate, authorize(ROLES.ADMIN), createSport);
router.put('/:id', authenticate, authorize(ROLES.ADMIN), updateSport);
router.delete('/:id', authenticate, authorize(ROLES.ADMIN), deleteSport);
router.post('/facilities', authenticate, authorize(ROLES.ADMIN), createFacility);

module.exports = router;

