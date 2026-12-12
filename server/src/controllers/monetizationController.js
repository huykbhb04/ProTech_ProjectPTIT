const axios = require('axios');
const crypto = require('crypto');
const Monetization = require('../models/monetizationModel');
const db = require('../config/database');
const WalletTopup = require('../models/walletTopupModel');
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

const TECHCOMBANK_ACCOUNT = process.env.TECHCOMBANK_ACCOUNT || '1080938386';
const TECHCOMBANK_ACCOUNT_NAME = process.env.TECHCOMBANK_ACCOUNT_NAME || 'BUI DUC HUY';
const TECHCOMBANK_BANK_CODE = process.env.TECHCOMBANK_BANK_CODE || 'TCB';
const TECHCOMBANK_BANK_BIN = process.env.TECHCOMBANK_BANK_BIN || '970407';
const MOMO_PARTNER_CODE = process.env.MOMO_PARTNER_CODE || '';
const MOMO_ACCESS_KEY = process.env.MOMO_ACCESS_KEY || '';
const MOMO_SECRET_KEY = process.env.MOMO_SECRET_KEY || '';
const MOMO_ENDPOINT = process.env.MOMO_ENDPOINT || 'https://test-payment.momo.vn/v2/gateway/api/create';

const VNPAY_TMNCODE = (process.env.VNPAY_TMN_CODE || '').trim();
const VNPAY_HASH_SECRET = (process.env.VNPAY_HASH_SECRET || '').trim();
const VNPAY_URL = (process.env.VNPAY_URL || 'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html').trim();
const VNPAY_RETURN_URL = (process.env.VNPAY_RETURN_URL || 'http://localhost:3000/api/wallet-topups/topup/vnpay-return').trim();
console.log('[VNPAY CONFIG] TmnCode:', VNPAY_TMNCODE, '| SecretLen:', VNPAY_HASH_SECRET.length, '| ReturnUrl:', VNPAY_RETURN_URL);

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

const buildVietQrUrl = (amount, content) => {
    const params = new URLSearchParams({
        accountNo: TECHCOMBANK_ACCOUNT,
        accountName: TECHCOMBANK_ACCOUNT_NAME,
        acqId: TECHCOMBANK_BANK_BIN,
        amount: String(amount),
        addInfo: content,
        template: 'compact2',
    });
    return `https://img.vietqr.io/image/${TECHCOMBANK_BANK_CODE}-${TECHCOMBANK_ACCOUNT}-compact2.png?${params.toString()}`;
};

exports.handleMomoIpn = async (req, res) => {
    try {
        console.log('MoMo IPN received:', req.body);
        return res.json({ resultCode: 0, message: 'OK' });
    } catch (error) {
        console.error('MoMo IPN error:', error);
        return res.status(500).json({ message: 'IPN error' });
    }
};

const createMomoPayment = async ({ amount, orderId, orderInfo }) => {
    if (!MOMO_PARTNER_CODE || !MOMO_ACCESS_KEY || !MOMO_SECRET_KEY) {
        throw new Error('MoMo chưa được cấu hình');
    }

    const requestId = `${orderId}-${Date.now()}`;
    const redirectUrl = process.env.MOMO_REDIRECT_URL || 'http://localhost:5173/landlord/wallet';
    const ipnUrl = process.env.MOMO_IPN_URL || 'http://localhost:3000/api/monetization/wallet/topup/momo/ipn';
    const rawSignature = `accessKey=${MOMO_ACCESS_KEY}&amount=${amount}&extraData=&ipnUrl=${ipnUrl}&orderId=${orderId}&orderInfo=${orderInfo}&partnerCode=${MOMO_PARTNER_CODE}&redirectUrl=${redirectUrl}&requestId=${requestId}&requestType=captureWallet`;
    const signature = crypto.createHmac('sha256', MOMO_SECRET_KEY).update(rawSignature).digest('hex');

    const payload = {
        partnerCode: MOMO_PARTNER_CODE,
        accessKey: MOMO_ACCESS_KEY,
        requestId,
        amount: String(amount),
        orderId,
        orderInfo,
        redirectUrl,
        ipnUrl,
        requestType: 'captureWallet',
        extraData: '',
        lang: 'vi',
        signature,
    };

    const response = await axios.post(MOMO_ENDPOINT, payload, { timeout: 15000 });
    return response.data;
};

exports.topUpWallet = async (req, res) => {
    try {
        const userId = req.user.user_id;
        const amount = Number(req.body.amount || 0);
        const method = req.body.method || 'vietqr';
        const orderInfo = req.body.orderInfo || `Nap tien vi ${userId}`;

        if (!Number.isFinite(amount) || amount <= 0) {
            return res.status(400).json({ message: 'Số tiền nạp không hợp lệ' });
        }

        const transactionRef = `${method.toUpperCase()}-${userId}-${Date.now()}`;

        // ── VNPAY ─────────────────────────────────────────────────────────────
        if (method === 'vnpay') {
            if (!VNPAY_TMNCODE || !VNPAY_HASH_SECRET) {
                return res.status(500).json({ message: 'VNPAY chưa được cấu hình' });
            }
            const pad = (n) => String(n).padStart(2, '0');
            const now = new Date();
            const createDate = `${now.getFullYear()}${pad(now.getMonth()+1)}${pad(now.getDate())}${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
            const expireDate = (() => {
                const d = new Date(now.getTime() + 30 * 60 * 1000);
                return `${d.getFullYear()}${pad(d.getMonth()+1)}${pad(d.getDate())}${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
            })();
            const ipAddr = (req.headers['x-forwarded-for'] || req.ip || '127.0.0.1').replace('::ffff:', '').split(',')[0].trim();

            const params = {
                vnp_Version: '2.1.0',
                vnp_Command: 'pay',
                vnp_TmnCode: VNPAY_TMNCODE,
                vnp_Amount: String(Math.round(amount * 100)),
                vnp_CurrCode: 'VND',
                vnp_TxnRef: transactionRef,
                vnp_OrderInfo: orderInfo,
                vnp_OrderType: 'other',
                vnp_Locale: 'vn',
                vnp_ReturnUrl: VNPAY_RETURN_URL,
                vnp_IpAddr: ipAddr,
                vnp_CreateDate: createDate,
                vnp_ExpireDate: expireDate,
            };
            const sorted = Object.keys(params).sort();
            // Build sign string using URL-encoded values (PHP urlencode equivalent)
            const queryStr = sorted
                .map(k => `${k}=${encodeURIComponent(params[k]).replace(/%20/g, '+')}`)
                .join('&');
            const secureHash = crypto.createHmac('sha512', VNPAY_HASH_SECRET).update(Buffer.from(queryStr, 'utf-8')).digest('hex');
            const payUrl = `${VNPAY_URL}?${queryStr}&vnp_SecureHash=${secureHash}`;

            // DEBUG - remove after fixing
            console.log('[VNPAY DEBUG] signData:', queryStr);
            console.log('[VNPAY DEBUG] hash:', secureHash);
            console.log('[VNPAY DEBUG] payUrl:', payUrl.substring(0, 200));

            // Persist topup record so IPN/return handler can credit the wallet
            try {
                await WalletTopup.create({
                    user_id: userId,
                    amount,
                    payment_method: 'vnpay',
                    reference_code: transactionRef,
                    bank_code: 'VNPAY',
                    bank_account: '',
                    bank_name: 'VNPAY',
                    account_name: 'VNPAY',
                    qr_code_url: null,
                });
            } catch (dbErr) {
                console.error('[topUpWallet/vnpay] DB save error:', dbErr.message);
            }

            return res.json({
                method: 'vnpay',
                transactionRef,
                referenceCode: transactionRef,
                payUrl,
                amount,
            });
        }

        // ── MoMo ──────────────────────────────────────────────────────────────
        if (method === 'momo') {
            const momo = await createMomoPayment({ amount, orderId: transactionRef, orderInfo });
            return res.json({
                method: 'momo',
                transactionRef,
                payUrl: momo.payUrl || momo.deeplink || momo.shortLink || null,
                qrCodeUrl: momo.qrCodeUrl || null,
                raw: momo,
            });
        }

        // ── VietQR (default) ──────────────────────────────────────────────────
        const vietQrUrl = buildVietQrUrl(amount, transactionRef);
        return res.json({
            method: 'vietqr',
            transactionRef,
            referenceCode: transactionRef,
            qrCodeUrl: vietQrUrl,
            bank: {
                bankCode: TECHCOMBANK_BANK_CODE,
                bankName: 'Techcombank',
                accountNumber: TECHCOMBANK_ACCOUNT,
                accountName: TECHCOMBANK_ACCOUNT_NAME,
            },
        });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: error.message || 'Lỗi nạp tiền' });
    }
};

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
