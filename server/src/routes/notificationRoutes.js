const express = require('express');
const router = express.Router();
const Notification = require('../models/notificationModel');
const { protect } = require('../middleware/authMiddleware');

router.get('/', protect, async (req, res) => {
    try {
        const userId = req.user.user_id || req.user.userId;
        const notis = await Notification.getByUser(userId);
        res.json(notis);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

router.get('/:id', protect, async (req, res) => {
    try {
        const noti = await Notification.getById(req.params.id, req.user.user_id || req.user.userId);
        if (!noti) return res.status(404).json({ message: 'Không tìm thấy thông báo.' });
        res.json(noti);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

router.put('/:id/read', protect, async (req, res) => {
    try {
        await Notification.markAsRead(req.params.id, req.user.user_id || req.user.userId);
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

router.put('/read-all', protect, async (req, res) => {
    try {
        await Notification.markAllAsRead(req.user.user_id || req.user.userId);
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

module.exports = router;
