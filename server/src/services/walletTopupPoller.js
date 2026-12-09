const { reconcileTopups } = require('../controllers/walletTopupController');

const POLL_INTERVAL_MS = Number(process.env.WALLET_TOPUP_POLL_INTERVAL_MS || 300000);

const init = () => {
    setInterval(() => {
        reconcileTopups().catch((err) => console.error('[WalletTopupPoller]', err.message));
    }, POLL_INTERVAL_MS);
};

module.exports = { init };
