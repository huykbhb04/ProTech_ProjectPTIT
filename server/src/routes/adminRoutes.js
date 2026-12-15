const express = require('express');
const router = express.Router();
const adminController = require('../controllers/adminController');
const adminOnly = require('../middleware/adminMiddleware');

// All routes require admin authentication
router.use(adminOnly);

// ===== LISTING PACKAGES =====
router.get('/packages', adminController.getAllPackages);
router.post('/packages', adminController.createPackage);
router.put('/packages/:id', adminController.updatePackage);
router.patch('/packages/:id/toggle', adminController.togglePackageStatus);
router.delete('/packages/:id', adminController.deletePackage);

// ===== PREMIUM SERVICES =====
router.get('/services', adminController.getAllPremiumServices);
router.post('/services', adminController.createPremiumService);
router.put('/services/:id', adminController.updatePremiumService);
router.patch('/services/:id/toggle', adminController.toggleServiceStatus);
router.delete('/services/:id', adminController.deleteService);

// ===== PAYMENT METHODS LANDLORDS CAN USE TO PAY THE PLATFORM =====
const paymentMethodController = require('../controllers/platformPaymentMethodController');
router.get('/payment-methods', paymentMethodController.adminList);
router.post('/payment-methods', paymentMethodController.adminCreate);
router.put('/payment-methods/:id', paymentMethodController.adminUpdate);
router.patch('/payment-methods/:id/toggle', paymentMethodController.adminToggle);
router.delete('/payment-methods/:id', paymentMethodController.adminDelete);

// ===== LANDLORD REPUTATION =====
const reputationController = require('../controllers/reputationController');
router.get('/users/:id/reputation', reputationController.adminGet);
router.post('/users/:id/reputation', reputationController.adminAdjust);

// ===== TENANT COMPLAINTS ABOUT LANDLORDS =====
const complaintController = require('../controllers/complaintController');
router.get('/landlord-complaints', complaintController.adminList);
router.put('/landlord-complaints/:id/resolve', complaintController.adminResolve);

// ===== SYSTEM CONFIGS =====
const adminConfigController = require('../controllers/adminConfigController');
router.get('/system-configs', adminConfigController.getSystemConfigs);
router.post('/system-configs', adminConfigController.updateSystemConfig);

// ===== USER MANAGEMENT =====
const adminUserController = require('../controllers/adminUserController');
router.get('/users', adminUserController.getAllUsers);
router.post('/users', adminUserController.createUser);
router.put('/users/:id', adminUserController.updateUser);
router.patch('/users/:id/status', adminUserController.updateUserStatus);
router.patch('/users/:id/verification', adminUserController.reviewVerification);
router.delete('/users/:id', adminUserController.deleteUser);

module.exports = router;
