const express = require('express');

const createReconciliationService = require('./reconciliation.service');
const createReconciliationController = require('./reconciliation.controllers');
const createReconciliationRoutes = require('./reconciliation.routes');

module.exports = ({ db, paymentService, eventBus }) => {
    const service = createReconciliationService({ db, paymentService, eventBus });
    const controller = createReconciliationController(service);
    const router = createReconciliationRoutes(controller);

    return { router, service };
};
