const db = require('../config/database');

class Maintenance {
    static async getByLandlord(landlordId) {
        const [rows] = await db.execute(
            `SELECT
                mr.request_id,
                mr.room_id,
                mr.tenant_id,
                mr.issue_description,
                mr.images,
                mr.ai_severity,
                mr.ai_sentiment_score,
                mr.status,
                r.room_number,
                b.building_id,
                b.name AS building_name,
                u.full_name AS tenant_name,
                u.phone_number AS tenant_phone
             FROM maintenance_requests mr
             JOIN rooms r ON mr.room_id = r.room_id
             JOIN buildings b ON r.building_id = b.building_id
             JOIN users u ON mr.tenant_id = u.user_id
             WHERE b.landlord_id = ? AND b.archived_at IS NULL
             ORDER BY mr.status = 'open' DESC, mr.ai_severity = 'emergency' DESC, mr.request_id DESC`,
            [landlordId]
        );
        return rows;
    }

    static async getForLandlord(requestId, landlordId) {
        const [rows] = await db.execute(
            `SELECT mr.*, b.landlord_id
             FROM maintenance_requests mr
             JOIN rooms r ON mr.room_id = r.room_id
             JOIN buildings b ON r.building_id = b.building_id
             WHERE mr.request_id = ? AND b.landlord_id = ?
             LIMIT 1`,
            [requestId, landlordId]
        );
        return rows[0] || null;
    }

    static async updateStatus(requestId, status) {
        await db.execute(
            `UPDATE maintenance_requests SET status = ? WHERE request_id = ?`,
            [status, requestId]
        );
    }

    static async create({ roomId, tenantId, issueDescription }) {
        const [result] = await db.execute(
            `INSERT INTO maintenance_requests (room_id, tenant_id, issue_description) VALUES (?, ?, ?)`,
            [roomId, tenantId, issueDescription]
        );
        return result.insertId;
    }

    static async getOpenCountForTenant(tenantId) {
        const [rows] = await db.execute(
            `SELECT COUNT(*) AS count FROM maintenance_requests WHERE tenant_id = ? AND status != 'resolved'`,
            [tenantId]
        );
        return rows[0].count;
    }
}

module.exports = Maintenance;
