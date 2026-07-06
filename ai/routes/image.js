/**
 * Image Routes
 * Exposes the /generate-image endpoint.
 */

const express = require('express');
const router = express.Router();
const imageController = require('../controllers/imageController');

router.post('/generate-image', imageController.generate);

module.exports = router;
