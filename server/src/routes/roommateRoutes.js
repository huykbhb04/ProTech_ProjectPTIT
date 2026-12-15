const express = require('express');
const router = express.Router();
const roommateController = require('../controllers/roommateController');
const { protect } = require('../middleware/authMiddleware');
const roommateAccess = require('../middleware/roommateAccess');

router.use(protect);

// A tenant whose room is full may still open the page and read why; everything else needs a free place.
router.get('/profile', roommateAccess({ allowFullRoom: true }), roommateController.getMyProfile);
router.post('/profile', roommateAccess(), roommateController.updateProfile);
router.patch('/profile/status', roommateAccess(), roommateController.updateStatus);
router.get('/matches', roommateAccess(), roommateController.findMatches);
router.post('/saved/toggle', roommateAccess(), roommateController.toggleSave);

module.exports = router;
