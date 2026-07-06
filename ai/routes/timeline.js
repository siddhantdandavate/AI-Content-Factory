const express = require('express');
const router = express.Router();
const timelineController = require('../controllers/timelineController');

// POST /api/generate-timeline
router.post('/generate-timeline', timelineController.generate);

// GET /api/timeline/:projectId
router.get('/timeline/:projectId', timelineController.getTimeline);

module.exports = router;
