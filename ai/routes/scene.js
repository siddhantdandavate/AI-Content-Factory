/**
 * Scene Routes
 * Exposes the /generate-scenes endpoint.
 */

const express = require('express');
const router = express.Router();
const sceneController = require('../controllers/sceneController');

router.post('/generate-scenes', sceneController.generate);

module.exports = router;
