const Chat = require('../models/chatModel');
const { getUserId } = require('../middleware/ownershipMiddleware');
const { generateChatResponse } = require('./aiController');
const { sendDirectMessage } = require('../services/chatMessageService');

const getTenantId = req => Number(getUserId(req.user));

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

exports.createDirect = async (req, res) => {
    try {
        if (!isTenantRequest(req)) return res.status(403).json({ message: 'Chỉ tenant mới có thể nhắn tin.' });
        const me = getTenantId(req);
        const target = parsePositiveInteger(req.params.userId);
        if (!target || me === target) return res.status(400).json({ message: 'Người dùng không hợp lệ.' });
        if (!(await Chat.areTenants([me, target]))) return res.status(403).json({ message: 'Chỉ tenant mới có thể nhắn tin.' });
        if (!(await Chat.areVisibleMatches(me, target))) {
            return res.status(403).json({ message: 'Chỉ có thể nhắn tin với người phù hợp trong kết quả tìm bạn.' });
        }
        const conversationId = await Chat.getOrCreateDirect(me, target);
        return res.status(201).json({ conversationId });
    } catch (error) {
        return res.status(error.statusCode || 500).json({ message: error.message });
    }
};

exports.getAiConversation = async (req, res) => {
    try {
        if (!isTenantRequest(req)) return res.status(403).json({ message: 'Chỉ tenant mới có thể dùng trợ lý chat.' });
        return res.json({ conversationId: await Chat.getOrCreateAi(getTenantId(req)) });
    } catch (error) {
        return res.status(error.statusCode || 500).json({ message: error.message });
    }
};

exports.listConversations = async (req, res) => {
    try {
        if (!isTenantRequest(req)) return res.status(403).json({ message: 'Chỉ tenant mới có thể nhắn tin.' });
        return res.json(await Chat.listForUser(getTenantId(req)));
    } catch (error) {
        return res.status(error.statusCode || 500).json({ message: error.message });
    }
};

exports.listMessages = async (req, res) => {
    try {
        if (!isTenantRequest(req)) return res.status(403).json({ message: 'Chỉ tenant mới có thể nhắn tin.' });
        const conversationId = parsePositiveInteger(req.params.id);
        const before = req.query.before === undefined ? null : parsePositiveInteger(req.query.before);
        const limit = req.query.limit === undefined ? 50 : parsePositiveInteger(req.query.limit);
        if (!conversationId || (req.query.before !== undefined && !before) || !limit || limit > 100) {
            return res.status(400).json({ message: 'Tham số phân trang không hợp lệ.' });
        }
        const userId = getTenantId(req);
        if (!(await Chat.isMember(conversationId, userId))) {
            return res.status(404).json({ message: 'Không tìm thấy cuộc hội thoại.' });
        }
        return res.json(await Chat.listMessages(conversationId, userId, before, limit));
    } catch (error) {
        return res.status(error.statusCode || 500).json({ message: error.message });
    }
};

exports.sendMessage = async (req, res) => {
    try {
        if (!isTenantRequest(req)) return res.status(403).json({ message: 'Chỉ tenant mới có thể nhắn tin.' });
        const conversationId = parsePositiveInteger(req.params.id);
        const body = parseBody(req.body?.body);
        const clientMessageId = parseClientMessageId(req.body?.clientMessageId);
        if (!conversationId || !body || !clientMessageId.valid) {
            return res.status(400).json({ message: 'Tin nhắn hoặc mã tin nhắn không hợp lệ.' });
        }
        const result = await sendDirectMessage({
            conversationId,
            senderId: getTenantId(req),
            body,
            clientMessageId: clientMessageId.value,
        });
        return res.status(result.created ? 201 : 200).json(result.message);
    } catch (error) {
        return res.status(error.statusCode || 500).json({ message: error.message });
    }
};

exports.readConversation = async (req, res) => {
    try {
        if (!isTenantRequest(req)) return res.status(403).json({ message: 'Chỉ tenant mới có thể nhắn tin.' });
        const conversationId = parsePositiveInteger(req.params.id);
        const suppliedMessageId = req.body?.messageId;
        const messageId = suppliedMessageId === undefined || suppliedMessageId === null
            ? null
            : parsePositiveInteger(suppliedMessageId);
        if (!conversationId || (suppliedMessageId !== undefined && suppliedMessageId !== null && !messageId)) {
            return res.status(400).json({ message: 'Mã cuộc hội thoại hoặc tin nhắn không hợp lệ.' });
        }
        if (!(await Chat.markRead(conversationId, getTenantId(req), messageId))) {
            return res.status(404).json({ message: 'Không tìm thấy cuộc hội thoại hoặc tin nhắn.' });
        }
        return res.json({ success: true });
    } catch (error) {
        return res.status(error.statusCode || 500).json({ message: error.message });
    }
};

exports.chatWithAi = async (req, res) => {
    try {
        if (!isTenantRequest(req)) return res.status(403).json({ message: 'Chỉ tenant mới có thể dùng trợ lý chat.' });
        const body = parseBody(req.body?.body);
        const clientMessageId = parseClientMessageId(req.body?.clientMessageId);
        if (!body || !clientMessageId.valid) {
            return res.status(400).json({ message: 'Tin nhắn hoặc mã tin nhắn không hợp lệ.' });
        }

        const userId = getTenantId(req);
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
