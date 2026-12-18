'use strict';

const validateInquiry = (req, res, next) => {
    const { serviceId, accountNumber, billAccountRef } = req.body || {};
    if (!serviceId || typeof serviceId !== 'string') {
        return res.status(400).json({ success: false, message: 'serviceId is required' });
    }
    const account = accountNumber || billAccountRef;
    if (!account || typeof account !== 'string' || !account.trim()) {
        return res.status(400).json({ success: false, message: 'accountNumber is required' });
    }
    next();
};

const validateReference = (req, res, next) => {
    if (!req.params.reference || typeof req.params.reference !== 'string') {
        return res.status(400).json({ success: false, message: 'Valid payment reference is required' });
    }
    next();
};

const validateMockMode = (req, res, next) => {
    const mode = req.body && req.body.mockMode;
    if (mode !== undefined && !['success', 'failed', 'timeout'].includes(String(mode).toLowerCase())) {
        return res.status(400).json({ success: false, message: 'mockMode must be success, failed or timeout' });
    }
    next();
};

const validateCallback = (req, res, next) => {
    const body = req.body || {};
    if (!body.paymentReference || !['success', 'failed'].includes(String(body.status || '').toLowerCase())) {
        return res.status(400).json({ success: false, message: 'Callback requires paymentReference and status success or failed' });
    }
    next();
};

module.exports = { validateInquiry, validateReference, validateMockMode, validateCallback };
