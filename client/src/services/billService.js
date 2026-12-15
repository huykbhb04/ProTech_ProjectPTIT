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

    getTenantSummary: async () => {
        const response = await api.get('/bills/tenant/summary');
        return response.data;
    },

    getTenantHistory: async (params = {}) => {
        const response = await api.get('/bills/tenant/history', { params });
        return response.data;
    },

    // Sends the bills to the landlord to approve once the cash is handed over.
    payBillsWithCash: async (billIds) => {
        const response = await api.put('/bills/tenant/pay-cash', { bill_ids: billIds });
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

    // Only for invoices that are not paid yet.
    previewBillEdit: async (id, invoice) => {
        const response = await api.post(`/bills/${id}/preview`, invoice);
        return response.data;
    },

    updateBill: async (id, invoice) => {
        const response = await api.put(`/bills/${id}`, invoice);
        return response.data;
    },

    deleteBill: async (id) => {
        const response = await api.delete(`/bills/${id}`);
        return response.data;
    },

    getBillPaymentStatus: async (intentId) => {
        const response = await api.get(`/bill-payments/${intentId}`);
        return response.data;
    }
};

export default billService;
