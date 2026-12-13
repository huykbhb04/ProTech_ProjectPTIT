// SePay Payment Gateway IPN: SePay calls this server when an order is paid, so
// the money is recorded even if the payer never returns to the website.
// https://developer.sepay.vn/en/cong-thanh-toan/IPN
const gateway = require('../services/paymentGateway');
const { creditSepayPayment: creditWalletTopup } = require('./walletTopupController');
const { creditSepayPayment: creditBillPayment } = require('./billPaymentController');

// SePay allows one IPN URL per merchant, so wallet top-ups and bill payments
// share it and are told apart by the invoice number.
const STATUS_BY_OUTCOME = { credited: 200, not_found: 404, amount_mismatch: 400, not_applied: 409 };

exports.receiveSepayIpn = async (req, res) => {
    if (!gateway.isValidSepayIpnSecret(req.get('x-secret-key'))) {
        return res.status(401).json({ success: false, message: 'Unauthorized' });
    }

    const { notification_type: type, order, transaction } = req.body || {};
    const referenceCode = String(order?.order_invoice_number || '');
    if (type !== 'ORDER_PAID') {
        console.warn(`[sepay-ipn] ignored ${type} for ${referenceCode}`);
        return res.json({ success: true });
    }

    const amount = Number(order?.order_amount);
    if (!referenceCode || !(amount > 0)) {
        return res.status(400).json({ success: false, message: 'Invalid order' });
    }

    try {
        const credit = referenceCode.startsWith('BILLPAY-') ? creditBillPayment : creditWalletTopup;
        const outcome = await credit({
            referenceCode,
            amount,
            bankRef: String(transaction?.transaction_id || transaction?.id || referenceCode),
        });
        if (outcome !== 'credited') console.warn(`[sepay-ipn] ${referenceCode}: ${outcome}`);
        return res.status(STATUS_BY_OUTCOME[outcome]).json({ success: outcome === 'credited' });
    } catch (error) {
        console.error('[sepay-ipn]', error);
        return res.status(500).json({ success: false });
    }
};
