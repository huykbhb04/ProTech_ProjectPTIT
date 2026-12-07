const db = require('../config/database');

class Statistics {
    static async getLandlordOverview(landlordId) {
        const [revenueRows] = await db.execute(`
            SELECT
                COALESCE(SUM(CASE WHEN b.status = 'paid' THEN b.total_amount ELSE 0 END), 0) AS totalRevenue,
                COALESCE(SUM(CASE WHEN b.status = 'paid' AND b.paid_at >= DATE_FORMAT(CURDATE(), '%Y-%m-01') THEN b.total_amount ELSE 0 END), 0) AS monthlyRevenue,
                COALESCE(SUM(CASE WHEN b.status = 'paid' AND b.paid_at >= DATE_FORMAT(DATE_SUB(CURDATE(), INTERVAL 1 MONTH), '%Y-%m-01')
                    AND b.paid_at < DATE_FORMAT(CURDATE(), '%Y-%m-01') THEN b.total_amount ELSE 0 END), 0) AS previousMonthRevenue
            FROM bills b
            JOIN rooms r ON b.room_id = r.room_id
            JOIN buildings bld ON r.building_id = bld.building_id
            WHERE bld.landlord_id = ?`, [landlordId]);

        const [occupancyRows] = await db.execute(`
            SELECT COUNT(*) AS totalRooms,
                   COALESCE(SUM(r.status = 'occupied'), 0) AS occupiedRooms,
                   COALESCE(SUM(r.status = 'available'), 0) AS vacantRooms
            FROM rooms r JOIN buildings b ON r.building_id = b.building_id
            WHERE b.landlord_id = ?`, [landlordId]);

        const [buildingRows] = await db.execute(
            'SELECT COUNT(*) AS totalBuildings FROM buildings WHERE landlord_id = ?', [landlordId]);
        const [tenantRows] = await db.execute(`
            SELECT COUNT(DISTINCT c.tenant_id) AS totalTenants
            FROM contracts c JOIN rooms r ON c.room_id = r.room_id
            JOIN buildings b ON r.building_id = b.building_id
            WHERE b.landlord_id = ? AND c.status = 'active'`, [landlordId]);

        const [bookingRows] = await db.execute(`
            SELECT COUNT(*) AS pendingBookings FROM bookings bk
            JOIN rooms r ON bk.room_id = r.room_id JOIN buildings b ON r.building_id = b.building_id
            WHERE b.landlord_id = ? AND bk.status = 'pending'`, [landlordId]);
        const [billRows] = await db.execute(`
            SELECT COUNT(*) AS pendingBills
            FROM bills bl JOIN rooms r ON bl.room_id = r.room_id JOIN buildings b ON r.building_id = b.building_id
            WHERE b.landlord_id = ? AND bl.status IN ('pending', 'pending_approval', 'overdue')`, [landlordId]);

        const [maintenanceRows] = await db.execute(`
            SELECT COUNT(*) AS openRequests,
                   COALESCE(SUM(mr.ai_severity = 'emergency'), 0) AS urgentRequests
            FROM maintenance_requests mr JOIN rooms r ON mr.room_id = r.room_id
            JOIN buildings b ON r.building_id = b.building_id
            WHERE b.landlord_id = ? AND mr.status IN ('open', 'in_progress')`, [landlordId]);

        const [trendRows] = await db.execute(`
            SELECT DATE_FORMAT(paid_at, '%Y-%m') AS month, SUM(total_amount) AS amount
            FROM bills b JOIN rooms r ON b.room_id = r.room_id JOIN buildings bld ON r.building_id = bld.building_id
            WHERE bld.landlord_id = ? AND b.status = 'paid'
              AND b.paid_at >= DATE_SUB(DATE_FORMAT(CURDATE(), '%Y-%m-01'), INTERVAL 5 MONTH)
            GROUP BY month ORDER BY month ASC`, [landlordId]);
        const [userRows] = await db.execute('SELECT reputation_score FROM users WHERE user_id = ?', [landlordId]);

        const revenue = revenueRows[0] || {};
        const occupancy = occupancyRows[0] || {};
        const totalRooms = Number(occupancy.totalRooms || 0);
        const occupiedRooms = Number(occupancy.occupiedRooms || 0);
        const monthlyRevenue = Number(revenue.monthlyRevenue || 0);
        const previousMonthRevenue = Number(revenue.previousMonthRevenue || 0);
        const revenueGrowthPercent = previousMonthRevenue === 0 ? null :
            Math.round(((monthlyRevenue - previousMonthRevenue) / previousMonthRevenue) * 1000) / 10;

        return {
            stats: {
                totalRevenue: Number(revenue.totalRevenue || 0),
                monthlyRevenue,
                previousMonthRevenue,
                revenueGrowthPercent,
                totalBuildings: Number(buildingRows[0]?.totalBuildings || 0),
                totalRooms,
                occupiedRooms,
                vacantRooms: Number(occupancy.vacantRooms || Math.max(totalRooms - occupiedRooms, 0)),
                occupancyRate: totalRooms ? Math.round((occupiedRooms / totalRooms) * 100) : 0,
                totalTenants: Number(tenantRows[0]?.totalTenants || 0),
                pendingBookings: Number(bookingRows[0]?.pendingBookings || 0),
                pendingBills: Number(billRows[0]?.pendingBills || 0),
                openRequests: Number(maintenanceRows[0]?.openRequests || 0),
                urgentRequests: Number(maintenanceRows[0]?.urgentRequests || 0),
                reputationScore: userRows[0]?.reputation_score !== undefined ? Number(userRows[0].reputation_score) : 100,
            },
            revenueTrend: trendRows.map(row => ({ ...row, amount: Number(row.amount || 0) })),
        };
    }
}

module.exports = Statistics;
