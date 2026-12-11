const express = require('express');
const router = express.Router();
const { validateRegister, validateLogin } = require('../validators/auth.validator');
const {
  register,
  login,
  googleLogin,
  getGoogleConfig,
  saveGoogleConfig,
  me,
  updateProfile,
  changePassword,
  verifyTwoFactorLogin,
  resendTwoFactorLogin,
  requestEnableTwoFactor,
  confirmEnableTwoFactor,
  disableTwoFactor,
} = require('../controllers/auth.controller');
const authenticate = require('../middleware/auth.middleware');
const authorize = require('../middleware/role.middleware');
const upload = require('../middleware/upload.middleware');

router.post('/register', validateRegister, register);
router.post('/login', validateLogin, login);
router.post('/2fa/verify-login', verifyTwoFactorLogin);
router.post('/2fa/resend-login', resendTwoFactorLogin);
router.post('/2fa/enable/request', authenticate, requestEnableTwoFactor);
router.post('/2fa/enable/confirm', authenticate, confirmEnableTwoFactor);
router.post('/2fa/disable', authenticate, disableTwoFactor);
router.post('/google', googleLogin);
router.get('/google-config', getGoogleConfig);
router.post('/google-config', authenticate, authorize('ADMIN'), saveGoogleConfig);
router.get('/me', authenticate, me);
router.put('/profile', authenticate, upload.single('avatar'), updateProfile);
router.put('/change-password', authenticate, changePassword);

module.exports = router;
