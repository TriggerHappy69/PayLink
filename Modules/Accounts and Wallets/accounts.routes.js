const express = require('express');

const accountsController = require('./accounts.controllers');
const accountsValidation = require('./accounts.validations');

const router = express.Router();

// US-01: Customer Registration
router.post(
    '/register',
    accountsValidation.validateRegistration,
    accountsController.registerCustomer
);

// Admin-only workflow (Admin ID is verified by the service).
router.post('/agents', accountsValidation.validateAgentCreation, accountsController.createAgent);

// US-02: Verification Level Upgrade
router.patch(
    '/:id/verification',
    accountsValidation.validateVerification,
    accountsController.upgradeVerification
);

// US-03: View Wallet Balance and Transaction History
router.get(
    '/:id/wallet',
    accountsValidation.validateCustomerId,
    accountsController.getWalletSummary
);

// US-04: Wallet Top-Up
router.post(
    '/:id/topups',
    accountsValidation.validateCustomerId,
    accountsValidation.validateTopUp,
    accountsController.topUpWallet
);


// Get All Customers
router.get(
    '/',
    accountsController.getAllCustomers
);

// Get Customer By ID
router.get(
    '/:id',
    accountsValidation.validateCustomerId,
    accountsController.getAccountById
);

// Update Customer
router.put(
    '/:id',
    accountsValidation.validateCustomerId,
    accountsValidation.validateUpdate,
    accountsController.updateAccount
);

module.exports = router;