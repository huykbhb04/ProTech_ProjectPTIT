const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/authMiddleware');
const controller = require('../controllers/billPaymentController');

// Named sub-routes MUST come before /:id to avoid being captured as an id param
router.post('/create', protect, controller.createBillPayment);
router.post('/webhook', controller.receiveBillPaymentWebhook);
router.post('/poll', protect, controller.pollBillPayments);
router.get('/vnpay-return', controller.vnpayReturn);
router.get('/vnpay-ipn', controller.vnpayIpn);
router.post('/momo-ipn', controller.momoIpn);
router.get('/sepay-return', controller.sepayReturn);

// Parameterized route last
router.get('/:id', protect, controller.getBillPaymentStatus);

module.exports = router;
