const express = require('express');
const router = express.Router();
const matchController = require('../controllers/match.controller');
const authenticate = require('../middleware/auth.middleware');

// GET /api/v1/matches
router.get('/', matchController.listMatches);

// GET /api/v1/matches/:id
router.get('/:id', matchController.getMatchById);

// POST /api/v1/matches
router.post('/', authenticate, matchController.createMatch);

// POST /api/v1/matches/:id/join
router.post('/:id/join', authenticate, matchController.joinMatch);

// POST /api/v1/matches/:id/cancel
router.post('/:id/cancel', authenticate, matchController.cancelMatch);

module.exports = router;

