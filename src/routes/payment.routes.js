const express = require('express');
const router = express.Router();
const {
  createVnpayUrl,
  vnpayIpn,
  vnpayReturn,
  confirm,
  confirmRefund,
  transferNotice,
} = require('../controllers/payment.controller');
const authenticate = require('../middleware/auth.middleware');
const authorize = require('../middleware/role.middleware');
const { ROLES } = require('../config/roles');

router.get('/vnpay-ipn', vnpayIpn);
router.get('/vnpay-return', vnpayReturn);

router.post('/:bookingId/vnpay', authenticate, createVnpayUrl);
router.post('/:bookingId/transfer-notice', authenticate, transferNotice);
router.post('/:bookingId/confirm', authenticate, authorize(ROLES.ADMIN), confirm);
router.post('/:bookingId/refund/confirm', authenticate, authorize(ROLES.ADMIN), confirmRefund);

module.exports = router;
