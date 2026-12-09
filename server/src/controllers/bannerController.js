const db = require('../config/database');
const { refundBannerPayment } = require('../models/bannerPaymentModel');

exports.createBannerRequest = async (req, res) => {
    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();
        const landlordId = req.user.user_id;
        const { listing_id, type, image_url, duration_days, fee_paid } = req.body;
        const listingId = Number(listing_id);
        const durationDays = Number(duration_days);

        if (!Number.isInteger(listingId) || listingId < 1 || !image_url || !['home_banner', 'sidebar_banner'].includes(type)) {
            throw new Error('Vui lòng chọn tin đăng và chọn ảnh Banner.');
        }

        if (!Number.isInteger(durationDays) || durationDays < 1 || durationDays > 365) {
            throw new Error('Số ngày chạy quảng cáo phải từ 1 đến 365.');
        }

        const [listings] = await connection.query(
            `SELECT rl.listing_id FROM room_listings rl
             JOIN rooms r ON rl.room_id = r.room_id
             JOIN buildings b ON r.building_id = b.building_id
             WHERE rl.listing_id = ? AND b.landlord_id = ? AND rl.status = 'active'
               AND r.status = 'available' AND b.archived_at IS NULL
               AND (rl.expires_at IS NULL OR rl.expires_at >= NOW() + INTERVAL ? DAY)
             FOR UPDATE`,
            [listingId, landlordId, durationDays]
        );
        if (listings.length === 0) {
            throw new Error('Tin không khả dụng hoặc thời hạn còn lại không đủ để chạy Banner.');
        }

        const [services] = await connection.query(
            'SELECT price_per_day FROM premium_services WHERE badge_type = ? AND is_active = 1',
            [type]
        );
        if (services.length === 0) {
            throw new Error('Dịch vụ quảng cáo này hiện không khả dụng.');
        }

        const pricePerDay = Number(services[0].price_per_day);
        const feePaid = Math.round(pricePerDay * durationDays * 100) / 100;
        if (!Number.isFinite(feePaid) || feePaid <= 0) {
            throw new Error('Giá Banner không hợp lệ.');
        }
        if (fee_paid == null || Math.round(Number(fee_paid) * 100) !== Math.round(feePaid * 100)) {
            await connection.rollback();
            return res.status(409).json({
                message: 'Giá Banner đã thay đổi. Vui lòng tải lại và xác nhận giá mới.',
                amount: feePaid,
            });
        }
        const [users] = await connection.query(
            'SELECT wallet_balance FROM users WHERE user_id = ? FOR UPDATE',
            [landlordId]
        );
        const walletBalance = Number(users[0]?.wallet_balance || 0);
        if (walletBalance < feePaid) {
            throw new Error('Số dư ví không đủ để thanh toán!');
        }

        await connection.query(
            'UPDATE users SET wallet_balance = wallet_balance - ? WHERE user_id = ?',
            [feePaid, landlordId]
        );

        const [request] = await connection.query(
            `INSERT INTO banner_requests (landlord_id, listing_id, type, image_url, fee_paid, duration_days, status)
             VALUES (?, ?, ?, ?, ?, ?, 'pending')`,
            [landlordId, listingId, type, image_url, feePaid, durationDays]
        );

        await connection.query(
            `INSERT INTO listing_payments (user_id, listing_id, amount, payment_method, payment_type, reference_id, status)
             VALUES (?, ?, ?, 'wallet', 'banner_ad', ?, 'pending')`,
            [landlordId, listingId, feePaid, request.insertId]
        );

        await connection.commit();
        res.json({ message: 'Đăng ký Banner thành công. Vui lòng chờ Admin duyệt!', requestId: request.insertId, fee_paid: feePaid });
    } catch (error) {
        await connection.rollback();
        res.status(400).json({ message: error.message });
    } finally {
        connection.release();
    }
};

exports.getMyBannerRequests = async (req, res) => {
    try {
        const landlordId = req.user.user_id;
        const [rows] = await db.query(`
            SELECT br.*, rl.title as listing_title,
                   COALESCE(rl.views, 0) as views,
                   rl.status as listing_status,
                   rl.expires_at as listing_expires_at,
                   CASE
                       WHEN br.status = 'active'
                            AND (br.end_date IS NULL OR br.end_date <= NOW()) THEN 'expired'
                       WHEN br.status = 'active'
                            AND (rl.status <> 'active' OR (rl.expires_at IS NOT NULL AND rl.expires_at <= NOW())) THEN 'expired'
                       WHEN br.status = 'active' AND br.start_date > NOW() THEN 'scheduled'
                       ELSE br.status
                   END as current_status
            FROM banner_requests br
            LEFT JOIN room_listings rl ON br.listing_id = rl.listing_id
            WHERE br.landlord_id = ?
            ORDER BY br.created_at DESC
        `, [landlordId]);
        res.json(rows);
    } catch (e) {
        res.status(500).json({ message: e.message });
    }
};

exports.deleteBannerRequest = async (req, res) => {
    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();
        const landlordId = req.user.user_id;
        const { id } = req.params;
        const [requests] = await connection.query(
            'SELECT * FROM banner_requests WHERE request_id = ? AND landlord_id = ? FOR UPDATE',
            [id, landlordId]
        );
        const request = requests[0];
        if (!request) throw new Error('Không tìm thấy yêu cầu quảng cáo.');
        if (request.status === 'active') {
            throw new Error('Không thể xóa chiến dịch đang chạy. Hãy tạm dừng hoặc liên hệ Admin.');
        }

        if (request.status === 'pending') await refundBannerPayment(connection, request);

        await connection.query(
            `UPDATE banner_requests
             SET status = 'cancelled', end_date = COALESCE(end_date, NOW())
             WHERE request_id = ?`,
            [id]
        );
        await connection.commit();
        res.json({ message: 'Hủy yêu cầu quảng cáo thành công.' });
    } catch (e) {
        await connection.rollback();
        res.status(400).json({ message: e.message });
    } finally {
        connection.release();
    }
};
