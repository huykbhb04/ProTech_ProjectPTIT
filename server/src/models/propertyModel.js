const db = require('../config/database');

class Property {
    // --- Building Operations ---
    static async createBuilding(data) {
        const { landlordId, name, address, type, description, totalFloors, coordinates, district, ward, hasElevator, buildingAge } = data;
        const query = `
      INSERT INTO buildings (landlord_id, name, address_full, type, description, total_floors, coordinates, district, ward, has_elevator, building_age)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;
        const [result] = await db.execute(query, [
            landlordId,
            name,
            address, // We keep the variable name 'address' but map it to 'address_full' column
            type || 'Phòng trọ',
            description || null,
            totalFloors || 1,
            coordinates ? JSON.stringify(coordinates) : null,
            district || null,
            ward || null,
            hasElevator !== undefined ? (hasElevator ? 1 : 0) : null,
            buildingAge !== undefined && buildingAge !== '' ? parseInt(buildingAge) : null
        ]);
        return result.insertId;
    }

    static async getBuildingsByLandlord(landlordId) {
        const query = `
            SELECT 
                b.building_id,
                b.landlord_id,
                b.name,
                b.address_full as address,
                b.type,
                b.description,
                b.total_floors,
                b.coordinates,
                b.district,
                b.ward,
                b.has_elevator,
                b.building_age,
                COUNT(r.room_id) as room_count,
                SUM(CASE WHEN r.status = 'available' THEN 1 ELSE 0 END) as available_count,
                SUM(CASE WHEN r.status = 'occupied' THEN 1 ELSE 0 END) as occupied_count,
                SUM(CASE WHEN r.status = 'deposited' THEN 1 ELSE 0 END) as deposited_count,
                SUM(CASE WHEN r.status = 'maintenance' THEN 1 ELSE 0 END) as maintenance_count
            FROM buildings b
            LEFT JOIN rooms r ON b.building_id = r.building_id
            WHERE b.landlord_id = ?
            GROUP BY b.building_id, b.landlord_id, b.name, b.address_full, b.type, b.description, b.total_floors, b.coordinates, b.district, b.ward, b.has_elevator, b.building_age
            ORDER BY b.building_id DESC
        `;
        const [rows] = await db.execute(query, [landlordId]);
        return rows.map(r => ({
            ...r,
            room_count: Number(r.room_count || 0),
            available_count: Number(r.available_count || 0),
            occupied_count: Number(r.occupied_count || 0),
            deposited_count: Number(r.deposited_count || 0),
            maintenance_count: Number(r.maintenance_count || 0),
            coordinates: typeof r.coordinates === 'string' ? JSON.parse(r.coordinates) : r.coordinates
        }));
    }

    static async getBuildingById(id) {
        const query = `
            SELECT 
                b.building_id,
                b.landlord_id,
                b.name,
                b.address_full,
                b.address_full as address,
                b.type,
                b.description,
                b.total_floors,
                b.coordinates,
                b.district,
                b.ward,
                b.has_elevator,
                b.building_age,
                COUNT(r.room_id) as room_count,
                SUM(CASE WHEN r.status = 'available' THEN 1 ELSE 0 END) as available_count,
                SUM(CASE WHEN r.status = 'occupied' THEN 1 ELSE 0 END) as occupied_count,
                SUM(CASE WHEN r.status = 'deposited' THEN 1 ELSE 0 END) as deposited_count,
                SUM(CASE WHEN r.status = 'maintenance' THEN 1 ELSE 0 END) as maintenance_count
            FROM buildings b
            LEFT JOIN rooms r ON b.building_id = r.building_id
            WHERE b.building_id = ?
            GROUP BY b.building_id, b.landlord_id, b.name, b.address_full, b.type, b.description, b.total_floors, b.coordinates, b.district, b.ward, b.has_elevator, b.building_age
        `;
        const [rows] = await db.execute(query, [id]);
        if (rows.length === 0) return null;
        const building = rows[0];
        if (building.coordinates && typeof building.coordinates === 'string') {
            try {
                building.coordinates = JSON.parse(building.coordinates);
            } catch (e) {
                // Keep as string if parse fails
            }
        }
        building.room_count = Number(building.room_count || 0);
        building.available_count = Number(building.available_count || 0);
        building.occupied_count = Number(building.occupied_count || 0);
        building.deposited_count = Number(building.deposited_count || 0);
        building.maintenance_count = Number(building.maintenance_count || 0);
        return building;
    }

    static async getBuildingStatistics(buildingId) {
        const statsQuery = `
            SELECT 
                COUNT(*) as totalRooms,
                SUM(CASE WHEN status = 'available' THEN 1 ELSE 0 END) as availableRooms,
                SUM(CASE WHEN status = 'occupied' THEN 1 ELSE 0 END) as occupiedRooms,
                SUM(CASE WHEN status = 'maintenance' THEN 1 ELSE 0 END) as maintenanceRooms,
                SUM(CASE WHEN status = 'deposited' THEN 1 ELSE 0 END) as depositedRooms,
                SUM(base_price) as totalPotentialRent,
                SUM(CASE WHEN status = 'occupied' THEN base_price ELSE 0 END) as currentRent
            FROM rooms
            WHERE building_id = ?
        `;
        const [stats] = await db.execute(statsQuery, [buildingId]);
        return {
            totalRooms: Number(stats[0]?.totalRooms || 0),
            availableRooms: Number(stats[0]?.availableRooms || 0),
            occupiedRooms: Number(stats[0]?.occupiedRooms || 0),
            maintenanceRooms: Number(stats[0]?.maintenanceRooms || 0),
            depositedRooms: Number(stats[0]?.depositedRooms || 0),
            totalPotentialRent: Number(stats[0]?.totalPotentialRent || 0),
            currentRent: Number(stats[0]?.currentRent || 0)
        };
    }

    static async updateBuilding(buildingId, landlordId, data) {
        const fields = [];
        const values = [];

        if (data.name !== undefined) { fields.push('name = ?'); values.push(data.name); }
        if (data.address !== undefined) { fields.push('address_full = ?'); values.push(data.address); }
        if (data.type !== undefined) { fields.push('type = ?'); values.push(data.type); }
        if (data.description !== undefined) { fields.push('description = ?'); values.push(data.description); }
        if (data.totalFloors !== undefined) { fields.push('total_floors = ?'); values.push(parseInt(data.totalFloors) || 1); }
        if (data.coordinates !== undefined) { fields.push('coordinates = ?'); values.push(data.coordinates ? JSON.stringify(data.coordinates) : null); }
        if (data.district !== undefined) { fields.push('district = ?'); values.push(data.district); }
        if (data.ward !== undefined) { fields.push('ward = ?'); values.push(data.ward); }
        if (data.hasElevator !== undefined) { fields.push('has_elevator = ?'); values.push(data.hasElevator ? 1 : 0); }
        if (data.buildingAge !== undefined) { fields.push('building_age = ?'); values.push(data.buildingAge ? parseInt(data.buildingAge) : null); }

        if (fields.length === 0) return true;

        values.push(buildingId, landlordId);
        const query = `UPDATE buildings SET ${fields.join(', ')} WHERE building_id = ? AND landlord_id = ?`;
        const [result] = await db.execute(query, values);
        return result.affectedRows > 0;
    }

    static async deleteBuilding(buildingId, landlordId) {
        // Check if building has any occupied rooms
        const [check] = await db.execute(
            `SELECT COUNT(*) as occupied_count FROM rooms WHERE building_id = ? AND status = 'occupied'`,
            [buildingId]
        );
        if (check[0]?.occupied_count > 0) {
            throw new Error('Không thể xóa tòa nhà đang có phòng có khách thuê!');
        }

        // Delete associated rooms first
        await db.execute(`DELETE FROM rooms WHERE building_id = ?`, [buildingId]);
        // Delete building
        const [result] = await db.execute(`DELETE FROM buildings WHERE building_id = ? AND landlord_id = ?`, [buildingId, landlordId]);
        return result.affectedRows > 0;
    }

    static async getRoomById(id) {
        const query = 'SELECT * FROM rooms WHERE room_id = ?';
        const [rows] = await db.execute(query, [id]);
        return rows[0];
    }

    // --- Room Operations ---
    static async createRoom(data) {
        const {
            buildingId, roomNumber, floor, area, basePrice,
            electricityPrice, waterPrice, servicePrice, description,
            amenities, images, bedrooms, bathrooms,
            has_ac, has_water_heater, has_parking, has_wifi,
            has_balcony, has_private_bathroom, has_elevator,
            has_fingerprint, has_loft, free_hours, has_washing_machine, has_fridge, alley_type
        } = data;

        // Auto-extract boolean amenities if amenities object is passed
        const amObj = typeof amenities === 'object' && amenities !== null ? amenities : {};
        const calcAc = has_ac !== undefined ? (has_ac ? 1 : 0) : (amObj.air_conditioner ? 1 : null);
        const calcWh = has_water_heater !== undefined ? (has_water_heater ? 1 : 0) : (amObj.water_heater ? 1 : null);
        const calcPk = has_parking !== undefined ? (has_parking ? 1 : 0) : (amObj.parking ? 1 : null);
        const calcWf = has_wifi !== undefined ? (has_wifi ? 1 : 0) : (amObj.wifi ? 1 : null);
        const calcBc = has_balcony !== undefined ? (has_balcony ? 1 : 0) : (amObj.balcony ? 1 : null);
        const calcPb = has_private_bathroom !== undefined ? (has_private_bathroom ? 1 : 0) : (amObj.private_bathroom ? 1 : null);
        const calcEl = has_elevator !== undefined ? (has_elevator ? 1 : 0) : (amObj.elevator || amObj.thang_may ? 1 : null);
        const calcFp = has_fingerprint !== undefined ? (has_fingerprint ? 1 : 0) : 0;
        const calcLf = has_loft !== undefined ? (has_loft ? 1 : 0) : 0;
        const calcFh = free_hours !== undefined ? (free_hours ? 1 : 0) : 0;
        const calcWm = has_washing_machine !== undefined ? (has_washing_machine ? 1 : 0) : (amObj.washing_machine ? 1 : 0);
        const calcFr = has_fridge !== undefined ? (has_fridge ? 1 : 0) : (amObj.fridge ? 1 : 0);
        const calcAlley = alley_type || 'unknown';

        const query = `
      INSERT INTO rooms (
        building_id, room_number, floor, area, base_price, electricity_price, water_price, service_price,
        description, amenities, images, status, bedrooms, bathrooms,
        has_ac, has_water_heater, has_parking, has_wifi, has_balcony, has_private_bathroom, has_elevator,
        has_fingerprint, has_loft, free_hours, has_washing_machine, has_fridge, alley_type
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'available', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;
        const [result] = await db.execute(query, [
            buildingId,
            roomNumber,
            floor || 1,
            area,
            basePrice,
            electricityPrice || 0,
            waterPrice || 0,
            servicePrice || 0,
            description || null,
            JSON.stringify(amenities || {}),
            JSON.stringify(images || []),
            bedrooms !== undefined && bedrooms !== '' && bedrooms !== null ? parseInt(bedrooms) : null,
            bathrooms !== undefined && bathrooms !== '' && bathrooms !== null ? parseInt(bathrooms) : null,
            calcAc,
            calcWh,
            calcPk,
            calcWf,
            calcBc,
            calcPb,
            calcEl,
            calcFp,
            calcLf,
            calcFh,
            calcWm,
            calcFr,
            calcAlley
        ]);
        return result.insertId;
    }

    static async getRoomsByBuilding(buildingId) {
        const query = `
            SELECT r.*, b.name as building_name, b.address_full, b.address_full as address, b.type as building_type, b.type as type,
                   b.district, b.ward, b.building_age, b.total_floors,
                   COALESCE(r.has_elevator, b.has_elevator, 0) as has_elevator,
                   b.has_elevator as building_has_elevator
            FROM rooms r
            JOIN buildings b ON r.building_id = b.building_id
            WHERE r.building_id = ?
        `;
        const [rows] = await db.execute(query, [buildingId]);
        return rows;
    }

    static async updateRoomStatus(roomId, status) {
        const query = 'UPDATE rooms SET status = ? WHERE room_id = ?';
        await db.execute(query, [status, roomId]);
    }

    static async getAvailableRoomsByLandlord(landlordId) {
        const query = `
            SELECT r.*, b.name as building_name, b.address_full, b.address_full as address, b.type as building_type, b.type as type,
                   b.district, b.ward, b.building_age, b.total_floors,
                   COALESCE(r.has_elevator, b.has_elevator, 0) as has_elevator,
                   b.has_elevator as building_has_elevator
            FROM rooms r
            JOIN buildings b ON r.building_id = b.building_id
            WHERE b.landlord_id = ? AND r.status = 'available'
            ORDER BY b.name ASC, r.room_number ASC
        `;
        const [rows] = await db.execute(query, [landlordId]);
        return rows;
    }

    static async updateRoom(roomId, data) {
        const {
            roomNumber, floor, area, basePrice, electricityPrice, waterPrice, servicePrice,
            description, amenities, images, status, bedrooms, bathrooms,
            has_ac, has_water_heater, has_parking, has_wifi, has_balcony, has_private_bathroom, has_elevator,
            has_fingerprint, has_loft, free_hours, has_washing_machine, has_fridge, alley_type
        } = data;
        let fields = [];
        let values = [];

        if (roomNumber !== undefined) { fields.push('room_number = ?'); values.push(roomNumber); }
        if (floor !== undefined) { fields.push('floor = ?'); values.push(floor); }
        if (area !== undefined) { fields.push('area = ?'); values.push(area); }
        if (basePrice !== undefined) { fields.push('base_price = ?'); values.push(basePrice); }
        if (electricityPrice !== undefined) { fields.push('electricity_price = ?'); values.push(electricityPrice); }
        if (waterPrice !== undefined) { fields.push('water_price = ?'); values.push(waterPrice); }
        if (servicePrice !== undefined) { fields.push('service_price = ?'); values.push(servicePrice); }
        if (description !== undefined) { fields.push('description = ?'); values.push(description); }
        if (amenities !== undefined) { fields.push('amenities = ?'); values.push(JSON.stringify(amenities)); }
        if (images !== undefined) { fields.push('images = ?'); values.push(JSON.stringify(images)); }
        if (status !== undefined) { fields.push('status = ?'); values.push(status); }
        if (bedrooms !== undefined) { fields.push('bedrooms = ?'); values.push(bedrooms !== '' && bedrooms !== null ? parseInt(bedrooms) : null); }
        if (bathrooms !== undefined) { fields.push('bathrooms = ?'); values.push(bathrooms !== '' && bathrooms !== null ? parseInt(bathrooms) : null); }
        if (has_ac !== undefined) { fields.push('has_ac = ?'); values.push(has_ac !== null ? (has_ac ? 1 : 0) : null); }
        if (has_water_heater !== undefined) { fields.push('has_water_heater = ?'); values.push(has_water_heater !== null ? (has_water_heater ? 1 : 0) : null); }
        if (has_parking !== undefined) { fields.push('has_parking = ?'); values.push(has_parking !== null ? (has_parking ? 1 : 0) : null); }
        if (has_wifi !== undefined) { fields.push('has_wifi = ?'); values.push(has_wifi !== null ? (has_wifi ? 1 : 0) : null); }
        if (has_balcony !== undefined) { fields.push('has_balcony = ?'); values.push(has_balcony !== null ? (has_balcony ? 1 : 0) : null); }
        if (has_private_bathroom !== undefined) { fields.push('has_private_bathroom = ?'); values.push(has_private_bathroom !== null ? (has_private_bathroom ? 1 : 0) : null); }
        if (has_elevator !== undefined) { fields.push('has_elevator = ?'); values.push(has_elevator !== null ? (has_elevator ? 1 : 0) : null); }
        if (has_fingerprint !== undefined) { fields.push('has_fingerprint = ?'); values.push(has_fingerprint ? 1 : 0); }
        if (has_loft !== undefined) { fields.push('has_loft = ?'); values.push(has_loft ? 1 : 0); }
        if (free_hours !== undefined) { fields.push('free_hours = ?'); values.push(free_hours ? 1 : 0); }
        if (has_washing_machine !== undefined) { fields.push('has_washing_machine = ?'); values.push(has_washing_machine ? 1 : 0); }
        if (has_fridge !== undefined) { fields.push('has_fridge = ?'); values.push(has_fridge ? 1 : 0); }
        if (alley_type !== undefined) { fields.push('alley_type = ?'); values.push(alley_type || 'unknown'); }

        if (fields.length === 0) return;

        values.push(roomId);
        const query = `UPDATE rooms SET ${fields.join(', ')} WHERE room_id = ?`;
        await db.execute(query, values);
    }

    static async deleteRoom(roomId) {
        const query = 'DELETE FROM rooms WHERE room_id = ?';
        await db.execute(query, [roomId]);
    }

    static async getRoomDetails(roomId) {
        // 1. Get Room Info + Building Info
        const roomQuery = `
            SELECT r.*, b.landlord_id, b.name as building_name, b.address_full, b.address_full as address,
                   b.type as building_type, b.type as type, b.coordinates,
                   b.district, b.ward, b.building_age, b.total_floors,
                   COALESCE(r.has_elevator, b.has_elevator, 0) as has_elevator,
                   b.has_elevator as building_has_elevator
            FROM rooms r 
            JOIN buildings b ON r.building_id = b.building_id 
            WHERE r.room_id = ?`;
        const [rooms] = await db.execute(roomQuery, [roomId]);
        if (rooms.length === 0) return null;
        const room = rooms[0];

        let details = { ...room };

        // 2. If Occupied, get Tenant & Contract Info
        if (room.status === 'occupied') {
            try {
                const contractQuery = `
                    SELECT c.*, u.full_name as tenant_name, u.phone_number as tenant_phone, u.email as tenant_email, u.avatar_url as tenant_avatar
                    FROM contracts c
                    JOIN users u ON c.tenant_id = u.user_id
                    WHERE c.room_id = ? AND c.status = 'active'
                    ORDER BY c.start_date DESC LIMIT 1
                `;
                const [contracts] = await db.execute(contractQuery, [roomId]);
                if (contracts.length > 0) {
                    details.contract = contracts[0];
                }
            } catch (err) {
                console.error('Error fetching contract in getRoomDetails:', err.message);
            }
        }

        // 3. Get Latest Readings from service_readings
        try {
            const elecQuery = `
                SELECT new_index, (new_index - old_index) as consumption, record_date
                FROM service_readings 
                WHERE room_id = ? AND service_type = 'electricity'
                ORDER BY record_date DESC LIMIT 1`;
            const [elec] = await db.execute(elecQuery, [roomId]);
            details.latest_electricity = elec[0] || { new_index: 0, consumption: 0 };
        } catch (err) {
            details.latest_electricity = { new_index: 0, consumption: 0 };
        }

        try {
            const waterQuery = `
                SELECT new_index, (new_index - old_index) as consumption, record_date
                FROM service_readings 
                WHERE room_id = ? AND service_type = 'water'
                ORDER BY record_date DESC LIMIT 1`;
            const [water] = await db.execute(waterQuery, [roomId]);
            details.latest_water = water[0] || { new_index: 0, consumption: 0 };
        } catch (err) {
            details.latest_water = { new_index: 0, consumption: 0 };
        }

        // 4. Get Assets
        try {
            const assetQuery = `SELECT * FROM room_assets WHERE room_id = ?`;
            const [assets] = await db.execute(assetQuery, [roomId]);
            details.assets = assets;
        } catch (err) {
            details.assets = [];
        }

        // 5. Get Service Prices
        try {
            const configQuery = `SELECT * FROM utility_configs WHERE landlord_id = ?`;
            const [configs] = await db.execute(configQuery, [room.landlord_id]);
            details.utility_configs = configs;
        } catch (err) {
            details.utility_configs = [];
        }

        // 6. Get Maintenance Requests (Active/Recent)
        try {
            const maintenanceQuery = `
                SELECT * FROM maintenance_requests 
                WHERE room_id = ? 
                ORDER BY status = 'open' DESC, request_id DESC 
                LIMIT 5`;
            const [maintenance] = await db.execute(maintenanceQuery, [roomId]);
            details.maintenance_requests = maintenance;
        } catch (err) {
            details.maintenance_requests = [];
        }

        return details;
    }
}

module.exports = Property;
