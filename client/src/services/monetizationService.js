// The shared instance carries the backend address; a bare /api path would hit
// the static frontend host in production.
import api from './api';

const API_URL = '/monetization';

const monetizationService = {
    getPackages: async (token) => {
        const response = await api.get(`${API_URL}/packages`, {
            headers: { Authorization: `Bearer ${token}` }
        });
        return response.data;
    },

    getPremiumServices: async (token) => {
        const response = await api.get(`${API_URL}/premium-services`, {
            headers: { Authorization: `Bearer ${token}` }
        });
        return response.data;
    },

    getWalletInfo: async (token) => {
        const response = await api.get(`${API_URL}/wallet`, {
            headers: { Authorization: `Bearer ${token}` }
        });
        return response.data;
    },

    getWalletHistoryPaginated: async (token, page = 1, limit = 10) => {
        const response = await api.get(`${API_URL}/wallet/paginated`, {
            headers: { Authorization: `Bearer ${token}` },
            params: { page, limit }
        });
        return response.data;
    },

    getTopUpMethods: async (token) => {
        const response = await api.get(`/wallet-topups/payment-methods`, {
            headers: { Authorization: `Bearer ${token}` }
        });
        return response.data;
    },
    topUpWallet: async (token, payload) => {
        const response = await api.post(`/wallet-topups/topup`, payload, {
            headers: { Authorization: `Bearer ${token}` }
        });
        return response.data;
    },
    getWalletTopup: async (token, topupId) => {
        const response = await api.get(`/wallet-topups/topup/${topupId}`, {
            headers: { Authorization: `Bearer ${token}` }
        });
        return response.data;
    },
    pollWalletTopups: async (token) => {
        const response = await api.post(`/wallet-topups/topup/poll`, {}, {
            headers: { Authorization: `Bearer ${token}` }
        });
        return response.data;
    },

    getStandardRenewalPrice: async (token) => {
        const response = await api.get(`${API_URL}/standard-renewal-price`, {
            headers: { Authorization: `Bearer ${token}` }
        });
        return response.data;
    },

    getRenewalQuote: async (token, listingId, durationDays = 30) => {
        const response = await api.get(`${API_URL}/listing-renewal-quote/${listingId}`, {
            headers: { Authorization: `Bearer ${token}` },
            params: { durationDays }
        });
        return response.data;
    },

    processPayment: async (paymentData, token) => {
        const response = await api.post(`${API_URL}/pay`, paymentData, {
            headers: { Authorization: `Bearer ${token}` }
        });
        return response.data;
    }
};

export default monetizationService;
