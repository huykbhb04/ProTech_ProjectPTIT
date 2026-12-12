const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/authMiddleware');
const { getUserId } = require('../middleware/ownershipMiddleware');
const firebaseService = require('../services/firebaseService');

router.post('/token', protect, async (req, res) => {
    try {
        if (!firebaseService.isReady()) {
            return res.status(503).json({ message: 'Firebase chưa được cấu hình trên server.' });
        }
        const userId = getUserId(req.user);
        const customToken = await firebaseService.createCustomToken(userId, req.user.role);
        res.json({ customToken });
    } catch (error) {
        console.error('[FirebaseRoutes] /token error:', error.message);
        res.status(500).json({ message: 'Không tạo được Firebase token.' });
    }
});

router.post('/fcm-token', protect, async (req, res) => {
    try {
        const { token } = req.body;
        if (!token || typeof token !== 'string' || token.length < 20) {
            return res.status(400).json({ message: 'FCM token không hợp lệ.' });
        }
        await firebaseService.saveFcmToken(getUserId(req.user), token, {
            userAgent: req.headers['user-agent'],
        });
        res.json({ success: true });
    } catch (error) {
        console.error('[FirebaseRoutes] /fcm-token error:', error.message);
        res.status(500).json({ message: 'Không lưu được FCM token.' });
    }
});

router.delete('/fcm-token', protect, async (req, res) => {
    try {
        const { token } = req.body || {};
        if (token && typeof token === 'string') {
            await firebaseService.removeFcmToken(getUserId(req.user), token);
        }
        res.json({ success: true });
    } catch (error) {
        console.error('[FirebaseRoutes] DELETE /fcm-token error:', error.message);
        res.status(500).json({ message: 'Không xóa được FCM token.' });
    }
});

router.get('/presence/:userId', protect, async (req, res) => {
    try {
        const presence = await firebaseService.getUserPresence(req.params.userId);
        res.json({ presence });
    } catch (error) {
        console.error('[FirebaseRoutes] /presence error:', error.message);
        res.status(500).json({ message: 'Không lấy được trạng thái online.' });
    }
});

module.exports = router;
