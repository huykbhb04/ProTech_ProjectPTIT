import api from './api';

const chatService = {
    listConversations: async () => (await api.get('/chat/conversations')).data,
    getAiConversation: async () => (await api.get('/chat/conversations/ai')).data,
    createDirect: async userId => (await api.post(`/chat/conversations/direct/${userId}`)).data,
    createDirectWithLandlord: async (landlordId, roomId) => (await api.post(`/chat/conversations/direct/landlord/${landlordId}`, { roomId })).data,
    createDirectWithTenant: async (tenantId, roomId) => (await api.post(`/chat/conversations/direct/tenant/${tenantId}`, { roomId })).data,
    listMessages: async (conversationId, params = {}) => (await api.get(`/chat/conversations/${conversationId}/messages`, { params })).data,
    sendMessage: async (conversationId, body, clientMessageId) => (await api.post(`/chat/conversations/${conversationId}/messages`, { body, clientMessageId })).data,
    uploadAttachment: async (conversationId, file, clientMessageId) => {
        const form = new FormData();
        form.append('file', file);
        form.append('clientMessageId', clientMessageId);
        return (await api.post(`/chat/conversations/${conversationId}/attachments`, form, {
            headers: { 'Content-Type': 'multipart/form-data' },
        })).data;
    },
    sendAiMessage: async (body, clientMessageId) => (await api.post('/chat/conversations/ai/messages', { body, clientMessageId })).data,
    markRead: async (conversationId, messageId) => (await api.put(`/chat/conversations/${conversationId}/read`, { messageId })).data,
};

export default chatService;
