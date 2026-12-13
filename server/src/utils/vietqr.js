// VietQR needs the bank's NAPAS BIN, while landlords type the bank name freely.
const BANKS = {
    970436: ['vietcombank', 'vcb'],
    970415: ['vietinbank', 'icb', 'ctg'],
    970418: ['bidv'],
    970405: ['agribank'],
    970407: ['techcombank', 'tcb'],
    970422: ['mb', 'mbbank'],
    970416: ['acb'],
    970432: ['vpbank'],
    970423: ['tpbank'],
    970403: ['sacombank'],
    970441: ['vib'],
    970443: ['shb'],
    970437: ['hdbank'],
    970448: ['ocb'],
    970426: ['msb'],
    970431: ['eximbank'],
    970449: ['lpbank', 'lienvietpostbank'],
    970440: ['seabank']
};

const findBankBin = (bankName) => {
    const words = String(bankName || '')
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter(Boolean);
    const candidates = [...words, words.join('')];
    const match = Object.entries(BANKS).find(([, names]) => names.some(name => candidates.includes(name)));
    return match ? match[0] : null;
};

// Returns null rather than a QR that could point at the wrong bank.
const buildVietQRUrl = ({ bank_name, bank_account_number, bank_account_name }, amount, description) => {
    const bin = findBankBin(bank_name);
    if (!bin || !bank_account_number) return null;
    return `https://img.vietqr.io/image/${bin}-${encodeURIComponent(bank_account_number)}-compact.png`
        + `?amount=${Math.round(Number(amount) || 0)}`
        + `&addInfo=${encodeURIComponent(description)}`
        + `&accountName=${encodeURIComponent(bank_account_name || '')}`;
};

module.exports = { findBankBin, buildVietQRUrl };
