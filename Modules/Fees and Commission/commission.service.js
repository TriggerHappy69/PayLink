
'use strict';

const {
    toPiastres,
    fromPiastres,
    toRateHundredths,
    calculatePercentage
} = require('../../utils/money');

const createError = (message, statusCode = 400) =>
    Object.assign(new Error(message), { statusCode });

const DEFAULT_COMMISSION_RATE = '40.00';

// STRATEGY PATTERN: commission policy can be replaced without changing crediting flow.
class PercentageCommissionStrategy {
    calculate(feeAmount, rate) {
        const feeP = toPiastres(feeAmount);
        const rateHundredths = toRateHundredths(rate);
        return calculatePercentage(feeP, rateHundredths);
    }
}

const commissionStrategy = new PercentageCommissionStrategy();
let db;

const setDatabase = (connection) => {
    db = connection;
};

const ensureDatabase = () => {
    if (!db) {
        throw createError('Commission service database is not initialized', 500);
    }
};

const validateRate = (rate) => {
    try {
        toRateHundredths(rate);
    } catch (_) {
        throw createError('Commission rate must be between 0 and 100', 400);
    }
};

/**
 * Credit commission using an existing transaction. This lets the payment
 * completion, hold capture, commission record, and commission ledger entry
 * commit or roll back together.
 */
const creditAgentCommissionInTransaction = async (
    trx,
    paymentOrReference,
    rate = DEFAULT_COMMISSION_RATE
) => {
    validateRate(rate);

    const payment = typeof paymentOrReference === 'string'
        ? await trx('payments').where({ reference: paymentOrReference }).first()
        : paymentOrReference;

    if (!payment) {
        throw createError('Payment not found', 404);
    }

    if (payment.status !== 'COMPLETED') {
        throw createError(
            'Commission can only be credited for a COMPLETED payment',
            409
        );
    }

    if (!payment.agent_id) {
        throw createError('This payment was not initiated by an agent', 409);
    }

    const agent = await trx('users')
        .where({
            id: payment.agent_id,
            user_type: 'AGENT',
            status: 'ACTIVE'
        })
        .first();

    if (!agent) {
        throw createError('Active agent account not found', 404);
    }

    const wallet = await trx('wallets')
        .where({ user_id: agent.id })
        .first();

    if (!wallet) {
        throw createError('Agent wallet not found', 404);
    }

    // Serialize commission credits that target the same agent wallet.
    const walletUpdated = await trx('wallets')
        .where({ id: wallet.id })
        .update({ version: trx.raw('[version] + 1') });

    if (walletUpdated !== 1) {
        throw createError(
            'Unable to lock agent wallet for commission credit',
            409
        );
    }

    // Recheck after taking the wallet lock, so concurrent requests do not
    // create a duplicate commission for the same payment.
    const existing = await trx('commissions')
        .where({ payment_id: payment.id })
        .first();

    if (existing) {
        return {
            alreadyCredited: true,
            commission: existing,
            message: 'Commission was already credited'
        };
    }

    const commissionP = commissionStrategy.calculate(
        payment.fee_amount,
        String(rate)
    );

    const commissionAmount = fromPiastres(commissionP);

    const [commission] = await trx('commissions')
        .insert({
            payment_id: payment.id,
            agent_id: agent.id,
            rate: String(rate),
            amount: commissionAmount
        })
        .returning(['id', 'payment_id', 'agent_id', 'rate', 'amount']);

    // Do not create a zero-value ledger entry (ledger entries must be > 0).
    if (commissionP > 0n) {
        await trx('ledger_entries').insert({
            wallet_id: wallet.id,
            payment_id: payment.id,
            entry_type: 'COMMISSION',
            amount: commissionAmount,
            reason: `Agent commission (${rate}%) for payment ${payment.reference}`,
            created_by: agent.id
        });
    }

    await trx('audit_log').insert({
        actor_id: agent.id,
        action: 'AGENT_COMMISSION_CREDITED',
        entity_type: 'COMMISSION',
        entity_id: commission.id,
        reason: `Recorded ${commissionAmount} EGP commission for payment ${payment.reference}`
    });

    return {
        alreadyCredited: false,
        commission,
        amount: commissionAmount,
        agentId: agent.id,
        walletId: wallet.id,
        message: commissionP > 0n
            ? 'Agent commission credited successfully'
            : 'Zero commission recorded for a zero-fee payment'
    };
};

// Public service method retained for the existing POST /commissions/:reference/credit route.
const creditAgentCommission = async (
    paymentReference,
    rate = DEFAULT_COMMISSION_RATE
) => {
    ensureDatabase();

    if (!paymentReference) {
        throw createError('paymentReference is required');
    }

    validateRate(rate);

    try {
        return await db.transaction(async (trx) =>
            creditAgentCommissionInTransaction(trx, paymentReference, rate)
        );
    } catch (error) {
        // A concurrent manual credit may win the unique payment_id constraint.
        if (
            error.number === 2627 ||
            error.number === 2601 ||
            /duplicate|unique/i.test(error.message)
        ) {
            const payment = await db('payments')
                .where({ reference: paymentReference })
                .first();

            if (payment) {
                const existing = await db('commissions')
                    .where({ payment_id: payment.id })
                    .first();

                if (existing) {
                    return {
                        alreadyCredited: true,
                        commission: existing,
                        message: 'Commission was already credited'
                    };
                }
            }
        }

        throw error;
    }
};

// Read-only report: commission, agent wallet balance, and ledger entries
// related to one payment. This method never writes to the database.
const getCommissionDetails = async (paymentReference) => {
    ensureDatabase();

    if (!paymentReference) {
        throw createError('paymentReference is required');
    }

    const payment = await db('payments')
        .where({ reference: paymentReference })
        .first();

    if (!payment) {
        throw createError('Payment not found', 404);
    }

    if (!payment.agent_id) {
        return {
            paymentReference: payment.reference,
            paymentStatus: payment.status,
            agentId: null,
            commission: null,
            message: 'This payment was not initiated by an agent'
        };
    }

    const wallet = await db('wallets')
        .where({ user_id: payment.agent_id })
        .first();

    if (!wallet) {
        throw createError('Agent wallet not found', 404);
    }

    const [commission, ledgerEntries] = await Promise.all([
        db('commissions')
            .where({ payment_id: payment.id })
            .first(),

        db('ledger_entries')
            .where({ wallet_id: wallet.id })
            .orderBy('created_at', 'asc')
            .orderBy('id', 'asc')
    ]);

    let available = 0n;
    let held = 0n;

    for (const entry of ledgerEntries) {
        let amount;

        try {
            amount = toPiastres(entry.amount);
        } catch (_) {
            throw createError('Invalid monetary amount', 400);
        }

        switch (entry.entry_type) {
            case 'TOPUP':
            case 'REFUND':
            case 'FEE_INCOME':
            case 'COMMISSION':
                available += amount;
                break;

            case 'HOLD':
                available -= amount;
                held += amount;
                break;

            case 'HOLD_RELEASE':
                held -= amount;
                available += amount;
                break;

            case 'CHARGE':
                held -= amount;
                break;

            default:
                throw createError(
                    `Unsupported ledger entry type: ${entry.entry_type}`,
                    500
                );
        }

        if (available < 0n || held < 0n) {
            throw createError(
                'Ledger calculation resulted in a negative balance',
                500
            );
        }
    }

    const paymentLedger = ledgerEntries.filter(
        (entry) => entry.payment_id === payment.id
    );

    return {
        paymentReference: payment.reference,
        paymentStatus: payment.status,
        agentId: payment.agent_id,
        walletId: wallet.id,
        commission: commission || null,

        walletBalance: {
            available: fromPiastres(available),
            held: fromPiastres(held),
            currency: wallet.currency
        },

        paymentLedger
    };
};

module.exports = {
    setDatabase,
    creditAgentCommission,
    creditAgentCommissionInTransaction,
    getCommissionDetails,
    DEFAULT_COMMISSION_RATE
};