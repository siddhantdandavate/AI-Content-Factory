const express = require('express');
const router = express.Router();
const projectController = require('../controllers/projectController');

// Project generation pipeline
router.post('/generate-project', projectController.generate);

// Project status polling
router.get('/project-status/:projectId', projectController.getStatus);

module.exports = router;
