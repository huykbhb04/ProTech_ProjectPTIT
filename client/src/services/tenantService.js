import api from './api';

const tenantService = {
    getMyRoom: async () => {
        const response = await api.get('/tenant/my-room');
        return response.data;
    },
    createMaintenanceRequest: async (issueDescription) => {
        const response = await api.post('/tenant/maintenance', { issueDescription });
        return response.data;
    }
};

export default tenantService;
