const express = require('express');
const router = express.Router();
const {
  list,
  detail,
  create,
  update,
  remove,
  addPriceRule,
  updatePriceRule,
  deletePriceRule,
  addCourtImage,
} = require('../controllers/court.controller');
const authenticate = require('../middleware/auth.middleware');
const authorize = require('../middleware/role.middleware');
const { ROLES } = require('../config/roles');
const upload = require('../middleware/upload.middleware');

router.get('/', list);
router.get('/:id', detail);

router.post('/', authenticate, authorize(ROLES.ADMIN), create);
router.put('/:id', authenticate, authorize(ROLES.ADMIN), update);
router.delete('/:id', authenticate, authorize(ROLES.ADMIN), remove);

// Price rules management
router.post('/:id/price-rules', authenticate, authorize(ROLES.ADMIN), addPriceRule);
router.put('/price-rules/:ruleId', authenticate, authorize(ROLES.ADMIN), updatePriceRule);
router.delete('/price-rules/:ruleId', authenticate, authorize(ROLES.ADMIN), deletePriceRule);

// Court images
router.post(
  '/:id/images',
  authenticate,
  authorize(ROLES.ADMIN),
  upload.single('image'),
  addCourtImage
);

module.exports = router;
