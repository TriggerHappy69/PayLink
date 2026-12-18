const express = require('express');
const controller = require('./payments.controllers');
const validation = require('./payments.validations');
const router = express.Router();

router.post('/inquiries', validation.validateInquiry, controller.createInquiry);
router.post('/', validation.validateCreatePayment, controller.createPayment);
router.get('/:reference', validation.validateReference, controller.getPayment);
// DEVELOPMENT ONLY: remove/protect these routes when Module 4 is connected.
router.post('/:reference/dispatch', validation.validateReference, controller.markSentToBiller);
router.post('/:reference/biller-result', validation.validateReference, controller.applyBillerResult);

module.exports = router;
