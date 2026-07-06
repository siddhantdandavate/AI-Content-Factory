const express = require('express');
const router = express.Router();

// Basic health check route
router.get('/', (req, res) => {
    res.json({
        name: 'AI Content Factory API',
        version: '1.0',
        status: 'Running',
        phase: 3
    });
});

// Active routes
router.use('/', require('./script'));
router.use('/', require('./scene'));
router.use('/', require('./image'));
router.use('/', require('./voice'));

// Future placeholder routes
// router.post('/generate-video', videoController.generate);

// Project Engine Route
router.use('/', require('./project'));

module.exports = router;
