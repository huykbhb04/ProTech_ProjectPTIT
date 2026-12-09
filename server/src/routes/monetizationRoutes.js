const express = require('express');
const router = express.Router();
const monetizationController = require('../controllers/monetizationController');
const { createWalletTopup } = require('../controllers/walletTopupController');
const { protect, landlordOnly } = require('../middleware/authMiddleware');

router.get('/packages', protect, monetizationController.getPackages);
router.get('/premium-services', protect, monetizationController.getPremiumServices);
router.get('/wallet', protect, landlordOnly, monetizationController.getWalletInfo);
router.get('/wallet/paginated', protect, landlordOnly, monetizationController.getWalletHistoryPaginated);
router.get('/listing-renewal-quote/:listingId', protect, landlordOnly, monetizationController.getRenewalQuote);
router.post('/wallet/topup', protect, landlordOnly, createWalletTopup);
router.post('/pay', protect, landlordOnly, monetizationController.processPayment);

module.exports = router;
