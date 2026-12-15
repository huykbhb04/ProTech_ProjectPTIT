const express = require('express');
const router = express.Router();
const tenantController = require('../controllers/tenantController');
const { protect } = require('../middleware/authMiddleware');

router.get('/my-room', protect, tenantController.getMyRoom);
router.post('/maintenance', protect, tenantController.createMaintenanceRequest);
router.post('/complaints', protect, require('../controllers/complaintController').submitComplaint);

module.exports = router;
