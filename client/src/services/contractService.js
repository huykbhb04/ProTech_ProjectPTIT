import api from './api';

const contractService = {
    createFromBooking: async (bookingId) => {
        const response = await api.post('/contracts/create', { bookingId });
        return response.data;
    },
    getTemplates: async () => {
        const response = await api.get('/contracts/templates');
        return response.data;
    },
    getLandlordCreationOptions: async () => {
        const response = await api.get('/contracts/landlord/options');
        return response.data;
    },
    createForLandlord: async (payload) => {
        const response = await api.post('/contracts/landlord/create', payload);
        return response.data;
    },
    updateDraft: async (contractId, payload) => {
        const response = await api.put(`/contracts/${contractId}/draft`, payload);
        return response.data;
    },
    saveTenantSignature: async (contractId, signature) => {
        const response = await api.put(`/contracts/${contractId}/tenant-signature`, { signature });
        return response.data;
    },
    saveLandlordSignature: async (contractId, signature) => {
        const response = await api.put(`/contracts/${contractId}/landlord-signature`, { signature });
        return response.data;
    },

    getTenantDraftForBooking: async (bookingId) => {
        const response = await api.get(`/contracts/tenant/draft?bookingId=${bookingId}`);
        return response.data;
    },
    claimDraft: async (contractId, payload) => {
        const response = await api.put(`/contracts/${contractId}/claim`, payload);
        return response.data;
    },
    getContractDetail: async (id, bookingId) => {
        const response = await api.get(`/contracts/${id}${bookingId ? `?bookingId=${bookingId}` : ''}`);
        return response.data;
    },
    tenantSign: async (id) => {
        const response = await api.put(`/contracts/${id}/tenant-sign`);
        return response.data;
    },
    landlordSign: async (id) => {
        const response = await api.put(`/contracts/${id}/landlord-sign`);
        return response.data;
    },
    landlordReject: async (id) => {
        const response = await api.put(`/contracts/${id}/landlord-reject`);
        return response.data;
    },
    landlordCancel: async (id) => {
        const response = await api.put(`/contracts/${id}/landlord-cancel`);
        return response.data;
    },
    uploadCCCD: async (contractId, frontFile, backFile) => {
        const formData = new FormData();
        formData.append('front', frontFile);
        formData.append('back', backFile);
        const response = await api.put(`/contracts/${contractId}/cccd`, formData, {
            headers: { 'Content-Type': 'multipart/form-data' }
        });
        return response.data;
    },
    updatePersonalInfo: async (contractId, personalData) => {
        const response = await api.put(`/contracts/${contractId}/personal-info`, personalData);
        return response.data;
    },
    getLandlordContracts: async () => {
        const response = await api.get('/contracts/landlord/list');
        return response.data;
    },
    updateContractTerms: async (contractId, terms) => {
        const response = await api.put(`/contracts/${contractId}/terms`, { terms });
        return response.data;
    },
    uploadLandlordCCCD: async (contractId, frontFile, backFile) => {
        const formData = new FormData();
        formData.append('front', frontFile);
        formData.append('back', backFile);
        const response = await api.put(`/contracts/${contractId}/landlord-cccd`, formData, {
            headers: { 'Content-Type': 'multipart/form-data' }
        });
        return response.data;
    },
    saveHandoverInfo: async (contractId, handoverData) => {
        const response = await api.put(`/contracts/${contractId}/handover`, handoverData);
        return response.data;
    },
    getRoomAssets: async (contractId) => {
        const response = await api.get(`/contracts/${contractId}/assets`);
        return response.data;
    },
    getUtilityConfigs: async (contractId) => {
        const response = await api.get(`/contracts/${contractId}/utility-configs`);
        return response.data;
    },
    getCurrentTenantContract: async () => {
        const response = await api.get('/contracts/tenant/current');
        return response.data;
    },
    getTenantContracts: async () => {
        const response = await api.get('/contracts/tenant/list');
        return response.data;
    },
    getContractDocument: async (contractId) => {
        const response = await api.get(`/contracts/${contractId}/document`);
        return response.data;
    }
};

export default contractService;
