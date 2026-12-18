'use strict';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5]?[0-9a-f]{3}-[89ab]?[0-9a-f]{3}-[0-9a-f]{12}$/i;

const sendError = (res, message) =>
    res.status(400).json({ success: false, message });

const validatePaymentId = (req, res, next) => {
    const { paymentId } = req.params;

    if (typeof paymentId !== 'string' || !UUID_REGEX.test(paymentId)) {
        return sendError(res, 'Valid paymentId is required');
    }

    return next();
};

module.exports = { validatePaymentId };
