'use strict';

const service = require('./notifications.service');

function handleError(res, error) {
    console.error(error);
    return res.status(error.statusCode || 500).json({
        success: false,
        message: error.message || 'Internal server error.'
    });
}

async function getPaymentNotifications(req, res) {
    try {
        const notifications = await service.getPaymentNotifications(req.params.paymentId);
        return res.status(200).json({
            success: true,
            data: notifications
        });
    } catch (error) {
        return handleError(res, error);
    }
}

module.exports = {
    getPaymentNotifications
};
