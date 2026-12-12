const express = require('express');
const router = express.Router();
const bookingController = require('../controllers/bookingController');
const { protect, landlordOnly } = require('../middleware/authMiddleware');

router.post('/', protect, bookingController.createBooking);
router.post('/landlord-create', protect, landlordOnly, bookingController.createByLandlord);
router.get('/landlord', protect, landlordOnly, bookingController.getLandlordBookings);
router.get('/tenant', protect, bookingController.getTenantBookings);
router.get('/user-status/:roomId', protect, bookingController.checkUserRoomStatus);
router.put('/:id/confirm', protect, landlordOnly, bookingController.confirmBooking);
router.put('/:id/complete', protect, landlordOnly, bookingController.completeBooking);
router.put('/:id/reject', protect, landlordOnly, bookingController.rejectBooking);
router.put('/:id/cancel', protect, bookingController.cancelBooking);

module.exports = router;
