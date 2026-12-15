const Chat = require('../models/chatModel');
const { getUserId } = require('../middleware/ownershipMiddleware');
const { generateChatResponse } = require('./aiController');
const { sendDirectMessage } = require('../services/chatMessageService');

const getActorId = req => Number(getUserId(req.user));

function parsePositiveInteger(value) {
    if (typeof value === 'number') return Number.isSafeInteger(value) && value > 0 ? value : null;
    if (typeof value !== 'string' || !/^\d+$/.test(value)) return null;
    const parsed = Number(value);
    return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

function parseBody(value) {
    if (typeof value !== 'string') return null;
    const body = value.trim();
    return body.length >= 1 && body.length <= 4000 ? body : null;
}

function parseClientMessageId(value) {
    if (value === undefined || value === null) return { valid: true, value: null };
    if (typeof value !== 'string') return { valid: false, value: null };
    const clientMessageId = value.trim();
    return {
        valid: clientMessageId.length >= 1 && clientMessageId.length <= 100,
        value: clientMessageId,
    };
}

function isTenantRequest(req) {
    return req.user?.role === 'tenant' && parsePositiveInteger(getUserId(req.user)) !== null;
}

function isGuestRequest(req) {
    return req.user?.role === 'guest' && parsePositiveInteger(getUserId(req.user)) !== null;
}

function isLandlordRequest(req) {
    return req.user?.role === 'landlord' && parsePositiveInteger(getUserId(req.user)) !== null;
}

// Tenants and guests (still searching for a room) share the renter-side
// messaging features: inbox, AI assistant, and contacting a landlord.
function isRenterRequest(req) {
    return isTenantRequest(req) || isGuestRequest(req);
}

// All three roles share the inbox/message endpoints; per-conversation access is
// still enforced by membership checks (Chat.isMember / getConversationForMember).
function isChatRequest(req) {
    return isRenterRequest(req) || isLandlordRequest(req);
}

exports.createDirect = async (req, res) => {
    try {
        if (!isGuestRequest(req) && !isTenantRequest(req)) return res.status(403).json({ message: 'Chỉ khách đang tìm phòng hoặc người thuê còn chỗ trống mới có thể nhắn tin tìm bạn cùng phòng.' });
        const me = getActorId(req);
        const target = parsePositiveInteger(req.params.userId);
        if (!target || me === target) return res.status(400).json({ message: 'Người dùng không hợp lệ.' });
        if (!(await Chat.areRoommateCandidates([me, target]))) return res.status(403).json({ message: 'Chỉ có thể nhắn tin tìm bạn giữa khách đang tìm phòng và người thuê còn chỗ trống.' });
        if (!(await Chat.areVisibleMatches(me, target))) {
            return res.status(403).json({ message: 'Chỉ có thể nhắn tin với người phù hợp trong kết quả tìm bạn.' });
        }
        const conversationId = await Chat.getOrCreateDirect(me, target);
        return res.status(201).json({ conversationId });
    } catch (error) {
        return res.status(error.statusCode || 500).json({ message: error.message });
    }
};

exports.createDirectWithLandlord = async (req, res) => {
    try {
        if (!isRenterRequest(req)) return res.status(403).json({ message: 'Chỉ người thuê hoặc khách đang tìm phòng mới có thể liên hệ chủ nhà qua mục này.' });
        const tenantId = getActorId(req);
        const landlordId = parsePositiveInteger(req.params.landlordId);
        const roomId = parsePositiveInteger(req.body?.roomId);
        if (!landlordId || !roomId) return res.status(400).json({ message: 'Thiếu thông tin phòng hoặc chủ nhà.' });
        if (!(await Chat.canContactAboutRoom(tenantId, landlordId, roomId))) {
            return res.status(403).json({ message: 'Không thể liên hệ chủ nhà cho phòng này.' });
        }
        const conversationId = await Chat.getOrCreateDirect(tenantId, landlordId, roomId);
        return res.status(201).json({ conversationId });
    } catch (error) {
        return res.status(error.statusCode || 500).json({ message: error.message });
    }
};

exports.createDirectWithTenant = async (req, res) => {
    try {
        if (!isLandlordRequest(req)) return res.status(403).json({ message: 'Chỉ chủ nhà mới có thể liên hệ người thuê qua mục này.' });
        const landlordId = getActorId(req);
        const tenantId = parsePositiveInteger(req.params.tenantId);
        const roomId = parsePositiveInteger(req.body?.roomId);
        if (!tenantId || !roomId) return res.status(400).json({ message: 'Thiếu thông tin phòng hoặc người thuê.' });
        if (!(await Chat.canContactAboutRoom(tenantId, landlordId, roomId))) {
            return res.status(403).json({ message: 'Không thể liên hệ người thuê cho phòng này.' });
        }
        const conversationId = await Chat.getOrCreateDirect(tenantId, landlordId, roomId);
        return res.status(201).json({ conversationId });
    } catch (error) {
        return res.status(error.statusCode || 500).json({ message: error.message });
    }
};

exports.getAiConversation = async (req, res) => {
    try {
        if (!isRenterRequest(req)) return res.status(403).json({ message: 'Chỉ người thuê hoặc khách đang tìm phòng mới có thể dùng trợ lý chat.' });
        return res.json({ conversationId: await Chat.getOrCreateAi(getActorId(req)) });
    } catch (error) {
        return res.status(error.statusCode || 500).json({ message: error.message });
    }
};

exports.listConversations = async (req, res) => {
    try {
        if (!isChatRequest(req)) return res.status(403).json({ message: 'Chỉ người thuê, khách đang tìm phòng hoặc chủ nhà mới có thể nhắn tin.' });
        return res.json(await Chat.listForUser(getActorId(req)));
    } catch (error) {
        return res.status(error.statusCode || 500).json({ message: error.message });
    }
};

exports.listMessages = async (req, res) => {
    try {
        if (!isChatRequest(req)) return res.status(403).json({ message: 'Chỉ người thuê, khách đang tìm phòng hoặc chủ nhà mới có thể nhắn tin.' });
        const conversationId = parsePositiveInteger(req.params.id);
        const before = req.query.before === undefined ? null : parsePositiveInteger(req.query.before);
        const limit = req.query.limit === undefined ? 50 : parsePositiveInteger(req.query.limit);
        if (!conversationId || (req.query.before !== undefined && !before) || !limit || limit > 100) {
            return res.status(400).json({ message: 'Tham số phân trang không hợp lệ.' });
        }
        const userId = getActorId(req);
        if (!(await Chat.isMember(conversationId, userId))) {
            return res.status(404).json({ message: 'Không tìm thấy cuộc hội thoại.' });
        }
        return res.json(await Chat.listMessages(conversationId, userId, before, limit));
    } catch (error) {
        console.error('[chat] listMessages failed:', error);
        return res.status(error.statusCode || 500).json({ message: error.message });
    }
};

exports.sendMessage = async (req, res) => {
    try {
        if (!isChatRequest(req)) return res.status(403).json({ message: 'Chỉ người thuê, khách đang tìm phòng hoặc chủ nhà mới có thể nhắn tin.' });
        const conversationId = parsePositiveInteger(req.params.id);
        const body = parseBody(req.body?.body);
        const clientMessageId = parseClientMessageId(req.body?.clientMessageId);
        if (!conversationId || !body || !clientMessageId.valid) {
            return res.status(400).json({ message: 'Tin nhắn hoặc mã tin nhắn không hợp lệ.' });
        }
        const result = await sendDirectMessage({
            conversationId,
            senderId: getActorId(req),
            body,
            clientMessageId: clientMessageId.value,
        });
        return res.status(result.created ? 201 : 200).json(result.message);
    } catch (error) {
        return res.status(error.statusCode || 500).json({ message: error.message });
    }
};

exports.uploadAttachment = async (req, res) => {
    try {
        if (!isChatRequest(req)) return res.status(403).json({ message: 'Chỉ người thuê, khách đang tìm phòng hoặc chủ nhà mới có thể nhắn tin.' });
        const conversationId = parsePositiveInteger(req.params.id);
        if (!conversationId) return res.status(400).json({ message: 'Cuộc hội thoại không hợp lệ.' });
        if (!req.file) return res.status(400).json({ message: 'Không có file được tải lên.' });
        const clientMessageId = parseClientMessageId(req.body?.clientMessageId);
        if (!clientMessageId.valid) return res.status(400).json({ message: 'Mã tin nhắn không hợp lệ.' });

        const isImage = (req.file.mimetype || '').startsWith('image/');
        const result = await sendDirectMessage({
            conversationId,
            senderId: getActorId(req),
            body: req.file.originalname.slice(0, 255),
            clientMessageId: clientMessageId.value,
            kind: isImage ? 'image' : 'file',
            attachment: {
                url: req.file.path,
                name: req.file.originalname,
                size: req.file.size,
                mime: req.file.mimetype,
            },
        });
        return res.status(result.created ? 201 : 200).json(result.message);
    } catch (error) {
        return res.status(error.statusCode || 500).json({ message: error.message });
    }
};

exports.readConversation = async (req, res) => {
    try {
        if (!isChatRequest(req)) return res.status(403).json({ message: 'Chỉ người thuê, khách đang tìm phòng hoặc chủ nhà mới có thể nhắn tin.' });
        const conversationId = parsePositiveInteger(req.params.id);
        const suppliedMessageId = req.body?.messageId;
        const messageId = suppliedMessageId === undefined || suppliedMessageId === null
            ? null
            : parsePositiveInteger(suppliedMessageId);
        if (!conversationId || (suppliedMessageId !== undefined && suppliedMessageId !== null && !messageId)) {
            return res.status(400).json({ message: 'Mã cuộc hội thoại hoặc tin nhắn không hợp lệ.' });
        }
        if (!(await Chat.markRead(conversationId, getActorId(req), messageId))) {
            return res.status(404).json({ message: 'Không tìm thấy cuộc hội thoại hoặc tin nhắn.' });
        }
        return res.json({ success: true });
    } catch (error) {
        return res.status(error.statusCode || 500).json({ message: error.message });
    }
};

exports.chatWithAi = async (req, res) => {
    try {
        if (!isRenterRequest(req)) return res.status(403).json({ message: 'Chỉ người thuê hoặc khách đang tìm phòng mới có thể dùng trợ lý chat.' });
        const body = parseBody(req.body?.body);
        const clientMessageId = parseClientMessageId(req.body?.clientMessageId);
        if (!body || !clientMessageId.valid) {
            return res.status(400).json({ message: 'Tin nhắn hoặc mã tin nhắn không hợp lệ.' });
        }

        const userId = getActorId(req);
        const conversationId = await Chat.getOrCreateAi(userId);
        const userResult = await Chat.createMessage(conversationId, userId, body, 'text', clientMessageId.value);
        let assistantMessage = await Chat.getAssistantReply(userResult.message.message_id);

        if (!assistantMessage) {
            const history = await Chat.getAiHistoryBefore(conversationId, userId, userResult.message.message_id);
            const responseText = await generateChatResponse(userResult.message.body, history);
            const assistantResult = await Chat.createAssistantMessage(
                conversationId,
                userId,
                responseText,
                userResult.message.message_id
            );
            assistantMessage = assistantResult.message;
        }

        await Chat.markRead(conversationId, userId, assistantMessage.message_id);
        return res.status(userResult.created ? 201 : 200).json({
            conversationId,
            message: userResult.message,
            assistantMessage,
        });
    } catch (error) {
        return res.status(error.statusCode || 500).json({ message: error.message });
    }
};

exports.validation = { parsePositiveInteger, parseBody, parseClientMessageId };
