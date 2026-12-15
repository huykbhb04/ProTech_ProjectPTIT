import api from './api';

// Thông tin khách thuê của một hợp đồng: người đại diện, thành viên ở cùng, phương tiện.
const residentService = {
    get: async (contractId) => (await api.get(`/residents/contracts/${contractId}`)).data,
    save: async (contractId, payload) => (await api.put(`/residents/contracts/${contractId}`, payload)).data,
};

export default residentService;
