'use strict';

const BillerAdapterFactory = require('./factories/BillerAdapterFactory');
const IntegrationService = require('./services/integration.service');
const RetryService = require('./services/retry.service');
const createIntegrationRoutes = require('./integration.routes');

function createBillerIntegration({ db, paymentService, adapterOptions = {}, logger = console, startRetryWorker = true }) {
    if (!db) throw new Error('Biller Integration requires the shared Knex database connection');
    if (!paymentService) throw new Error('Biller Integration requires Module 3 paymentService');

    const adapterFactory = new BillerAdapterFactory(adapterOptions);
    const retryService = new RetryService({ db, paymentService, adapterFactory, logger });
    const integrationService = new IntegrationService({ db, paymentService, adapterFactory, retryService, logger });
    const router = createIntegrationRoutes(integrationService);

    if (startRetryWorker) retryService.start();

    return {
        router,
        service: integrationService,
        retryService,
        adapterFactory,
        stop: () => retryService.stop()
    };
}

module.exports = createBillerIntegration;
