'use strict';

const { formatMoney } = require('../../utils/money');

let db;

function setDatabase(databaseConnection) {
    db = databaseConnection;
}

function ensureDatabase() {
    if (!db) {
        throw new Error('Notifications database connection is not initialized');
    }
}

function buildMessage(payment, outcome, reason) {
    const amount = formatMoney(payment.total_amount);
    const billerName = payment.biller_name || 'PayLink';

    if (outcome === 'SUCCESS') {
        return `PayLink: Your payment ${payment.reference} of EGP ${amount} to ${billerName} was completed successfully.`;
    }

    if (outcome === 'UNKNOWN') {
        return `PayLink: Your payment ${payment.reference} of EGP ${amount} to ${billerName} is still processing. The amount remains on hold. We will update you when the result is confirmed.`;
    }

    return `PayLink: Your payment ${payment.reference} of EGP ${amount} to ${billerName} failed. ${reason || 'Please contact support.'}`;
}

async function sendWithRetry(url, payload, maxAttempts = 3) {
    let lastError = null;

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
        try {
            if (!url) throw new Error('Notification provider URL is not configured');

            const response = await fetch(url, {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify(payload),
                signal: AbortSignal.timeout(5000)
            });

            const responseBody = await response.json().catch(() => ({}));
            if (!response.ok) {
                throw new Error(responseBody.message || `Provider returned HTTP ${response.status}`);
            }

            return {
                status: 'SENT',
                attempts: attempt,
                lastError: null
            };
        } catch (error) {
            lastError = error;
            if (attempt < maxAttempts) {
                await new Promise(resolve => setTimeout(resolve, 250 * attempt));
            }
        }
    }

    return {
        status: 'UNDELIVERED',
        attempts: maxAttempts,
        lastError: lastError ? lastError.message : 'Notification delivery failed'
    };
}

function isDuplicateNotificationError(error) {
    return Boolean(error && (
        error.number === 2601 || error.number === 2627 ||
        (error.code === 'EREQUEST' && /duplicate|unique/i.test(error.message || ''))
    ));
}

async function deliverChannel({ payment, user, channel, message, templateCode }) {
    // Claim the unique (payment, channel, template) slot before contacting a provider.
    // This prevents concurrent/replayed callbacks from sending the same notification twice.
    let notificationId;
    try {
        const [inserted] = await db('notifications').insert({
            payment_id: payment.id,
            user_id: user.id,
            channel,
            template_code: templateCode,
            message,
            status: 'PENDING',
            attempts: 0,
            sent_at: null
        }).returning('id');
        notificationId = inserted && typeof inserted === 'object' ? inserted.id : inserted;
    } catch (error) {
        if (isDuplicateNotificationError(error)) {
            return { channel, status: 'DUPLICATE_SKIPPED', attempts: 0 };
        }
        throw error;
    }

    const isSms = channel === 'SMS';
    const recipient = isSms ? user.phone : user.id;
    const providerUrl = isSms ? process.env.MOCK_SMS_URL : process.env.MOCK_PUSH_URL;

    let delivery;
    if (isSms && !user.phone) {
        delivery = {
            status: 'UNDELIVERED',
            attempts: 0,
            lastError: 'User phone number is not available'
        };
    } else {
        delivery = await sendWithRetry(providerUrl, {
            userId: user.id,
            recipient,
            phone: isSms ? user.phone : undefined,
            paymentId: payment.id,
            paymentReference: payment.reference,
            channel,
            message
        });
    }

    await db('notifications')
        .where({ id: notificationId })
        .update({
            status: delivery.status,
            attempts: delivery.attempts,
            sent_at: delivery.status === 'SENT' ? db.fn.now() : null
        });

    if (delivery.status === 'UNDELIVERED') {
        console.error(`${channel} notification failed for ${payment.reference}: ${delivery.lastError}`);
    }

    return { channel, ...delivery };
}

async function notifyPaymentOutcome(paymentId, outcome, reason = null) {
    ensureDatabase();

   if (!['SUCCESS', 'FAILED', 'UNKNOWN'].includes(outcome)) {
    throw new Error('Notification outcome must be SUCCESS, FAILED or UNKNOWN');
}   
    const payment = await db('payments as p')
        .join('users as u', 'u.id', 'p.customer_id')
        .leftJoin('biller_services as bs', 'bs.id', 'p.service_id')
        .leftJoin('billers as b', 'b.id', 'bs.biller_id')
        .where('p.id', paymentId)
        .select(
            'p.id', 'p.reference', 'p.total_amount', 'p.customer_id',
            'u.id as user_id', 'u.name as user_name', 'u.phone',
            'b.name as biller_name'
        )
        .first();

    if (!payment) {
        throw new Error('Payment or customer was not found for notification');
    }

    const user = {
        id: payment.user_id,
        name: payment.user_name,
        phone: payment.phone
    };
    const message = buildMessage(payment, outcome, reason);
    const templateCode = outcome === 'SUCCESS'
    ? 'PAYMENT_COMPLETED'
    : `PAYMENT_${outcome}`;

    const notifications = await Promise.all([
        deliverChannel({ payment, user, channel: 'SMS', message, templateCode }),
        deliverChannel({ payment, user, channel: 'PUSH', message, templateCode })
    ]);

    return { paymentId, outcome, notifications };
}

async function getPaymentNotifications(paymentId) {
    ensureDatabase();

    return db('notifications')
        .where({ payment_id: paymentId })
        .orderBy('sent_at', 'desc');
}

module.exports = {
    setDatabase,
    notifyPaymentOutcome,
    getPaymentNotifications
};
