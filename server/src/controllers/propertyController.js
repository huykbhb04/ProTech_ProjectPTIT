const Property = require('../models/propertyModel');
const { getUserId, getBuildingForLandlord, getRoomForLandlord } = require('../middleware/ownershipMiddleware');

// --- Building Controllers ---
exports.createBuilding = async (req, res) => {
    try {
        const { name, address, type, description, totalFloors, coordinates } = req.body;
        const landlordId = req.user.userId; // From JWT middleware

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

// --- Room Controllers ---
exports.createRoom = async (req, res) => {
    try {
        const { buildingId, roomNumber, floor, area, basePrice, electricityPrice, waterPrice, servicePrice, description, amenities, images } = req.body;

        const landlordId = getUserId(req.user);
        const building = await getBuildingForLandlord(buildingId, landlordId);
        if (!building) {
            return res.status(403).json({ message: 'Bạn không có quyền thêm phòng vào tòa nhà này' });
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
            images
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
        const updates = req.body;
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

        await Property.deleteRoom(roomId);
        res.json({ message: 'Room deleted successfully' });
    } catch (error) {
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
