'use strict';

const express = require('express');
const validations = require('./integration.validations');
const createControllers = require('./controllers/integration.controllers');

function createIntegrationRoutes(integrationService) {
    const router = express.Router();
    const controller = createControllers(integrationService);

    router.post('/inquiries', validations.validateInquiry, controller.inquire);
    router.post('/payments/:reference/dispatch', validations.validateReference, validations.validateMockMode, controller.dispatch);
    router.post('/topupnet/callback', validations.validateCallback, controller.topUpNetCallback);
    router.post('/netco/batches', controller.submitNetCoBatch);
    router.get('/netco/batches/:batchReference/results', controller.processNetCoResults);

    return router;
}

module.exports = createIntegrationRoutes;
