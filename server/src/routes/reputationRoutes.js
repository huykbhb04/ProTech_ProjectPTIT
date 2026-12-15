const express = require('express');
const router = express.Router();
const { protect, landlordOnly } = require('../middleware/authMiddleware');
const { myReputation } = require('../controllers/reputationController');

router.get('/me', protect, landlordOnly, myReputation);

module.exports = router;
