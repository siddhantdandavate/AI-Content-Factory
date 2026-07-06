/**
 * Script Routes
 * Exposes the /generate-script endpoint.
 */

const express = require('express');
const router = express.Router();
const scriptController = require('../controllers/scriptController');

router.post('/generate-script', scriptController.generate);

module.exports = router;
