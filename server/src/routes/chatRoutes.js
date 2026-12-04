const express = require('express');
const router = express.Router();
const controller = require('../controllers/chatController');
const { protect } = require('../middleware/authMiddleware');
const tenantOnly = require('../middleware/roommateTenantOnly');

router.use(protect, tenantOnly);
router.get('/conversations', controller.listConversations);
router.get('/conversations/ai', controller.getAiConversation);
router.post('/conversations/ai/messages', controller.chatWithAi);
router.post('/conversations/direct/:userId', controller.createDirect);
router.get('/conversations/:id/messages', controller.listMessages);
router.post('/conversations/:id/messages', controller.sendMessage);
router.put('/conversations/:id/read', controller.readConversation);

module.exports = router;
