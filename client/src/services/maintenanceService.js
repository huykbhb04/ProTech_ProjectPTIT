import api from './api';

const maintenanceService = {
    getLandlordRequests: async () => {
        const response = await api.get('/landlord/maintenance');
        return response.data;
    },
    updateStatus: async (requestId, status) => {
        const response = await api.put(`/landlord/maintenance/${requestId}/status`, { status });
        return response.data;
    },
};

export default maintenanceService;
