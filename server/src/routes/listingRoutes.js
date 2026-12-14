const express = require('express');
const router = express.Router();
const listingController = require('../controllers/listingController');
const nearbyController = require('../controllers/nearbyController');
const { protect, landlordOnly } = require('../middleware/authMiddleware');

// Public routes
router.get('/active', listingController.getActiveListings);
router.get('/room/:roomId', listingController.getListingByRoom);
router.get('/room/:roomId/nearby', nearbyController.getNearbyPlaces);

// Public Banners & Theme
const adminConfigController = require('../controllers/adminConfigController');
router.get('/banners/active', adminConfigController.getActiveBanners);
router.get('/theme', adminConfigController.getTheme);
router.get('/configs', adminConfigController.getSystemConfigs);

// Protected landlord routes
router.post('/', protect, landlordOnly, listingController.createListing);
router.get('/landlord', protect, landlordOnly, listingController.getLandlordListings);
router.get('/landlord/paginated', protect, landlordOnly, listingController.getLandlordListingsPaginated);
router.put('/:id', protect, landlordOnly, listingController.updateListing);
router.delete('/:id', protect, landlordOnly, listingController.deleteListing);
router.post('/:id/view', listingController.incrementView);

module.exports = router;
