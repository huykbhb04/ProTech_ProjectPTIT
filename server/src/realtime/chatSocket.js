const jwt = require('jsonwebtoken');
const Chat = require('../models/chatModel');
const { getUserId } = require('../middleware/ownershipMiddleware');
const { roomForUser, sendDirectMessage, setSocketServer } = require('../services/chatMessageService');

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

function acknowledgeWith(acknowledge, payload) {
    if (typeof acknowledge === 'function') acknowledge(payload);
}

module.exports = io => {
    setSocketServer(io);

    io.use(async (socket, next) => {
        try {
            const token = socket.handshake.auth?.token;
            if (!token) return next(new Error('Unauthorized'));
            const user = jwt.verify(token, process.env.JWT_SECRET || 'secret');
            const userId = parsePositiveInteger(getUserId(user));
            // guest and tenant are both renters: signing a contract changes the role
            // in the database while the login token still carries the old one.
            const isValidRenter = ['guest', 'tenant'].includes(user.role) && userId
                && (await Chat.isTenant(userId) || await Chat.isGuest(userId));
            const isValidLandlord = user.role === 'landlord' && userId && await Chat.isLandlord(userId);
            if (!isValidRenter && !isValidLandlord) {
                return next(new Error('Unauthorized'));
            }
            user.user_id = userId;
            user.userId = userId;
            socket.user = user;
            return next();
        } catch {
            return next(new Error('Unauthorized'));
        }
    });

    io.on('connection', socket => {
        const userId = Number(getUserId(socket.user));
        socket.join(roomForUser(userId));

        socket.on('conversation:join', async (payload = {}, acknowledge) => {
            try {
                const conversationId = parsePositiveInteger(payload?.conversationId);
                if (!conversationId) throw Object.assign(new Error('Invalid conversation id'), { statusCode: 400 });
                if (!(await Chat.isMember(conversationId, userId))) {
                    throw Object.assign(new Error('Conversation access denied'), { statusCode: 403 });
                }
                acknowledgeWith(acknowledge, { ok: true });
            } catch (error) {
                acknowledgeWith(acknowledge, { ok: false, message: error.message, statusCode: error.statusCode || 500 });
            }
        });

        socket.on('message:send', async (payload = {}, acknowledge) => {
            try {
                const conversationId = parsePositiveInteger(payload?.conversationId);
                const body = parseBody(payload?.body);
                const clientMessageId = parseClientMessageId(payload?.clientMessageId);
                if (!conversationId || !body || !clientMessageId.valid) {
                    throw Object.assign(new Error('Tin nhắn hoặc mã tin nhắn không hợp lệ.'), { statusCode: 400 });
                }
                const result = await sendDirectMessage({
                    conversationId,
                    senderId: userId,
                    body,
                    clientMessageId: clientMessageId.value,
                });
                acknowledgeWith(acknowledge, { ok: true, message: result.message, created: result.created });
            } catch (error) {
                acknowledgeWith(acknowledge, { ok: false, message: error.message, statusCode: error.statusCode || 500 });
            }
        });

        socket.on('conversation:read', async (payload = {}, acknowledge) => {
            try {
                const conversationId = parsePositiveInteger(payload?.conversationId);
                const suppliedMessageId = payload?.messageId;
                const messageId = suppliedMessageId === undefined || suppliedMessageId === null
                    ? null
                    : parsePositiveInteger(suppliedMessageId);
                if (!conversationId || (suppliedMessageId !== undefined && suppliedMessageId !== null && !messageId)) {
                    throw Object.assign(new Error('Invalid conversation or message id'), { statusCode: 400 });
                }
                const ok = await Chat.markRead(conversationId, userId, messageId);
                if (!ok) throw Object.assign(new Error('Conversation or message not found'), { statusCode: 404 });
                require('../services/firebaseService').syncConversationRead(conversationId, userId, messageId).catch((err) => {
                    console.error('[ChatSocket] Firebase syncConversationRead failed:', err.message);
                });
                io.to(roomForUser(userId)).emit('conversation:read', { conversationId, messageId });
                acknowledgeWith(acknowledge, { ok: true });
            } catch (error) {
                acknowledgeWith(acknowledge, { ok: false, message: error.message, statusCode: error.statusCode || 500 });
            }
        });
    });
};
