'use strict';

const express = require('express');
const controller = require('./fees.controllers');
const validation = require('./fees.validations');

const router = express.Router();

// Calculate a service fee
router.post(
    '/calculate',
    validation.validateFeeCalculation,
    controller.calculateFee
);

// View fee rules
router.get('/rules', controller.getFeeRules);

// Read commission and agent wallet details for a payment (read-only)
router.get(
    '/commissions/:paymentReference',
    controller.getCommissionDetails
);

// Credit agent commission after payment completion
router.post(
    '/commissions/:paymentReference/credit',
    validation.validateCommissionCredit,
    controller.creditCommission
);

module.exports = router;