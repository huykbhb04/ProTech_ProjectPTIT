const db = require('../config/database');

exports.createBannerRequest = async (req, res) => {
    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();
        const landlordId = req.user.user_id;
        const { listing_id, type, image_url, duration_days } = req.body;
        const listingId = Number(listing_id);
        const durationDays = Number(duration_days);

        if (!Number.isInteger(listingId) || !image_url) {
            throw new Error('Vui lòng chọn tin đăng và chọn ảnh Banner.');
        }

        if (!Number.isInteger(durationDays) || durationDays < 1) {
            throw new Error('Số ngày chạy quảng cáo phải lớn hơn 0.');
        }

        const [listings] = await connection.query(
            `SELECT rl.listing_id FROM room_listings rl
             JOIN rooms r ON rl.room_id = r.room_id
             JOIN buildings b ON r.building_id = b.building_id
             WHERE rl.listing_id = ? AND b.landlord_id = ? AND rl.status = 'active'
             FOR UPDATE`,
            [listingId, landlordId]
        );
        if (listings.length === 0) {
            throw new Error('Tin đăng không tồn tại, không thuộc quyền quản lý hoặc chưa active.');
        }

        const [services] = await connection.query(
            'SELECT price_per_day FROM premium_services WHERE badge_type = ? AND is_active = 1',
            [type]
        );
        if (services.length === 0) {
            throw new Error('Dịch vụ quảng cáo này hiện không khả dụng.');
        }

        const pricePerDay = Number(services[0].price_per_day);
        const feePaid = pricePerDay * durationDays;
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

        await connection.query(
            `INSERT INTO banner_requests (landlord_id, listing_id, type, image_url, fee_paid, duration_days, status)
             VALUES (?, ?, ?, ?, ?, ?, 'pending')`,
            [landlordId, listingId, type, image_url, feePaid, durationDays]
        );

        await connection.query(
            `INSERT INTO listing_payments (user_id, listing_id, amount, payment_method, payment_type, status)
             VALUES (?, ?, ?, 'wallet', 'banner_ad', 'completed')`,
            [landlordId, listingId, feePaid]
        );

        await connection.commit();
        res.json({ message: 'Đăng ký Banner thành công. Vui lòng chờ Admin duyệt!', fee_paid });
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
            SELECT br.*, rl.title as listing_title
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

exports.updateBannerStatus = async (req, res) => {
    try {
        const { id } = req.params;
        const { status, display_style, priority } = req.body;

        // Calculate end_date if status is active
        let end_date = null;
        if (status === 'active') {
            const [request] = await db.query('SELECT duration_days FROM banner_requests WHERE request_id = ?', [id]);
            if (request[0]) {
                end_date = new Date();
                end_date.setDate(end_date.getDate() + request[0].duration_days);
            }
        }

        await db.query(
            'UPDATE banner_requests SET status = ?, end_date = ?, display_style = ?, priority = ? WHERE request_id = ?', 
            [status, end_date, display_style || 'default', priority || 0, id]
        );
        res.json({ message: 'Cập nhật trạng thái banner thành công.' });
    } catch (e) {
        res.status(500).json({ message: e.message });
    }
};

exports.getActiveBanners = async (req, res) => {
    try {
        const [rows] = await db.query(`
            SELECT br.*, rl.title as listing_title, rl.room_id, r.room_number, b.name as building_name, b.address_full
            FROM banner_requests br
            LEFT JOIN room_listings rl ON br.listing_id = rl.listing_id
            LEFT JOIN rooms r ON rl.room_id = r.room_id
            LEFT JOIN buildings b ON r.building_id = b.building_id
            WHERE br.status = 'active' AND (br.end_date IS NULL OR br.end_date > NOW())
            ORDER BY br.priority DESC, br.created_at DESC
        `);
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

        if (request.status === 'pending') {
            await connection.query(
                'UPDATE users SET wallet_balance = wallet_balance + ? WHERE user_id = ?',
                [request.fee_paid, landlordId]
            );
            await connection.query(
                `UPDATE listing_payments SET status = 'refunded'
                 WHERE listing_id = ? AND user_id = ? AND payment_type = 'banner_ad'
                   AND amount = ? AND status = 'completed'
                 ORDER BY payment_id DESC LIMIT 1`,
                [request.listing_id, landlordId, request.fee_paid]
            );
        }

        await connection.query('DELETE FROM banner_requests WHERE request_id = ?', [id]);
        await connection.commit();
        res.json({ message: 'Xóa yêu cầu quảng cáo thành công.' });
    } catch (e) {
        await connection.rollback();
        res.status(400).json({ message: e.message });
    } finally {
        connection.release();
    }
};
