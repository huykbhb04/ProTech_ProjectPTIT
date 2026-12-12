const Maintenance = require('../models/maintenanceModel');
const { getUserId } = require('../middleware/ownershipMiddleware');

const VALID_STATUSES = ['open', 'in_progress', 'resolved'];

exports.getLandlordRequests = async (req, res) => {
    try {
        const landlordId = getUserId(req.user);
        const requests = await Maintenance.getByLandlord(landlordId);
        res.json(requests);
    } catch (error) {
        console.error('Error fetching maintenance requests:', error);
        res.status(500).json({ message: 'Error fetching maintenance requests', error: error.message });
    }
};

exports.updateStatus = async (req, res) => {
    try {
        const landlordId = getUserId(req.user);
        const { status } = req.body;
        if (!VALID_STATUSES.includes(status)) {
            return res.status(400).json({ message: 'Trạng thái không hợp lệ.' });
        }
        const existing = await Maintenance.getForLandlord(req.params.id, landlordId);
        if (!existing) {
            return res.status(404).json({ message: 'Không tìm thấy yêu cầu bảo trì.' });
        }
        await Maintenance.updateStatus(req.params.id, status);
        res.json({ success: true });
    } catch (error) {
        console.error('Error updating maintenance request:', error);
        res.status(500).json({ message: 'Error updating maintenance request', error: error.message });
    }
};
