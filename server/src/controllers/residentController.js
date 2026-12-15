const Resident = require('../models/residentModel');
const Notification = require('../models/notificationModel');

const userIdOf = req => req.user.user_id ?? req.user.userId;

// Chỉ người thuê của hợp đồng hoặc chủ trọ của phòng đó được xem.
exports.getResidents = async (req, res) => {
    try {
        const data = await Resident.get(req.params.contractId);
        const me = Number(userIdOf(req));
        if (!data || (data.tenant_id !== me && data.landlord_id !== me)) {
            return res.status(404).json({ message: 'Không tìm thấy hợp đồng.' });
        }
        const { landlord_id, tenant_id, ...result } = data;
        res.json({ ...result, can_edit: tenant_id === me && data.contract.status === 'active' });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Không tải được thông tin khách thuê.' });
    }
};

// Người thuê lưu toàn bộ danh sách; nếu có thay đổi thì báo cho chủ trọ một thông báo kèm chi tiết.
exports.saveResidents = async (req, res) => {
    try {
        const current = await Resident.get(req.params.contractId);
        const me = Number(userIdOf(req));
        if (!current || current.tenant_id !== me) return res.status(404).json({ message: 'Không tìm thấy hợp đồng.' });
        if (current.contract.status !== 'active') {
            return res.status(409).json({ message: 'Chỉ chỉnh sửa được thông tin khách thuê của hợp đồng đang hiệu lực.' });
        }

        const result = await Resident.save(req.params.contractId, req.body);
        if (result.changes.length) {
            const { contract, representative } = result;
            const where = `Phòng ${contract.room_number} - ${contract.building_name}`;
            const summary = Resident.summarizeChanges(result.changes);
            const data = {
                kind: 'resident_update',
                contract_id: contract.contract_id,
                room_number: contract.room_number,
                building_name: contract.building_name,
                representative,
                changes: result.changes.map(({ action, entity, label, before }) => ({ action, entity, label, ...(before ? { before } : {}) })),
                members: result.members,
                vehicles: result.vehicles,
                occupants: result.occupants,
                occupants_raised: result.occupantsRaised,
                limits: result.limits,
                updated_at: new Date().toISOString(),
            };
            // Gửi thông báo không được làm hỏng việc lưu đã thành công.
            await Notification.create(
                contract.landlord_id,
                `Khách thuê phòng ${contract.room_number} cập nhật thông tin`,
                `${where}: đại diện ${representative.full_name} đã ${summary}.`,
                'resident',
                data
            ).catch(err => console.error('[Resident] notify landlord failed:', err.message));
        }

        res.json({
            message: result.changes.length ? 'Đã lưu và gửi thông báo cho chủ trọ.' : 'Không có thay đổi nào.',
            changed: result.changes.length,
            members: result.members,
            vehicles: result.vehicles,
            occupants: result.occupants,
            occupants_raised: result.occupantsRaised,
        });
    } catch (error) {
        if (error.status === 400) return res.status(400).json({ message: error.message });
        console.error(error);
        res.status(500).json({ message: 'Không lưu được thông tin khách thuê.' });
    }
};
