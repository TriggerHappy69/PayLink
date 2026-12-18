const express = require('express');
const router = express.Router();

const controller = require('./billers.controllers');

// --------------------------------------------------
// CUSTOMER ROUTES
// --------------------------------------------------

// Get all active billers, services and input fields
router.get('/', controller.getActiveCatalog);

// Get one biller with its services
router.get('/:id', controller.getBillerById);

// --------------------------------------------------
// ADMIN - BILLER MANAGEMENT
// --------------------------------------------------

// Create biller
router.post('/', controller.createBiller);

// Update biller
router.patch('/:id', controller.updateBiller);

// Disable biller
router.patch('/:id/disable', controller.disableBiller);

// --------------------------------------------------
// ADMIN - SERVICE MANAGEMENT
// --------------------------------------------------

// Create service with input fields
router.post('/:billerId/services', controller.createService);

// Update service
router.patch('/services/:serviceId', controller.updateService);

// Disable service
router.patch('/services/:serviceId/disable', controller.disableService);

// --------------------------------------------------
// ADMIN - FEE RULE MANAGEMENT
// --------------------------------------------------

// Create fee rule
router.post('/fee-rules', controller.createFeeRule);

// Update fee rule
router.patch('/fee-rules/:feeRuleId', controller.updateFeeRule);

// --------------------------------------------------
// ADMIN - PROMOTION MANAGEMENT
// --------------------------------------------------

// Create promotion for a biller
router.post('/:billerId/promotions', controller.createPromotion);

// Update promotion
router.patch('/promotions/:promotionId', controller.updatePromotion);

// --------------------------------------------------
// ADMIN - DAILY LIMIT MANAGEMENT
// --------------------------------------------------

// Get BASIC and VERIFIED daily limits
router.get('/admin/daily-limits', controller.getDailyLimits);

// Update a daily limit
router.patch('/admin/daily-limits', controller.updateDailyLimit);

module.exports = router;