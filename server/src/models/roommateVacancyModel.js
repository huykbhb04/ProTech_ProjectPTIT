const db = require('../config/database');
const { vietnamToday } = require('../utils/vietnamTime');

// A tenant can look for another roommate while the room they live in still has a
// free place: the room's max_occupants minus the headcount signed in the contract.
// Only a contract that is in force today counts (active, started, not yet ended).
const ROOM_COLUMNS = `
    c.contract_id, c.room_id, c.end_date, COALESCE(c.occupants, 1) AS occupants,
    r.room_number, r.max_occupants, r.base_price,
    b.building_id, b.name AS building_name, b.address_full, b.coordinates`;

const withOpenSlots = row => {
    const max = Number(row.max_occupants) || 0;
    const occupants = Number(row.occupants) || 1;
    return { ...row, occupants, max_occupants: max || null, open_slots: max ? Math.max(max - occupants, 0) : 0 };
};

class RoommateVacancy {
    // Every room the tenant lives in today, newest contract first.
    static async getTenantRooms(userId, today = vietnamToday()) {
        const [rows] = await db.execute(`
            SELECT ${ROOM_COLUMNS}
            FROM contracts c
            JOIN rooms r ON r.room_id = c.room_id
            JOIN buildings b ON b.building_id = r.building_id
            WHERE c.tenant_id = ? AND c.status = 'active'
              AND c.start_date <= ? AND c.end_date >= ?
            ORDER BY c.contract_id DESC`, [userId, today, today]);
        return rows.map(withOpenSlots);
    }

    // The room with a free place, or why there is none.
    static async getVacancy(userId, today) {
        const rooms = await RoommateVacancy.getTenantRooms(userId, today);
        const vacancy = rooms.find(room => room.open_slots > 0) || null;
        if (vacancy) return { vacancy, reason: null };
        const latest = rooms[0];
        let reason = 'Bạn chưa có hợp đồng đang hiệu lực nên chưa thể tìm thêm bạn cùng phòng.';
        if (latest && !latest.max_occupants) reason = `Phòng ${latest.room_number} chưa quy định số người ở tối đa. Hãy nhờ chủ trọ cập nhật để tìm thêm bạn cùng phòng.`;
        else if (latest) reason = `Phòng ${latest.room_number} đã đủ ${latest.max_occupants}/${latest.max_occupants} người ở nên không thể tìm thêm bạn cùng phòng.`;
        return { vacancy: null, reason };
    }

    // Free places for several tenants at once, keyed by user id (tenants with none are left out).
    static async getVacancies(userIds, today = vietnamToday()) {
        const ids = [...new Set(userIds.map(Number).filter(Number.isInteger))];
        const result = new Map();
        if (!ids.length) return result;
        const [rows] = await db.query(`
            SELECT c.tenant_id, ${ROOM_COLUMNS}
            FROM contracts c
            JOIN rooms r ON r.room_id = c.room_id
            JOIN buildings b ON b.building_id = r.building_id
            WHERE c.tenant_id IN (?) AND c.status = 'active'
              AND c.start_date <= ? AND c.end_date >= ?
            ORDER BY c.contract_id DESC`, [ids, today, today]);
        for (const row of rows.map(withOpenSlots)) {
            if (row.open_slots > 0 && !result.has(Number(row.tenant_id))) result.set(Number(row.tenant_id), row);
        }
        return result;
    }
}

module.exports = RoommateVacancy;
