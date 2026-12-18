module.exports = (service) => {
    const handleError = (res, error) => {
        res.status(error.statusCode || 500).json({
            success: false,
            message: error.message || 'Internal server error'
        });
    };

    return {
        importSettlementFile: async (req, res) => {
            try {
                const result = await service.importSettlementFile(req.body);
                res.status(result.duplicate ? 200 : 201).json({
                    success: true,
                    ...result
                });
            } catch (error) {
                handleError(res, error);
            }
        },

        getFiles: async (req, res) => {
            try {
                const files = await service.getFiles();
                res.status(200).json({
                    success: true,
                    count: files.length,
                    files
                });
            } catch (error) {
                handleError(res, error);
            }
        },

        runReconciliation: async (req, res) => {
            try {
                const report = await service.runReconciliation(
                    req.params.fileId,
                    req.body.completeFile === true
                );
                res.status(200).json({ success: true, report });
            } catch (error) {
                handleError(res, error);
            }
        },

        getReport: async (req, res) => {
            try {
                const report = await service.getReport(req.params.fileId);
                res.status(200).json({ success: true, ...report });
            } catch (error) {
                handleError(res, error);
            }
        },

        reviewDifference: async (req, res) => {
            try {
                const difference = await service.reviewDifference(
                    req.params.differenceId,
                    req.body
                );
                res.status(200).json({ success: true, difference });
            } catch (error) {
                handleError(res, error);
            }
        }
    };
};
