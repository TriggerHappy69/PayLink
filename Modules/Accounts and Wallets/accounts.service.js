let db;

const setDatabase = (databaseConnection) => {
    db = databaseConnection;
};

const checkDatabase = () => {
    if (!db) {
        throw new Error('Database connection is not initialized');
    }
};

const createError = (message, statusCode) => {
    const error = new Error(message);
    error.statusCode = statusCode;
    return error;
};

// Convert DECIMAL amount to integer piastres.
// This avoids JavaScript floating-point balance calculations.
const toCents = (amount) => {
    const value = String(amount);

    if (!/^\d+(\.\d{1,2})?$/.test(value)) {
        throw new Error('Invalid decimal amount in ledger');
    }

    const [whole, fraction = ''] = value.split('.');
    return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'));
};

const fromCents = (cents) => {
    const negative = cents < 0n;
    const absolute = negative ? -cents : cents;

    const whole = absolute / 100n;
    const fraction = String(absolute % 100n).padStart(2, '0');

    return `${negative ? '-' : ''}${whole}.${fraction}`;
};

const getDailyLimit = (verificationLevel) => {
    if (verificationLevel === 'BASIC') {
        return '5000.00';
    }

    if (verificationLevel === 'VERIFIED') {
        return '30000.00';
    }

    return '0.00';
};

// Calculate available and held balances from immutable ledger entries.
const calculateBalances = (entries) => {
    let available = 0n;
    let held = 0n;

    for (const entry of entries) {
        const amount = toCents(entry.amount);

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
                throw new Error(
                    `Unsupported ledger entry type: ${entry.entry_type}`
                );
        }

        if (available < 0n || held < 0n) {
            throw createError(
                'Ledger calculation resulted in a negative wallet balance',
                500
            );
        }
    }

    return {
        availableBalance: fromCents(available),
        heldBalance: fromCents(held)
    };
};

// 1. CUSTOMER REGISTRATION
const registerCustomer = async (customerData) => {
    checkDatabase();

    const { name, phone, email, nationalId } = customerData;

    try {
        return await db.transaction(async (trx) => {
            const [customer] = await trx('users')
                .insert({
                    name: name.trim(),
                    phone,
                    email: email || null,
                    national_id: nationalId,
                    user_type: 'CUSTOMER',
                    verification_level: 'BASIC',
                    status: 'ACTIVE'
                })
                .returning([
                    'id',
                    'name',
                    'phone',
                    'email',
                    'national_id',
                    'user_type',
                    'verification_level',
                    'status',
                    'created_at'
                ]);

            const [wallet] = await trx('wallets')
                .insert({
                    user_id: customer.id,
                    currency: 'EGP'
                })
                .returning(['id', 'user_id', 'currency', 'version']);

            await trx('audit_log').insert({
                actor_id: customer.id,
                action: 'CUSTOMER_REGISTERED',
                entity_type: 'USER',
                entity_id: customer.id,
                reason: 'New customer registration'
            });

            return {
                customer,
                wallet,
                initialBalance: {
                    availableBalance: '0.00',
                    heldBalance: '0.00'
                }
            };
        });
    } catch (error) {
        if (error.number === 2601 || error.number === 2627) {
            throw createError(
                'Phone, email or national ID is already registered',
                409
            );
        }

        throw error;
    }
};

// ADMIN: Create an Agent account and its wallet atomically.
const createAgent = async (agentData) => {
    checkDatabase();
    const { name, phone, email, terminalId, adminId } = agentData;

    try {
        return await db.transaction(async (trx) => {
            const admin = await trx('users').where({
                id: adminId,
                user_type: 'STAFF',
                staff_role: 'ADMIN',
                status: 'ACTIVE'
            }).first();

            if (!admin) {
                throw createError(
                    'An active Admin account is required to create an Agent',
                    403
                );
            }

            const [agent] = await trx('users').insert({
                name: name.trim(),
                phone,
                email: email || null,
                user_type: 'AGENT',
                terminal_id: terminalId || null,
                status: 'ACTIVE'
            }).returning([
                'id',
                'name',
                'phone',
                'email',
                'user_type',
                'terminal_id',
                'status',
                'created_at'
            ]);

            const [wallet] = await trx('wallets').insert({
                user_id: agent.id,
                currency: 'EGP'
            }).returning(['id', 'user_id', 'currency', 'version']);

            await trx('audit_log').insert({
                actor_id: adminId,
                action: 'AGENT_CREATED',
                entity_type: 'USER',
                entity_id: agent.id,
                reason: `Agent account created for ${agent.name}`
            });

            return {
                agent,
                wallet,
                initialBalance: {
                    availableBalance: '0.00',
                    heldBalance: '0.00'
                }
            };
        });
    } catch (error) {
        if (error.number === 2601 || error.number === 2627) {
            throw createError(
                'Phone, email or national ID is already registered',
                409
            );
        }

        throw error;
    }
};

// 2. GET CUSTOMER ACCOUNT
const getAccountById = async (id) => {
    checkDatabase();

    const customer = await db('users')
        .where({
            id,
            user_type: 'CUSTOMER'
        })
        .first();

    if (!customer) {
        throw createError('Customer not found', 404);
    }

    const wallet = await db('wallets')
        .where({ user_id: id })
        .first();

    return {
        id: customer.id,
        name: customer.name,
        phone: customer.phone,
        email: customer.email,
        user_type: customer.user_type,
        verification_level: customer.verification_level,
        dailyLimit: getDailyLimit(customer.verification_level),
        status: customer.status,
        wallet
    };
};

// 3. UPDATE CUSTOMER
const updateAccount = async (id, customerData) => {
    checkDatabase();

    const customer = await db('users')
        .where({
            id,
            user_type: 'CUSTOMER'
        })
        .first();

    if (!customer) {
        throw createError('Customer not found', 404);
    }

    const updates = {};

    for (const field of ['name', 'phone', 'email']) {
        if (customerData[field] !== undefined) {
            updates[field] = customerData[field];
        }
    }

    if (Object.keys(updates).length === 0) {
        throw createError('No valid fields provided', 400);
    }

    try {
        await db('users')
            .where({ id })
            .update(updates);

        await db('audit_log').insert({
            actor_id: id,
            action: 'CUSTOMER_UPDATED',
            entity_type: 'USER',
            entity_id: id,
            reason: 'Customer profile updated'
        });

        return getAccountById(id);
    } catch (error) {
        if (error.number === 2601 || error.number === 2627) {
            throw createError('Phone or email is already registered', 409);
        }

        throw error;
    }
};

// 4. GET ALL CUSTOMERS
const getAllCustomers = async () => {
    checkDatabase();

    return db('users')
        .where({ user_type: 'CUSTOMER' })
        .select(
            'id',
            'name',
            'phone',
            'email',
            'verification_level',
            'status',
            'created_at'
        );
};

// 5. VERIFICATION LEVEL UPGRADE
const upgradeVerification = async (customerId, approvedBy, reason) => {
    checkDatabase();

    return db.transaction(async (trx) => {
        const admin = await trx('users')
            .where({
                id: approvedBy,
                user_type: 'STAFF',
                staff_role: 'ADMIN',
                status: 'ACTIVE'
            })
            .first();

        if (!admin) {
            throw createError('Active ADMIN approval is required', 403);
        }

        const account = await trx('users')
            .where({ id: customerId })
            .whereIn('user_type', ['CUSTOMER', 'AGENT'])
            .first();

        if (!account) {
            throw createError('Customer or Agent account not found', 404);
        }

        if (account.status !== 'ACTIVE') {
            throw createError('Account is not active', 400);
        }

        if (account.verification_level === 'VERIFIED') {
            throw createError('Customer is already VERIFIED', 409);
        }

        if (account.verification_level !== 'BASIC') {
            throw createError('Customer must have BASIC level', 400);
        }

        await trx('users')
            .where({ id: customerId })
            .update({
                verification_level: 'VERIFIED'
            });

        await trx('audit_log').insert({
            actor_id: approvedBy,
            action: 'VERIFICATION_UPGRADED',
            entity_type: 'USER',
            entity_id: customerId,
            reason
        });

        return {
            customerId,
            previousLevel: 'BASIC',
            newLevel: 'VERIFIED',
            dailyLimit: getDailyLimit('VERIFIED')
        };
    });
};

// 6. GET WALLET BALANCE AND TRANSACTION HISTORY (CUSTOMER + AGENT)
const getWalletSummary = async (userId) => {
    checkDatabase();

    const account = await db('users')
        .where({ id: userId })
        .whereIn('user_type', ['CUSTOMER', 'AGENT'])
        .first();

    if (!account) {
        throw createError('Customer or Agent account not found', 404);
    }

    const wallet = await db('wallets')
        .where({ user_id: userId })
        .first();

    if (!wallet) {
        throw createError('Wallet not found', 404);
    }

    const entries = await db('ledger_entries')
        .where({ wallet_id: wallet.id })
        .orderBy('created_at', 'asc')
        .orderBy('id', 'asc');

    // The ledger remains the source of truth for both available and held balances.
    const balances = calculateBalances(entries);

    const paymentOwnerColumn = account.user_type === 'AGENT'
        ? 'agent_id'
        : 'customer_id';

    const payments = await db('payments')
        .where({ [paymentOwnerColumn]: userId })
        .select(
            'id',
            'reference',
            'bill_amount',
            'fee_amount',
            'total_amount',
            'status',
            'created_at',
            'updated_at'
        );

    const transactions = [
        ...entries.map((entry) => ({
            type: 'LEDGER_ENTRY',
            id: entry.id,
            entryType: entry.entry_type,
            amount: entry.amount,
            reason: entry.reason,
            paymentId: entry.payment_id,
            topUpId: entry.topup_id,
            createdAt: entry.created_at
        })),
        ...payments.map((payment) => ({
            type: 'PAYMENT',
            id: payment.id,
            reference: payment.reference,
            billAmount: payment.bill_amount,
            feeAmount: payment.fee_amount,
            amount: payment.total_amount,
            status: payment.status,
            createdAt: payment.created_at,
            updatedAt: payment.updated_at
        }))
    ];

    transactions.sort(
        (a, b) => new Date(a.createdAt) - new Date(b.createdAt)
    );

    return {
        accountId: account.id,
        accountType: account.user_type,
        walletId: wallet.id,
        currency: wallet.currency,
        ...(account.user_type === 'CUSTOMER' ? {
            verificationLevel: account.verification_level,
            dailyLimit: getDailyLimit(account.verification_level)
        } : {}),
        availableBalance: balances.availableBalance,
        heldBalance: balances.heldBalance,
        transactions
    };
};

// 7A. AGENT WALLET TOP-UP
// In this project simulation, CASH_DEPOSIT represents an agent depositing
// cash into their own wallet through the official top-up workflow.
const topUpAgentWallet = async (agentId, topUpData) => {
    checkDatabase();

    const { amount, source } = topUpData;
    const amountInCents = toCents(amount);

    if (amountInCents <= 0n) {
        throw createError('Top-up amount must be positive', 400);
    }

    if (source !== 'CASH_DEPOSIT') {
        throw createError('Source must be CASH_DEPOSIT', 400);
    }

    return db.transaction(async (trx) => {
        const agent = await trx('users')
            .where({
                id: agentId,
                user_type: 'AGENT'
            })
            .first();

        if (!agent) {
            throw createError('Agent not found', 404);
        }

        if (agent.status !== 'ACTIVE') {
            throw createError('Agent account is not active', 400);
        }

        const wallet = await trx('wallets')
            .where({ user_id: agentId })
            .first();

        if (!wallet) {
            throw createError('Agent wallet not found', 404);
        }

        // Serialize wallet updates using the existing version counter.
        const walletUpdated = await trx('wallets')
            .where({ id: wallet.id })
            .update({ version: trx.raw('[version] + 1') });

        if (walletUpdated !== 1) {
            throw createError('Unable to lock agent wallet', 409);
        }

        const [topUp] = await trx('topups')
            .insert({
                wallet_id: wallet.id,
                agent_id: agentId,
                amount: fromCents(amountInCents),
                source,
                status: 'COMPLETED'
            })
            .returning([
                'id',
                'wallet_id',
                'agent_id',
                'amount',
                'source',
                'status',
                'created_at'
            ]);

        const [ledgerEntry] = await trx('ledger_entries')
            .insert({
                wallet_id: wallet.id,
                topup_id: topUp.id,
                entry_type: 'TOPUP',
                amount: fromCents(amountInCents),
                reason: `Agent wallet cash deposit of ${fromCents(amountInCents)} EGP`,
                created_by: agentId
            })
            .returning([
                'id',
                'wallet_id',
                'topup_id',
                'entry_type',
                'amount',
                'created_at'
            ]);

        await trx('audit_log').insert({
            actor_id: agentId,
            action: 'AGENT_WALLET_TOPUP',
            entity_type: 'WALLET',
            entity_id: wallet.id,
            reason: `Agent cash deposit of ${fromCents(amountInCents)} EGP`
        });

        return {
            topUp,
            ledgerEntry,
            message: 'Agent wallet topped up successfully'
        };
    });
};

// 7. WALLET TOP-UP
const topUpWallet = async (customerId, topUpData) => {
    checkDatabase();

    const { amount, source, agentId } = topUpData;

    const amountInCents = toCents(amount);

    if (amountInCents <= 0n) {
        throw createError('Top-up amount must be positive', 400);
    }

    return db.transaction(async (trx) => {
        const customer = await trx('users')
            .where({
                id: customerId,
                user_type: 'CUSTOMER'
            })
            .first();

        if (!customer) {
            throw createError('Customer not found', 404);
        }

        if (customer.status !== 'ACTIVE') {
            throw createError('Customer account is not active', 400);
        }

        const wallet = await trx('wallets')
            .where({ user_id: customerId })
            .first();

        if (!wallet) {
            throw createError('Wallet not found', 404);
        }

        if (source === 'AGENT_CASH') {
            const agent = await trx('users')
                .where({
                    id: agentId,
                    user_type: 'AGENT',
                    status: 'ACTIVE'
                })
                .first();

            if (!agent) {
                throw createError('Active agent not found', 404);
            }
        }

        // Create top-up record
        const [topUp] = await trx('topups')
            .insert({
                wallet_id: wallet.id,
                agent_id: source === 'AGENT_CASH' ? agentId : null,
                amount: fromCents(amountInCents),
                source,
                status: 'COMPLETED'
            })
            .returning([
                'id',
                'wallet_id',
                'agent_id',
                'amount',
                'source',
                'status',
                'created_at'
            ]);

        // Append a credit ledger entry. Never overwrite wallet balances.
        const [ledgerEntry] = await trx('ledger_entries')
            .insert({
                wallet_id: wallet.id,
                topup_id: topUp.id,
                entry_type: 'TOPUP',
                amount: fromCents(amountInCents),
                reason: `Wallet top-up via ${source}`,
                created_by: source === 'AGENT_CASH' ? agentId : customerId
            })
            .returning([
                'id',
                'wallet_id',
                'topup_id',
                'entry_type',
                'amount',
                'created_at'
            ]);

        await trx('audit_log').insert({
            actor_id: source === 'AGENT_CASH' ? agentId : customerId,
            action: 'WALLET_TOPUP',
            entity_type: 'WALLET',
            entity_id: wallet.id,
            reason: `Top-up of ${fromCents(amountInCents)} EGP via ${source}`
        });

        return {
            topUp,
            ledgerEntry,
            message: 'Customer wallet topped up successfully'
        };
    });
};

module.exports = {
    setDatabase,
    registerCustomer,
    createAgent,
    getAccountById,
    updateAccount,
    getAllCustomers,
    upgradeVerification,
    getWalletSummary,
    topUpWallet,
    topUpAgentWallet
};