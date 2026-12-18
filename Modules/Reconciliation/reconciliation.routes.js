const express = require('express');

module.exports = (controller) => {
    const router = express.Router();
    const validation = require('./reconciliation.validations');

    router.post(
        '/files/import',
        validation.validateImport,
        controller.importSettlementFile
    );

    router.get('/files', controller.getFiles);

    router.post(
        '/files/:fileId/run',
        validation.validateFileId,
        validation.validateRun,
        controller.runReconciliation
    );

    router.get(
        '/files/:fileId/report',
        validation.validateFileId,
        controller.getReport
    );

    router.patch(
        '/differences/:differenceId/review',
        validation.validateDifferenceId,
        validation.validateReview,
        controller.reviewDifference
    );

    return router;
};
