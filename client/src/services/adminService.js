// The shared instance carries the backend address; a bare /api path would hit
// the static frontend host in production.
import api from './api';

const API_URL = '/admin';

const adminService = {
    // ===== LISTING PACKAGES =====
    getAllPackages: async (token) => {
        const response = await api.get(`${API_URL}/packages`, {
            headers: { Authorization: `Bearer ${token}` }
        });
        return response.data;
    },

    createPackage: async (data, token) => {
        const response = await api.post(`${API_URL}/packages`, data, {
            headers: { Authorization: `Bearer ${token}` }
        });
        return response.data;
    },

    updatePackage: async (packageId, data, token) => {
        const response = await api.put(`${API_URL}/packages/${packageId}`, data, {
            headers: { Authorization: `Bearer ${token}` }
        });
        return response.data;
    },

    togglePackageStatus: async (packageId, token) => {
        const response = await api.patch(`${API_URL}/packages/${packageId}/toggle`, {}, {
            headers: { Authorization: `Bearer ${token}` }
        });
        return response.data;
    },

    deletePackage: async (packageId, token) => {
        const response = await api.delete(`${API_URL}/packages/${packageId}`, {
            headers: { Authorization: `Bearer ${token}` }
        });
        return response.data;
    },

    // ===== PREMIUM SERVICES =====
    getAllPremiumServices: async (token) => {
        const response = await api.get(`${API_URL}/services`, {
            headers: { Authorization: `Bearer ${token}` }
        });
        return response.data;
    },

    createPremiumService: async (data, token) => {
        const response = await api.post(`${API_URL}/services`, data, {
            headers: { Authorization: `Bearer ${token}` }
        });
        return response.data;
    },

    updatePremiumService: async (serviceId, data, token) => {
        const response = await api.put(`${API_URL}/services/${serviceId}`, data, {
            headers: { Authorization: `Bearer ${token}` }
        });
        return response.data;
    },

    toggleServiceStatus: async (serviceId, token) => {
        const response = await api.patch(`${API_URL}/services/${serviceId}/toggle`, {}, {
            headers: { Authorization: `Bearer ${token}` }
        });
        return response.data;
    },

    deleteService: async (serviceId, token) => {
        const response = await api.delete(`${API_URL}/services/${serviceId}`, {
            headers: { Authorization: `Bearer ${token}` }
        });
        return response.data;
    },

    // ===== PAYMENT METHODS LANDLORDS USE TO PAY THE PLATFORM =====
    getPaymentMethods: async (token) => (await api.get(`${API_URL}/payment-methods`, { headers: { Authorization: `Bearer ${token}` } })).data,
    createPaymentMethod: async (data, token) => (await api.post(`${API_URL}/payment-methods`, data, { headers: { Authorization: `Bearer ${token}` } })).data,
    updatePaymentMethod: async (id, data, token) => (await api.put(`${API_URL}/payment-methods/${id}`, data, { headers: { Authorization: `Bearer ${token}` } })).data,
    togglePaymentMethod: async (id, token) => (await api.patch(`${API_URL}/payment-methods/${id}/toggle`, {}, { headers: { Authorization: `Bearer ${token}` } })).data,
    deletePaymentMethod: async (id, token) => (await api.delete(`${API_URL}/payment-methods/${id}`, { headers: { Authorization: `Bearer ${token}` } })).data,

    getSystemConfigs: async (token) => {
        const response = await api.get(`${API_URL}/system-configs`, {
            headers: { Authorization: `Bearer ${token}` }
        });
        return response.data;
    },

    updateSystemConfig: async (data, token) => {
        const response = await api.post(`${API_URL}/system-configs`, data, {
            headers: { Authorization: `Bearer ${token}` }
        });
        return response.data;
    },

    getDashboardOverview: async (token) => {
        const response = await api.get(`/admin/stats/overview`, {
            headers: { Authorization: `Bearer ${token}` }
        });
        return response.data;
    },

    getTransactions: async (token, params = {}) => {
        const response = await api.get(`/admin/stats/transactions`, {
            headers: { Authorization: `Bearer ${token}` },
            params
        });
        return response.data;
    }
};

export default adminService;
