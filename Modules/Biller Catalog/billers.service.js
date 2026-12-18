let db;

function setDatabase(databaseConnection) {
    db = databaseConnection;
}

function checkDatabase() {
    if (!db) {
        throw new Error('Database connection has not been initialized.');
    }
}

function createError(message, statusCode = 400) {
    const error = new Error(message);
    error.statusCode = statusCode;
    return error;
}

// --------------------------------------------------
// ADMIN AND AUDIT HELPERS
// --------------------------------------------------

async function requireAdmin(trx, actorId) {
    if (!actorId) {
        throw createError('Admin actor ID is required.', 401);
    }

    const admin = await trx('users')
        .where({
            id: actorId,
            user_type: 'STAFF',
            staff_role: 'ADMIN',
            status: 'ACTIVE'
        })
        .first();

    if (!admin) {
        throw createError(
            'Only an active administrator can perform this action.',
            403
        );
    }

    return admin;
}

async function writeAudit(
    trx,
    actorId,
    action,
    entityType,
    entityId,
    reason
) {
    await trx('audit_log').insert({
        actor_id: actorId,
        action,
        entity_type: entityType,
        entity_id: entityId,
        reason: reason || null
    });
}

// --------------------------------------------------
// BILLER MANAGEMENT
// --------------------------------------------------

async function createBiller(data, actorId) {
    checkDatabase();

    return db.transaction(async (trx) => {
        await requireAdmin(trx, actorId);

        const existing = await trx('billers')
            .where('code', data.code.trim())
            .first();

        if (existing) {
            throw createError('A biller with this code already exists.', 409);
        }

        const [biller] = await trx('billers')
            .insert({
                code: data.code.trim(),
                name: data.name.trim(),
                service_type: data.service_type.trim(),
                adapter_code: data.adapter_code.trim(),
                active: true
            })
            .returning('*');

        await writeAudit(
            trx,
            actorId,
            'BILLER_CREATED',
            'BILLER',
            biller.id,
            `Created biller ${biller.code}`
        );

        return biller;
    });
}

async function updateBiller(billerId, data, actorId) {
    checkDatabase();

    return db.transaction(async (trx) => {
        await requireAdmin(trx, actorId);

        const biller = await trx('billers')
            .where('id', billerId)
            .first();

        if (!biller) {
            throw createError('Biller not found.', 404);
        }

        if (data.code !== undefined) {
            const duplicate = await trx('billers')
                .where('code', data.code.trim())
                .whereNot('id', billerId)
                .first();

            if (duplicate) {
                throw createError('Another biller already uses this code.', 409);
            }
        }

        const updates = {};

        for (const field of [
            'code',
            'name',
            'service_type',
            'adapter_code',
            'active'
        ]) {
            if (data[field] !== undefined) {
                updates[field] =
                    typeof data[field] === 'string'
                        ? data[field].trim()
                        : data[field];
            }
        }

        await trx('billers')
            .where('id', billerId)
            .update(updates);

        const updatedBiller = await trx('billers')
            .where('id', billerId)
            .first();

        await writeAudit(
            trx,
            actorId,
            'BILLER_UPDATED',
            'BILLER',
            billerId,
            `Updated biller ${biller.code}`
        );

        return updatedBiller;
    });
}

async function disableBiller(billerId, actorId) {
    checkDatabase();

    return db.transaction(async (trx) => {
        await requireAdmin(trx, actorId);

        const biller = await trx('billers')
            .where('id', billerId)
            .first();

        if (!biller) {
            throw createError('Biller not found.', 404);
        }

        await trx('billers')
            .where('id', billerId)
            .update({ active: false });

        await trx('biller_services')
            .where('biller_id', billerId)
            .update({ active: false });

        await writeAudit(
            trx,
            actorId,
            'BILLER_DISABLED',
            'BILLER',
            billerId,
            `Disabled biller ${biller.code} and its services`
        );

        return {
            message: 'Biller and its services have been disabled.',
            billerId
        };
    });
}

// --------------------------------------------------
// SERVICE MANAGEMENT
// --------------------------------------------------

async function createService(billerId, data, actorId) {
    checkDatabase();

    return db.transaction(async (trx) => {
        await requireAdmin(trx, actorId);

        const biller = await trx('billers')
            .where('id', billerId)
            .first();

        if (!biller) {
            throw createError('Biller not found.', 404);
        }

        if (!biller.active) {
            throw createError('Cannot add a service to a disabled biller.');
        }

        if (data.fee_rule_id) {
            const feeRule = await trx('fee_rules')
                .where('id', data.fee_rule_id)
                .first();

            if (!feeRule) {
                throw createError('Fee rule not found.', 404);
            }
        }

        const [service] = await trx('biller_services')
            .insert({
                biller_id: billerId,
                fee_rule_id: data.fee_rule_id || null,
                name: data.name.trim(),
                min_amount: data.min_amount,
                max_amount: data.max_amount,
                active: data.active !== undefined ? data.active : true
            })
            .returning('*');

        const inputFields = [];

        if (Array.isArray(data.input_fields)) {
            for (const field of data.input_fields) {
                const [createdField] = await trx('input_fields')
                    .insert({
                        service_id: service.id,
                        name: field.name.trim(),
                        label: field.label.trim(),
                        validation_regex: field.validation_regex || null,
                        required: field.required !== undefined
                            ? field.required
                            : true
                    })
                    .returning('*');

                inputFields.push(createdField);
            }
        }

        await writeAudit(
            trx,
            actorId,
            'SERVICE_CREATED',
            'BILLER_SERVICE',
            service.id,
            `Created service ${service.name} for biller ${biller.code}`
        );

        return {
            ...service,
            input_fields: inputFields
        };
    });
}

async function updateService(serviceId, data, actorId) {
    checkDatabase();

    return db.transaction(async (trx) => {
        await requireAdmin(trx, actorId);

        const service = await trx('biller_services')
            .where('id', serviceId)
            .first();

        if (!service) {
            throw createError('Service not found.', 404);
        }

        if (data.fee_rule_id) {
            const feeRule = await trx('fee_rules')
                .where('id', data.fee_rule_id)
                .first();

            if (!feeRule) {
                throw createError('Fee rule not found.', 404);
            }
        }

        const updates = {};

        for (const field of [
            'name',
            'min_amount',
            'max_amount',
            'fee_rule_id',
            'active'
        ]) {
            if (data[field] !== undefined) {
                updates[field] =
                    field === 'name' && typeof data[field] === 'string'
                        ? data[field].trim()
                        : data[field];
            }
        }

        const minAmount = Number(
            updates.min_amount !== undefined
                ? updates.min_amount
                : service.min_amount
        );

        const maxAmount = Number(
            updates.max_amount !== undefined
                ? updates.max_amount
                : service.max_amount
        );

        if (maxAmount < minAmount) {
            throw createError(
                'Maximum amount cannot be less than minimum amount.'
            );
        }

        await trx('biller_services')
            .where('id', serviceId)
            .update(updates);

        const updatedService = await trx('biller_services')
            .where('id', serviceId)
            .first();

        await writeAudit(
            trx,
            actorId,
            'SERVICE_UPDATED',
            'BILLER_SERVICE',
            serviceId,
            `Updated service ${service.name}`
        );

        return updatedService;
    });
}

async function disableService(serviceId, actorId) {
    checkDatabase();

    return db.transaction(async (trx) => {
        await requireAdmin(trx, actorId);

        const service = await trx('biller_services')
            .where('id', serviceId)
            .first();

        if (!service) {
            throw createError('Service not found.', 404);
        }

        await trx('biller_services')
            .where('id', serviceId)
            .update({ active: false });

        await writeAudit(
            trx,
            actorId,
            'SERVICE_DISABLED',
            'BILLER_SERVICE',
            serviceId,
            `Disabled service ${service.name}`
        );

        return {
            message: 'Service has been disabled.',
            serviceId
        };
    });
}

// --------------------------------------------------
// FEE RULE MANAGEMENT
// --------------------------------------------------

function buildFeeRuleData(data) {
    return {
        rule_type: data.rule_type,
        fixed_amount: data.rule_type === 'FIXED'
            ? data.fixed_amount
            : null,
        percentage: data.rule_type === 'PERCENTAGE'
            ? data.percentage
            : null,
        minimum_fee: data.rule_type === 'PERCENTAGE'
            ? (data.minimum_fee ?? null)
            : null,
        threshold: data.rule_type === 'TIERED'
            ? data.threshold
            : null,
        low_fee: data.rule_type === 'TIERED'
            ? data.low_fee
            : null,
        high_fee: data.rule_type === 'TIERED'
            ? data.high_fee
            : null
    };
}

async function createFeeRule(data, actorId) {
    checkDatabase();

    return db.transaction(async (trx) => {
        await requireAdmin(trx, actorId);

        const [feeRule] = await trx('fee_rules')
            .insert(buildFeeRuleData(data))
            .returning('*');

        await writeAudit(
            trx,
            actorId,
            'FEE_RULE_CREATED',
            'FEE_RULE',
            feeRule.id,
            `Created ${feeRule.rule_type} fee rule`
        );

        return feeRule;
    });
}

async function updateFeeRule(feeRuleId, data, actorId) {
    checkDatabase();

    return db.transaction(async (trx) => {
        await requireAdmin(trx, actorId);

        const existingRule = await trx('fee_rules')
            .where('id', feeRuleId)
            .first();

        if (!existingRule) {
            throw createError('Fee rule not found.', 404);
        }

        await trx('fee_rules')
            .where('id', feeRuleId)
            .update(buildFeeRuleData(data));

        const updatedRule = await trx('fee_rules')
            .where('id', feeRuleId)
            .first();

        await writeAudit(
            trx,
            actorId,
            'FEE_RULE_UPDATED',
            'FEE_RULE',
            feeRuleId,
            `Updated fee rule ${feeRuleId}`
        );

        return updatedRule;
    });
}

// --------------------------------------------------
// PROMOTION MANAGEMENT
// --------------------------------------------------

async function createPromotion(billerId, data, actorId) {
    checkDatabase();

    return db.transaction(async (trx) => {
        await requireAdmin(trx, actorId);

        const biller = await trx('billers')
            .where('id', billerId)
            .first();

        if (!biller) {
            throw createError('Biller not found.', 404);
        }

        const [promotion] = await trx('promotions')
            .insert({
                biller_id: billerId,
                start_date: data.start_date,
                end_date: data.end_date
            })
            .returning('*');

        await writeAudit(
            trx,
            actorId,
            'PROMOTION_CREATED',
            'PROMOTION',
            promotion.id,
            `Created promotion for ${biller.code}: ${data.start_date} to ${data.end_date}`
        );

        return promotion;
    });
}

async function updatePromotion(promotionId, data, actorId) {
    checkDatabase();

    return db.transaction(async (trx) => {
        await requireAdmin(trx, actorId);

        const promotion = await trx('promotions')
            .where('id', promotionId)
            .first();

        if (!promotion) {
            throw createError('Promotion not found.', 404);
        }

        await trx('promotions')
            .where('id', promotionId)
            .update({
                start_date: data.start_date,
                end_date: data.end_date
            });

        const updatedPromotion = await trx('promotions')
            .where('id', promotionId)
            .first();

        await writeAudit(
            trx,
            actorId,
            'PROMOTION_UPDATED',
            'PROMOTION',
            promotionId,
            `Updated promotion dates to ${data.start_date} - ${data.end_date}`
        );

        return updatedPromotion;
    });
}

// --------------------------------------------------
// DAILY LIMIT MANAGEMENT
// --------------------------------------------------

async function getDailyLimits(actorId) {
    checkDatabase();

    return db.transaction(async (trx) => {
        await requireAdmin(trx, actorId);

        return trx('daily_limits')
            .select(
                'id',
                'verification_level',
                'daily_limit',
                'updated_by',
                'updated_at'
            )
            .orderBy('verification_level');
    });
}

async function updateDailyLimit(data, actorId) {
    checkDatabase();

    return db.transaction(async (trx) => {
        await requireAdmin(trx, actorId);

        const existingLimit = await trx('daily_limits')
            .where('verification_level', data.verification_level)
            .first();

        if (!existingLimit) {
            throw createError('Daily limit configuration not found.', 404);
        }

        await trx('daily_limits')
            .where('verification_level', data.verification_level)
            .update({
                daily_limit: data.daily_limit,
                updated_by: actorId,
                updated_at: trx.fn.now()
            });

        const updatedLimit = await trx('daily_limits')
            .where('verification_level', data.verification_level)
            .first();

        await writeAudit(
            trx,
            actorId,
            'DAILY_LIMIT_UPDATED',
            'DAILY_LIMIT',
            updatedLimit.id,
            `Updated ${data.verification_level} daily limit to ${data.daily_limit} EGP`
        );

        return updatedLimit;
    });
}

// --------------------------------------------------
// CUSTOMER CATALOG
// --------------------------------------------------

async function getActiveCatalog() {
    checkDatabase();

    const billers = await db('billers')
        .where('active', true)
        .orderBy('name');

    const result = [];

    for (const biller of billers) {
        const services = await db('biller_services')
            .where({
                biller_id: biller.id,
                active: true
            })
            .orderBy('name');

        const serviceResults = [];

        for (const service of services) {
            const inputFields = await db('input_fields')
                .where('service_id', service.id)
                .select(
                    'id',
                    'name',
                    'label',
                    'validation_regex',
                    'required'
                );

            serviceResults.push({
                id: service.id,
                name: service.name,
                min_amount: service.min_amount,
                max_amount: service.max_amount,
                fee_rule_id: service.fee_rule_id,
                input_fields: inputFields
            });
        }

        result.push({
            id: biller.id,
            code: biller.code,
            name: biller.name,
            service_type: biller.service_type,
            services: serviceResults
        });
    }

    return result;
}

async function getBillerById(billerId) {
    checkDatabase();

    const biller = await db('billers')
        .where('id', billerId)
        .first();

    if (!biller) {
        throw createError('Biller not found.', 404);
    }

    const services = await db('biller_services')
        .where('biller_id', billerId);

    const serviceResults = [];

    for (const service of services) {
        const inputFields = await db('input_fields')
            .where('service_id', service.id);

        serviceResults.push({
            ...service,
            input_fields: inputFields
        });
    }

    return {
        ...biller,
        services: serviceResults
    };
}

// --------------------------------------------------
// EXPORTS
// --------------------------------------------------

module.exports = {
    setDatabase,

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