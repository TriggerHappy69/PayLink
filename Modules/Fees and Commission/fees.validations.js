'use strict';

const validateFeeCalculation = (req, res, next) => {
    const { serviceId, amount } = req.body || {};
    if (!serviceId || typeof serviceId !== 'string') {
        return res.status(400).json({ success: false, message: 'serviceId is required' });
    }
    if (amount === undefined || amount === null || !/^\d{1,12}(\.\d{1,2})?$/.test(String(amount))) {
        return res.status(400).json({ success: false, message: 'amount must be a valid non-negative decimal with at most 2 places' });
    }
    return next();
};

const validateCommissionCredit = (req, res, next) => {
    const reference = String(req.params.paymentReference || '').trim();
    if (!reference || reference.length > 100) {
        return res.status(400).json({ success: false, message: 'A valid paymentReference is required' });
    }
    const { rate } = req.body || {};
    if (rate !== undefined && !/^\d{1,3}(\.\d{1,2})?$/.test(String(rate))) {
        return res.status(400).json({ success: false, message: 'rate must be a valid percentage' });
    }
    return next();
};

module.exports = { validateFeeCalculation, validateCommissionCredit };
