'use strict';

const handle = (fn) => async (req, res) => {
    try {
        const result = await fn(req);
        return res.status(200).json({ success: true, data: result });
    } catch (error) {
        return res.status(error.statusCode || 500).json({
            success: false,
            message: error.message,
            code: error.code || undefined
        });
    }
};

function createIntegrationControllers(integrationService) {
    return {
        inquire: handle(req => integrationService.inquire(req.body)),
        dispatch: handle(req => integrationService.dispatch(req.params.reference, {
            mockMode: req.body && req.body.mockMode
        })),
        topUpNetCallback: handle(req => integrationService.handleTopUpCallback(req.body)),
        submitNetCoBatch: handle(req => integrationService.submitNetCoBatch(req.body)),
        processNetCoResults: handle(req => integrationService.processNetCoResults(req.params.batchReference))
    };
}

module.exports = createIntegrationControllers;
