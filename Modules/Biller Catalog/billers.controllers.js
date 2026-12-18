const service = require('./billers.service');
const validation = require('./billers.validations');

function getActorId(req) {
    return req.get('x-actor-id') || null;
}

function handleError(res, error) {
    console.error(error);

    return res.status(error.statusCode || 500).json({
        success: false,
        message: error.message || 'Internal server error.'
    });
}

// --------------------------------------------------
// BILLER CONTROLLERS
// --------------------------------------------------

async function createBiller(req, res) {
    try {
        const errors = validation.validateCreateBiller(req.body);

        if (errors.length) {
            return res.status(400).json({
                success: false,
                errors
            });
        }

        const actorId = getActorId(req);
        const actorError = validation.validateActor(actorId);

        if (actorError) {
            return res.status(400).json({
                success: false,
                message: actorError
            });
        }

        const biller = await service.createBiller(req.body, actorId);

        return res.status(201).json({
            success: true,
            message: 'Biller created successfully.',
            data: biller
        });
    } catch (error) {
        return handleError(res, error);
    }
}

async function updateBiller(req, res) {
    try {
        if (!validation.isValidUUID(req.params.id)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid biller ID.'
            });
        }

        const errors = validation.validateUpdateBiller(req.body);

        if (errors.length) {
            return res.status(400).json({
                success: false,
                errors
            });
        }

        const actorId = getActorId(req);
        const actorError = validation.validateActor(actorId);

        if (actorError) {
            return res.status(400).json({
                success: false,
                message: actorError
            });
        }

        const biller = await service.updateBiller(
            req.params.id,
            req.body,
            actorId
        );

        return res.status(200).json({
            success: true,
            message: 'Biller updated successfully.',
            data: biller
        });
    } catch (error) {
        return handleError(res, error);
    }
}

async function disableBiller(req, res) {
    try {
        if (!validation.isValidUUID(req.params.id)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid biller ID.'
            });
        }

        const actorId = getActorId(req);
        const actorError = validation.validateActor(actorId);

        if (actorError) {
            return res.status(400).json({
                success: false,
                message: actorError
            });
        }

        const result = await service.disableBiller(
            req.params.id,
            actorId
        );

        return res.status(200).json({
            success: true,
            data: result
        });
    } catch (error) {
        return handleError(res, error);
    }
}

// --------------------------------------------------
// SERVICE CONTROLLERS
// --------------------------------------------------

async function createService(req, res) {
    try {
        if (!validation.isValidUUID(req.params.billerId)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid biller ID.'
            });
        }

        const errors = validation.validateCreateService(req.body);

        if (errors.length) {
            return res.status(400).json({
                success: false,
                errors
            });
        }

        const actorId = getActorId(req);
        const actorError = validation.validateActor(actorId);

        if (actorError) {
            return res.status(400).json({
                success: false,
                message: actorError
            });
        }

        const createdService = await service.createService(
            req.params.billerId,
            req.body,
            actorId
        );

        return res.status(201).json({
            success: true,
            message: 'Service created successfully.',
            data: createdService
        });
    } catch (error) {
        return handleError(res, error);
    }
}

async function updateService(req, res) {
    try {
        if (!validation.isValidUUID(req.params.serviceId)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid service ID.'
            });
        }

        const errors = validation.validateUpdateService(req.body);

        if (errors.length) {
            return res.status(400).json({
                success: false,
                errors
            });
        }

        const actorId = getActorId(req);
        const actorError = validation.validateActor(actorId);

        if (actorError) {
            return res.status(400).json({
                success: false,
                message: actorError
            });
        }

        const updatedService = await service.updateService(
            req.params.serviceId,
            req.body,
            actorId
        );

        return res.status(200).json({
            success: true,
            message: 'Service updated successfully.',
            data: updatedService
        });
    } catch (error) {
        return handleError(res, error);
    }
}

async function disableService(req, res) {
    try {
        if (!validation.isValidUUID(req.params.serviceId)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid service ID.'
            });
        }

        const actorId = getActorId(req);
        const actorError = validation.validateActor(actorId);

        if (actorError) {
            return res.status(400).json({
                success: false,
                message: actorError
            });
        }

        const result = await service.disableService(
            req.params.serviceId,
            actorId
        );

        return res.status(200).json({
            success: true,
            data: result
        });
    } catch (error) {
        return handleError(res, error);
    }
}

// --------------------------------------------------
// FEE RULE CONTROLLERS
// --------------------------------------------------

async function createFeeRule(req, res) {
    try {
        const errors = validation.validateFeeRule(req.body);

        if (errors.length) {
            return res.status(400).json({
                success: false,
                errors
            });
        }

        const actorId = getActorId(req);
        const actorError = validation.validateActor(actorId);

        if (actorError) {
            return res.status(400).json({
                success: false,
                message: actorError
            });
        }

        const feeRule = await service.createFeeRule(
            req.body,
            actorId
        );

        return res.status(201).json({
            success: true,
            message: 'Fee rule created successfully.',
            data: feeRule
        });
    } catch (error) {
        return handleError(res, error);
    }
}

async function updateFeeRule(req, res) {
    try {
        if (!validation.isValidUUID(req.params.feeRuleId)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid fee rule ID.'
            });
        }

        const errors = validation.validateFeeRule(req.body);

        if (errors.length) {
            return res.status(400).json({
                success: false,
                errors
            });
        }

        const actorId = getActorId(req);
        const actorError = validation.validateActor(actorId);

        if (actorError) {
            return res.status(400).json({
                success: false,
                message: actorError
            });
        }

        const feeRule = await service.updateFeeRule(
            req.params.feeRuleId,
            req.body,
            actorId
        );

        return res.status(200).json({
            success: true,
            message: 'Fee rule updated successfully.',
            data: feeRule
        });
    } catch (error) {
        return handleError(res, error);
    }
}

// --------------------------------------------------
// PROMOTION CONTROLLERS
// --------------------------------------------------

async function createPromotion(req, res) {
    try {
        if (!validation.isValidUUID(req.params.billerId)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid biller ID.'
            });
        }

        const errors = validation.validatePromotion(req.body);

        if (errors.length) {
            return res.status(400).json({
                success: false,
                errors
            });
        }

        const actorId = getActorId(req);
        const actorError = validation.validateActor(actorId);

        if (actorError) {
            return res.status(400).json({
                success: false,
                message: actorError
            });
        }

        const promotion = await service.createPromotion(
            req.params.billerId,
            req.body,
            actorId
        );

        return res.status(201).json({
            success: true,
            message: 'Promotion created successfully.',
            data: promotion
        });
    } catch (error) {
        return handleError(res, error);
    }
}

async function updatePromotion(req, res) {
    try {
        if (!validation.isValidUUID(req.params.promotionId)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid promotion ID.'
            });
        }

        const errors = validation.validatePromotion(req.body);

        if (errors.length) {
            return res.status(400).json({
                success: false,
                errors
            });
        }

        const actorId = getActorId(req);
        const actorError = validation.validateActor(actorId);

        if (actorError) {
            return res.status(400).json({
                success: false,
                message: actorError
            });
        }

        const promotion = await service.updatePromotion(
            req.params.promotionId,
            req.body,
            actorId
        );

        return res.status(200).json({
            success: true,
            message: 'Promotion updated successfully.',
            data: promotion
        });
    } catch (error) {
        return handleError(res, error);
    }
}

// --------------------------------------------------
// DAILY LIMIT CONTROLLERS
// --------------------------------------------------

async function getDailyLimits(req, res) {
    try {
        const actorId = getActorId(req);
        const actorError = validation.validateActor(actorId);

        if (actorError) {
            return res.status(400).json({
                success: false,
                message: actorError
            });
        }

        const limits = await service.getDailyLimits(actorId);

        return res.status(200).json({
            success: true,
            data: limits
        });
    } catch (error) {
        return handleError(res, error);
    }
}

async function updateDailyLimit(req, res) {
    try {
        const errors = validation.validateDailyLimit(req.body);

        if (errors.length) {
            return res.status(400).json({
                success: false,
                errors
            });
        }

        const actorId = getActorId(req);
        const actorError = validation.validateActor(actorId);

        if (actorError) {
            return res.status(400).json({
                success: false,
                message: actorError
            });
        }

        const updatedLimit = await service.updateDailyLimit(
            req.body,
            actorId
        );

        return res.status(200).json({
            success: true,
            message: 'Daily limit updated successfully.',
            data: updatedLimit
        });
    } catch (error) {
        return handleError(res, error);
    }
}

// --------------------------------------------------
// CUSTOMER CATALOG CONTROLLERS
// --------------------------------------------------

async function getActiveCatalog(req, res) {
    try {
        const catalog = await service.getActiveCatalog();

        return res.status(200).json({
            success: true,
            count: catalog.length,
            data: catalog
        });
    } catch (error) {
        return handleError(res, error);
    }
}

async function getBillerById(req, res) {
    try {
        if (!validation.isValidUUID(req.params.id)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid biller ID.'
            });
        }

        const biller = await service.getBillerById(req.params.id);

        return res.status(200).json({
            success: true,
            data: biller
        });
    } catch (error) {
        return handleError(res, error);
    }
}

// --------------------------------------------------
// EXPORTS
// --------------------------------------------------

module.exports = {
    createBiller,
    updateBiller,
    disableBiller,

    createService,
    updateService,
    disableService,

    createFeeRule,
    updateFeeRule,

    createPromotion,
    updatePromotion,

    getDailyLimits,
    updateDailyLimit,

    getActiveCatalog,
    getBillerById
};