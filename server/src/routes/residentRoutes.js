const express = require('express');
const router = express.Router();
const residentController = require('../controllers/residentController');
const { protect } = require('../middleware/authMiddleware');

router.use(protect);
router.get('/contracts/:contractId', residentController.getResidents);
router.put('/contracts/:contractId', residentController.saveResidents);

module.exports = router;
