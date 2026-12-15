const db = require('../config/database');
const { listingPrices } = require('../utils/contractPrices');

class Property {
    // --- Building Operations ---
    static async createBuilding(data) {
        const { landlordId, name, address, type, description, totalFloors, coordinates } = data;
        const query = `
      INSERT INTO buildings (landlord_id, name, address_full, type, description, total_floors, coordinates)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `;
        const [result] = await db.execute(query, [
            landlordId,
            name,
            address, // We keep the variable name 'address' but map it to 'address_full' column
            type || 'room',
            description || null,
            totalFloors || 1,
            coordinates ? JSON.stringify(coordinates) : null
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
                b.archived_at,
                b.coordinates,
                COUNT(r.room_id) as room_count,
                SUM(CASE WHEN r.status = 'available' THEN 1 ELSE 0 END) as available_count,
                SUM(CASE WHEN r.status = 'occupied' THEN 1 ELSE 0 END) as occupied_count,
                SUM(CASE WHEN r.status = 'deposited' THEN 1 ELSE 0 END) as deposited_count,
                SUM(CASE WHEN r.status = 'maintenance' THEN 1 ELSE 0 END) as maintenance_count
            FROM buildings b
            LEFT JOIN rooms r ON b.building_id = r.building_id
            WHERE b.landlord_id = ? AND b.archived_at IS NULL
            GROUP BY b.building_id, b.landlord_id, b.name, b.address_full, b.type, b.description, b.total_floors, b.archived_at, b.coordinates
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
                b.address_full as address,
                b.type,
                b.description,
                b.total_floors,
                b.archived_at,
                b.coordinates,
                COUNT(r.room_id) as room_count,
                SUM(CASE WHEN r.status = 'available' THEN 1 ELSE 0 END) as available_count,
                SUM(CASE WHEN r.status = 'occupied' THEN 1 ELSE 0 END) as occupied_count,
                SUM(CASE WHEN r.status = 'deposited' THEN 1 ELSE 0 END) as deposited_count,
                SUM(CASE WHEN r.status = 'maintenance' THEN 1 ELSE 0 END) as maintenance_count
            FROM buildings b
            LEFT JOIN rooms r ON b.building_id = r.building_id
            WHERE b.building_id = ? AND b.archived_at IS NULL
            GROUP BY b.building_id, b.landlord_id, b.name, b.address_full, b.type, b.description, b.total_floors, b.archived_at, b.coordinates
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

    static async getRoomById(id) {
        const query = 'SELECT * FROM rooms WHERE room_id = ?';
        const [rows] = await db.execute(query, [id]);
        return rows[0];
    }

    static async updateBuilding(buildingId, data) {
        const fields = [];
        const values = [];
        const mapping = {
            name: 'name', address: 'address_full', type: 'type', description: 'description',
            totalFloors: 'total_floors', coordinates: 'coordinates'
        };
        for (const [key, column] of Object.entries(mapping)) {
            if (data[key] === undefined) continue;
            fields.push(`${column} = ?`);
            values.push(key === 'coordinates' && data[key] ? JSON.stringify(data[key]) : data[key] || null);
        }
        if (!fields.length) return false;
        values.push(buildingId);
        const [result] = await db.execute(`UPDATE buildings SET ${fields.join(', ')} WHERE building_id = ? AND archived_at IS NULL`, values);
        return result.affectedRows > 0;
    }

    static async archiveBuilding(buildingId) {
        const [result] = await db.execute(
            'UPDATE buildings SET archived_at = NOW() WHERE building_id = ? AND archived_at IS NULL', [buildingId]
        );
        return result.affectedRows > 0;
    }

    static async getBuildingDependencies(buildingId) {
        const [rows] = await db.execute(`
            SELECT COUNT(DISTINCT r.room_id) AS roomCount,
                   COUNT(DISTINCT CASE WHEN c.status IN ('draft','signed_by_tenant','active') THEN c.contract_id END) AS activeContracts,
                   COUNT(DISTINCT CASE WHEN bk.status IN ('pending','confirmed') THEN bk.booking_id END) AS activeBookings,
                   COUNT(DISTINCT CASE WHEN bl.status IN ('pending','confirmed','pending_approval','overdue') THEN bl.bill_id END) AS openBills
            FROM buildings b LEFT JOIN rooms r ON r.building_id = b.building_id
            LEFT JOIN contracts c ON c.room_id = r.room_id
            LEFT JOIN bookings bk ON bk.room_id = r.room_id
            LEFT JOIN bills bl ON bl.room_id = r.room_id
            WHERE b.building_id = ?`, [buildingId]);
        const row = rows[0] || {};
        return Object.fromEntries(Object.entries(row).map(([key, value]) => [key, Number(value || 0)]));
    }

    static async roomNumberExists(buildingId, roomNumber, excludeRoomId = null) {
        let query = 'SELECT room_id FROM rooms WHERE building_id = ? AND room_number = ?';
        const params = [buildingId, roomNumber];
        if (excludeRoomId) { query += ' AND room_id <> ?'; params.push(excludeRoomId); }
        query += ' LIMIT 1';
        const [rows] = await db.execute(query, params);
        return rows.length > 0;
    }

    static async getRoomDependencies(roomId) {
        const [rows] = await db.execute(`
            SELECT COUNT(DISTINCT CASE WHEN c.status IN ('draft','signed_by_tenant','active') THEN c.contract_id END) AS activeContracts,
                   COUNT(DISTINCT CASE WHEN bk.status IN ('pending','confirmed') THEN bk.booking_id END) AS activeBookings,
                   COUNT(DISTINCT CASE WHEN bl.status IN ('pending','confirmed','pending_approval','overdue') THEN bl.bill_id END) AS openBills,
                   COUNT(DISTINCT rl.listing_id) AS listingHistory
            FROM rooms r LEFT JOIN contracts c ON c.room_id = r.room_id
            LEFT JOIN bookings bk ON bk.room_id = r.room_id LEFT JOIN bills bl ON bl.room_id = r.room_id
            LEFT JOIN room_listings rl ON rl.room_id = r.room_id WHERE r.room_id = ?`, [roomId]);
        const row = rows[0] || {};
        return Object.fromEntries(Object.entries(row).map(([key, value]) => [key, Number(value || 0)]));
    }

    // --- Room Operations ---
    static async createRoom(data) {
        const {
            buildingId, roomNumber, floor, area, basePrice, electricityPrice, waterPrice, servicePrice, description, amenities, images, status,
            bedrooms, bathrooms, max_occupants, max_vehicles, allow_electric_vehicle, has_ac, has_wifi, has_balcony, has_elevator, has_parking, has_private_bathroom, has_water_heater, has_window
        } = data;
        const toBool = v => (v === undefined || v === null || v === '' ? null : (v ? 1 : 0));
        const toInt = v => (v === undefined || v === null || v === '' ? null : parseInt(v, 10));
        const query = `
      INSERT INTO rooms (
        building_id, room_number, floor, area, base_price, electricity_price, water_price, service_price, description, amenities, images, status,
        bedrooms, bathrooms, max_occupants, max_vehicles, allow_electric_vehicle, has_ac, has_wifi, has_balcony, has_elevator, has_parking, has_private_bathroom, has_water_heater, has_window
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
            status || 'available',
            toInt(bedrooms), toInt(bathrooms), toInt(max_occupants), toInt(max_vehicles), toBool(allow_electric_vehicle),
            toBool(has_ac), toBool(has_wifi), toBool(has_balcony), toBool(has_elevator),
            toBool(has_parking), toBool(has_private_bathroom), toBool(has_water_heater), toBool(has_window)
        ]);
        return result.insertId;
    }

    static async getRoomsByBuilding(buildingId) {
        const query = `
            SELECT r.*, b.name as building_name, b.address_full as address,
                (SELECT u.full_name FROM contracts c JOIN users u ON u.user_id = c.tenant_id
                    WHERE c.room_id = r.room_id AND c.status = 'active' ORDER BY c.start_date DESC LIMIT 1) AS tenant_name,
                (SELECT u.phone_number FROM contracts c JOIN users u ON u.user_id = c.tenant_id
                    WHERE c.room_id = r.room_id AND c.status = 'active' ORDER BY c.start_date DESC LIMIT 1) AS tenant_phone
            FROM rooms r
            JOIN buildings b ON r.building_id = b.building_id
            WHERE r.building_id = ?
            ORDER BY r.floor ASC, r.room_number ASC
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
            SELECT r.*, b.name as building_name, b.address_full as address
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
            roomNumber, floor, area, basePrice, electricityPrice, waterPrice, servicePrice, description, amenities, images, status,
            bedrooms, bathrooms, max_occupants, max_vehicles, allow_electric_vehicle, has_ac, has_wifi, has_balcony, has_elevator, has_parking, has_private_bathroom, has_water_heater, has_window
        } = data;
        const toBool = v => (v === '' ? null : (v ? 1 : 0));
        const toInt = v => (v === '' ? null : parseInt(v, 10));
        let fields = [];
        let values = [];

        if (roomNumber !== undefined) { fields.push('room_number = ?'); values.push(roomNumber); }
        if (floor !== undefined) { fields.push('floor = ?'); values.push(floor); }
        if (area !== undefined) { fields.push('area = ?'); values.push(area); }
        if (basePrice !== undefined) { fields.push('base_price = ?'); values.push(basePrice); }
        if (electricityPrice !== undefined) { fields.push('electricity_price = ?'); values.push(electricityPrice); }
        if (waterPrice !== undefined) { fields.push('water_price = ?'); values.push(waterPrice); }
        if (servicePrice !== undefined) { fields.push('service_price = ?'); values.push(servicePrice); }
        const prices = listingPrices({ electricity_price: electricityPrice, water_price: waterPrice, service_price: servicePrice });
        if (servicePrice === undefined) delete prices.service_price;
        if (description !== undefined) { fields.push('description = ?'); values.push(description); }
        if (amenities !== undefined) { fields.push('amenities = ?'); values.push(JSON.stringify(amenities)); }
        if (images !== undefined) { fields.push('images = ?'); values.push(JSON.stringify(images)); }
        if (status !== undefined) { fields.push('status = ?'); values.push(status); }
        if (bedrooms !== undefined) { fields.push('bedrooms = ?'); values.push(toInt(bedrooms)); }
        if (bathrooms !== undefined) { fields.push('bathrooms = ?'); values.push(toInt(bathrooms)); }
        if (max_occupants !== undefined) { fields.push('max_occupants = ?'); values.push(toInt(max_occupants)); }
        if (max_vehicles !== undefined) { fields.push('max_vehicles = ?'); values.push(toInt(max_vehicles)); }
        if (allow_electric_vehicle !== undefined) { fields.push('allow_electric_vehicle = ?'); values.push(toBool(allow_electric_vehicle)); }
        if (has_ac !== undefined) { fields.push('has_ac = ?'); values.push(toBool(has_ac)); }
        if (has_wifi !== undefined) { fields.push('has_wifi = ?'); values.push(toBool(has_wifi)); }
        if (has_balcony !== undefined) { fields.push('has_balcony = ?'); values.push(toBool(has_balcony)); }
        if (has_elevator !== undefined) { fields.push('has_elevator = ?'); values.push(toBool(has_elevator)); }
        if (has_parking !== undefined) { fields.push('has_parking = ?'); values.push(toBool(has_parking)); }
        if (has_private_bathroom !== undefined) { fields.push('has_private_bathroom = ?'); values.push(toBool(has_private_bathroom)); }
        if (has_water_heater !== undefined) { fields.push('has_water_heater = ?'); values.push(toBool(has_water_heater)); }
        if (has_window !== undefined) { fields.push('has_window = ?'); values.push(toBool(has_window)); }

        if (fields.length === 0) return;

        values.push(roomId);
        const query = `UPDATE rooms SET ${fields.join(', ')} WHERE room_id = ?`;
        await db.execute(query, values);

        // The room's listings show the same prices.
        const columns = Object.entries(prices);
        if (columns.length) {
            await db.execute(
                `UPDATE room_listings SET ${columns.map(([column]) => `${column} = ?`).join(', ')} WHERE room_id = ?`,
                [...columns.map(([, price]) => price), roomId]
            );
        }
    }

    static async deleteRoom(roomId) {
        const query = 'DELETE FROM rooms WHERE room_id = ?';
        await db.execute(query, [roomId]);
    }

    static async getRoomDetails(roomId) {
        // 1. Get Room Info + Building Info
        const roomQuery = `
            SELECT r.*, b.landlord_id, b.name as building_name, b.address_full 
            FROM rooms r 
            JOIN buildings b ON r.building_id = b.building_id 
            WHERE r.room_id = ?`;
        const [rooms] = await db.execute(roomQuery, [roomId]);
        if (rooms.length === 0) return null;
        const room = rooms[0];

        let details = { ...room };

        // 2. If Occupied, get Tenant & Contract Info
        // Note: checking for 'active' contract. If multiple, take latest start_date
        if (room.status === 'occupied') {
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
        }

        // 3. Get Latest Readings
        // 3. Get Latest Readings from Bills
        const elecQuery = `
            SELECT electricity_new as new_index, electricity_consumption as consumption,
                   billing_month as record_date
            FROM bills 
            WHERE room_id = ? AND electricity_new IS NOT NULL 
            ORDER BY billing_month DESC LIMIT 1`;
        const [elec] = await db.execute(elecQuery, [roomId]);
        details.latest_electricity = elec[0] || { new_index: 0, consumption: 0 };

        const waterQuery = `
            SELECT water_new as new_index, water_consumption as consumption,
                   billing_month as record_date
            FROM bills 
            WHERE room_id = ? AND water_new IS NOT NULL 
            ORDER BY billing_month DESC LIMIT 1`;
        const [water] = await db.execute(waterQuery, [roomId]);
        details.latest_water = water[0] || { new_index: 0, consumption: 0 };

        // 4. Get Assets
        const assetQuery = `SELECT * FROM room_assets WHERE room_id = ?`;
        const [assets] = await db.execute(assetQuery, [roomId]);
        details.assets = assets;

        // 5. Get Service Prices
        const configQuery = `SELECT * FROM utility_configs WHERE landlord_id = ?`;
        const [configs] = await db.execute(configQuery, [room.landlord_id]);
        details.utility_configs = configs;

        // 6. Get Maintenance Requests (Active/Recent)
        const maintenanceQuery = `
            SELECT * FROM maintenance_requests 
            WHERE room_id = ? 
            ORDER BY status = 'open' DESC, request_id DESC 
            LIMIT 5`;
        const [maintenance] = await db.execute(maintenanceQuery, [roomId]);
        details.maintenance_requests = maintenance;

        return details;
    }
}

module.exports = Property;
