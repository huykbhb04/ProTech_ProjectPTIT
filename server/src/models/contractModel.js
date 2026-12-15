const db = require('../config/database');
const { vietnamToday } = require('../utils/vietnamTime');

// Human-readable contract number, e.g. CT-2026-0042.
const CONTRACT_CODE_SQL = "CONCAT('CT-', YEAR(COALESCE(c.start_date, CURDATE())), '-', LPAD(c.contract_id, 4, '0'))";

// Base (lowest-tier) unit price of a utility for the landlord that owns the contract's building.
const utilityPriceSql = (type) => `(
    SELECT uc.price FROM utility_configs uc
    WHERE uc.landlord_id = b.landlord_id AND uc.type = '${type}'
    ORDER BY uc.from_index ASC LIMIT 1
)`;

const { applyContractPrices, keepPrices } = require('../utils/contractPrices');

class Contract {
    static async createFromBooking(booking, contractData) {
        return this.createDraft({
            bookingId: booking.booking_id,
            tenantId: booking.tenant_id,
            roomId: booking.room_id,
            buildingId: booking.building_id,
            ...contractData,
        });
    }

    static async createDraft(data) {
        const {
            bookingId = null, tenantId, roomId, buildingId, start_date, end_date,
            deposit_amount, monthly_price, contract_content, template_key = null,
            payment_day = 5, management_fee = 0, internet_fee = 0, service_commitments = null
        } = data;
        const query = `
            INSERT INTO contracts
                (booking_id, tenant_id, room_id, building_id, start_date, end_date,
                 deposit_amount, monthly_price, contract_content, template_key,
                 payment_day, management_fee, internet_fee, service_commitments, status)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft')
        `;
        const [result] = await db.execute(query, [
            bookingId, tenantId, roomId, buildingId, start_date, end_date,
            deposit_amount, monthly_price, JSON.stringify(contract_content), template_key,
            payment_day, management_fee, internet_fee,
            service_commitments && JSON.stringify(service_commitments)
        ]);
        return result.insertId;
    }

    static async getLandlordCreationOptions(landlordId) {
        const [rows] = await db.execute(`
            SELECT b.building_id, b.name AS building_name, b.address_full AS building_address,
                   r.room_id, r.room_number, r.base_price, r.status AS room_status
            FROM buildings b
            JOIN rooms r ON r.building_id = b.building_id
            WHERE b.landlord_id = ? AND b.archived_at IS NULL
              AND r.status IN ('available', 'deposited')
            ORDER BY b.name, r.room_number`,
            [landlordId]
        );
        return rows;
    }

    static async getCompletedBookingForTenantRoom(tenantId, roomId, landlordId) {
        const [rows] = await db.execute(`
            SELECT bk.*
            FROM bookings bk
            JOIN rooms r ON r.room_id = bk.room_id
            JOIN buildings b ON b.building_id = r.building_id
            WHERE bk.tenant_id = ? AND bk.room_id = ? AND b.landlord_id = ?
              AND bk.status = 'completed'
            ORDER BY bk.booking_id DESC LIMIT 1`,
            [tenantId, roomId, landlordId]
        );
        return rows[0] || null;
    }

    static async getDraftForTenantBooking(tenantId, bookingId) {
        const [rows] = await db.execute(`
            SELECT c.contract_id, c.room_id, c.building_id, c.contract_content,
                   c.template_key, c.monthly_price, c.deposit_amount,
                   bk.booking_id, bk.room_id AS booking_room_id
            FROM contracts c
            JOIN bookings bk ON bk.room_id = c.room_id
            WHERE bk.booking_id = ? AND bk.tenant_id = ? AND bk.status = 'completed'
              AND c.tenant_id IS NULL AND c.booking_id IS NULL AND c.status = 'draft'
            ORDER BY c.contract_id DESC LIMIT 1`,
            [bookingId, tenantId]
        );
        return rows[0] || null;
    }
    static async getUnassignedDraftForRoom(roomId, landlordId) {
        const [rows] = await db.execute(`
            SELECT c.contract_id
            FROM contracts c
            JOIN rooms r ON r.room_id = c.room_id
            JOIN buildings b ON b.building_id = r.building_id
            WHERE c.room_id = ? AND c.tenant_id IS NULL AND c.booking_id IS NULL
              AND c.status = 'draft' AND b.landlord_id = ?
            ORDER BY c.contract_id DESC LIMIT 1`,
            [roomId, landlordId]
        );
        return rows[0] || null;
    }

    static async claimDraftForTenant(contractId, tenantId, bookingId, landlordId, startDate, endDate, occupants = 1) {
        // Idempotent for the tenant who already claimed this draft (e.g. a
        // contract auto-created from their own completed booking, or a retry
        // after this tenant adjusted the start date/duration on step 3) —
        // only a different, as-yet-unclaimed tenant is blocked from re-claiming.
        const [result] = await db.execute(`
            UPDATE contracts c
            JOIN rooms r ON r.room_id = c.room_id
            JOIN buildings b ON b.building_id = r.building_id
            SET c.tenant_id = ?, c.booking_id = ?, c.start_date = ?, c.end_date = ?, c.occupants = ?
            WHERE c.contract_id = ? AND (c.tenant_id IS NULL OR c.tenant_id = ?)
              AND c.status = 'draft' AND b.landlord_id = ?`,
            [tenantId, bookingId, startDate, endDate, occupants, contractId, tenantId, landlordId]
        );
        return result.affectedRows > 0;
    }



    static async updateDraft(contractId, data) {
        const fields = [];
        const values = [];
        const allowed = {
            start_date: 'start_date', end_date: 'end_date', deposit_amount: 'deposit_amount',
            monthly_price: 'monthly_price', contract_content: 'contract_content', template_key: 'template_key',
            payment_day: 'payment_day', management_fee: 'management_fee', internet_fee: 'internet_fee'
        };
        for (const [key, column] of Object.entries(allowed)) {
            if (data[key] === undefined) continue;
            fields.push(`${column} = ?`);
            values.push(key === 'contract_content' ? JSON.stringify(data[key]) : data[key]);
        }
        if (!fields.length) return false;
        values.push(contractId);
        const [result] = await db.execute(
            `UPDATE contracts SET ${fields.join(', ')} WHERE contract_id = ? AND status = 'draft'`,
            values
        );
        return result.affectedRows > 0;
    }

    static async saveSignature(contractId, role, signatureData) {
        const column = role === 'tenant' ? 'tenant_signature_data' : 'landlord_signature_data';
        const [result] = await db.execute(
            `UPDATE contracts SET ${column} = ? WHERE contract_id = ? AND status = ?`,
            [signatureData, contractId, role === 'tenant' ? 'draft' : 'signed_by_tenant']
        );
        return result.affectedRows > 0;
    }

    static async getById(contractId) {
        const query = `
            SELECT c.contract_id, c.booking_id, c.tenant_id, c.room_id, c.building_id, c.start_date, c.end_date,
                   c.occupants, r.max_occupants, r.max_vehicles, r.allow_electric_vehicle,
                   c.deposit_amount, c.monthly_price, c.contract_content, c.template_key,
                   c.tenant_signature_data, c.landlord_signature_data,
                   c.tenant_cccd_front_url, c.tenant_cccd_back_url,
                   c.landlord_cccd_front_url, c.landlord_cccd_back_url,
                   c.tenant_full_name, c.tenant_id_number, c.tenant_dob, c.tenant_address,
                   c.tenant_signed_at, c.landlord_signed_at,
                   c.terms_accepted, c.handover_electricity_index, c.handover_water_index,
                   c.handover_date, c.service_commitments, c.additional_services,
                   c.payment_day, c.management_fee, c.internet_fee,
                   ${CONTRACT_CODE_SQL} AS contract_code,
                   ${utilityPriceSql('electricity')} AS electricity_price,
                   ${utilityPriceSql('water')} AS water_price,
                   CASE
                       WHEN c.tenant_signed_at IS NOT NULL AND c.status = 'draft' THEN 'signed_by_tenant'
                       ELSE c.status
                   END AS status,
                   b.landlord_id, r.room_number, b.name as building_name, b.address_full as building_address,
                   ut.full_name as tenant_name, ut.phone_number as tenant_phone, ut.email as tenant_email,
                   ul.full_name as landlord_name, ul.phone_number as landlord_phone, ul.email as landlord_email
            FROM contracts c
            JOIN rooms r ON c.room_id = r.room_id
            JOIN buildings b ON r.building_id = b.building_id
            LEFT JOIN users ut ON c.tenant_id = ut.user_id
            JOIN users ul ON b.landlord_id = ul.user_id
            WHERE c.contract_id = ?
        `;
        const [rows] = await db.execute(query, [contractId]);
        return applyContractPrices(rows[0]);
    }

    // The contract the tenant is living under right now: the active one, or
    // failing that the one they signed and that is waiting on the landlord.
    static async getCurrentContractId(tenantId) {
        const [rows] = await db.execute(`
            SELECT c.contract_id
            FROM contracts c
            WHERE c.tenant_id = ?
              AND (c.status = 'active'
                   OR (c.status IN ('draft', 'signed_by_tenant') AND c.tenant_signed_at IS NOT NULL))
            ORDER BY (c.status = 'active') DESC,
                     (c.status = 'active' AND c.start_date <= ? AND c.end_date >= ?) DESC,
                     c.contract_id DESC
            LIMIT 1
        `, [tenantId, vietnamToday(), vietnamToday()]);
        return rows[0]?.contract_id || null;
    }

    // Every contract the tenant has signed (or is waiting on the landlord for),
    // newest first. Drafts and rejected contracts are not part of "my contracts".
    static async getTenantContracts(tenantId) {
        const [rows] = await db.execute(`
            SELECT c.contract_id, c.booking_id, c.tenant_id, c.room_id, c.building_id,
                   c.start_date, c.end_date, c.occupants, r.max_occupants, r.max_vehicles, r.allow_electric_vehicle,
                   c.deposit_amount, c.monthly_price,
                   c.payment_day, c.management_fee, c.internet_fee, c.service_commitments,
                   c.tenant_full_name, c.tenant_signed_at, c.landlord_signed_at,
                   ${CONTRACT_CODE_SQL} AS contract_code,
                   ${utilityPriceSql('electricity')} AS electricity_price,
                   ${utilityPriceSql('water')} AS water_price,
                   CASE
                       WHEN c.tenant_signed_at IS NOT NULL AND c.status = 'draft' THEN 'signed_by_tenant'
                       ELSE c.status
                   END AS status,
                   b.landlord_id, r.room_number, b.name AS building_name, b.address_full AS building_address,
                   ut.full_name AS tenant_name,
                   ul.full_name AS landlord_name, ul.phone_number AS landlord_phone
            FROM contracts c
            JOIN rooms r ON c.room_id = r.room_id
            JOIN buildings b ON r.building_id = b.building_id
            LEFT JOIN users ut ON c.tenant_id = ut.user_id
            JOIN users ul ON b.landlord_id = ul.user_id
            WHERE c.tenant_id = ?
              AND (c.tenant_signed_at IS NOT NULL OR c.status IN ('signed_by_tenant', 'active', 'expired', 'terminated'))
              AND c.status <> 'cancelled'
            ORDER BY c.contract_id DESC
        `, [tenantId]);
        return rows.map(applyContractPrices);
    }

    static async getByBookingId(bookingId) {
        const query = `SELECT * FROM contracts WHERE booking_id = ?`;
        const [rows] = await db.execute(query, [bookingId]);
        return rows[0];
    }

    static async saveTenantCCCD(contractId, frontUrl, backUrl) {
        const query = `
            UPDATE contracts 
            SET tenant_cccd_front_url = ?, tenant_cccd_back_url = ?
            WHERE contract_id = ?
        `;
        const [result] = await db.execute(query, [frontUrl, backUrl, contractId]);
        return result.affectedRows > 0;
    }

    static async updateTenantPersonalInfo(contractId, personalData) {
        const { full_name, id_number, dob, address } = personalData;
        const query = `
            UPDATE contracts 
            SET tenant_full_name = ?, tenant_id_number = ?, tenant_dob = ?, tenant_address = ?
            WHERE contract_id = ?
        `;
        const [result] = await db.execute(query, [full_name, id_number, dob, address, contractId]);
        return result.affectedRows > 0;
    }

    static async validateContractReadyToSign(contractId) {
        const query = `
            SELECT tenant_cccd_front_url, tenant_cccd_back_url, 
                   tenant_full_name, tenant_id_number, tenant_dob, tenant_address
            FROM contracts WHERE contract_id = ?
        `;
        const [rows] = await db.execute(query, [contractId]);
        if (!rows.length) return { ready: false, missing: ['Contract not found'] };

        const contract = rows[0];
        const missing = [];

        // Chỉ yêu cầu thông tin cá nhân tối thiểu (ảnh CCCD là tùy chọn)
        if (!contract.tenant_full_name) missing.push('Họ và tên');
        if (!contract.tenant_id_number) missing.push('Số CCCD');

        return { ready: missing.length === 0, missing };
    }

    static async getContractsByLandlord(landlordId) {
        const query = `
            SELECT c.contract_id, c.booking_id, c.tenant_id, c.room_id, c.building_id, c.start_date, c.end_date,
                   c.deposit_amount, c.monthly_price, c.tenant_signed_at, c.landlord_signed_at,
                   c.template_key, c.tenant_signature_data, c.landlord_signature_data,
                   c.tenant_cccd_front_url, c.tenant_cccd_back_url,
                   c.landlord_cccd_front_url, c.landlord_cccd_back_url,
                   c.tenant_full_name, c.tenant_id_number, c.tenant_dob, c.tenant_address,
                   c.handover_electricity_index, c.handover_water_index, c.handover_date,
                   CASE
                       WHEN c.tenant_signed_at IS NOT NULL AND c.status = 'draft' THEN 'signed_by_tenant'
                       ELSE c.status
                   END AS status,
                   r.room_number, b.name as building_name,
                   ut.full_name as tenant_name, ut.email as tenant_email
            FROM contracts c
            JOIN rooms r ON c.room_id = r.room_id
            JOIN buildings b ON r.building_id = b.building_id
            LEFT JOIN users ut ON c.tenant_id = ut.user_id
            WHERE b.landlord_id = ?
            ORDER BY c.contract_id DESC
        `;
        const [rows] = await db.execute(query, [landlordId]);
        return rows;
    }

    static async updateContractTerms(contractId, terms) {
        // Get current contract to check status
        const [contracts] = await db.execute('SELECT status FROM contracts WHERE contract_id = ?', [contractId]);
        if (!contracts.length) throw new Error('Contract not found');
        if (contracts[0].status !== 'draft') {
            throw new Error('Cannot edit terms after tenant has signed');
        }

        const query = `
            UPDATE contracts 
            SET contract_content = JSON_SET(contract_content, '$.terms', CAST(? AS JSON))
            WHERE contract_id = ?
        `;
        const [result] = await db.execute(query, [JSON.stringify(terms), contractId]);
        return result.affectedRows > 0;
    }

    static async saveLandlordCCCD(contractId, frontUrl, backUrl) {
        const query = `
            UPDATE contracts 
            SET landlord_cccd_front_url = ?, landlord_cccd_back_url = ?
            WHERE contract_id = ?
        `;
        const [result] = await db.execute(query, [frontUrl, backUrl, contractId]);
        return result.affectedRows > 0;
    }

    static async saveHandoverInfo(contractId, handoverData) {
        const {
            electricity_index,
            water_index,
            service_commitments,
            additional_services
        } = handoverData;

        const [[current]] = await db.execute('SELECT service_commitments FROM contracts WHERE contract_id = ?', [contractId]);

        const query = `
            UPDATE contracts 
            SET handover_electricity_index = ?,
                handover_water_index = ?,
                handover_date = NOW(),
                service_commitments = ?,
                additional_services = ?
            WHERE contract_id = ?
        `;

        const [result] = await db.execute(query, [
            electricity_index,
            water_index,
            JSON.stringify(keepPrices(current?.service_commitments, service_commitments)),
            JSON.stringify(additional_services),
            contractId
        ]);

        return result.affectedRows > 0;
    }

    static async getRoomAssets(roomId) {
        const query = `
            SELECT asset_id, item_name, condition_status, image_evidence_url, last_check_date
            FROM room_assets
            WHERE room_id = ?
            ORDER BY item_name
        `;
        const [rows] = await db.execute(query, [roomId]);
        return rows;
    }

    static async getUtilityConfigs(landlordId) {
        const query = `
            SELECT config_id, type, name, price, from_index, to_index
            FROM utility_configs
            WHERE landlord_id = ?
            ORDER BY type, from_index
        `;
        const [rows] = await db.execute(query, [landlordId]);
        return rows;
    }

    static async tenantSign(contractId) {
        const connection = await db.getConnection();
        try {
            await connection.beginTransaction();
            
            // Only the contract's own status reflects signing progress — the
            // underlying booking (viewing appointment) stays 'completed'.
            // It previously got bounced to 'confirmed' here, which let a
            // tenant who had already signed the contract still cancel the
            // booking via MyBookings (cancelBooking allows 'confirmed'), and
            // hid the "view/sign contract" link (which requires 'completed')
            // until the landlord counter-signed.
            await connection.execute(
                "UPDATE contracts SET status = 'signed_by_tenant', tenant_signed_at = NOW(), terms_accepted = TRUE WHERE contract_id = ? AND status = 'draft'",
                [contractId]
            );

            await connection.commit();
            return true;
        } catch (error) {
            await connection.rollback();
            throw error;
        } finally {
            connection.release();
        }
    }

    static async landlordSign(contractId) {
        // When landlord signs, contract becomes active and room status updates
        const connection = await db.getConnection();
        try {
            await connection.beginTransaction();

            const [contract] = await connection.execute(
                `SELECT c.room_id, c.tenant_id, c.handover_electricity_index, c.handover_water_index, r.room_number
                 FROM contracts c
                 JOIN rooms r ON c.room_id = r.room_id
                 WHERE c.contract_id = ?`,
                [contractId]
            );
            if (!contract.length) throw new Error('Contract not found');

            const roomId = contract[0].room_id;
            const electricityIndex = contract[0].handover_electricity_index;
            const waterIndex = contract[0].handover_water_index;

            if (electricityIndex === null || electricityIndex === undefined || waterIndex === null || waterIndex === undefined) {
                throw new Error('Vui lòng hoàn tất thông tin bàn giao trước khi ký hợp đồng');
            }

            const [updated] = await connection.execute(
                "UPDATE contracts SET status = 'active', landlord_signed_at = NOW() WHERE contract_id = ? AND status = 'signed_by_tenant'",
                [contractId]
            );
            if (!updated.affectedRows) throw new Error('Hợp đồng không còn ở trạng thái chờ ký');

            // Contract fully active: the guest who signed it becomes a real tenant.
            const [becameTenant] = await connection.execute(
                "UPDATE users SET role = 'tenant' WHERE user_id = ? AND role = 'guest'",
                [contract[0].tenant_id]
            );
            // The search for a room to share ends once they have one. They can turn the
            // search back on later to look for a roommate for this room.
            if (becameTenant.affectedRows) {
                await connection.execute(
                    "UPDATE roommate_profiles SET status = 'hidden' WHERE user_id = ? AND status = 'active'",
                    [contract[0].tenant_id]
                );
            }

            const [bookingInfo] = await connection.execute(
                `SELECT b.booking_id, b.type, b.deposit_amount, b.status, bl.landlord_id 
                 FROM contracts c 
                 JOIN bookings b ON c.booking_id = b.booking_id 
                 JOIN rooms r ON b.room_id = r.room_id
                 JOIN buildings bl ON r.building_id = bl.building_id
                 WHERE c.contract_id = ?`,
                [contractId]
            );

            // The booking was already 'completed' before signing started and
            // is left untouched here — only contracts.status drives the
            // sign-off state machine (see the note in tenantSign()).
            if (bookingInfo.length) {
                const b = bookingInfo[0];

                if (b.type === 'reservation' && b.status === 'deposited') {
                    // `transactions` is the bill-payment-gateway ledger (bill_id NOT NULL,
                    // no user_id/description) and can't represent a wallet credit from a
                    // booking deposit, so only the balance itself is updated here.
                    await connection.execute(
                        "UPDATE users SET wallet_balance = wallet_balance + ? WHERE user_id = ?",
                        [b.deposit_amount, b.landlord_id]
                    );
                }
            }

            await connection.execute(
                "UPDATE rooms SET status = 'occupied' WHERE room_id = ?",
                [roomId]
            );

            const [assets] = await connection.execute(
                'SELECT item_name, condition_status, image_evidence_url FROM room_assets WHERE room_id = ?',
                [roomId]
            );

            await connection.execute(
                `INSERT INTO check_in_out_logs (contract_id, type, asset_snapshot, is_confirmed) 
                 VALUES (?, 'check_in', ?, TRUE)`,
                [contractId, JSON.stringify(assets)]
            );

            const today = new Date().toISOString().split('T')[0];
            await connection.execute(
                `INSERT INTO service_readings (room_id, record_date, service_type, old_index, new_index, source) 
                 VALUES (?, ?, 'electricity', 0, ?, 'manual')`,
                [roomId, today, electricityIndex]
            );
            await connection.execute(
                `INSERT INTO service_readings (room_id, record_date, service_type, old_index, new_index, source) 
                 VALUES (?, ?, 'water', 0, ?, 'manual')`,
                [roomId, today, waterIndex]
            );

            await connection.commit();
            return true;
        } catch (error) {
            await connection.rollback();
            throw error;
        } finally {
            connection.release();
        }
    }

    static async landlordReject(contractId) {
        const connection = await db.getConnection();
        try {
            await connection.beginTransaction();

            const [contracts] = await connection.execute(
                'SELECT contract_id, booking_id, tenant_id, status FROM contracts WHERE contract_id = ?',
                [contractId]
            );
            if (!contracts.length) throw new Error('Contract not found');
            if (contracts[0].status !== 'signed_by_tenant') throw new Error('Only pending contracts can be rejected');

            await connection.execute(
                "UPDATE contracts SET status = 'cancelled' WHERE contract_id = ?",
                [contractId]
            );

            if (contracts[0].booking_id) {
                await connection.execute(
                    "UPDATE bookings SET status = 'cancelled' WHERE booking_id = ?",
                    [contracts[0].booking_id]
                );
            }

            await connection.commit();
            return true;
        } catch (error) {
            await connection.rollback();
            throw error;
        } finally {
            connection.release();
        }
    }

    static async landlordCancel(contractId) {
        const connection = await db.getConnection();
        try {
            await connection.beginTransaction();

            const [contracts] = await connection.execute(
                'SELECT contract_id, booking_id, room_id, status FROM contracts WHERE contract_id = ?',
                [contractId]
            );
            if (!contracts.length) throw new Error('Contract not found');
            if (contracts[0].status !== 'active') throw new Error('Only active contracts can be cancelled');

            await connection.execute(
                "UPDATE contracts SET status = 'terminated' WHERE contract_id = ?",
                [contractId]
            );

            // landlordSign() moves the room to 'occupied'; releasing it back to
            // 'available' here is what lets the room be re-listed or put into a
            // new contract after this one ends.
            await connection.execute(
                "UPDATE rooms SET status = 'available' WHERE room_id = ?",
                [contracts[0].room_id]
            );

            if (contracts[0].booking_id) {
                await connection.execute(
                    "UPDATE bookings SET status = 'completed' WHERE booking_id = ?",
                    [contracts[0].booking_id]
                );
            }

            await connection.commit();
            return true;
        } catch (error) {
            await connection.rollback();
            throw error;
        } finally {
            connection.release();
        }
    }
}

module.exports = Contract;
