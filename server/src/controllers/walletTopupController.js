const crypto = require('crypto');
const axios = require('axios');
const db = require('../config/database');
const WalletTopup = require('../models/walletTopupModel');
const gateway = require('../services/paymentGateway');
const PaymentMethod = require('../models/platformPaymentMethodModel');
const { isProviderConfigured } = require('./platformPaymentMethodController');

// Only used by the legacy heuristic reconciliation fallback below
// (pollWalletTopups/debugWalletTopupReconciliation) — new 'vietqr' top-ups
// go through SePay's own checkout + order lookup instead (see sepayReturn).
const TECHCOMBANK_ACCOUNT = gateway.TECHCOMBANK_ACCOUNT;
const TECHCOMBANK_BANK_CODE = gateway.TECHCOMBANK_BANK_CODE;
const VNPAY_RETURN_URL = process.env.VNPAY_RETURN_URL || 'http://localhost:5000/api/wallet-topups/vnpay-return';
const TOPUP_EXPIRE_MINUTES = Number(process.env.WALLET_TOPUP_EXPIRE_MINUTES || 30);
const TOPUP_MATCH_WINDOW_MINUTES = Number(process.env.WALLET_TOPUP_MATCH_WINDOW_MINUTES || 1440);
const WALLET_WEBHOOK_SECRET = process.env.WALLET_WEBHOOK_SECRET || '';
const MOMO_REDIRECT_URL = process.env.MOMO_REDIRECT_URL || 'http://localhost:5173/landlord/wallet';
const MOMO_IPN_URL = process.env.MOMO_IPN_URL || 'http://localhost:5000/api/wallet-topups/topup/momo-ipn';
const SERVER_BASE_URL = process.env.SERVER_BASE_URL || 'http://localhost:5000';
const FRONTEND_URL = process.env.FRONTEND_URL || 'http://localhost:5173';

const isValidWebhookSignature = (req) => {
    if (!WALLET_WEBHOOK_SECRET) return false;
    const provided = req.get('x-wallet-signature') || req.get('x-webhook-signature') || '';
    if (!provided) return false;
    if (!Buffer.isBuffer(req.rawBody)) return false;
    const expected = crypto.createHmac('sha256', WALLET_WEBHOOK_SECRET).update(req.rawBody).digest('hex');
    const providedBuffer = Buffer.from(String(provided).trim().toLowerCase(), 'utf8');
    const expectedBuffer = Buffer.from(expected, 'utf8');
    return providedBuffer.length === expectedBuffer.length && crypto.timingSafeEqual(providedBuffer, expectedBuffer);
};

const buildReferenceCode = (userId) => {
    const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
    return `TOPUP-${userId}-${Date.now()}-${suffix}`;
};

const buildVnpayUrl = ({ amount, referenceCode, orderInfo, ipAddr }) =>
    gateway.buildVnpayUrl({ amount, referenceCode, orderInfo, ipAddr, returnUrl: VNPAY_RETURN_URL });

exports.createWalletTopup = async (req, res) => {
    try {
        const userId = req.user.user_id;
        const amount = Number(req.body.amount || 0);
        // The landlord picks one of the methods the admin enabled; an inactive or
        // deleted method (or one whose gateway is not configured) cannot be paid with.
        const method = String(req.body.method || 'vietqr').toLowerCase();
        const allowed = (await PaymentMethod.getActive()).some((row) => row.provider === method && isProviderConfigured(row.provider));
        if (!allowed) {
            return res.status(400).json({ message: 'Phương thức thanh toán này hiện không khả dụng. Vui lòng chọn phương thức khác.' });
        }
        const orderInfo = req.body.orderInfo || `Nạp tiền ví ${userId}`;
        if (!Number.isFinite(amount) || amount <= 0) {
            return res.status(400).json({ message: 'Số tiền nạp không hợp lệ' });
        }

        const referenceCode = buildReferenceCode(userId);
        const expiresAt = new Date(Date.now() + TOPUP_EXPIRE_MINUTES * 60 * 1000);
        let qrCodeUrl = null;
        let payUrl = null;
        let bank = null;
        let checkoutUrl = null;
        let formFields = null;

        let momoRaw = null;
        if (method === 'vnpay') {
            payUrl = buildVnpayUrl({ amount, referenceCode, orderInfo, ipAddr: req.ip?.replace('::ffff:', '') || '127.0.0.1' });
        } else if (method === 'momo') {
            const momo = await gateway.createMomoPayment({
                amount,
                orderId: referenceCode,
                orderInfo,
                redirectUrl: MOMO_REDIRECT_URL,
                ipnUrl: MOMO_IPN_URL,
            });
            if (momo.resultCode !== 0) {
                return res.status(400).json({ message: momo.message || 'MoMo từ chối yêu cầu thanh toán' });
            }
            payUrl = momo.payUrl || momo.deeplink || momo.shortLink || null;
            qrCodeUrl = momo.qrCodeUrl || null;
            momoRaw = momo;
        } else {
            // 'vietqr' — SePay's hosted BANK_TRANSFER checkout replaces our own
            // static QR image + heuristic bank-statement matching below.
            const checkout = gateway.buildSepayCheckout({
                orderInvoiceNumber: referenceCode,
                amount,
                orderDescription: orderInfo,
                successUrl: `${SERVER_BASE_URL}/api/wallet-topups/topup/sepay-return?ref=${encodeURIComponent(referenceCode)}`,
                errorUrl: `${FRONTEND_URL}/payment/vnpay-return?scope=wallet&provider=sepay&status=failed&txnRef=${encodeURIComponent(referenceCode)}`,
                cancelUrl: `${FRONTEND_URL}/payment/vnpay-return?scope=wallet&provider=sepay&status=failed&txnRef=${encodeURIComponent(referenceCode)}`,
            });
            checkoutUrl = checkout.checkoutUrl;
            formFields = checkout.formFields;
        }

        const topupId = await WalletTopup.create({
            user_id: userId,
            amount,
            payment_method: ['vnpay', 'momo'].includes(method) ? method : 'vietqr',
            reference_code: referenceCode,
            bank_code: method === 'vnpay' ? 'VNPAY' : method === 'momo' ? 'MOMO' : 'SEPAY',
            bank_account: ['vnpay', 'momo'].includes(method) ? '' : '',
            bank_name: method === 'vnpay' ? 'VNPAY' : method === 'momo' ? 'MOMO' : 'SePay',
            account_name: method === 'vnpay' ? 'VNPAY' : method === 'momo' ? 'MOMO' : 'SePay',
            qr_code_url: qrCodeUrl,
        });

        return res.json({
            topupId,
            amount,
            method,
            referenceCode,
            qrCodeUrl,
            payUrl,
            bank,
            checkoutUrl,
            formFields,
            transferContent: referenceCode,
            expiresAt,
            status: 'pending',
            ...(momoRaw ? { raw: momoRaw } : {}),
        });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: error.message || 'Lỗi tạo yêu cầu nạp tiền' });
    }
};

exports.getWalletTopup = async (req, res) => {
    try {
        const { id } = req.params;
        const topup = await WalletTopup.getById(id);
        if (!topup || topup.user_id !== req.user.user_id) {
            return res.status(404).json({ message: 'Không tìm thấy yêu cầu nạp tiền' });
        }
        return res.json(topup);
    } catch (error) {
        res.status(500).json({ message: error.message || 'Lỗi lấy trạng thái nạp tiền' });
    }
};

const applyTopupMatch = async ({ topupId, bankRef, description }) => {
    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();
        const [lockRows] = await connection.execute(
            `SELECT topup_id, status, user_id, amount, created_at
             FROM wallet_topups
             WHERE topup_id = ? FOR UPDATE`,
            [topupId]
        );
        const topup = lockRows[0];
        if (!topup || !['pending', 'matched'].includes(topup.status) || !bankRef) {
            await connection.rollback();
            return false;
        }
        if (new Date(topup.created_at).getTime() < Date.now() - TOPUP_MATCH_WINDOW_MINUTES * 60 * 1000) {
            await connection.execute('UPDATE wallet_topups SET status = \'expired\' WHERE topup_id = ?', [topup.topup_id]);
            await connection.commit();
            return false;
        }
        if (bankRef) {
            const [usedRefs] = await connection.execute(
                'SELECT topup_id FROM wallet_topups WHERE matched_bank_ref = ? AND topup_id <> ? LIMIT 1 FOR UPDATE',
                [String(bankRef), topup.topup_id]
            );
            if (usedRefs.length) {
                await connection.rollback();
                return false;
            }
        }

        await connection.execute('UPDATE users SET wallet_balance = wallet_balance + ? WHERE user_id = ?', [topup.amount, topup.user_id]);
        // wallet_topups itself (matched_bank_ref/matched_description/matched_at/credited_at)
        // is the full audit trail for this match — no separate transactions row needed.
        await connection.execute(
            `UPDATE wallet_topups
             SET status = 'credited', matched_bank_ref = ?, matched_description = ?, matched_at = NOW(), credited_at = NOW()
             WHERE topup_id = ?`,
            [String(bankRef || ''), String(description || ''), topup.topup_id]
        );
        await connection.commit();
        return true;
    } catch (e) {
        await connection.rollback();
        throw e;
    } finally {
        connection.release();
    }
};

const extractDescription = (tx) => String(tx.description || tx.transferContent || tx.memo || tx.content || '').trim();

// Used by the SePay IPN. applyTopupMatch locks the row, so a repeated
// notification (or the browser return arriving first) cannot credit twice.
exports.creditSepayPayment = async ({ referenceCode, amount, bankRef }) => {
    const topup = await WalletTopup.findByReference(referenceCode);
    if (!topup || topup.payment_method !== 'vietqr') return 'not_found';
    if (Number(topup.amount) !== amount) return 'amount_mismatch';
    if (topup.status === 'credited') return 'credited';
    if (await applyTopupMatch({ topupId: topup.topup_id, bankRef, description: `SEPAY ${referenceCode}` })) return 'credited';
    const latest = await WalletTopup.findByReference(referenceCode);
    return latest?.status === 'credited' ? 'credited' : 'not_applied';
};

exports.receiveTopupWebhook = async (req, res) => {
    try {
        if (!isValidWebhookSignature(req)) {
            return res.status(401).json({ message: 'Webhook signature không hợp lệ' });
        }
        const payload = req.body || {};
        const transactions = Array.isArray(payload.transactions)
            ? payload.transactions
            : Array.isArray(payload.data)
                ? payload.data
                : Array.isArray(payload)
                    ? payload
                    : [];

        const matched = [];
        for (const tx of transactions) {
            const description = extractDescription(tx).toUpperCase();
            const amount = Number(tx.amount || tx.tranAmount || 0);
            const bankRef = tx.id || tx.transactionId || tx.ref || tx.reference || '';

            if (!description || !bankRef || !Number.isFinite(amount) || amount <= 0) continue;

            const [candidates] = await db.execute(
                `SELECT * FROM wallet_topups
                 WHERE status IN ('pending', 'matched')
                   AND payment_method = 'vietqr'
                   AND amount = ?
                   AND created_at >= (NOW() - INTERVAL ? MINUTE)
                 ORDER BY created_at DESC`,
                [amount, TOPUP_MATCH_WINDOW_MINUTES]
            );

            for (const topup of candidates) {
                if (description.includes(topup.reference_code.toUpperCase())) {
                    const applied = await applyTopupMatch({
                        topupId: topup.topup_id,
                        bankRef,
                        description,
                    });
                    if (applied) {
                        matched.push({ topupId: topup.topup_id, referenceCode: topup.reference_code, amount: topup.amount });
                        break;
                    }
                }
            }
        }

        return res.json({ success: true, matchedCount: matched.length, matched });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: error.message || 'Lỗi xử lý webhook đối soát' });
    }
};

exports.pollWalletTopups = async (req, res) => {
    try {
        const topups = await WalletTopup.getPending(50);
        const matched = [];
        const apiUrl = process.env.BANK_RECONCILIATION_API_URL;
        if (!apiUrl) {
            return res.json({ success: true, matchedCount: 0, matched: [], note: 'BANK_RECONCILIATION_API_URL not configured' });
        }

        for (const topup of topups) {
            const response = await axios.get(apiUrl, {
                params: { account: TECHCOMBANK_ACCOUNT, q: topup.reference_code, amount: topup.amount },
                timeout: 15000,
            });

            const transactions = Array.isArray(response.data?.transactions)
                ? response.data.transactions
                : Array.isArray(response.data)
                    ? response.data
                    : [];

            if (topup.payment_method !== 'vietqr') continue;
            const hit = transactions.find((tx) => {
                const desc = extractDescription(tx).toUpperCase();
                const amount = Number(tx.amount || tx.tranAmount || 0);
                return Boolean(tx.id || tx.transactionId || tx.ref) && desc.includes(topup.reference_code.toUpperCase()) && amount === Number(topup.amount);
            });

            if (!hit) continue;
            const applied = await applyTopupMatch({
                topupId: topup.topup_id,
                bankRef: hit.id || hit.transactionId || hit.ref || '',
                description: extractDescription(hit),
            });
            if (applied) matched.push({ topupId: topup.topup_id, referenceCode: topup.reference_code, amount: topup.amount });
        }

        res.json({ success: true, matchedCount: matched.length, matched });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: error.message || 'Lỗi polling đối soát' });
    }
};

exports.debugWalletTopupReconciliation = async (req, res) => {
    try {
        const { referenceCode, amount, description, payload } = req.body || {};
        const debugDescription = String(description || payload?.description || payload?.transferContent || payload?.memo || '').trim();
        const debugAmount = Number(amount || payload?.amount || payload?.tranAmount || 0);
        const reference = String(referenceCode || payload?.referenceCode || payload?.reference || '').trim();

        const [recentTopups] = await db.execute(
            `SELECT topup_id, user_id, amount, reference_code, status, created_at, matched_bank_ref, matched_description
             FROM wallet_topups
             WHERE user_id = ?
             ORDER BY created_at DESC
             LIMIT 20`,
            [req.user.user_id]
        );

        let match = null;
        if (reference || debugDescription) {
            const candidates = recentTopups.filter((t) => {
                const amountOk = debugAmount ? Number(t.amount) === debugAmount : true;
                const refOk = reference ? t.reference_code.toUpperCase() === reference.toUpperCase() : true;
                const descOk = debugDescription ? debugDescription.toUpperCase().includes(t.reference_code.toUpperCase()) : true;
                return amountOk && refOk && descOk;
            });
            match = candidates[0] || null;
        }

        res.json({
            success: true,
            config: {
                account: TECHCOMBANK_ACCOUNT,
                bankCode: TECHCOMBANK_BANK_CODE,
                reconciliationApiConfigured: Boolean(process.env.BANK_RECONCILIATION_API_URL),
            },
            input: { referenceCode: reference || null, amount: debugAmount || null, description: debugDescription || null },
            recentTopups,
            matchedTopup: match,
            wouldMatch: Boolean(match),
            reason: match
                ? 'Matched by reference/description/amount'
                : 'No local topup matched the provided sample data',
        });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: error.message || 'Lỗi debug đối soát' });
    }
};

// ─── VNPAY Handlers ──────────────────────────────────────────────────────────

const verifyVnpaySign = (query) => {
    if (!VNPAY_HASH_SECRET) return false;
    const secureHash = query.vnp_SecureHash;
    const signData = { ...query };
    delete signData.vnp_SecureHash;
    delete signData.vnp_SecureHashType;
    // Sort keys, then URL-encode values (matches VNPAY signing method)
    const sorted = Object.keys(signData).sort();
    const queryStr = sorted
        .map(k => `${k}=${encodeURIComponent(signData[k]).replace(/%20/g, '+')}`)
        .join('&');
    const hash = crypto.createHmac('sha512', VNPAY_HASH_SECRET).update(Buffer.from(queryStr, 'utf-8')).digest('hex');
    return hash === secureHash;
};

/**
 * GET /api/wallet-topups/topup/vnpay-return
 * VNPAY redirects user back to this URL after payment.
 * We redirect the browser to the frontend result page.
 */
exports.vnpayReturn = async (req, res) => {
    try {
        const query = req.query;
        const isValid = verifyVnpaySign(query);
        const responseCode = query.vnp_ResponseCode;
        const txnRef = query.vnp_TxnRef;
        const amount = Math.round(Number(query.vnp_Amount || 0) / 100);
        const transactionNo = query.vnp_TransactionNo || '';
        const frontendBase = process.env.FRONTEND_URL || 'http://localhost:5173';

        if (isValid && responseCode === '00') {
            // Try to credit the topup immediately
            try {
                const topup = await WalletTopup.findByReference(txnRef);
                if (topup && topup.payment_method === 'vnpay' && Number(topup.amount) === amount && transactionNo && topup.status !== 'credited') {
                    await applyTopupMatch({
                        topupId: topup.topup_id,
                        bankRef: transactionNo,
                        description: `VNPAY ${txnRef}`,
                    });
                }
            } catch (e) {
                console.error('[vnpayReturn] applyTopupMatch error:', e.message);
            }
            return res.redirect(
                `${frontendBase}/payment/vnpay-return?status=success&txnRef=${encodeURIComponent(txnRef)}&amount=${amount}&transactionNo=${encodeURIComponent(transactionNo)}`
            );
        }

        return res.redirect(
            `${frontendBase}/payment/vnpay-return?status=failed&txnRef=${encodeURIComponent(txnRef)}&responseCode=${responseCode}`
        );
    } catch (error) {
        console.error('[vnpayReturn]', error);
        const frontendBase = process.env.FRONTEND_URL || 'http://localhost:5173';
        return res.redirect(`${frontendBase}/payment/vnpay-return?status=error`);
    }
};

/**
 * GET /api/wallet-topups/topup/vnpay-ipn
 * VNPAY server calls this URL to confirm payment result (IPN).
 */
exports.vnpayIpn = async (req, res) => {
    try {
        const query = req.query;
        const isValid = verifyVnpaySign(query);
        if (!isValid) {
            return res.json({ RspCode: '97', Message: 'Invalid signature' });
        }

        const responseCode = query.vnp_ResponseCode;
        const txnRef = query.vnp_TxnRef;
        const vnpAmount = Math.round(Number(query.vnp_Amount || 0) / 100);
        const transactionNo = query.vnp_TransactionNo || '';

        const topup = await WalletTopup.findByReference(txnRef);
        if (!topup || topup.payment_method !== 'vnpay') {
            return res.json({ RspCode: '01', Message: 'Order not found' });
        }
        if (Number(topup.amount) !== vnpAmount) {
            return res.json({ RspCode: '04', Message: 'Invalid amount' });
        }
        if (topup.status === 'credited') {
            return res.json({ RspCode: '02', Message: 'Order already confirmed' });
        }

        if (responseCode === '00') {
            if (!transactionNo) return res.json({ RspCode: '04', Message: 'Missing transaction reference' });
            const applied = await applyTopupMatch({
                topupId: topup.topup_id,
                bankRef: transactionNo,
                description: `VNPAY IPN ${txnRef}`,
            });
            return res.json(applied
                ? { RspCode: '00', Message: 'Confirm success' }
                : { RspCode: '02', Message: 'Order not eligible for credit' });
        }

        // Payment failed — mark expired
        await WalletTopup.markExpired(topup.topup_id);
        return res.json({ RspCode: '00', Message: 'Confirm success' });
    } catch (error) {
        console.error('[vnpayIpn]', error);
        return res.json({ RspCode: '99', Message: 'Unknown error' });
    }
};

/**
 * POST /api/wallet-topups/topup/momo-ipn
 * MoMo server calls this URL to confirm payment result (IPN).
 */
exports.momoIpn = async (req, res) => {
    try {
        const body = req.body || {};
        if (!gateway.verifyMomoIpnSignature(body)) {
            return res.status(400).json({ message: 'Invalid signature' });
        }

        const { orderId, amount, resultCode, transId } = body;
        const topup = await WalletTopup.findByReference(orderId);
        if (!topup || topup.payment_method !== 'momo') {
            return res.status(404).json({ message: 'Order not found' });
        }
        if (Number(topup.amount) !== Number(amount)) {
            return res.status(400).json({ message: 'Invalid amount' });
        }
        if (topup.status === 'credited') {
            return res.json({ message: 'Order already confirmed' });
        }

        if (Number(resultCode) === 0) {
            await applyTopupMatch({
                topupId: topup.topup_id,
                bankRef: String(transId),
                description: `MOMO IPN ${orderId}`,
            });
        } else {
            await WalletTopup.markExpired(topup.topup_id);
        }
        return res.json({ message: 'Confirm success' });
    } catch (error) {
        console.error('[momoIpn]', error);
        return res.status(500).json({ message: 'IPN error' });
    }
};

/**
 * GET /api/wallet-topups/topup/sepay-return
 * SePay redirects the browser here after a hosted checkout completes.
 * We confirm the real status server-side via order.retrieve() before
 * crediting — the redirect itself carries no verifiable signature.
 */
exports.sepayReturn = async (req, res) => {
    const referenceCode = String(req.query.ref || '');
    try {
        const topup = await WalletTopup.findByReference(referenceCode);
        if (!topup || topup.payment_method !== 'vietqr') {
            return res.redirect(`${FRONTEND_URL}/payment/vnpay-return?scope=wallet&provider=sepay&status=error&txnRef=${encodeURIComponent(referenceCode)}`);
        }
        if (topup.status === 'credited') {
            return res.redirect(`${FRONTEND_URL}/payment/vnpay-return?scope=wallet&provider=sepay&status=success&txnRef=${encodeURIComponent(referenceCode)}&amount=${topup.amount}`);
        }

        const orderData = await gateway.retrieveSepayOrder(referenceCode);
        const orderAmount = gateway.sepayOrderAmount(orderData);
        if (gateway.isSepayOrderPaid(orderData) && orderAmount === Number(topup.amount)) {
            await applyTopupMatch({
                topupId: topup.topup_id,
                bankRef: String(orderData.transaction_id || orderData.id || referenceCode),
                description: `SEPAY ${referenceCode}`,
            });
            return res.redirect(`${FRONTEND_URL}/payment/vnpay-return?scope=wallet&provider=sepay&status=success&txnRef=${encodeURIComponent(referenceCode)}&amount=${topup.amount}`);
        }
        return res.redirect(`${FRONTEND_URL}/payment/vnpay-return?scope=wallet&provider=sepay&status=failed&txnRef=${encodeURIComponent(referenceCode)}`);
    } catch (error) {
        console.error('[sepayReturn]', error);
        return res.redirect(`${FRONTEND_URL}/payment/vnpay-return?scope=wallet&provider=sepay&status=error&txnRef=${encodeURIComponent(referenceCode)}`);
    }
};
