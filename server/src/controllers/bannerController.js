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
               AND (rl.expires_at IS NULL OR rl.expires_at > NOW())
             FOR UPDATE`,
            [listingId, landlordId]
        );
        if (listings.length === 0) {
            throw new Error('Tin đăng không tồn tại, không thuộc quyền quản lý hoặc đã hết hạn.');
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
        res.json({ message: 'Đăng ký Banner thành công. Vui lòng chờ Admin duyệt!', fee_paid: feePaid });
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
        await db.query(`
            UPDATE banner_requests br
            LEFT JOIN room_listings rl ON br.listing_id = rl.listing_id
            SET br.status = 'expired'
            WHERE br.status = 'active'
              AND (br.end_date IS NULL OR br.end_date <= NOW()
                   OR rl.status <> 'active'
                   OR (rl.expires_at IS NOT NULL AND rl.expires_at <= NOW()))
        `);

        const [rows] = await db.query(`
            SELECT br.*, rl.title as listing_title, rl.room_id, r.room_number,
                   b.name as building_name, b.address_full,
                   COALESCE(br.views, 0) as views
            FROM banner_requests br
            JOIN room_listings rl ON br.listing_id = rl.listing_id
            JOIN rooms r ON rl.room_id = r.room_id
            JOIN buildings b ON r.building_id = b.building_id
            WHERE br.status = 'active'
              AND br.end_date > NOW()
              AND rl.status = 'active'
              AND (rl.expires_at IS NULL OR rl.expires_at > NOW())
            ORDER BY br.priority DESC, br.created_at DESC
        `);

        if (rows.length > 0) {
            await db.query(
                `UPDATE banner_requests
                 SET views = COALESCE(views, 0) + 1
                 WHERE request_id IN (?)`,
                [rows.map((row) => row.request_id)]
            );
            rows.forEach((row) => { row.views = Number(row.views || 0) + 1; });
        }
        res.json(rows);
    } catch (e) {
        res.status(500).json({ message: e.message });
    }
};

exports.renewBannerRequest = async (req, res) => {
    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();
        const landlordId = req.user.user_id;
        const { id } = req.params;
        const extraDays = Number(req.body.duration_days);
        if (!Number.isInteger(extraDays) || extraDays < 1) {
            throw new Error('Số ngày gia hạn phải lớn hơn 0.');
        }

        const [requests] = await connection.query(
            'SELECT * FROM banner_requests WHERE request_id = ? AND landlord_id = ? FOR UPDATE',
            [id, landlordId]
        );
        const request = requests[0];
        if (!request) throw new Error('Không tìm thấy chiến dịch.');
        if (request.status === 'cancelled') throw new Error('Chiến dịch đã bị hủy, không thể gia hạn.');

        const [services] = await connection.query(
            'SELECT price_per_day FROM premium_services WHERE badge_type = ? AND is_active = 1',
            [request.type]
        );
        if (services.length === 0) throw new Error('Dịch vụ quảng cáo này hiện không khả dụng.');
        const feeAdd = Number(services[0].price_per_day) * extraDays;

        const [users] = await connection.query(
            'SELECT wallet_balance FROM users WHERE user_id = ? FOR UPDATE',
            [landlordId]
        );
        const walletBalance = Number(users[0]?.wallet_balance || 0);
        if (walletBalance < feeAdd) throw new Error('Số dư ví không đủ để thanh toán!');

        await connection.query(
            'UPDATE users SET wallet_balance = wallet_balance - ? WHERE user_id = ?',
            [feeAdd, landlordId]
        );

        const stillActive = request.status === 'active' && request.end_date && new Date(request.end_date) > new Date();
        let newEndDate = request.end_date;
        let newStatus = request.status;
        if (stillActive) {
            newEndDate = new Date(request.end_date);
            newEndDate.setDate(newEndDate.getDate() + extraDays);
        } else {
            // Expired or still pending: needs (re)approval before it starts counting down again.
            newStatus = 'pending';
            newEndDate = null;
        }

        await connection.query(
            `UPDATE banner_requests SET duration_days = duration_days + ?, fee_paid = fee_paid + ?, status = ?, end_date = ?
             WHERE request_id = ?`,
            [extraDays, feeAdd, newStatus, newEndDate, id]
        );

        await connection.query(
            `INSERT INTO listing_payments (user_id, listing_id, amount, payment_method, payment_type, status)
             VALUES (?, ?, ?, 'wallet', 'banner_ad_renewal', 'completed')`,
            [landlordId, request.listing_id, feeAdd]
        );

        await connection.commit();
        res.json({ message: 'Gia hạn chiến dịch thành công.', fee_paid: feeAdd });
    } catch (error) {
        await connection.rollback();
        res.status(400).json({ message: error.message });
    } finally {
        connection.release();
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
