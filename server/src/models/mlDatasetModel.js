const db = require('../config/database');

const SNAPSHOT_COLUMNS = {
    property_type: 'rl.property_type',
    furniture_level: 'rl.furniture_level',
    area_m2: 'r.area',
    bedrooms: 'r.bedrooms',
    bathrooms: 'r.bathrooms',
    floor: 'r.floor',
    total_floors: 'b.total_floors',
    district: 'b.district',
    ward: 'b.ward',
    has_ac: 'r.has_ac',
    has_water_heater: 'r.has_water_heater',
    has_parking: 'r.has_parking',
    has_wifi: 'r.has_wifi',
    has_balcony: 'r.has_balcony',
    has_private_bathroom: 'r.has_private_bathroom',
    has_elevator: 'COALESCE(r.has_elevator, b.has_elevator)',
    title: 'rl.title',
    description: 'rl.description'
};

class MlDataset {
    static async snapshotListing(listingId) {
        const [rows] = await db.execute(`
            SELECT rl.listing_id, rl.record_version, rl.rent_price, rl.price_type,
                   rl.price_source, rl.label_status, rl.updated_at, rl.created_at,
                   rl.title, rl.description, rl.property_type, rl.furniture_level,
                   r.area, r.bedrooms, r.bathrooms, r.floor, r.has_ac,
                   r.has_water_heater, r.has_parking, r.has_wifi, r.has_balcony,
                   r.has_private_bathroom, r.has_elevator, b.total_floors,
                   b.district, b.ward, b.address_full
            FROM room_listings rl
            JOIN rooms r ON rl.room_id = r.room_id
            JOIN buildings b ON r.building_id = b.building_id
            WHERE rl.listing_id = ?
        `, [listingId]);
        const listing = rows[0];
        if (!listing) throw new Error('Listing not found for ML snapshot');

        const featureSnapshot = {
            property_type: listing.property_type,
            furniture_level: listing.furniture_level,
            area_m2: listing.area,
            bedrooms: listing.bedrooms,
            bathrooms: listing.bathrooms,
            floor: listing.floor,
            total_floors: listing.total_floors,
            district: listing.district,
            ward: listing.ward,
            has_ac: listing.has_ac,
            has_water_heater: listing.has_water_heater,
            has_parking: listing.has_parking,
            has_wifi: listing.has_wifi,
            has_balcony: listing.has_balcony,
            has_private_bathroom: listing.has_private_bathroom,
            has_elevator: listing.has_elevator,
            title: listing.title,
            description: listing.description,
            address: listing.address_full
        };
        await db.execute(
            `INSERT INTO ml_dataset_records
             (listing_id, record_version, label_observed_at, label_status, quality_status,
              source, source_url, feature_snapshot, target_price_vnd)
             VALUES (?, ?, NULL, ?, 'quarantine', 'landlord_listing', NULL, ?, NULL)
             ON DUPLICATE KEY UPDATE
               feature_snapshot = VALUES(feature_snapshot),
               label_status = VALUES(label_status),
               quality_status = 'quarantine',
               target_price_vnd = NULL`,
            [listing.listing_id, listing.record_version, listing.label_status || 'unverified', JSON.stringify(featureSnapshot)]
        );
        return { listing_id: listing.listing_id, record_version: listing.record_version, quality_status: 'quarantine' };
    }

    static async getTrainingCandidates({ limit = 10000 } = {}) {
        // MySQL 8 rejects a number bound to LIMIT/OFFSET, so checked integers go into the SQL.
        const safeLimit = Math.min(Math.max(parseInt(limit, 10) || 1, 1), 10000);
        const [rows] = await db.execute(
            `SELECT dataset_record_id, listing_id, record_version, dataset_added_at,
                    label_observed_at, feature_snapshot, target_price_vnd
             FROM ml_dataset_records
             WHERE quality_status = 'trusted'
               AND label_status = 'verified'
               AND target_price_vnd IS NOT NULL
             ORDER BY label_observed_at ASC, dataset_record_id ASC
             LIMIT ${safeLimit}`
        );
        return rows;
    }
}

module.exports = MlDataset;
