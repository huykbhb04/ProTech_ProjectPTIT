const db = require('../config/database');

const count = async (sql, params = []) => {
    const [[row]] = await db.execute(sql, params);
    return Number(row.total || 0);
};

// Số việc cần xử lý hiển thị trên thanh bên, theo vai trò. Chỉ đếm những việc người dùng
// còn phải làm (đổi trạng thái, ký, duyệt...), không đếm việc đã xong.
const countsByRole = {
    landlord: async (userId) => {
        const [notifications, bookings, contracts, bills, maintenance] = await Promise.all([
            count('SELECT COUNT(*) AS total FROM notifications WHERE user_id = ? AND is_read = 0', [userId]),
            // Chờ xác nhận, hoặc đã xác nhận và đã đến giờ hẹn nên cần đánh dấu hoàn thành (giờ Việt Nam).
            count(
                `SELECT COUNT(*) AS total
                 FROM bookings bk
                 JOIN rooms r ON r.room_id = bk.room_id
                 JOIN buildings b ON b.building_id = r.building_id
                 WHERE b.landlord_id = ?
                   AND (bk.status = 'pending'
                        OR (bk.status = 'confirmed' AND bk.type = 'viewing'
                            AND TIMESTAMP(bk.booking_date, bk.booking_time) <= DATE_ADD(UTC_TIMESTAMP(), INTERVAL 7 HOUR)))`,
                [userId]
            ),
            // Người thuê đã ký, chủ trọ cần ký xác nhận hoặc từ chối.
            count(
                `SELECT COUNT(*) AS total FROM contracts c
                 JOIN rooms r ON r.room_id = c.room_id
                 JOIN buildings b ON b.building_id = r.building_id
                 WHERE COALESCE(c.landlord_id, b.landlord_id) = ? AND c.status = 'signed_by_tenant'`,
                [userId]
            ),
            // Hóa đơn người thuê báo đã thanh toán, chờ chủ trọ xác nhận.
            count(
                `SELECT COUNT(*) AS total FROM bills bl
                 JOIN rooms r ON r.room_id = bl.room_id
                 JOIN buildings b ON b.building_id = r.building_id
                 WHERE b.landlord_id = ? AND bl.status = 'pending_approval'`,
                [userId]
            ),
            count(
                `SELECT COUNT(*) AS total
                 FROM maintenance_requests mr
                 JOIN rooms r ON r.room_id = mr.room_id
                 JOIN buildings b ON b.building_id = r.building_id
                 WHERE b.landlord_id = ? AND b.archived_at IS NULL AND mr.status IN ('open', 'in_progress')`,
                [userId]
            ),
        ]);
        return { notifications, bookings, contracts, bills, maintenance };
    },

    tenant: async (userId) => {
        const [notifications, contracts, bills] = await Promise.all([
            count('SELECT COUNT(*) AS total FROM notifications WHERE user_id = ? AND is_read = 0', [userId]),
            // Hợp đồng nháp đang chờ người thuê ký.
            count("SELECT COUNT(*) AS total FROM contracts WHERE tenant_id = ? AND status = 'draft'", [userId]),
            // Hóa đơn đã chốt hoặc quá hạn, cần thanh toán.
            count(
                `SELECT COUNT(*) AS total FROM bills bl JOIN contracts c ON c.contract_id = bl.contract_id
                 WHERE c.tenant_id = ? AND bl.status IN ('confirmed', 'overdue')`,
                [userId]
            ),
        ]);
        return { notifications, contracts, bills };
    },

    admin: async () => {
        const [users, listingReports, listingDisputes, complaints, banners] = await Promise.all([
            count("SELECT COUNT(*) AS total FROM users WHERE verification_status = 'pending'"),
            count("SELECT COUNT(*) AS total FROM listing_reports WHERE status = 'pending'"),
            count("SELECT COUNT(*) AS total FROM listing_disputes WHERE status = 'pending'"),
            count("SELECT COUNT(*) AS total FROM landlord_complaints WHERE status = 'pending'"),
            count("SELECT COUNT(*) AS total FROM banner_requests WHERE status = 'pending'"),
        ]);
        return { users, reports: listingReports + listingDisputes + complaints, banners };
    },
};

exports.getSidebarCounts = async (req, res) => {
    try {
        const userId = req.user.user_id || req.user.userId;
        const load = countsByRole[req.user.role];
        if (!load) {
            const notifications = await count('SELECT COUNT(*) AS total FROM notifications WHERE user_id = ? AND is_read = 0', [userId]);
            return res.json({ notifications });
        }
        res.json(await load(userId));
    } catch (error) {
        console.error('getSidebarCounts error:', error);
        res.status(500).json({ message: 'Không tải được số việc cần xử lý.' });
    }
};
