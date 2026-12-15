const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/authMiddleware');
const { getSidebarCounts } = require('../controllers/sidebarCountController');

router.get('/', protect, getSidebarCounts);

module.exports = router;
