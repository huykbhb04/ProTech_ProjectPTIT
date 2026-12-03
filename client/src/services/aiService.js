import api from './api';

const aiService = {
    generateDescription: async (listingData) => {
        const response = await api.post('/ai/generate-description', listingData);
        return response.data;
    },
    processCCCD: async (file) => {
        const formData = new FormData();
        formData.append('file', file);
        const response = await api.post('/ai/ocr/cccd', formData, {
            headers: { 'Content-Type': 'multipart/form-data' }
        });
        return response.data;
    },
    processMeter: async (file, previousValue = 0) => {
        const formData = new FormData();
        formData.append('file', file);
        formData.append('previousValue', previousValue);
        const response = await api.post('/ai/ocr/meter', formData, {
            headers: { 'Content-Type': 'multipart/form-data' }
        });
        return response.data;
    },
    chat: async (chatData) => {
        const response = await api.post('/ai/chat', chatData);
        return response.data;
    },

    /**
     * Gợi ý giá thuê bằng Smart PropTech V6 ML.
     */
    predictPrice: async (roomFeatures) => {
        const response = await api.post('/ai/predict-price', roomFeatures);
        return response.data;
    },
    getPriceModelStatus: async () => {
        const response = await api.get('/ai/price-model-status');
        return response.data;
    },
};

export default aiService;
