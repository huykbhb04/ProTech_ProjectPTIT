// Shared VietQR / VNPay / MoMo helpers — used by both wallet top-up
// (walletTopupController.js) and bill payment (billPaymentController.js)
// so the signing/verification logic exists in exactly one place.
const crypto = require('crypto');
const axios = require('axios');

const TECHCOMBANK_ACCOUNT = process.env.TECHCOMBANK_ACCOUNT || '1080938386';
const TECHCOMBANK_ACCOUNT_NAME = process.env.TECHCOMBANK_ACCOUNT_NAME || 'BUI DUC HUY';
const TECHCOMBANK_BANK_CODE = process.env.TECHCOMBANK_BANK_CODE || 'TCB';
const TECHCOMBANK_BANK_BIN = process.env.TECHCOMBANK_BANK_BIN || '970407';

const VNPAY_TMNCODE = (process.env.VNPAY_TMN_CODE || '').trim();
const VNPAY_HASH_SECRET = (process.env.VNPAY_HASH_SECRET || '').trim();
const VNPAY_URL = (process.env.VNPAY_URL || 'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html').trim();

const MOMO_PARTNER_CODE = process.env.MOMO_PARTNER_CODE || '';
const MOMO_ACCESS_KEY = process.env.MOMO_ACCESS_KEY || '';
const MOMO_SECRET_KEY = process.env.MOMO_SECRET_KEY || '';
const MOMO_ENDPOINT = process.env.MOMO_ENDPOINT || 'https://test-payment.momo.vn/v2/gateway/api/create';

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

const bankInfo = () => ({
    bankCode: TECHCOMBANK_BANK_CODE,
    bankName: 'Techcombank',
    accountNumber: TECHCOMBANK_ACCOUNT,
    accountName: TECHCOMBANK_ACCOUNT_NAME,
});

const buildVnpayUrl = ({ amount, referenceCode, orderInfo, ipAddr, returnUrl }) => {
    if (!VNPAY_TMNCODE || !VNPAY_HASH_SECRET) throw new Error('VNPay chưa được cấu hình');
    const pad = (n) => String(n).padStart(2, '0');
    const now = new Date();
    const createDate = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
    const expire = new Date(now.getTime() + 30 * 60 * 1000);
    const expireDate = `${expire.getFullYear()}${pad(expire.getMonth() + 1)}${pad(expire.getDate())}${pad(expire.getHours())}${pad(expire.getMinutes())}${pad(expire.getSeconds())}`;

    const params = {
        vnp_Version: '2.1.0',
        vnp_Command: 'pay',
        vnp_TmnCode: VNPAY_TMNCODE,
        vnp_Amount: String(Math.round(amount * 100)),
        vnp_CurrCode: 'VND',
        vnp_TxnRef: referenceCode,
        vnp_OrderInfo: orderInfo || `Thanh toan ${referenceCode}`,
        vnp_OrderType: 'other',
        vnp_Locale: 'vn',
        vnp_ReturnUrl: returnUrl,
        vnp_IpAddr: ipAddr || '127.0.0.1',
        vnp_CreateDate: createDate,
        vnp_ExpireDate: expireDate,
    };
    const sorted = Object.keys(params).sort();
    const signData = sorted.map((k) => `${k}=${encodeURIComponent(params[k]).replace(/%20/g, '+')}`).join('&');
    const secureHash = crypto.createHmac('sha512', VNPAY_HASH_SECRET).update(Buffer.from(signData, 'utf-8')).digest('hex');
    return `${VNPAY_URL}?${signData}&vnp_SecureHash=${secureHash}`;
};

const verifyVnpaySign = (query) => {
    const { vnp_SecureHash, vnp_SecureHashType, ...rest } = query;
    if (!vnp_SecureHash) return false;
    const sorted = Object.keys(rest).sort();
    const signData = sorted
        .filter((k) => rest[k] !== undefined && rest[k] !== null && rest[k] !== '')
        .map((k) => `${k}=${encodeURIComponent(rest[k]).replace(/%20/g, '+')}`)
        .join('&');
    const hash = crypto.createHmac('sha512', VNPAY_HASH_SECRET).update(Buffer.from(signData, 'utf-8')).digest('hex');
    return hash === vnp_SecureHash;
};

const createMomoPayment = async ({ amount, orderId, orderInfo, redirectUrl, ipnUrl }) => {
    if (!MOMO_PARTNER_CODE || !MOMO_ACCESS_KEY || !MOMO_SECRET_KEY) {
        throw new Error('MoMo chưa được cấu hình');
    }
    const requestId = `${orderId}-${Date.now()}`;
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

// MoMo IPN body carries its own `signature` field, built from a fixed set
// of response fields (see MoMo docs §IPN) — distinct from the request signature above.
const verifyMomoIpnSignature = (body) => {
    if (!MOMO_SECRET_KEY || !body?.signature) return false;
    const {
        partnerCode, orderId, requestId, amount, orderInfo, orderType,
        transId, resultCode, message, payType, responseTime, extraData,
    } = body;
    const rawSignature = `accessKey=${MOMO_ACCESS_KEY}&amount=${amount}&extraData=${extraData || ''}&message=${message}&orderId=${orderId}&orderInfo=${orderInfo}&orderType=${orderType}&partnerCode=${partnerCode}&payType=${payType}&requestId=${requestId}&responseTime=${responseTime}&resultCode=${resultCode}&transId=${transId}`;
    const expected = crypto.createHmac('sha256', MOMO_SECRET_KEY).update(rawSignature).digest('hex');
    return expected === body.signature;
};

module.exports = {
    TECHCOMBANK_ACCOUNT,
    TECHCOMBANK_ACCOUNT_NAME,
    TECHCOMBANK_BANK_CODE,
    TECHCOMBANK_BANK_BIN,
    buildVietQrUrl,
    bankInfo,
    buildVnpayUrl,
    verifyVnpaySign,
    createMomoPayment,
    verifyMomoIpnSignature,
    isVnpayConfigured: () => Boolean(VNPAY_TMNCODE && VNPAY_HASH_SECRET),
    isMomoConfigured: () => Boolean(MOMO_PARTNER_CODE && MOMO_ACCESS_KEY && MOMO_SECRET_KEY),
};
