const express = require('express');
const { optionalAuthenticate } = require('../middleware/auth.middleware');
const { chatLimiter } = require('../middleware/rateLimit.middleware');
const chatController = require('../controllers/chat.controller');

const router = express.Router();

router.use(optionalAuthenticate);

router.post('/sessions', chatController.createSession);
router.get('/sessions', chatController.listSessions);
router.get('/sessions/:id', chatController.getSession);
router.patch('/sessions/:id', chatController.renameSession);
router.delete('/sessions/:id', chatController.deleteSession);
router.post('/sessions/:id/messages', chatLimiter, chatController.sendMessage);

module.exports = router;
