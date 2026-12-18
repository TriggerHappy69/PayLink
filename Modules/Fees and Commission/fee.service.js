'use strict';

const { toPiastres, fromPiastres, toRateHundredths, calculatePercentage } = require('../../utils/money');
const createError = (message, statusCode = 400) => Object.assign(new Error(message), { statusCode });

// STRATEGY PATTERN: each rule type owns its calculation algorithm.
class FixedFeeStrategy {
    calculate(amount, rule) { return toPiastres(rule.fixed_amount || '0'); }
}
class PercentageFeeStrategy {
    calculate(amount, rule) {
        const amountP = toPiastres(amount);
        const percentageHundredths = toRateHundredths(rule.percentage || '0');
        let fee = calculatePercentage(amountP, percentageHundredths);
        const minimum = toPiastres(rule.minimum_fee || '0');
        if (fee < minimum) fee = minimum;
        return fee;
    }
}
class TieredFeeStrategy {
    calculate(amount, rule) {
        return toPiastres(toPiastres(amount) <= toPiastres(rule.threshold || '0')
            ? (rule.low_fee || '0') : (rule.high_fee || '0'));
    }
}

// FACTORY PATTERN: select a strategy from the database rule_type.
class FeeStrategyFactory {
    static create(ruleType) {
        const strategies = {
            FIXED: new FixedFeeStrategy(),
            PERCENTAGE: new PercentageFeeStrategy(),
            TIERED: new TieredFeeStrategy()
        };
        const strategy = strategies[String(ruleType || '').toUpperCase()];
        if (!strategy) throw createError(`Unsupported fee rule type: ${ruleType}`, 409);
        return strategy;
    }
}

// DECORATOR PATTERN: promotion wraps a normal strategy and overrides its fee.
class PromotionDecorator {
    constructor(strategy, promotion) {
        this.strategy = strategy;
        this.promotion = promotion;
    }
    calculate(amount, rule) {
        return this.promotion ? 0n : this.strategy.calculate(amount, rule);
    }
}

let db;
const setDatabase = (connection) => { db = connection; };
const ensureDatabase = () => {
    if (!db) throw createError('Fee service database is not initialized', 500);
};

const getServiceAndRule = async (queryable, serviceId) => {
    const service = await queryable('biller_services as s')
        .join('billers as b', 'b.id', 's.biller_id')
        .leftJoin('fee_rules as fr', 'fr.id', 's.fee_rule_id')
        .where({ 's.id': serviceId, 's.active': true, 'b.active': true })
        .select(
            's.id as service_id', 's.name as service_name', 's.fee_rule_id',
            's.min_amount', 's.max_amount',
            'b.id as biller_id', 'b.code as biller_code', 'b.name as biller_name',
            'b.service_type', 'fr.rule_type', 'fr.fixed_amount', 'fr.percentage',
            'fr.minimum_fee', 'fr.threshold', 'fr.low_fee', 'fr.high_fee'
        ).first();
    if (!service) throw createError('Active biller service not found', 404);
    if (!service.fee_rule_id) throw createError('No fee rule is linked to this service. Configure fee_rules and biller_services.fee_rule_id.', 409);
    return service;
};

const findActivePromotion = async (queryable, billerId) => queryable('promotions')
    .where({ biller_id: billerId })
    .whereRaw('CAST(SYSUTCDATETIME() AS DATE) BETWEEN start_date AND end_date')
    .first('id', 'start_date', 'end_date');

const calculateFee = async ({ serviceId, amount }, transaction = null) => {
    ensureDatabase();
    if (!serviceId) throw createError('serviceId is required');
    const amountP = toPiastres(amount);
    if (amountP <= 0n) throw createError('Bill amount must be greater than zero');

    const queryable = transaction || db;
    const service = await getServiceAndRule(queryable, serviceId);
    if (amountP < toPiastres(service.min_amount) || amountP > toPiastres(service.max_amount)) {
        throw createError('Bill amount is outside the service limits');
    }

    const promotion = await findActivePromotion(queryable, service.biller_id);
    const strategy = FeeStrategyFactory.create(service.rule_type);
    const decoratedStrategy = new PromotionDecorator(strategy, promotion);
    const feeP = decoratedStrategy.calculate(amount, service);

    return {
        serviceId: service.service_id,
        serviceName: service.service_name,
        biller: { id: service.biller_id, code: service.biller_code, name: service.biller_name },
        billAmount: fromPiastres(amountP),
        feeAmount: fromPiastres(feeP),
        totalAmount: fromPiastres(amountP + feeP),
        promotionApplied: Boolean(promotion),
        promotionId: promotion ? promotion.id : null,
        currency: 'EGP'
    };
};

const getFeeRules = async () => {
    ensureDatabase();
    return db('biller_services as s')
        .join('billers as b', 'b.id', 's.biller_id')
        .leftJoin('fee_rules as fr', 'fr.id', 's.fee_rule_id')
        .select('s.id as service_id', 's.name as service_name', 's.min_amount', 's.max_amount',
            'b.code as biller_code', 'b.name as biller_name', 'fr.id as fee_rule_id',
            'fr.rule_type', 'fr.fixed_amount', 'fr.percentage', 'fr.minimum_fee',
            'fr.threshold', 'fr.low_fee', 'fr.high_fee')
        .orderBy('b.name').orderBy('s.name');
};

module.exports = { setDatabase, calculateFee, getFeeRules };
