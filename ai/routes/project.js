const express = require('express');
const router = express.Router();
const projectController = require('../controllers/projectController');

// Existing endpoints
router.post('/generate-project', projectController.generate);
router.get('/project-status/:projectId', projectController.getStatus);

// New Control Center endpoints
router.get('/projects', projectController.listProjects);
router.post('/projects', projectController.createProject);
router.get('/projects/:projectId', projectController.getProject);
router.post('/projects/:projectId/generate', projectController.generateAsync);
router.post('/projects/:projectId/resume', projectController.generateAsync); // Uses the same async engine

// Media and streaming endpoints
router.get('/projects/:projectId/video', projectController.streamVideo);
router.get('/projects/:projectId/thumbnail', projectController.getThumbnail);
router.get('/projects/:projectId/subtitles/:type', projectController.getSubtitles); // type = srt | vtt

// SEO
router.put('/projects/:projectId/seo', projectController.updateSeo);

module.exports = router;
