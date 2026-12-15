import api from './api';

const userService = {
    getProfile: async () => {
        const response = await api.get('/users/me');
        return response.data;
    },

    updateProfile: async (data) => {
        const response = await api.put('/users/profile', data);
        return response.data;
    },

    changePassword: async (currentPassword, newPassword) => {
        const response = await api.put('/users/password', { currentPassword, newPassword });
        return response.data;
    },

    requestEmailChange: async (newEmail) => {
        const response = await api.post('/users/email/request-change', { newEmail });
        return response.data;
    },

    confirmEmailChange: async (otp) => {
        const response = await api.post('/users/email/confirm-change', { otp });
        return response.data;
    },

    uploadAvatar: async (formData) => {
        const response = await api.post('/users/avatar', formData, {
            headers: { 'Content-Type': 'multipart/form-data' }
        });
        return response.data;
    },

    getReceivingAccount: async () => (await api.get('/users/receiving-account')).data,

    saveReceivingAccount: async (data) => (await api.put('/users/receiving-account', data)).data,

    resetReceivingAccount: async () => (await api.delete('/users/receiving-account')).data,

    verifyIdentity: async (idCardFile) => {
        const formData = new FormData();
        formData.append('idCardImage', idCardFile);
        const response = await api.post('/users/verify-id', formData, {
            headers: { 'Content-Type': 'multipart/form-data' }
        });
        return response.data;
    }
};

export default userService;
