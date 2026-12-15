const express = require('express');
const router = express.Router();
const controller = require('../controllers/chatController');
const { protect, landlordOnly } = require('../middleware/authMiddleware');
const roommateAccess = require('../middleware/roommateAccess');
const renterOnly = require('../middleware/renterOnly');
const { chatUpload } = require('../middleware/chatUploadMiddleware');

function handleUpload(req, res, next) {
    chatUpload.single('file')(req, res, (error) => {
        if (!error) return next();
        const statusCode = error.statusCode || (error.code === 'LIMIT_FILE_SIZE' ? 400 : 500);
        const message = error.code === 'LIMIT_FILE_SIZE' ? 'File vượt quá 15MB.' : (error.message || 'Tải file thất bại.');
        return res.status(statusCode).json({ message });
    });
}

router.use(protect);

// AI assistant — shared by both renter roles (tenant and guest)
router.get('/conversations/ai', renterOnly, controller.getAiConversation);
router.post('/conversations/ai/messages', renterOnly, controller.chatWithAi);

// Roommate direct messaging: a searching guest, or a tenant whose room has a free place
router.post('/conversations/direct/:userId', roommateAccess(), controller.createDirect);

// Renter -> landlord direct contact, scoped to a room the landlord owns
router.post('/conversations/direct/landlord/:landlordId', renterOnly, controller.createDirectWithLandlord);
router.post('/conversations/direct/tenant/:tenantId', landlordOnly, controller.createDirectWithTenant);

// Shared inbox endpoints (tenant or landlord) — per-conversation access is
// enforced by conversation membership inside the controller, not by role.
router.get('/conversations', controller.listConversations);
router.get('/conversations/:id/messages', controller.listMessages);
router.post('/conversations/:id/messages', controller.sendMessage);
router.post('/conversations/:id/attachments', handleUpload, controller.uploadAttachment);
router.put('/conversations/:id/read', controller.readConversation);

module.exports = router;
