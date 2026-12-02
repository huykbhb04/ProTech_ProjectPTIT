const db = require('../config/database');

/**
 * Ownership lookups used by landlord/tenant controllers.
 * Returning the joined resource keeps authorization and business logic
 * based on the same relationship chain instead of trusting client IDs.
 */
const getBuildingForLandlord = async (buildingId, landlordId) => {
    const [rows] = await db.execute(
        `SELECT b.*
         FROM buildings b
         WHERE b.building_id = ? AND b.landlord_id = ? AND b.archived_at IS NULL
         LIMIT 1`,
        [buildingId, landlordId]
    );
    return rows[0] || null;
};

const getRoomForLandlord = async (roomId, landlordId) => {
    const [rows] = await db.execute(
        `SELECT r.*, b.landlord_id, b.name AS building_name, b.address_full
         FROM rooms r
         JOIN buildings b ON b.building_id = r.building_id
         WHERE r.room_id = ? AND b.landlord_id = ? AND b.archived_at IS NULL
         LIMIT 1`,
        [roomId, landlordId]
    );
    return rows[0] || null;
};

const getListingForLandlord = async (listingId, landlordId) => {
    const [rows] = await db.execute(
        `SELECT rl.*, r.building_id, b.landlord_id
         FROM room_listings rl
         JOIN rooms r ON r.room_id = rl.room_id
         JOIN buildings b ON b.building_id = r.building_id
         WHERE rl.listing_id = ? AND b.landlord_id = ? AND b.archived_at IS NULL
         LIMIT 1`,
        [listingId, landlordId]
    );
    return rows[0] || null;
};

const getBookingForLandlord = async (bookingId, landlordId) => {
    const [rows] = await db.execute(
        `SELECT bk.*, r.room_number, b.name AS building_name,
                b.landlord_id, u.full_name AS tenant_name, u.phone_number AS tenant_phone
         FROM bookings bk
         JOIN rooms r ON r.room_id = bk.room_id
         JOIN buildings b ON b.building_id = r.building_id
         JOIN users u ON u.user_id = bk.tenant_id
         WHERE bk.booking_id = ? AND b.landlord_id = ? AND b.archived_at IS NULL
         LIMIT 1`,
        [bookingId, landlordId]
    );
    return rows[0] || null;
};

const getContractForLandlord = async (contractId, landlordId) => {
    const [rows] = await db.execute(
        `SELECT c.*,
                CASE
                    WHEN c.tenant_signed_at IS NOT NULL AND c.status = 'draft' THEN 'signed_by_tenant'
                    ELSE c.status
                END AS status,
                r.room_number, b.building_id, b.landlord_id,
                b.name AS building_name
         FROM contracts c
         JOIN rooms r ON r.room_id = c.room_id
         JOIN buildings b ON b.building_id = r.building_id
         WHERE c.contract_id = ? AND b.landlord_id = ? AND b.archived_at IS NULL
         LIMIT 1`,
        [contractId, landlordId]
    );
    return rows[0] || null;
};

const getContractForTenant = async (contractId, tenantId) => {
    const [rows] = await db.execute(
        `SELECT c.*,
                CASE
                    WHEN c.tenant_signed_at IS NOT NULL AND c.status = 'draft' THEN 'signed_by_tenant'
                    ELSE c.status
                END AS status,
                r.room_number, b.building_id, b.landlord_id,
                b.name AS building_name
         FROM contracts c
         JOIN rooms r ON r.room_id = c.room_id
         JOIN buildings b ON b.building_id = r.building_id
         WHERE c.contract_id = ? AND c.tenant_id = ?
         LIMIT 1`,
        [contractId, tenantId]
    );
    return rows[0] || null;
};

const getBillForLandlord = async (billId, landlordId) => {
    const [rows] = await db.execute(
        `SELECT b.*, c.tenant_id, r.room_number, bld.landlord_id
         FROM bills b
         JOIN contracts c ON c.contract_id = b.contract_id
         JOIN rooms r ON r.room_id = b.room_id
         JOIN buildings bld ON bld.building_id = r.building_id
         WHERE b.bill_id = ?
           AND bld.landlord_id = ?
           AND c.room_id = b.room_id
         LIMIT 1`,
        [billId, landlordId]
    );
    return rows[0] || null;
};

const getBillForTenant = async (billId, tenantId) => {
    const [rows] = await db.execute(
        `SELECT b.*, c.tenant_id, r.room_number, bld.landlord_id
         FROM bills b
         JOIN contracts c ON c.contract_id = b.contract_id
         JOIN rooms r ON r.room_id = b.room_id
         JOIN buildings bld ON bld.building_id = r.building_id
         WHERE b.bill_id = ?
           AND c.tenant_id = ?
           AND c.room_id = b.room_id
         LIMIT 1`,
        [billId, tenantId]
    );
    return rows[0] || null;
};

const getUserId = (user) => user?.user_id ?? user?.userId ?? null;

module.exports = {
    getUserId,
    getBuildingForLandlord,
    getRoomForLandlord,
    getListingForLandlord,
    getBookingForLandlord,
    getContractForLandlord,
    getContractForTenant,
    getBillForLandlord,
    getBillForTenant,
};
