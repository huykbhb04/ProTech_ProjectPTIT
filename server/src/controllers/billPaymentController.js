const crypto = require('crypto');
const axios = require('axios');
const db = require('../config/database');
const Bill = require('../models/billModel');
const BillPaymentIntent = require('../models/billPaymentIntentModel');
const gateway = require('../services/paymentGateway');
const { getUserId } = require('../middleware/ownershipMiddleware');

const BILLPAY_EXPIRE_MINUTES = Number(process.env.BILLPAY_EXPIRE_MINUTES || 30);
const BILLPAY_MATCH_WINDOW_MINUTES = Number(process.env.BILLPAY_MATCH_WINDOW_MINUTES || 1440);
const BILLPAY_WEBHOOK_SECRET = process.env.BILLPAY_WEBHOOK_SECRET || process.env.WALLET_WEBHOOK_SECRET || '';
const VNPAY_RETURN_URL = process.env.BILLPAY_VNPAY_RETURN_URL || 'http://localhost:5000/api/bill-payments/vnpay-return';
const MOMO_REDIRECT_URL = process.env.BILLPAY_MOMO_REDIRECT_URL || 'http://localhost:5173/tenant/bills';
const MOMO_IPN_URL = process.env.BILLPAY_MOMO_IPN_URL || 'http://localhost:5000/api/bill-payments/momo-ipn';
const SERVER_BASE_URL = process.env.SERVER_BASE_URL || 'http://localhost:5000';
const FRONTEND_URL = process.env.FRONTEND_URL || 'http://localhost:5173';

// Tenant rent money for gateway-confirmed methods (VietQR/VNPay/MoMo here all
// settle to the platform's own merchant accounts, same as wallet top-up) is
// credited to the landlord's wallet_balance on match — the landlord withdraws
// it from there, same as any other wallet credit. This is what lets us reuse
// the existing bank-reconciliation webhook/poller (it only ever watches the
// platform's own account), instead of needing per-landlord bank access.

const buildReferenceCode = (tenantId) => {
    const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
    return `BILLPAY-${tenantId}-${Date.now()}-${suffix}`;
};

const isValidWebhookSignature = (req) => {
    if (!BILLPAY_WEBHOOK_SECRET) return false;
    const provided = req.get('x-wallet-signature') || req.get('x-webhook-signature') || '';
    if (!provided) return false;
    if (!Buffer.isBuffer(req.rawBody)) return false;
    const expected = crypto.createHmac('sha256', BILLPAY_WEBHOOK_SECRET).update(req.rawBody).digest('hex');
    const providedBuffer = Buffer.from(String(provided).trim().toLowerCase(), 'utf8');
    const expectedBuffer = Buffer.from(expected, 'utf8');
    return providedBuffer.length === expectedBuffer.length && crypto.timingSafeEqual(providedBuffer, expectedBuffer);
};

const extractDescription = (tx) => String(tx.description || tx.transferContent || tx.memo || tx.content || '').trim();

const billPaymentMethodForBill = (intentMethod) => (intentMethod === 'vietqr' ? 'qr' : intentMethod);

exports.createBillPayment = async (req, res) => {
    try {
        const tenantId = getUserId(req.user);
        const method = ['vnpay', 'momo'].includes(req.body.method) ? req.body.method : 'vietqr';
        let requestedIds = null;
        if (req.body.bill_ids) {
            try {
                const parsed = typeof req.body.bill_ids === 'string' ? JSON.parse(req.body.bill_ids) : req.body.bill_ids;
                if (Array.isArray(parsed) && parsed.length > 0) requestedIds = parsed;
            } catch {
                return res.status(400).json({ message: 'Danh sách hóa đơn không hợp lệ.' });
            }
        }

        const payable = await Bill.getPayableBillsForTenant(tenantId, requestedIds);
        if (!payable.length) {
            return res.status(400).json({ message: 'Không có hóa đơn nào cần thanh toán.' });
        }

        const totalAmount = payable.reduce((sum, b) => sum + parseFloat(b.total_amount || 0), 0);
        const billIds = payable.map((b) => b.bill_id);
        const referenceCode = buildReferenceCode(tenantId);
        const orderInfo = `Thanh toan hoa don ${referenceCode}`;

        let qrCodeUrl = null;
        let payUrl = null;
        let bank = null;
        let momoRaw = null;
        let checkoutUrl = null;
        let formFields = null;

        if (method === 'vnpay') {
            payUrl = gateway.buildVnpayUrl({
                amount: totalAmount,
                referenceCode,
                orderInfo,
                ipAddr: req.ip?.replace('::ffff:', '') || '127.0.0.1',
                returnUrl: VNPAY_RETURN_URL,
            });
        } else if (method === 'momo') {
            const momo = await gateway.createMomoPayment({
                amount: totalAmount,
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
            // static QR image + heuristic bank-statement matching.
            const checkout = gateway.buildSepayCheckout({
                orderInvoiceNumber: referenceCode,
                amount: totalAmount,
                orderDescription: orderInfo,
                successUrl: `${SERVER_BASE_URL}/api/bill-payments/sepay-return?ref=${encodeURIComponent(referenceCode)}`,
                errorUrl: `${FRONTEND_URL}/payment/vnpay-return?scope=bill&provider=sepay&status=failed&txnRef=${encodeURIComponent(referenceCode)}`,
                cancelUrl: `${FRONTEND_URL}/payment/vnpay-return?scope=bill&provider=sepay&status=failed&txnRef=${encodeURIComponent(referenceCode)}`,
            });
            checkoutUrl = checkout.checkoutUrl;
            formFields = checkout.formFields;
        }

        const expiresAt = new Date(Date.now() + BILLPAY_EXPIRE_MINUTES * 60 * 1000);
        const intentId = await BillPaymentIntent.create({
            tenant_id: tenantId,
            bill_ids: billIds,
            method,
            amount: totalAmount,
            reference_code: referenceCode,
            expires_at: expiresAt,
        });

        return res.json({
            intentId,
            amount: totalAmount,
            method,
            referenceCode,
            billIds,
            billCount: billIds.length,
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
        res.status(500).json({ message: error.message || 'Lỗi tạo yêu cầu thanh toán' });
    }
};

exports.getBillPaymentStatus = async (req, res) => {
    try {
        const intent = await BillPaymentIntent.getById(req.params.id);
        if (!intent || intent.tenant_id !== getUserId(req.user)) {
            return res.status(404).json({ message: 'Không tìm thấy yêu cầu thanh toán' });
        }
        return res.json(intent);
    } catch (error) {
        res.status(500).json({ message: error.message || 'Lỗi lấy trạng thái thanh toán' });
    }
};

const applyBillPaymentMatch = async ({ intentId, bankRef, description }) => {
    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();
        const [lockRows] = await connection.execute(
            `SELECT * FROM bill_payment_intents WHERE intent_id = ? FOR UPDATE`,
            [intentId]
        );
        const intent = lockRows[0];
        if (!intent || !['pending', 'matched'].includes(intent.status) || !bankRef) {
            await connection.rollback();
            return false;
        }
        if (new Date(intent.created_at).getTime() < Date.now() - BILLPAY_MATCH_WINDOW_MINUTES * 60 * 1000) {
            await connection.execute("UPDATE bill_payment_intents SET status = 'expired' WHERE intent_id = ?", [intent.intent_id]);
            await connection.commit();
            return false;
        }
        const [usedRefs] = await connection.execute(
            'SELECT intent_id FROM bill_payment_intents WHERE matched_bank_ref = ? AND intent_id <> ? LIMIT 1 FOR UPDATE',
            [String(bankRef), intent.intent_id]
        );
        if (usedRefs.length) {
            await connection.rollback();
            return false;
        }

        const billIds = JSON.parse(intent.bill_ids);
        const placeholders = billIds.map(() => '?').join(',');
        const [bills] = await connection.execute(
            `SELECT b.bill_id, b.total_amount, bld.landlord_id
             FROM bills b
             JOIN rooms r ON b.room_id = r.room_id
             JOIN buildings bld ON r.building_id = bld.building_id
             WHERE b.bill_id IN (${placeholders})
               AND b.status IN ('confirmed', 'overdue')
             FOR UPDATE`,
            billIds
        );
        if (!bills.length) {
            await connection.rollback();
            return false;
        }

        const paymentMethod = billPaymentMethodForBill(intent.method);
        const billIdPlaceholders = bills.map(() => '?').join(',');
        await connection.execute(
            `UPDATE bills
             SET status = 'paid', paid_at = NOW(), confirmed_at = NOW(),
                 payment_method = ?, transaction_ref = ?, is_auto_approved = 1
             WHERE bill_id IN (${billIdPlaceholders})`,
            [paymentMethod, String(bankRef), ...bills.map((b) => b.bill_id)]
        );

        const byLandlord = new Map();
        for (const b of bills) {
            byLandlord.set(b.landlord_id, (byLandlord.get(b.landlord_id) || 0) + Number(b.total_amount));
        }
        for (const [landlordId, amount] of byLandlord) {
            await connection.execute('UPDATE users SET wallet_balance = wallet_balance + ? WHERE user_id = ?', [amount, landlordId]);
        }

        await connection.execute(
            `UPDATE bill_payment_intents
             SET status = 'credited', matched_bank_ref = ?, matched_description = ?, matched_at = NOW(), credited_at = NOW()
             WHERE intent_id = ?`,
            [String(bankRef || ''), String(description || ''), intent.intent_id]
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

// Used by the SePay IPN. applyBillPaymentMatch locks the row, so a repeated
// notification (or the browser return arriving first) cannot pay twice.
exports.creditSepayPayment = async ({ referenceCode, amount, bankRef }) => {
    const intent = await BillPaymentIntent.findByReference(referenceCode);
    if (!intent || intent.method !== 'vietqr') return 'not_found';
    if (Number(intent.amount) !== amount) return 'amount_mismatch';
    if (intent.status === 'credited') return 'credited';
    if (await applyBillPaymentMatch({ intentId: intent.intent_id, bankRef, description: `SEPAY ${referenceCode}` })) return 'credited';
    const latest = await BillPaymentIntent.findByReference(referenceCode);
    return latest?.status === 'credited' ? 'credited' : 'not_applied';
};

exports.receiveBillPaymentWebhook = async (req, res) => {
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
                `SELECT * FROM bill_payment_intents
                 WHERE status IN ('pending', 'matched')
                   AND method = 'vietqr'
                   AND amount = ?
                   AND created_at >= (NOW() - INTERVAL ? MINUTE)
                 ORDER BY created_at DESC`,
                [amount, BILLPAY_MATCH_WINDOW_MINUTES]
            );

            for (const intent of candidates) {
                if (description.includes(intent.reference_code.toUpperCase())) {
                    const applied = await applyBillPaymentMatch({ intentId: intent.intent_id, bankRef, description });
                    if (applied) {
                        matched.push({ intentId: intent.intent_id, referenceCode: intent.reference_code, amount: intent.amount });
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

exports.pollBillPayments = async (req, res) => {
    try {
        const tenantId = getUserId(req.user);
        const intents = await BillPaymentIntent.getPending(50);
        const mine = intents.filter((i) => i.tenant_id === tenantId);
        const matched = [];
        const apiUrl = process.env.BANK_RECONCILIATION_API_URL;
        if (!apiUrl) {
            return res.json({ success: true, matchedCount: 0, matched: [], note: 'BANK_RECONCILIATION_API_URL not configured' });
        }

        for (const intent of mine) {
            if (intent.method !== 'vietqr') continue;
            const response = await axios.get(apiUrl, {
                params: { account: gateway.TECHCOMBANK_ACCOUNT, q: intent.reference_code, amount: intent.amount },
                timeout: 15000,
            });
            const transactions = Array.isArray(response.data?.transactions)
                ? response.data.transactions
                : Array.isArray(response.data) ? response.data : [];

            const hit = transactions.find((tx) => {
                const desc = extractDescription(tx).toUpperCase();
                const amount = Number(tx.amount || tx.tranAmount || 0);
                return Boolean(tx.id || tx.transactionId || tx.ref) && desc.includes(intent.reference_code.toUpperCase()) && amount === Number(intent.amount);
            });
            if (!hit) continue;
            const applied = await applyBillPaymentMatch({
                intentId: intent.intent_id,
                bankRef: hit.id || hit.transactionId || hit.ref || '',
                description: extractDescription(hit),
            });
            if (applied) matched.push({ intentId: intent.intent_id, referenceCode: intent.reference_code, amount: intent.amount });
        }

        res.json({ success: true, matchedCount: matched.length, matched });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: error.message || 'Lỗi polling đối soát' });
    }
};

exports.vnpayReturn = async (req, res) => {
    try {
        const query = req.query;
        const isValid = gateway.verifyVnpaySign(query);
        const responseCode = query.vnp_ResponseCode;
        const txnRef = query.vnp_TxnRef;
        const amount = Math.round(Number(query.vnp_Amount || 0) / 100);
        const transactionNo = query.vnp_TransactionNo || '';
        const frontendBase = process.env.FRONTEND_URL || 'http://localhost:5173';

        if (isValid && responseCode === '00') {
            try {
                const intent = await BillPaymentIntent.findByReference(txnRef);
                if (intent && intent.method === 'vnpay' && Number(intent.amount) === amount && transactionNo && intent.status !== 'credited') {
                    await applyBillPaymentMatch({ intentId: intent.intent_id, bankRef: transactionNo, description: `VNPAY ${txnRef}` });
                }
            } catch (e) {
                console.error('[billPayments/vnpayReturn] applyBillPaymentMatch error:', e.message);
            }
            return res.redirect(`${frontendBase}/payment/vnpay-return?scope=bill&status=success&txnRef=${encodeURIComponent(txnRef)}&amount=${amount}&transactionNo=${encodeURIComponent(transactionNo)}`);
        }
        return res.redirect(`${frontendBase}/payment/vnpay-return?scope=bill&status=failed&txnRef=${encodeURIComponent(txnRef)}&responseCode=${responseCode}`);
    } catch (error) {
        console.error('[billPayments/vnpayReturn]', error);
        const frontendBase = process.env.FRONTEND_URL || 'http://localhost:5173';
        return res.redirect(`${frontendBase}/payment/vnpay-return?scope=bill&status=error`);
    }
};

exports.vnpayIpn = async (req, res) => {
    try {
        const query = req.query;
        const isValid = gateway.verifyVnpaySign(query);
        if (!isValid) return res.json({ RspCode: '97', Message: 'Invalid signature' });

        const responseCode = query.vnp_ResponseCode;
        const txnRef = query.vnp_TxnRef;
        const vnpAmount = Math.round(Number(query.vnp_Amount || 0) / 100);
        const transactionNo = query.vnp_TransactionNo || '';

        const intent = await BillPaymentIntent.findByReference(txnRef);
        if (!intent || intent.method !== 'vnpay') return res.json({ RspCode: '01', Message: 'Order not found' });
        if (Number(intent.amount) !== vnpAmount) return res.json({ RspCode: '04', Message: 'Invalid amount' });
        if (intent.status === 'credited') return res.json({ RspCode: '02', Message: 'Order already confirmed' });

        if (responseCode === '00') {
            if (!transactionNo) return res.json({ RspCode: '04', Message: 'Missing transaction reference' });
            const applied = await applyBillPaymentMatch({ intentId: intent.intent_id, bankRef: transactionNo, description: `VNPAY IPN ${txnRef}` });
            return res.json(applied ? { RspCode: '00', Message: 'Confirm success' } : { RspCode: '02', Message: 'Order not eligible for credit' });
        }
        await BillPaymentIntent.markExpired(intent.intent_id);
        return res.json({ RspCode: '00', Message: 'Confirm success' });
    } catch (error) {
        console.error('[billPayments/vnpayIpn]', error);
        return res.json({ RspCode: '99', Message: 'Unknown error' });
    }
};

exports.momoIpn = async (req, res) => {
    try {
        const body = req.body || {};
        if (!gateway.verifyMomoIpnSignature(body)) {
            return res.status(400).json({ message: 'Invalid signature' });
        }
        const { orderId, amount, resultCode, transId } = body;
        const intent = await BillPaymentIntent.findByReference(orderId);
        if (!intent || intent.method !== 'momo') return res.status(404).json({ message: 'Order not found' });
        if (Number(intent.amount) !== Number(amount)) return res.status(400).json({ message: 'Invalid amount' });
        if (intent.status === 'credited') return res.json({ message: 'Order already confirmed' });

        if (Number(resultCode) === 0) {
            await applyBillPaymentMatch({ intentId: intent.intent_id, bankRef: String(transId), description: `MOMO IPN ${orderId}` });
        } else {
            await BillPaymentIntent.markExpired(intent.intent_id);
        }
        return res.json({ message: 'Confirm success' });
    } catch (error) {
        console.error('[billPayments/momoIpn]', error);
        return res.status(500).json({ message: 'IPN error' });
    }
};

/**
 * GET /api/bill-payments/sepay-return
 * SePay redirects the browser here after a hosted checkout completes.
 * We confirm the real status server-side via order.retrieve() before
 * crediting — the redirect itself carries no verifiable signature.
 */
exports.sepayReturn = async (req, res) => {
    const referenceCode = String(req.query.ref || '');
    try {
        const intent = await BillPaymentIntent.findByReference(referenceCode);
        if (!intent || intent.method !== 'vietqr') {
            return res.redirect(`${FRONTEND_URL}/payment/vnpay-return?scope=bill&provider=sepay&status=error&txnRef=${encodeURIComponent(referenceCode)}`);
        }
        if (intent.status === 'credited') {
            return res.redirect(`${FRONTEND_URL}/payment/vnpay-return?scope=bill&provider=sepay&status=success&txnRef=${encodeURIComponent(referenceCode)}&amount=${intent.amount}`);
        }

        const orderData = await gateway.retrieveSepayOrder(referenceCode);
        const orderAmount = gateway.sepayOrderAmount(orderData);
        if (gateway.isSepayOrderPaid(orderData) && orderAmount === Number(intent.amount)) {
            await applyBillPaymentMatch({
                intentId: intent.intent_id,
                bankRef: String(orderData.transaction_id || orderData.id || referenceCode),
                description: `SEPAY ${referenceCode}`,
            });
            return res.redirect(`${FRONTEND_URL}/payment/vnpay-return?scope=bill&provider=sepay&status=success&txnRef=${encodeURIComponent(referenceCode)}&amount=${intent.amount}`);
        }
        return res.redirect(`${FRONTEND_URL}/payment/vnpay-return?scope=bill&provider=sepay&status=failed&txnRef=${encodeURIComponent(referenceCode)}`);
    } catch (error) {
        console.error('[billPayments/sepayReturn]', error);
        return res.redirect(`${FRONTEND_URL}/payment/vnpay-return?scope=bill&provider=sepay&status=error&txnRef=${encodeURIComponent(referenceCode)}`);
    }
};
