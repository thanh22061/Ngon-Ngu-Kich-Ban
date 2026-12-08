const express = require('express');
const router = express.Router();
const matchController = require('../controllers/match.controller');

// GET /api/v1/matches
router.get('/', matchController.listMatches);

// GET /api/v1/matches/:id
router.get('/:id', matchController.getMatchById);

// POST /api/v1/matches
router.post('/', matchController.createMatch);

// POST /api/v1/matches/:id/join
router.post('/:id/join', matchController.joinMatch);

// POST /api/v1/matches/:id/cancel
router.post('/:id/cancel', matchController.cancelMatch);

module.exports = router;

