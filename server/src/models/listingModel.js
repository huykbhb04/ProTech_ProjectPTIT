const db = require('../config/database');
// The posting form has no category field, so a listing without one takes its building's type.
const CATEGORY_JOIN = `
            LEFT JOIN categories c ON c.category_id = COALESCE(rl.category_id, (
                SELECT category_id FROM categories WHERE slug = CASE b.type
                    WHEN 'room' THEN 'phong-tro'
                    WHEN 'mini_apartment' THEN 'chung-cu-mini'
                    WHEN 'house' THEN 'nha-nguyen-can'
                    WHEN 'apartment' THEN 'can-ho'
                END
                LIMIT 1))`;

const MlDataset = require('./mlDatasetModel');

class Listing {
    static async create(listingData) {
        const {
            room_id, title, description, category_id, rent_price, deposit_amount,
            electricity_price, water_price, service_price, amenities, package_id,
            expires_at, max_occupants, allow_pets, property_type, furniture_level, deposit_months
        } = listingData;
        const [result] = await db.execute(
            `INSERT INTO room_listings (
                room_id, title, description, category_id, rent_price, deposit_amount,
                electricity_price, water_price, service_price, amenities, package_id,
                expires_at, max_occupants, allow_pets, status, property_type, furniture_level, deposit_months
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                room_id, title, description, category_id || null, rent_price, deposit_amount,
                electricity_price || 0, water_price || 0, service_price || 0,
                JSON.stringify(amenities || {}), package_id || null, expires_at || null,
                max_occupants || 1, allow_pets ? 1 : 0, expires_at ? 'active' : 'paused',
                property_type || 'Phòng trọ', furniture_level || 'Nội thất cơ bản', deposit_months || 1.0
            ]
        );
        await MlDataset.snapshotListing(result.insertId);
        return result.insertId;
    }

    static async getAllActive() {
        // Use UNIX timestamp (seconds) for absolute timezone safety
        const nowTs = Math.floor(Date.now() / 1000);

        // Query only active and non-expired listings, prioritizing premium ones
        const [rows] = await db.execute(`
            SELECT rl.*, r.room_number, r.area, r.images, r.amenities as room_amenities,
                   r.bedrooms, r.bathrooms, r.max_occupants, r.max_vehicles, r.allow_electric_vehicle,
                   r.has_ac, r.has_wifi, r.has_balcony, r.has_elevator, r.has_parking, r.has_private_bathroom, r.has_water_heater, r.has_window,
                   b.name as building_name, b.address_full as address, b.type as type,
                   b.coordinates, b.has_elevator as building_has_elevator,
                   ps.badge_type as premium_badge,
                   c.category_id as effective_category_id,
                   c.name as category_name, c.slug as category_slug, c.icon as category_icon, c.color as category_color,
                   u.reputation_score
            FROM room_listings rl
            JOIN rooms r ON rl.room_id = r.room_id
            JOIN buildings b ON r.building_id = b.building_id
            JOIN users u ON b.landlord_id = u.user_id
            LEFT JOIN premium_services ps ON rl.premium_service_id = ps.service_id
            ${CATEGORY_JOIN}
            WHERE rl.status = 'active'
              AND r.status = 'available'
              AND (rl.expires_at IS NULL OR rl.expires_at > NOW())
            ORDER BY 
              CASE WHEN rl.premium_until IS NOT NULL AND rl.premium_until > NOW() THEN 1 ELSE 0 END DESC,
              rl.premium_service_id DESC, 
              u.reputation_score DESC,
              rl.created_at DESC
        `);

        // Debug: Log count
        console.log(`[getAllActive] Returned ${rows.length} active listings (Current UNIX TS: ${nowTs})`);

        return rows.map(({ effective_category_id, ...r }) => ({
            ...r,
            category_id: effective_category_id ?? r.category_id,
            amenities: r.amenities || r.room_amenities,
            coordinates: typeof r.coordinates === 'string' ? JSON.parse(r.coordinates) : r.coordinates,
            images: typeof r.images === 'string' ? JSON.parse(r.images) : r.images
        }));
    }

    static async getByLandlord(landlordId) {
        const [rows] = await db.execute(`
            SELECT rl.*, r.room_number, r.building_id, r.images, b.name as building_name,
                   c.name as category_name, c.slug as category_slug, c.icon as category_icon, c.color as category_color,
                   COALESCE(rl.views, 0) as views,
                   (SELECT COUNT(*) FROM bookings WHERE room_id = r.room_id AND status != 'cancelled') as booking_count,
                   (SELECT COUNT(*) FROM bookings WHERE room_id = r.room_id AND status = 'confirmed') as confirmed_count
            FROM room_listings rl
            JOIN rooms r ON rl.room_id = r.room_id
            JOIN buildings b ON r.building_id = b.building_id
            LEFT JOIN categories c ON rl.category_id = c.category_id
            WHERE b.landlord_id = ?
            ORDER BY rl.created_at DESC
        `, [landlordId]);
        return rows;
    }

    static async getByLandlordPaginated(landlordId, { page = 1, limit = 10, status = '', search = '' } = {}) {
        const offset = (page - 1) * limit;
        // MySQL 8 rejects a number bound to LIMIT/OFFSET, so checked integers go into the SQL.
        const safeLimit = Math.max(parseInt(limit, 10) || 10, 1);
        const safeOffset = Math.max(parseInt(offset, 10) || 0, 0);
        const conditions = ['b.landlord_id = ?'];
        const params = [landlordId];

        if (status) {
            conditions.push('rl.status = ?');
            params.push(status);
        }
        if (search.trim()) {
            conditions.push('(rl.title LIKE ? OR b.name LIKE ? OR r.room_number LIKE ?)');
            params.push(`%${search.trim()}%`, `%${search.trim()}%`, `%${search.trim()}%`);
        }

        const whereStr = `WHERE ${conditions.join(' AND ')}`;

        const [countRows] = await db.execute(
            `SELECT COUNT(*) as total FROM room_listings rl
             JOIN rooms r ON rl.room_id = r.room_id
             JOIN buildings b ON r.building_id = b.building_id
             ${whereStr}`,
            params
        );
        const total = countRows[0]?.total || 0;

        const [rows] = await db.execute(`
            SELECT rl.*, r.room_number, r.area, r.images, b.name as building_name, b.address_full as building_address,
                   c.name as category_name, c.slug as category_slug, c.icon as category_icon, c.color as category_color,
                   COALESCE(rl.views, 0) as views,
                   (SELECT COUNT(*) FROM bookings WHERE room_id = r.room_id AND status != 'cancelled') as booking_count,
                   (SELECT COUNT(*) FROM bookings WHERE room_id = r.room_id AND status = 'confirmed') as confirmed_count
            FROM room_listings rl
            JOIN rooms r ON rl.room_id = r.room_id
            JOIN buildings b ON r.building_id = b.building_id
            LEFT JOIN categories c ON rl.category_id = c.category_id
            ${whereStr}
            ORDER BY rl.created_at DESC
            LIMIT ${safeLimit} OFFSET ${safeOffset}
        `, params);

        return {
            listings: rows,
            total,
            page,
            limit,
            totalPages: Math.ceil(total / limit)
        };
    }

    static async update(id, updateData) {
        const {
            title, description, category_id, rent_price, deposit_amount,
            electricity_price, water_price, service_price, status, status_reason,
            amenities, package_id, expires_at, premium_service_id, premium_until,
            max_occupants, allow_pets, property_type, furniture_level, deposit_months,
            price_type, price_source, label_status, label_observed_at
        } = updateData;
        const allowedPriceTypes = new Set(['asking', 'negotiated', 'actual', 'unknown']);
        const allowedLabelStatuses = new Set(['unverified', 'verified', 'rejected']);
        if (price_type !== undefined && !allowedPriceTypes.has(price_type)) {
            throw new Error('Invalid price_type');
        }
        if (label_status !== undefined && !allowedLabelStatuses.has(label_status)) {
            throw new Error('Invalid label_status');
        }

        const connection = await db.getConnection();
        try {
            await connection.beginTransaction();
            const [currentRows] = await connection.execute(
                'SELECT rent_price, record_version, price_type, price_source, label_status FROM room_listings WHERE listing_id = ? FOR UPDATE',
                [id]
            );
            if (!currentRows[0]) throw new Error('Listing not found');
            const current = currentRows[0];
            const fields = [];
            const values = [];
            const priceChanged = rent_price !== undefined && Number(rent_price) !== Number(current.rent_price);

            if (title !== undefined) { fields.push('title = ?'); values.push(title); }
            if (description !== undefined) { fields.push('description = ?'); values.push(description); }
            if (category_id !== undefined) { fields.push('category_id = ?'); values.push(category_id || null); }
            if (rent_price !== undefined) { fields.push('rent_price = ?'); values.push(rent_price); }
            if (deposit_amount !== undefined) { fields.push('deposit_amount = ?'); values.push(deposit_amount); }
            if (electricity_price !== undefined) { fields.push('electricity_price = ?'); values.push(electricity_price || 0); }
            if (water_price !== undefined) { fields.push('water_price = ?'); values.push(water_price || 0); }
            if (service_price !== undefined) { fields.push('service_price = ?'); values.push(service_price || 0); }
            if (status !== undefined) { fields.push('status = ?'); values.push(status); }
            if (status_reason !== undefined) { fields.push('status_reason = ?'); values.push(status_reason); }
            if (amenities !== undefined) { fields.push('amenities = ?'); values.push(JSON.stringify(amenities || {})); }
            if (package_id !== undefined) { fields.push('package_id = ?'); values.push(package_id || null); }
            if (expires_at !== undefined) { fields.push('expires_at = ?'); values.push(expires_at || null); }
            if (premium_service_id !== undefined) { fields.push('premium_service_id = ?'); values.push(premium_service_id || null); }
            if (premium_until !== undefined) { fields.push('premium_until = ?'); values.push(premium_until || null); }
            if (max_occupants !== undefined) { fields.push('max_occupants = ?'); values.push(max_occupants || 1); }
            if (allow_pets !== undefined) { fields.push('allow_pets = ?'); values.push(allow_pets ? 1 : 0); }
            if (property_type !== undefined) { fields.push('property_type = ?'); values.push(property_type || 'Phòng trọ'); }
            if (furniture_level !== undefined) { fields.push('furniture_level = ?'); values.push(furniture_level || 'Nội thất cơ bản'); }
            if (deposit_months !== undefined) { fields.push('deposit_months = ?'); values.push(deposit_months !== null && deposit_months !== '' ? parseFloat(deposit_months) : 1.0); }
            if (price_type !== undefined) { fields.push('price_type = ?'); values.push(price_type); }
            if (price_source !== undefined) { fields.push('price_source = ?'); values.push(price_source); }
            if (label_status !== undefined) { fields.push('label_status = ?'); values.push(label_status); }
            if (label_observed_at !== undefined) { fields.push('label_observed_at = ?'); values.push(label_observed_at || null); }
            if (priceChanged) {
                fields.push('price_updated_at = CURRENT_TIMESTAMP');
                fields.push('record_version = record_version + 1');
            }

            if (fields.length > 0) {
                values.push(id);
                await connection.execute(`UPDATE room_listings SET ${fields.join(', ')} WHERE listing_id = ?`, values);
            }
            if (priceChanged) {
                const nextVersion = Number(current.record_version || 1) + 1;
                await connection.execute(
                    `INSERT INTO listing_price_history
                     (listing_id, record_version, old_price_vnd, new_price_vnd, price_type, price_source, label_status, changed_by_user_id, reason)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                    [id, nextVersion, current.rent_price, rent_price,
                        price_type || current.price_type || 'asking',
                        price_source || current.price_source || 'landlord_input',
                        label_status || current.label_status || 'unverified',
                        updateData.changed_by_user_id || null,
                        updateData.price_change_reason || null]
                );
            }
            await connection.commit();
            await MlDataset.snapshotListing(id);
        } catch (error) {
            await connection.rollback();
            throw error;
        } finally {
            connection.release();
        }
    }

    static async delete(id) {
        await db.execute('DELETE FROM room_listings WHERE listing_id = ?', [id]);
    }

    static async getByRoomId(roomId) {
        const [rows] = await db.execute(`
            SELECT rl.*, r.room_number, r.area, r.floor, r.images, r.amenities as room_amenities,
                   r.bedrooms, r.bathrooms, r.max_occupants, r.max_vehicles, r.allow_electric_vehicle, c.name as category_name,
                   r.has_ac, r.has_water_heater, r.has_parking,
                   r.has_wifi, r.has_balcony, r.has_private_bathroom,
                   COALESCE(r.has_elevator, b.has_elevator, 0) as has_elevator,
                   b.has_elevator as building_has_elevator,
                   b.name as building_name, b.address_full as address, b.type as type, b.type as building_type,
                   b.landlord_id, b.coordinates, b.district, b.ward, b.has_elevator, b.total_floors,
                   u.full_name as landlord_name, u.phone_number as landlord_phone, u.avatar_url as landlord_avatar
            FROM room_listings rl
            JOIN rooms r ON rl.room_id = r.room_id
            JOIN buildings b ON r.building_id = b.building_id
            JOIN users u ON b.landlord_id = u.user_id
            ${CATEGORY_JOIN}
            WHERE rl.room_id = ?
        `, [roomId]);

        if (rows[0]) {
            const r = rows[0];
            return {
                ...r,
                amenities: r.amenities || r.room_amenities,
                coordinates: typeof r.coordinates === 'string' ? JSON.parse(r.coordinates) : r.coordinates,
                images: typeof r.images === 'string' ? JSON.parse(r.images) : r.images
            };
        }
        return null;
    }

    // What a visitor may know about the person renting out the room.
    static async getLandlordProfile(landlordId) {
        const [rows] = await db.execute(`
            SELECT u.is_verified, u.created_at, u.reputation_score,
                   (SELECT COUNT(*)
                    FROM room_listings rl
                    JOIN rooms r ON rl.room_id = r.room_id
                    JOIN buildings b ON r.building_id = b.building_id
                    WHERE b.landlord_id = u.user_id
                      AND rl.status = 'active'
                      AND r.status = 'available'
                      AND (rl.expires_at IS NULL OR rl.expires_at > NOW())) AS listing_count
            FROM users u
            WHERE u.user_id = ?
        `, [landlordId]);

        if (!rows[0]) return null;
        return {
            is_verified: Boolean(rows[0].is_verified),
            joined_at: rows[0].created_at,
            reputation_score: Number(rows[0].reputation_score ?? 100),
            listing_count: Number(rows[0].listing_count)
        };
    }

    static async incrementView(listingId) {
        await db.execute(
            'UPDATE room_listings SET views = COALESCE(views, 0) + 1 WHERE listing_id = ?',
            [listingId]
        );
    }
}

module.exports = Listing;
