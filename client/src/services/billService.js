import api from './api';

const billService = {
    // Shared
    getBillDetail: async (id) => {
        const response = await api.get(`/bills/${id}`);
        return response.data;
    },

    // Tenant specific
    getTenantBills: async () => {
        const response = await api.get('/bills/tenant/list');
        return response.data;
    },

    tenantPayBill: async (id, paymentData) => {
        const response = await api.put(`/bills/${id}/payment-proof`, paymentData, {
            headers: { 'Content-Type': 'multipart/form-data' }
        });
        return response.data;
    },

    getVietQR: async (id) => {
        const response = await api.get(`/bills/${id}/vietqr`);
        return response.data;
    },

    getTenantSummary: async () => {
        const response = await api.get('/bills/tenant/summary');
        return response.data;
    },

    getTenantHistory: async (params = {}) => {
        const response = await api.get('/bills/tenant/history', { params });
        return response.data;
    },

    // Without ids the QR covers every unpaid bill.
    getPayAllQR: async (billIds) => {
        const response = await api.get('/bills/tenant/pay-all/qr', {
            params: billIds?.length ? { bill_ids: billIds.join(',') } : {}
        });
        return response.data;
    },

    payAllTenantBills: async (formData) => {
        const response = await api.put('/bills/tenant/pay-all', formData, {
            headers: { 'Content-Type': 'multipart/form-data' }
        });
        return response.data;
    },

    createBillPayment: async ({ method, billIds }) => {
        const response = await api.post('/bill-payments/create', { method, bill_ids: billIds });
        return response.data;
    },

    // Landlord specific
    previewBill: async (invoice) => {
        const response = await api.post('/bills/preview', invoice);
        return response.data;
    },

    createBill: async (invoice) => {
        const response = await api.post('/bills/create', invoice);
        return response.data;
    },

    getBillPaymentStatus: async (intentId) => {
        const response = await api.get(`/bill-payments/${intentId}`);
        return response.data;
    }
};

export default billService;
