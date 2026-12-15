const express = require('express');
const router = express.Router();
const userController = require('../controllers/userController');
const authController = require('../controllers/authController');
const { protect } = require('../middleware/authMiddleware');
const { upload } = require('../middleware/uploadMiddleware');

router.get('/me', protect, userController.getProfile);
router.put('/profile', protect, userController.updateProfile);
router.post('/avatar', protect, upload.single('avatar'), userController.uploadAvatar);

router.put('/password', protect, userController.changePassword);

router.post('/email/request-change', protect, authController.requestEmailChange);
router.post('/email/confirm-change', protect, authController.confirmEmailChange);

router.get('/receiving-account', protect, userController.getReceivingAccount);
router.put('/receiving-account', protect, userController.saveReceivingAccount);
router.delete('/receiving-account', protect, userController.resetReceivingAccount);

router.post('/verify-id', protect, upload.single('idCardImage'), userController.verifyIdentity);

module.exports = router;
