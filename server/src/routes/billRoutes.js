const express = require('express');
const router = express.Router();
const billController = require('../controllers/billController');
const { protect, landlordOnly } = require('../middleware/authMiddleware');

// Tenant routes
router.get('/tenant/list', protect, billController.getTenantBills);
router.get('/tenant/summary', protect, billController.getTenantSummary);
router.get('/tenant/history', protect, billController.getTenantHistory);
router.put('/tenant/pay-cash', protect, billController.payWithCash);
router.get('/:id', protect, billController.getBillDetail);

// Landlord routes
router.get('/landlord/list', protect, landlordOnly, billController.getLandlordBills);
router.put('/:id/approve-payment', protect, landlordOnly, billController.approvePayment);
router.put('/:id/reject-cash', protect, landlordOnly, billController.rejectCashPayment);
router.put('/:id/mark-paid', protect, landlordOnly, billController.landlordMarkAsPaid);

// Invoice creation (landlord only)
router.post('/preview', protect, landlordOnly, billController.previewBill);
router.post('/create', protect, landlordOnly, billController.createBill);

// Editing and deleting an invoice that is not paid yet (landlord only)
router.post('/:id/preview', protect, landlordOnly, billController.previewBillEdit);
router.put('/:id', protect, landlordOnly, billController.updateBill);
router.delete('/:id', protect, landlordOnly, billController.deleteBill);

module.exports = router;
