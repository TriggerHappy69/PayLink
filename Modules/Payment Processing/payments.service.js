const crypto = require('crypto');
const { assertTransition } = require('./paymentStateMachine');
const { hashRequest, isDuplicateKeyError } = require('./paymentIdempotency');

// Module 5: Fees and Commission
const feeService = require('../Fees and Commission/fee.service');
const commissionService = require('../Fees and Commission/commission.service');

let db;
let eventBus;
let notificationService;

const setDatabase = (connection) => {
    db = connection;
};

const setEventBus = (bus) => {
    eventBus = bus;
};

const setNotificationService = (service) => {
    notificationService = service;
};

const ensureDatabase = () => {
    if (!db) {
        throw new Error('Payment database connection is not initialized');
    }
};

const createError = (message, statusCode = 400) =>
    Object.assign(new Error(message), { statusCode });

const toPiastres = (value) => {
    const text = String(value);

    if (!/^\d{1,12}(\.\d{1,2})?$/.test(text)) {
        throw createError('Invalid monetary amount');
    }

    const [whole, fraction = ''] = text.split('.');
    return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'));
};

const fromPiastres = (value) =>
    `${value / 100n}.${String(value % 100n).padStart(2, '0')}`;

const addMoney = (...values) =>
    fromPiastres(
        values.reduce((sum, value) => sum + toPiastres(value), 0n)
    );

const makeReference = () =>
    `PL-${Date.now()}-${crypto.randomBytes(5).toString('hex').toUpperCase()}`;

const getActiveService = async (trx, serviceId) => {
    const service = await trx('biller_services as s')
        .join('billers as b', 'b.id', 's.biller_id')
        .where({
            's.id': serviceId,
            's.active': true,
            'b.active': true
        })
        .select(
            's.id',
            's.biller_id',
            's.name as service_name',
            's.min_amount',
            's.max_amount',
            's.fee_rule_id',
            'b.code as biller_code',
            'b.name as biller_name'
        )
        .first();

    if (!service) {
        throw createError('Active biller service not found', 404);
    }

    return service;
};

const validateInputFields = async (trx, serviceId, inputData = {}) => {
    const fields = await trx('input_fields')
        .where({ service_id: serviceId })
        .select('name', 'label', 'validation_regex', 'required');

    const allowed = new Set(fields.map((field) => field.name));

    for (const key of Object.keys(inputData)) {
        if (!allowed.has(key)) {
            throw createError(`Unexpected input field: ${key}`);
        }
    }

    for (const field of fields) {
        const value = inputData[field.name];

        if (
            field.required &&
            (value === undefined ||
                value === null ||
                String(value).trim() === '')
        ) {
            throw createError(`${field.label} is required`);
        }

        if (
            value !== undefined &&
            value !== null &&
            field.validation_regex
        ) {
            let regex;

            try {
                regex = new RegExp(field.validation_regex);
            } catch {
                throw createError(
                    `Invalid validation rule configured for ${field.name}`,
                    500
                );
            }

            if (!regex.test(String(value))) {
                throw createError(`${field.label} has an invalid format`);
            }
        }
    }
};

// Calculate wallet balances from immutable ledger entries.
const calculateLedgerBalances = async (trx, walletId) => {
    const entries = await trx('ledger_entries')
        .where({ wallet_id: walletId })
        .orderBy('created_at', 'asc')
        .orderBy('id', 'asc');

    let available = 0n;
    let held = 0n;

    for (const entry of entries) {
        const amount = toPiastres(entry.amount);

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

    return { available, held };
};

const recordEvent = (
    trx,
    paymentId,
    fromStatus,
    toStatus,
    reason
) =>
    trx('payment_events').insert({
        payment_id: paymentId,
        from_status: fromStatus,
        to_status: toStatus,
        reason: reason || null
    });

const transition = async (
    trx,
    payment,
    nextStatus,
    reason,
    extraUpdates = {}
) => {
    assertTransition(payment.status, nextStatus);

    const count = await trx('payments')
        .where({
            id: payment.id,
            status: payment.status
        })
        .update({
            status: nextStatus,
            updated_at: trx.fn.now(),
            ...extraUpdates
        });

    if (count !== 1) {
        throw createError(
            'Payment changed concurrently; reload and retry',
            409
        );
    }

    await recordEvent(
        trx,
        payment.id,
        payment.status,
        nextStatus,
        reason
    );

    return trx('payments')
        .where({ id: payment.id })
        .first();
};

const getExisting = async (key, requestHash) => {
    const existing = await db('idempotency_records')
        .where({ key })
        .first();

    if (!existing) return null;

    if (existing.request_hash !== requestHash) {
        throw createError(
            'Idempotency key was used with a different request',
            409
        );
    }

    if (existing.payment_id) {
        const payment = await db('payments')
            .where({ id: existing.payment_id })
            .first();

        if (payment) {
            return { payment, replayed: true };
        }
    }

    if (existing.response_json) {
        return {
            payment: JSON.parse(existing.response_json),
            replayed: true
        };
    }

    throw createError(
        'This request is already being processed; retry with the same key',
        409
    );
};

// Inquiry with Module 5 fee calculation.
const createInquiry = async (input) => {
    ensureDatabase();

    return db.transaction(async (trx) => {
        const service = await getActiveService(trx, input.serviceId);

        const amount = fromPiastres(toPiastres(input.billAmount));

        if (
            toPiastres(amount) < toPiastres(service.min_amount) ||
            toPiastres(amount) > toPiastres(service.max_amount)
        ) {
            throw createError('Bill amount is outside the service limits');
        }

        await validateInputFields(
            trx,
            service.id,
            input.inputData || {}
        );

        // Module 5 selects the correct fee strategy.
        const feeQuote = await feeService.calculateFee(
            {
                serviceId: service.id,
                amount
            },
            trx
        );

        return {
            biller: {
                id: service.biller_id,
                code: service.biller_code,
                name: service.biller_name
            },
            service: {
                id: service.id,
                name: service.service_name
            },
            billAccountRef: input.billAccountRef.trim(),
            billAmount: amount,
            feeAmount: feeQuote.feeAmount,
            totalAmount: feeQuote.totalAmount,
            promotionApplied: feeQuote.promotionApplied,
            inputData: input.inputData || {},
            inquiryStatus: 'LOCAL_VALIDATION_ONLY',
            note: 'External biller inquiry is handled by Module 4; fee calculation is handled by Module 5.'
        };
    });
};

// Create payment and reserve the bill amount plus service fee.
const createPaymentTransaction = async (
    input,
    requestHash,
    key
) => db.transaction(async (trx) => {
    await trx('idempotency_records').insert({
        key,
        request_hash: requestHash,
        response_json: null
    });

    const customer = await trx('users')
        .where({
            id: input.customerId,
            user_type: 'CUSTOMER'
        })
        .first();

    if (!customer) {
        throw createError('Customer not found', 404);
    }

    if (customer.status !== 'ACTIVE') {
        throw createError('Customer account is not active', 403);
    }

    // Optional agent attribution for agent-assisted payments.
    // Existing customer-only payment requests remain unchanged.
    let agentId = null;
    if (input.agentId !== undefined && input.agentId !== null) {
        const agent = await trx('users')
            .where({
                id: input.agentId,
                user_type: 'AGENT'
            })
            .first();

        if (!agent) {
            throw createError('Agent not found', 404);
        }

        if (agent.status !== 'ACTIVE') {
            throw createError('Agent account is not active', 403);
        }

        agentId = agent.id;
    }

    const service = await getActiveService(
        trx,
        input.serviceId
    );

    const billAmount = fromPiastres(
        toPiastres(input.billAmount)
    );

    if (
        toPiastres(billAmount) < toPiastres(service.min_amount) ||
        toPiastres(billAmount) > toPiastres(service.max_amount)
    ) {
        throw createError('Bill amount is outside the service limits');
    }

    const inputData = input.inputData || {};

    await validateInputFields(
        trx,
        service.id,
        inputData
    );

    // Calculate the fee using Module 5.
    // Supports FIXED, PERCENTAGE, TIERED and active promotions.
    const feeQuote = await feeService.calculateFee(
        {
            serviceId: service.id,
            amount: billAmount
        },
        trx
    );

    const feeAmount = feeQuote.feeAmount;
    const totalAmount = feeQuote.totalAmount;

    // Agent-assisted payments are funded from the agent's wallet.
    // Customer-only payments continue to use the customer's wallet.
    const walletOwnerId = agentId || input.customerId;
    const wallet = await trx('wallets')
        .where({ user_id: walletOwnerId })
        .first();

    if (!wallet) {
        throw createError(
            agentId ? 'Agent wallet not found' : 'Customer wallet not found',
            404
        );
    }

    // Lock the payer's wallet row against concurrent payment attempts.
    const walletUpdated = await trx('wallets')
        .where({ id: wallet.id })
        .update({
            version: trx.raw('[version] + 1')
        });

    if (walletUpdated !== 1) {
        throw createError('Unable to lock payer wallet', 409);
    }

    const balances = await calculateLedgerBalances(
        trx,
        wallet.id
    );

    if (balances.available < toPiastres(totalAmount)) {
        throw createError(
            'Insufficient available wallet balance',
            409
        );
    }

    const [payment] = await trx('payments')
        .insert({
            reference: makeReference(),
            customer_id: input.customerId,
            agent_id: agentId,
            service_id: service.id,
            bill_account_ref: input.billAccountRef.trim(),
            bill_amount: billAmount,
            fee_amount: feeAmount,
            total_amount: totalAmount,
            status: 'INITIATED',
            input_data: JSON.stringify(inputData)
        })
        .returning('*');

    await recordEvent(
        trx,
        payment.id,
        null,
        'INITIATED',
        'Payment request created'
    );

    await trx('holds').insert({
        wallet_id: wallet.id,
        payment_id: payment.id,
        amount: totalAmount,
        status: 'ACTIVE'
    });

    await trx('ledger_entries').insert({
        wallet_id: wallet.id,
        payment_id: payment.id,
        entry_type: 'HOLD',
        amount: totalAmount,
        reason: `Funds held for payment ${payment.reference}`,
        created_by: agentId || input.customerId
    });

    const current = await transition(
        trx,
        payment,
        'FUNDS_HELD',
        'Wallet funds reserved'
    );

    await trx('idempotency_records')
        .where({ key })
        .update({
            payment_id: payment.id,
            response_json: JSON.stringify({
                reference: current.reference,
                status: current.status
            })
        });

    return {
        payment: current,
        replayed: false
    };
});

const createPayment = async (input) => {
    ensureDatabase();

    const key = String(input.idempotencyKey || '').trim();

    const canonical = {
        customerId: input.customerId,
        serviceId: input.serviceId,
        billAccountRef: input.billAccountRef.trim(),
        billAmount: fromPiastres(
            toPiastres(input.billAmount)
        ),
        inputData: input.inputData || {}
    };

    // Include agent attribution in the idempotency hash only when supplied.
    // This preserves hashes for existing customer-only requests.
    if (input.agentId !== undefined && input.agentId !== null) {
        canonical.agentId = input.agentId;
    }

    const requestHash = hashRequest(canonical);

    const existing = await getExisting(key, requestHash);

    if (existing) return existing;

    try {
        return await createPaymentTransaction(
            {
                ...input,
                billAmount: canonical.billAmount
            },
            requestHash,
            key
        );
    } catch (error) {
        if (isDuplicateKeyError(error)) {
            const replay = await getExisting(
                key,
                requestHash
            );

            if (replay) return replay;
        }

        throw error;
    }
};

const getPaymentByReference = async (reference) => {
    ensureDatabase();

    const payment = await db('payments')
        .where({ reference })
        .first();

    if (!payment) {
        throw createError('Payment not found', 404);
    }

    const events = await db('payment_events')
        .where({ payment_id: payment.id })
        .orderBy('occurred_at', 'asc');

    return {
        ...payment,
        input_data: payment.input_data
            ? JSON.parse(payment.input_data)
            : {},
        events
    };
};

const markSentToBiller = async (reference) =>
    db.transaction(async (trx) => {
        const payment = await trx('payments')
            .where({ reference })
            .first();

        if (!payment) {
            throw createError('Payment not found', 404);
        }

        return transition(
            trx,
            payment,
            'SENT_TO_BILLER',
            'Payment dispatched to biller adapter'
        );
    });

const releaseActiveHold = async (trx, payment, reason) => {
    const hold = await trx('holds')
        .where({ payment_id: payment.id })
        .first();

    if (!hold || hold.status !== 'ACTIVE') {
        throw createError(
            'Active payment hold not found; refusing duplicate release/capture',
            409
        );
    }

    const count = await trx('holds')
        .where({
            id: hold.id,
            status: 'ACTIVE'
        })
        .update({ status: 'RELEASED' });

    if (count !== 1) {
        throw createError(
            'Payment hold was already processed',
            409
        );
    }

    await trx('ledger_entries').insert({
        wallet_id: hold.wallet_id,
        payment_id: payment.id,
        entry_type: 'HOLD_RELEASE',
        amount: hold.amount,
        reason
    });
};

const captureActiveHold = async (trx, payment, reason) => {
    const hold = await trx('holds')
        .where({ payment_id: payment.id })
        .first();

    if (!hold || hold.status !== 'ACTIVE') {
        throw createError(
            'Active payment hold not found; refusing duplicate capture',
            409
        );
    }

    const count = await trx('holds')
        .where({
            id: hold.id,
            status: 'ACTIVE'
        })
        .update({ status: 'CAPTURED' });

    if (count !== 1) {
        throw createError(
            'Payment hold was already processed',
            409
        );
    }

    await trx('ledger_entries').insert({
        wallet_id: hold.wallet_id,
        payment_id: payment.id,
        entry_type: 'CHARGE',
        amount: hold.amount,
        reason
    });
};

const applyBillerResult = async (
    reference,
    result,
    billerReference,
    reason,
    source = 'BILLER'
) => {
    ensureDatabase();

    if (!['SUCCESS', 'FAILED', 'UNKNOWN'].includes(result)) {
        throw createError('result must be SUCCESS, FAILED or UNKNOWN');
    }

    // The notification is sent only after the payment transaction commits.
    // A repeated callback for an already-final payment will not send it again.
    // UNKNOWN is notified only on the first transition into UNKNOWN.
    const outcome = await db.transaction(async (trx) => {
        const payment = await trx('payments')
            .where({ reference })
            .first();

        if (!payment) {
            throw createError('Payment not found', 404);
        }

        if (['COMPLETED', 'REFUNDED', 'REJECTED'].includes(payment.status)) {
            if (payment.status === 'COMPLETED' && payment.agent_id) {
                await commissionService.creditAgentCommissionInTransaction(trx, payment);
            }
            return { payment, notificationOutcome: null };
        }

        if (!['FUNDS_HELD', 'SENT_TO_BILLER', 'UNKNOWN'].includes(payment.status)) {
            throw createError(`Cannot apply biller result while payment is ${payment.status}`, 409);
        }

        if (payment.status === 'UNKNOWN' && source !== 'RECONCILIATION' && result !== 'UNKNOWN') {
            throw createError(
                'UNKNOWN payments can only be resolved by reconciliation, not an ordinary callback',
                409
            );
        }

        const extra = billerReference ? { biller_reference: billerReference } : {};

        if (result === 'UNKNOWN') {
            if (payment.status === 'UNKNOWN') {
                return { payment, notificationOutcome: null };
            }
            const updated = await transition(
                trx, payment, 'UNKNOWN',
                reason || 'Biller response uncertain; funds remain held', extra
            );
            return { payment: updated, notificationOutcome: 'UNKNOWN' };
        }

        if (result === 'SUCCESS') {
            const completed = await transition(
                trx, payment, 'COMPLETED',
                reason || 'Biller confirmed successful payment', extra
            );

            await captureActiveHold(trx, payment, `Payment captured for ${reference}`);

            if (completed.agent_id) {
                await commissionService.creditAgentCommissionInTransaction(trx, completed);
            }

            return { payment: completed, notificationOutcome: 'SUCCESS' };
        }

        const failed = await transition(
            trx, payment, 'FAILED',
            reason || 'Biller definitively rejected payment', extra
        );

        await releaseActiveHold(trx, payment, `Funds released after confirmed failure for ${reference}`);

        const refunded = await transition(
            trx, failed, 'REFUNDED',
            'Held funds released after confirmed failure'
        );

        return { payment: refunded, notificationOutcome: 'FAILED' };
    });

    if (outcome.notificationOutcome) {
        if (eventBus) {
            try {
                await eventBus.publish('payment.outcome', {
                    paymentId: outcome.payment.id,
                    outcome: outcome.notificationOutcome,
                    reason: reason || null
                });
            } catch (publishError) {
                // Broker failure must never undo a committed financial payment.
                console.error(`Could not publish payment.outcome for ${reference}:`, publishError.message);
            }
        } else if (notificationService) {
            try {
                // Use the Notifications module directly when no event bus is configured.
                // Delivery happens after the financial transaction commits.
                await notificationService.notifyPaymentOutcome(
                    outcome.payment.id,
                    outcome.notificationOutcome,
                    reason || null
                );
            } catch (notificationError) {
                // Notification failure must never roll back a committed payment.
                console.error(`Could not deliver payment notification for ${reference}:`, notificationError.message);
            }
        }
    }

    return outcome.payment;
};

module.exports = {
    setDatabase,
    setEventBus,
    setNotificationService,
    createInquiry,
    createPayment,
    getPaymentByReference,
    markSentToBiller,
    applyBillerResult
};