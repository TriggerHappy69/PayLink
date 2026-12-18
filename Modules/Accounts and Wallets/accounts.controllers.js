const accountsService = require('./accounts.service');

// 1. Register Customer
const registerCustomer = async (req, res) => {
    try {
        const result = await accountsService.registerCustomer(req.body);

        return res.status(201).json({
            success: true,
            message: 'Customer registered successfully',
            data: result
        });
    } catch (error) {
        return res.status(error.statusCode || 500).json({
            success: false,
            message: error.message
        });
    }
};

// Admin creates an Agent and the linked wallet.
const createAgent = async (req, res) => {
    try {
        const result = await accountsService.createAgent(req.body);
        return res.status(201).json({ success:true, message:'Agent created successfully', data:result });
    } catch (error) {
        return res.status(error.statusCode || 500).json({ success:false, message:error.message });
    }
};

// 2. Get Customer By ID
const getAccountById = async (req, res) => {
    try {
        const customer = await accountsService.getAccountById(req.params.id);

        return res.status(200).json({
            success: true,
            data: customer
        });
    } catch (error) {
        return res.status(error.statusCode || 500).json({
            success: false,
            message: error.message
        });
    }
};

// 3. Update Customer
const updateAccount = async (req, res) => {
    try {
        const customer = await accountsService.updateAccount(
            req.params.id,
            req.body
        );

        return res.status(200).json({
            success: true,
            message: 'Customer updated successfully',
            data: customer
        });
    } catch (error) {
        return res.status(error.statusCode || 500).json({
            success: false,
            message: error.message
        });
    }
};

// 4. Get All Customers
const getAllCustomers = async (req, res) => {
    try {
        const customers = await accountsService.getAllCustomers();

        return res.status(200).json({
            success: true,
            total: customers.length,
            data: customers
        });
    } catch (error) {
        return res.status(error.statusCode || 500).json({
            success: false,
            message: error.message
        });
    }
};

// 5. Upgrade Verification
const upgradeVerification = async (req, res) => {
    try {
        const { approvedBy, reason } = req.body;

        const result = await accountsService.upgradeVerification(
            req.params.id,
            approvedBy,
            reason
        );

        return res.status(200).json({
            success: true,
            message: 'Verification upgraded successfully',
            data: result
        });
    } catch (error) {
        return res.status(error.statusCode || 500).json({
            success: false,
            message: error.message
        });
    }
};

// 6. Get Wallet Summary
const getWalletSummary = async (req, res) => {
    try {
        const summary = await accountsService.getWalletSummary(
            req.params.id
        );

        return res.status(200).json({
            success: true,
            data: summary
        });
    } catch (error) {
        return res.status(error.statusCode || 500).json({
            success: false,
            message: error.message
        });
    }
};

// 7. Top-Up Wallet
const topUpWallet = async (req, res) => {
    try {
        const result = await accountsService.topUpWallet(
            req.params.id,
            req.body
        );

        return res.status(201).json({
            success: true,
            data: result
        });
    } catch (error) {
        return res.status(error.statusCode || 500).json({
            success: false,
            message: error.message
        });
    }
};

module.exports = {
    registerCustomer,
    createAgent,
    getAccountById,
    updateAccount,
    getAllCustomers,
    upgradeVerification,
    getWalletSummary,
    topUpWallet
};