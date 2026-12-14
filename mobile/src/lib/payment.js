// The same three gateways the website offers. The server marks the bills paid;
// the app only shows the checkout page and notices when it comes back.
export const METHODS = [
    { value: 'vietqr', label: 'VietQR' },
    { value: 'vnpay', label: 'VNPAY' },
    { value: 'momo', label: 'MoMo' },
];

const escape = value => String(value)
    .replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// SePay needs a real POST of its signed fields; VNPAY and MoMo give a link.
export const checkoutSource = ({ checkoutUrl, formFields, payUrl }) => {
    if (checkoutUrl && formFields) {
        const inputs = Object.entries(formFields)
            .map(([name, value]) => `<input type="hidden" name="${escape(name)}" value="${escape(value)}">`)
            .join('');
        return { html: `<!DOCTYPE html><form method="POST" action="${escape(checkoutUrl)}">${inputs}</form><script>document.forms[0].submit()</script>` };
    }
    return payUrl ? { uri: payUrl } : null;
};

// Only the final page counts. The server's own /api/bill-payments/... pages must
// load, because that is where the payment gets recorded.
export const paymentResult = url => {
    if (/\/payment\/vnpay-return\?/.test(url)) return /[?&]status=success(&|$)/.test(url) ? 'success' : 'failed';
    const momo = /[?&]orderId=BILLPAY-/.test(url) && url.match(/[?&]resultCode=(\d+)/);
    if (momo) return momo[1] === '0' ? 'success' : 'failed';
    return null;
};

export const isWebUrl = url => /^(https?:|about:|data:)/i.test(url);
