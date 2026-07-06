/**
 * Voice Routes
 * Exposes the /generate-voice endpoint.
 */

const express = require('express');
const router = express.Router();
const voiceController = require('../controllers/voiceController');

router.post('/generate-voice', voiceController.generate);

module.exports = router;
