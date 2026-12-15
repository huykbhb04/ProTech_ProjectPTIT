const Property = require('../models/propertyModel');
const { getUserId, getBuildingForLandlord, getRoomForLandlord } = require('../middleware/ownershipMiddleware');

const ALLOWED_BUILDING_TYPES = new Set(['apartment', 'house', 'room', 'mini_apartment']);
const ALLOWED_ROOM_STATUSES = new Set(['available', 'maintenance']);

const validatePositiveNumber = (value, label, { allowZero = false } = {}) => {
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || (allowZero ? parsed < 0 : parsed <= 0)) return `${label} không hợp lệ`;
    return null;
};

const validateBuildingData = (data, partial = false) => {
    if ((!partial || data.name !== undefined) && !String(data.name || '').trim()) return 'Tên tòa nhà là bắt buộc';
    if ((!partial || data.address !== undefined) && !String(data.address || '').trim()) return 'Địa chỉ là bắt buộc';
    if (data.type !== undefined && !ALLOWED_BUILDING_TYPES.has(data.type)) return 'Loại hình không hợp lệ';
    if (data.totalFloors !== undefined && (!Number.isInteger(Number(data.totalFloors)) || Number(data.totalFloors) < 1)) return 'Số tầng không hợp lệ';
    return null;
};

// --- Building Controllers ---
exports.createBuilding = async (req, res) => {
    try {
        const { name, address, type, description, totalFloors, coordinates } = req.body;
        const validationError = validateBuildingData(req.body);
        if (validationError) return res.status(400).json({ message: validationError });
        const landlordId = getUserId(req.user);

        const buildingId = await Property.createBuilding({
            landlordId,
            name,
            address,
            type,
            description,
            totalFloors,
            coordinates
        });

        const newBuilding = await Property.getBuildingById(buildingId);

        res.status(201).json(newBuilding);
    } catch (error) {
        console.error("Create Building Error:", error);
        res.status(500).json({ message: 'Error creating building', error: error.message });
    }
};

exports.getMyBuildings = async (req, res) => {
    try {
        const landlordId = req.user.userId;
        const buildings = await Property.getBuildingsByLandlord(landlordId);
        res.json(buildings);
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Error fetching buildings' });
    }
};

exports.updateBuilding = async (req, res) => {
    try {
        const { id } = req.params;
        const landlordId = getUserId(req.user);
        if (!await getBuildingForLandlord(id, landlordId)) return res.status(404).json({ message: 'Không tìm thấy tòa nhà' });
        const validationError = validateBuildingData(req.body, true);
        if (validationError) return res.status(400).json({ message: validationError });
        const allowed = ['name', 'address', 'type', 'description', 'totalFloors', 'coordinates'];
        const updates = Object.fromEntries(Object.entries(req.body).filter(([key]) => allowed.includes(key)));
        if (!Object.keys(updates).length) return res.status(400).json({ message: 'Không có dữ liệu hợp lệ để cập nhật' });
        await Property.updateBuilding(id, updates);
        res.json(await Property.getBuildingById(id));
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Không thể cập nhật tòa nhà' });
    }
};

exports.archiveBuilding = async (req, res) => {
    try {
        const { id } = req.params;
        const landlordId = getUserId(req.user);
        if (!await getBuildingForLandlord(id, landlordId)) return res.status(404).json({ message: 'Không tìm thấy tòa nhà' });
        const dependencies = await Property.getBuildingDependencies(id);
        if (dependencies.activeContracts || dependencies.activeBookings || dependencies.openBills) {
            return res.status(409).json({
                message: 'Không thể lưu trữ tòa nhà khi còn hợp đồng, lịch hẹn hoặc hóa đơn đang xử lý.',
                dependencies,
            });
        }
        await Property.archiveBuilding(id);
        res.json({ message: 'Đã lưu trữ tòa nhà', buildingId: Number(id) });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Không thể lưu trữ tòa nhà' });
    }
};

exports.getBuilding = async (req, res) => {
    try {
        const { id } = req.params;
        const landlordId = getUserId(req.user);
        const ownedBuilding = await getBuildingForLandlord(id, landlordId);
        if (!ownedBuilding) {
            return res.status(404).json({ message: 'Building not found' });
        }
        const building = await Property.getBuildingById(id);
        const stats = await Property.getBuildingStatistics(id);
        const rooms = await Property.getRoomsByBuilding(id);
        res.json({ ...building, statistics: stats, rooms });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Error fetching building details' });
    }
};

// Số phương tiện tối đa: để trống = chưa quy định, nếu nhập thì là số nguyên 0-20.
const validateMaxVehicles = value => {
    if (value === undefined || value === null || value === '') return null;
    const n = Number(value);
    return Number.isInteger(n) && n >= 0 && n <= 20 ? null : 'Số phương tiện tối đa phải là số nguyên từ 0 đến 20';
};

// --- Room Controllers ---
exports.createRoom = async (req, res) => {
    try {
        const {
            buildingId, roomNumber, floor, area, basePrice, electricityPrice, waterPrice, servicePrice, description, amenities, images, status,
            bedrooms, bathrooms, max_occupants, max_vehicles, allow_electric_vehicle, has_ac, has_wifi, has_balcony, has_elevator, has_parking, has_private_bathroom, has_water_heater, has_window
        } = req.body;
        const landlordId = getUserId(req.user);
        const hasNumericBuildingId = Number.isInteger(Number(buildingId)) && Number(buildingId) > 0;
        if (!hasNumericBuildingId) {
            const building = await getBuildingForLandlord(buildingId, landlordId);
            if (!building) {
                return res.status(403).json({ message: 'Bạn không có quyền thêm phòng vào tòa nhà này' });
            }
        }

        if (!String(roomNumber || '').trim()) return res.status(400).json({ message: 'Số phòng là bắt buộc' });
        const numberError = validatePositiveNumber(area, 'Diện tích') || validatePositiveNumber(basePrice, 'Giá phòng') ||
            validatePositiveNumber(electricityPrice ?? 0, 'Giá điện', { allowZero: true }) ||
            validatePositiveNumber(waterPrice ?? 0, 'Giá nước', { allowZero: true }) ||
            validatePositiveNumber(servicePrice ?? 0, 'Phí dịch vụ', { allowZero: true });
        if (numberError) return res.status(400).json({ message: numberError });
        if (!Number.isInteger(Number(floor ?? 1)) || Number(floor ?? 1) < 1) return res.status(400).json({ message: 'Tầng không hợp lệ' });
        if (status !== undefined && !ALLOWED_ROOM_STATUSES.has(status)) return res.status(400).json({ message: 'Trạng thái phòng không hợp lệ' });
        const vehicleError = validateMaxVehicles(max_vehicles);
        if (vehicleError) return res.status(400).json({ message: vehicleError });

        if (hasNumericBuildingId) {
            const building = await getBuildingForLandlord(buildingId, landlordId);
            if (!building) {
                return res.status(403).json({ message: 'Bạn không có quyền thêm phòng vào tòa nhà này' });
            }
        }

        if (await Property.roomNumberExists(buildingId, String(roomNumber).trim())) {
            return res.status(409).json({ message: 'Số phòng đã tồn tại trong tòa nhà này' });
        }

        const roomId = await Property.createRoom({
            buildingId,
            roomNumber,
            floor,
            area,
            basePrice,
            electricityPrice,
            waterPrice,
            servicePrice,
            description,
            amenities,
            images,
            status,
            bedrooms, bathrooms, max_occupants, max_vehicles, allow_electric_vehicle,
            has_ac, has_wifi, has_balcony, has_elevator, has_parking, has_private_bathroom, has_water_heater, has_window
        });

        res.status(201).json({ message: 'Room created successfully', roomId });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Error creating room' });
    }
};

exports.getRooms = async (req, res) => {
    try {
        const { buildingId } = req.params;
        const landlordId = getUserId(req.user);
        const building = await getBuildingForLandlord(buildingId, landlordId);
        if (!building) return res.status(404).json({ message: 'Building not found' });
        const rooms = await Property.getRoomsByBuilding(buildingId);
        res.json(rooms);
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Error fetching rooms' });
    }
};

exports.updateRoom = async (req, res) => {
    try {
        const { roomId } = req.params;
        const landlordId = getUserId(req.user);
        const room = await getRoomForLandlord(roomId, landlordId);
        if (!room) return res.status(404).json({ message: 'Room not found' });
        const requestedUpdates = req.body;
        const allowed = [
            'roomNumber', 'floor', 'area', 'basePrice', 'electricityPrice', 'waterPrice', 'servicePrice', 'description', 'amenities', 'images', 'status',
            'bedrooms', 'bathrooms', 'max_occupants', 'max_vehicles', 'allow_electric_vehicle', 'has_ac', 'has_wifi', 'has_balcony', 'has_elevator', 'has_parking', 'has_private_bathroom', 'has_water_heater', 'has_window'
        ];
        const updates = Object.fromEntries(Object.entries(requestedUpdates).filter(([key]) => allowed.includes(key)));
        const protectedWhenOccupied = ['roomNumber', 'floor', 'area', 'basePrice', 'electricityPrice', 'waterPrice', 'servicePrice', 'status'];
        if (room.status === 'occupied' && protectedWhenOccupied.some(field => updates[field] !== undefined)) {
            return res.status(409).json({ message: 'Phòng đang có người thuê; chỉ được sửa mô tả, tiện nghi và hình ảnh.' });
        }
        if (updates.status !== undefined && !ALLOWED_ROOM_STATUSES.has(updates.status)) {
            return res.status(400).json({ message: 'Không được chuyển trạng thái phòng theo cách này.' });
        }
        if (updates.roomNumber !== undefined) {
            if (!String(updates.roomNumber).trim()) return res.status(400).json({ message: 'Số phòng không hợp lệ' });
            if (await Property.roomNumberExists(room.building_id, String(updates.roomNumber).trim(), roomId)) {
                return res.status(409).json({ message: 'Số phòng đã tồn tại trong tòa nhà này' });
            }
        }
        for (const [field, label, allowZero] of [
            ['area', 'Diện tích', false], ['basePrice', 'Giá phòng', false],
            ['electricityPrice', 'Giá điện', true], ['waterPrice', 'Giá nước', true], ['servicePrice', 'Phí dịch vụ', true],
        ]) {
            if (updates[field] !== undefined) {
                const error = validatePositiveNumber(updates[field], label, { allowZero });
                if (error) return res.status(400).json({ message: error });
            }
        }
        if (updates.floor !== undefined && (!Number.isInteger(Number(updates.floor)) || Number(updates.floor) < 1)) {
            return res.status(400).json({ message: 'Tầng không hợp lệ' });
        }
        const vehicleError = validateMaxVehicles(updates.max_vehicles);
        if (vehicleError) return res.status(400).json({ message: vehicleError });
        if (!Object.keys(updates).length) return res.status(400).json({ message: 'Không có dữ liệu hợp lệ để cập nhật' });
        await Property.updateRoom(roomId, updates);
        res.json({ message: 'Room updated successfully', roomId });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Error updating room' });
    }
};

exports.deleteRoom = async (req, res) => {
    try {
        const { roomId } = req.params;

        // Check ownership before evaluating or deleting the room.
        const landlordId = getUserId(req.user);
        const room = await getRoomForLandlord(roomId, landlordId);
        if (!room) return res.status(404).json({ message: 'Room not found' });

        if (room.status === 'occupied') {
            return res.status(400).json({ message: 'Cannot delete an occupied room' });
        }

        const dependencies = await Property.getRoomDependencies(roomId);
        if (dependencies.activeContracts || dependencies.activeBookings || dependencies.openBills || dependencies.listingHistory) {
            return res.status(409).json({
                message: 'Không thể xóa phòng đã có hợp đồng, lịch hẹn, hóa đơn hoặc lịch sử tin đăng.',
                dependencies,
            });
        }

        await Property.deleteRoom(roomId);
        res.json({ message: 'Room deleted successfully' });
    } catch (error) {
        // Khóa ngoại chặn xóa khi phòng còn hợp đồng cũ (đã kết thúc) trong lịch sử.
        if (error.errno === 1451) {
            return res.status(409).json({ message: 'Không thể xóa phòng vì còn hợp đồng hoặc dữ liệu lịch sử liên quan.' });
        }
        console.error(error);
        res.status(500).json({ message: 'Error deleting room' });
    }
};

exports.getRoomDetails = async (req, res) => {
    try {
        const { roomId } = req.params;
        const landlordId = getUserId(req.user);
        const room = await getRoomForLandlord(roomId, landlordId);
        if (!room) {
            return res.status(404).json({ message: 'Room not found' });
        }
        const details = await Property.getRoomDetails(roomId);
        if (!details) {
            return res.status(404).json({ message: 'Room not found' });
        }
        res.json(details);
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Error fetching room details' });
    }
};

exports.getAvailableRoomsAll = async (req, res) => {
    try {
        const landlordId = req.user.userId;
        const rooms = await Property.getAvailableRoomsByLandlord(landlordId);
        res.json(rooms);
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Error fetching available rooms' });
    }
};
