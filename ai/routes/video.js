const express = require('express');
const router = express.Router();
const videoController = require('../controllers/videoController');

// POST /api/generate-video
router.post('/generate-video', videoController.generate);

// GET /api/render-status/:jobId
router.get('/render-status/:jobId', videoController.getStatus);

module.exports = router;
