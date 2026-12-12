const Chat = require('../models/chatModel');
const Notification = require('../models/notificationModel');

let socketServer = null;

const roomForUser = userId => `user:${userId}`;

function setSocketServer(io) {
    socketServer = io;
}

async function notifyRecipients(recipientIds) {
    await Promise.all(recipientIds.map(async recipientId => {
        try {
            await Notification.create(
                recipientId,
                'Tin nhắn mới',
                'Bạn có một tin nhắn mới trong PropTech.',
                'message'
            );
        } catch (error) {
            console.error('Chat notification creation failed:', error.message);
        }
    }));
}

function emitMessage(message, participantIds, senderId) {
    if (!socketServer) return;
    for (const participantId of participantIds) {
        socketServer.to(roomForUser(participantId)).emit('message:new', message);
        if (participantId !== Number(senderId)) {
            socketServer.to(roomForUser(participantId)).emit('conversation:unread', {
                conversationId: message.conversation_id,
                message,
            });
        }
    }
}

async function sendDirectMessage({ conversationId, senderId, body, clientMessageId = null, kind = 'text', attachment = null }) {
    const conversation = await Chat.getConversationForMember(conversationId, senderId);
    if (!conversation || conversation.kind !== 'direct') {
        throw Object.assign(new Error('Conversation not found'), { statusCode: 404 });
    }

    const result = await Chat.createMessage(conversationId, senderId, body, kind, clientMessageId, attachment);
    if (!result.created) return result;

    const participantIds = await Chat.getMemberIds(conversationId);
    const recipients = participantIds.filter(userId => userId !== Number(senderId));
    await notifyRecipients(recipients);
    emitMessage(result.message, participantIds, senderId);
    require('./firebaseService').syncMessage(conversationId, result.message, participantIds, senderId).catch((err) => {
        console.error('[Chat] Firebase syncMessage failed:', err.message);
    });
    return result;
}

module.exports = {
    roomForUser,
    sendDirectMessage,
    setSocketServer,
};
