const Property = require('../models/propertyModel');
const Maintenance = require('../models/maintenanceModel');
const Notification = require('../models/notificationModel');
const db = require('../config/database');
const { withContractPrices } = require('../utils/contractPrices');
const { vietnamToday } = require('../utils/vietnamTime');

// A tenant can hold several active contracts (moving from one room to the next); the room they live in today comes first.
const CURRENT_FIRST = '(c.start_date <= ? AND c.end_date >= ?) DESC, c.contract_id DESC';

exports.getMyRoom = async (req, res) => {
    try {
        const tenantId = req.user.userId;

        // 1. Find active contract for this tenant
        const contractQuery = `
            SELECT c.*, r.room_number, r.floor, r.area, b.name as building_name, b.address_full
            FROM contracts c
            JOIN rooms r ON c.room_id = r.room_id
            JOIN buildings b ON r.building_id = b.building_id
            WHERE c.tenant_id = ? AND c.status = 'active'
            ORDER BY ${CURRENT_FIRST}
            LIMIT 1
        `;
        const [contracts] = await db.execute(contractQuery, [tenantId, vietnamToday(), vietnamToday()]);

        if (contracts.length === 0) {
            return res.status(200).json({ message: 'No active contract found', hasContract: false });
        }

        const contract = contracts[0];

        // 2. Use existing getRoomDetails to get the rest of the info (Utilities, Assets, Maintenance)
        const details = await Property.getRoomDetails(contract.room_id);
        const openMaintenanceCount = await Maintenance.getOpenCountForTenant(tenantId);

        res.json({
            ...details,
            utility_configs: withContractPrices(details.utility_configs || [], contract.service_commitments),
            openMaintenanceCount,
            hasContract: true
        });

    } catch (error) {
        console.error("Get My Room Error:", error);
        res.status(500).json({ message: 'Error fetching tenant room details' });
    }
};

exports.createMaintenanceRequest = async (req, res) => {
    try {
        const tenantId = req.user.user_id;
        const { issueDescription } = req.body;
        if (!issueDescription || !issueDescription.trim()) {
            return res.status(400).json({ message: 'Vui lòng mô tả sự cố cần sửa chữa.' });
        }

        const [contracts] = await db.execute(
            `SELECT c.room_id, r.room_number, b.landlord_id, b.name as building_name
             FROM contracts c
             JOIN rooms r ON c.room_id = r.room_id
             JOIN buildings b ON r.building_id = b.building_id
             WHERE c.tenant_id = ? AND c.status = 'active'
             ORDER BY ${CURRENT_FIRST} LIMIT 1`,
            [tenantId, vietnamToday(), vietnamToday()]
        );
        if (contracts.length === 0) {
            return res.status(400).json({ message: 'Bạn chưa có phòng đang thuê để gửi yêu cầu sửa chữa.' });
        }
        const { room_id: roomId, room_number: roomNumber, landlord_id: landlordId, building_name: buildingName } = contracts[0];

        const requestId = await Maintenance.create({ roomId, tenantId, issueDescription: issueDescription.trim() });

        await Notification.create(
            landlordId,
            'Yêu cầu sửa chữa mới',
            `Người thuê phòng ${roomNumber} tại ${buildingName} vừa gửi một yêu cầu sửa chữa mới.`,
            'alert'
        );

        res.status(201).json({ success: true, requestId });
    } catch (error) {
        console.error('Create Maintenance Request Error:', error);
        res.status(500).json({ message: 'Error creating maintenance request' });
    }
};
