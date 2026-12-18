'use strict';

const express = require('express');
const router = express.Router();
const controller = require('./notifications.controllers');
const validation = require('./notifications.validations');

// Get SMS and Push delivery records for a payment.
router.get('/payments/:paymentId', validation.validatePaymentId, controller.getPaymentNotifications);

module.exports = router;
