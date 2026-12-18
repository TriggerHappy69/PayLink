'use strict';

const feeService = require('./fee.service');
const commissionService = require('./commission.service');

const calculateFee = async (req, res) => {
    try {
        const result = await feeService.calculateFee({ serviceId: req.body.serviceId, amount: req.body.amount });
        return res.status(200).json({ success: true, data: result });
    } catch (error) {
        return res.status(error.statusCode || 500).json({ success: false, message: error.message });
    }
};

const getFeeRules = async (req, res) => {
    try {
        const rules = await feeService.getFeeRules();
        return res.status(200).json({ success: true, total: rules.length, data: rules });
    } catch (error) {
        return res.status(error.statusCode || 500).json({ success: false, message: error.message });
    }
};

const creditCommission = async (req, res) => {
    try {
        const result = await commissionService.creditAgentCommission(
            req.params.paymentReference,
            req.body.rate === undefined ? commissionService.DEFAULT_COMMISSION_RATE : String(req.body.rate)
        );
        return res.status(result.alreadyCredited ? 200 : 201).json({ success: true, data: result });
    } catch (error) {
        return res.status(error.statusCode || 500).json({ success: false, message: error.message });
    }
};


const getCommissionDetails = async (req, res) => {
    try {
        const result = await commissionService.getCommissionDetails(
            req.params.paymentReference
        );
        return res.status(200).json({ success: true, data: result });
    } catch (error) {
        return res.status(error.statusCode || 500).json({
            success: false,
            message: error.message
        });
    }
};

module.exports = { calculateFee, getFeeRules, creditCommission, getCommissionDetails };
