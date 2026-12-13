const express = require('express');
const router = express.Router();
const aiController = require('../controllers/aiController');
const { protect } = require('../middleware/authMiddleware');

// AI Description
router.post('/generate-description', protect, aiController.generateDescription);

// AI Chat
router.post('/chat', protect, aiController.chat);

// AI Price Suggestion (ML V6)
router.post('/predict-price', protect, aiController.predictPrice);
router.get('/price-model-status', protect, aiController.getPriceModelStatus);

module.exports = router;
