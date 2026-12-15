import api from './api';

const tenantService = {
    getMyRoom: async () => {
        const response = await api.get('/tenant/my-room');
        return response.data;
    },
    createMaintenanceRequest: async (issueDescription) => {
        const response = await api.post('/tenant/maintenance', { issueDescription });
        return response.data;
    },
    submitComplaint: async (payload) => {
        const response = await api.post('/tenant/complaints', payload);
        return response.data;
    },
    // Tải một ảnh bằng chứng lên kho ảnh, trả về { url }.
    uploadEvidence: async (file) => {
        const formData = new FormData();
        formData.append('image', file);
        const response = await api.post('/upload', formData, { headers: { 'Content-Type': 'multipart/form-data' } });
        return response.data;
    },
};

export default tenantService;
