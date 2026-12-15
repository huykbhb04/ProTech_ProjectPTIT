import api from './api';

const reputationService = {
    // Chủ trọ xem điểm và lịch sử của chính mình.
    getMine: async () => (await api.get('/reputation/me')).data,

    // Admin xem và chỉnh điểm của một chủ trọ.
    adminGet: async (userId) => (await api.get(`/admin/users/${userId}/reputation`)).data,
    adminAdjust: async (userId, payload) => (await api.post(`/admin/users/${userId}/reputation`, payload)).data,
};

export default reputationService;
