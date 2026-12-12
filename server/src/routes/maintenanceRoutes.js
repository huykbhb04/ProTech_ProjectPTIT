const express = require('express');
const router = express.Router();
const maintenanceController = require('../controllers/maintenanceController');
const { protect, landlordOnly } = require('../middleware/authMiddleware');

router.get('/', protect, landlordOnly, maintenanceController.getLandlordRequests);
router.put('/:id/status', protect, landlordOnly, maintenanceController.updateStatus);

module.exports = router;
