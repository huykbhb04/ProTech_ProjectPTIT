const Monetization = require('../models/monetizationModel');
const db = require('../config/database');
const { getListingForLandlord } = require('../middleware/ownershipMiddleware');

exports.getPackages = async (req, res) => {
    try {
        const packages = await Monetization.getAllPackages();
        res.json(packages);
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Lỗi tải danh sách gói tin' });
    }
};

exports.getPremiumServices = async (req, res) => {
    try {
        const services = await Monetization.getAllPremiumServices();
        res.json(services);
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Lỗi tải danh sách dịch vụ VIP' });
    }
};

exports.getWalletInfo = async (req, res) => {
    try {
        const userId = req.user.user_id;
        const balance = await Monetization.getWalletBalance(userId);
        const history = await Monetization.getPaymentHistory(userId);
        res.json({ balance: Number(balance || 0), history: Array.isArray(history) ? history : [] });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Lỗi tải thông tin ví' });
    }
};

exports.getWalletHistoryPaginated = async (req, res) => {
    try {
        const userId = req.user.user_id;
        const { page = 1, limit = 10 } = req.query;
        const result = await Monetization.getPaymentHistoryPaginated(userId, {
            page: parseInt(page),
            limit: Math.min(50, parseInt(limit)),
        });
        res.json(result);
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Lỗi tải lịch sử giao dịch' });
    }
};

const DEFAULT_STANDARD_RENEWAL_PRICE_PER_DAY = 10000;

// "Gia hạn thường" (no package) has no row in listing_packages, so its price
// lives in system_configs instead — admin edits it in Cài đặt chung.
const getStandardRenewalPricePerDay = async () => {
    const [rows] = await db.execute(
        "SELECT config_value FROM system_configs WHERE config_key = 'standard_renewal_price_per_day'"
    );
    const value = Number(rows[0]?.config_value);
    return Number.isFinite(value) && value > 0 ? value : DEFAULT_STANDARD_RENEWAL_PRICE_PER_DAY;
};

// Wallet top-up (VietQR/VNPay/MoMo) lives in walletTopupController.js —
// that is the endpoint the client actually calls (/api/wallet-topups/topup).

exports.processPayment = async (req, res) => {
    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();

        const { listingId, paymentType, referenceId, paymentMethod, durationDays = 30 } = req.body;
        const userId = req.user.user_id;
        const parsedListingId = Number(listingId);
        const days = Number(durationDays);

        if (!Number.isInteger(parsedListingId) || parsedListingId <= 0) {
            throw new Error('Tin đăng không hợp lệ');
        }
        if (paymentMethod !== 'wallet') {
            throw new Error('Phương thức thanh toán không được hỗ trợ');
        }
        if (!['package', 'premium_service', 'listing_renewal'].includes(paymentType)) {
            throw new Error('Loại thanh toán không hợp lệ');
        }
        if (!Number.isInteger(days) || days < 1 || days > 365) {
            throw new Error('Thời hạn thanh toán không hợp lệ');
        }

        const [listingRows] = await connection.execute(
            `SELECT rl.listing_id, rl.expires_at, rl.premium_until, rl.status,
                    r.status AS room_status
             FROM room_listings rl
             JOIN rooms r ON rl.room_id = r.room_id
             JOIN buildings b ON r.building_id = b.building_id
             WHERE rl.listing_id = ? AND b.landlord_id = ?
             FOR UPDATE`,
            [parsedListingId, userId]
        );
        const listing = listingRows[0];
        if (!listing) throw new Error('Tin đăng không tồn tại hoặc không thuộc quyền quản lý của bạn');
        if (['locked', 'hidden', 'closed'].includes(listing.status) || listing.room_status !== 'available') {
            throw new Error('Tin đăng hiện không đủ điều kiện gia hạn hoặc nâng cấp');
        }

        let parsedReferenceId = referenceId;
        let computedAmount;
        let packageData;
        let serviceData;

        if (paymentType === 'package') {
            parsedReferenceId = String(referenceId || '').replace(/^package_/, '');
            const [packages] = await connection.execute(
                'SELECT package_id, price, duration_days FROM listing_packages WHERE package_id = ? AND is_active = 1',
                [parsedReferenceId]
            );
            packageData = packages[0];
            if (!packageData) throw new Error('Gói tin không tồn tại hoặc đã ngừng bán');
            computedAmount = Number(packageData.price);
        } else if (paymentType === 'premium_service') {
            parsedReferenceId = String(referenceId || '').replace(/^service_/, '');
            const [services] = await connection.execute(
                'SELECT service_id, price_per_day FROM premium_services WHERE service_id = ? AND is_active = 1',
                [parsedReferenceId]
            );
            serviceData = services[0];
            if (!serviceData) throw new Error('Dịch vụ quảng cáo không tồn tại hoặc đã ngừng bán');
            computedAmount = Number(serviceData.price_per_day) * days;
        } else {
            computedAmount = (await getStandardRenewalPricePerDay()) * days;
        }

        if (!Number.isFinite(computedAmount) || computedAmount <= 0) {
            throw new Error('Giá dịch vụ không hợp lệ');
        }
        if (req.body.amount != null && Number(req.body.amount) !== computedAmount) {
            const error = new Error('Giá xác nhận khác giá hiện tại; chưa trừ tiền.');
            error.statusCode = 409;
            error.currentAmount = computedAmount;
            throw error;
        }

        const [walletRows] = await connection.execute(
            'SELECT wallet_balance FROM users WHERE user_id = ? FOR UPDATE',
            [userId]
        );
        const currentBalance = Number(walletRows[0]?.wallet_balance || 0);
        if (currentBalance < computedAmount) {
            throw new Error('Số dư trong ví không đủ để thực hiện giao dịch');
        }

        await connection.execute(
            'UPDATE users SET wallet_balance = wallet_balance - ? WHERE user_id = ?',
            [computedAmount, userId]
        );

        const transactionRef = `SIM-${Date.now()}-${userId}`;
        const [paymentResult] = await connection.execute(
            `INSERT INTO listing_payments
             (user_id, listing_id, amount, payment_method, payment_type, reference_id, transaction_ref, status)
             VALUES (?, ?, ?, ?, ?, ?, ?, 'completed')`,
            [userId, parsedListingId, computedAmount, paymentMethod, paymentType, parsedReferenceId || null, transactionRef]
        );

        if (paymentType === 'package') {
            const baseDate = listing.expires_at && new Date(listing.expires_at) > new Date()
                ? new Date(listing.expires_at) : new Date();
            const expiresAt = new Date(baseDate);
            expiresAt.setDate(expiresAt.getDate() + Number(packageData.duration_days));
            await connection.execute(
                'UPDATE room_listings SET package_id = ?, expires_at = ?, status = \'active\' WHERE listing_id = ?',
                [packageData.package_id, expiresAt, parsedListingId]
            );
        } else if (paymentType === 'listing_renewal') {
            const baseDate = listing.expires_at && new Date(listing.expires_at) > new Date()
                ? new Date(listing.expires_at) : new Date();
            const expiresAt = new Date(baseDate);
            expiresAt.setDate(expiresAt.getDate() + days);
            await connection.execute(
                'UPDATE room_listings SET expires_at = ?, status = \'active\' WHERE listing_id = ?',
                [expiresAt, parsedListingId]
            );
        } else {
            const baseDate = listing.premium_until && new Date(listing.premium_until) > new Date()
                ? new Date(listing.premium_until) : new Date();
            const premiumUntil = new Date(baseDate);
            premiumUntil.setDate(premiumUntil.getDate() + days);
            await connection.execute(
                'UPDATE room_listings SET premium_service_id = ?, premium_until = ? WHERE listing_id = ?',
                [serviceData.service_id, premiumUntil, parsedListingId]
            );
        }

        await connection.commit();
        res.json({ message: 'Thanh toán thành công', paymentId: paymentResult.insertId, transactionRef, amount: computedAmount });
    } catch (error) {
        await connection.rollback();
        console.error(error);
        res.status(error.statusCode || 400).json({
            message: error.message || 'Lỗi xử lý thanh toán',
            ...(error.currentAmount !== undefined ? { amount: error.currentAmount } : {}),
        });
    } finally {
        connection.release();
    }
};

exports.getStandardRenewalPrice = async (req, res) => {
    try {
        res.json({ pricePerDay: await getStandardRenewalPricePerDay() });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Không thể tải giá gia hạn tin thường' });
    }
};

exports.getRenewalQuote = async (req, res) => {
    try {
        const { listingId } = req.params;
        const { durationDays = 30 } = req.query;
        const days = Number(durationDays || 30);
        if (!Number.isInteger(days) || days < 1 || days > 365) return res.status(400).json({ message: 'Thời hạn không hợp lệ' });
        if (!await getListingForLandlord(listingId, req.user.user_id)) return res.status(404).json({ message: 'Không tìm thấy tin đăng' });
        const pricePerDay = await getStandardRenewalPricePerDay();
        const amount = pricePerDay * days;
        res.json({ listingId, durationDays: days, amount });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Không thể tính giá gia hạn' });
    }
};
