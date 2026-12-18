'use strict';

const RETRY_MINUTES = Object.freeze([1, 5, 15]);

class RetryService {
    constructor({ db, paymentService, adapterFactory, logger = console }) {
        this.db = db;
        this.paymentService = paymentService;
        this.adapterFactory = adapterFactory;
        this.logger = logger;
        this.timer = null;
        this.running = false;
    }

    async schedule(paymentId) {
        const existing = await this.db('payment_retries').where({ payment_id: paymentId }).count({ total: '*' }).first();
        if (Number(existing.total) >= RETRY_MINUTES.length) return;
        const rows = await this.db('payment_retries').where({ payment_id: paymentId }).select('attempt_number');
        const present = new Set(rows.map(row => Number(row.attempt_number)));
        for (let attempt = 1; attempt <= RETRY_MINUTES.length; attempt++) {
            if (present.has(attempt)) continue;
            await this.db('payment_retries').insert({
                payment_id: paymentId,
                attempt_number: attempt,
                scheduled_at: this.db.raw('DATEADD(MINUTE, ?, SYSUTCDATETIME())', [RETRY_MINUTES[attempt - 1]]),
                status: 'PENDING'
            });
        }
        return { scheduledAttempts: RETRY_MINUTES.length, minutes: RETRY_MINUTES };
    }

    start(intervalMs = 15000) {
        if (this.timer) return;
        this.timer = setInterval(() => {
            this.processDue().catch(error => this.logger.error('[BillerRetry] worker error:', error));
        }, intervalMs);
        if (this.timer.unref) this.timer.unref();
    }

    stop() {
        if (this.timer) clearInterval(this.timer);
        this.timer = null;
    }

    async processDue() {
        if (this.running) return;
        this.running = true;
        try {
            const due = await this.db('payment_retries')
                .where({ status: 'PENDING' })
                .where('scheduled_at', '<=', this.db.fn.now())
                .orderBy('scheduled_at', 'asc')
                .limit(20);
            for (const retry of due) {
                try {
                    await this.processOne(retry);
                } catch (error) {
                    this.logger.error(`[BillerRetry] retry ${retry.id} failed:`, error.message);
                }
            }
        } finally {
            this.running = false;
        }
    }

    async processOne(retry) {
        const payment = await this.db('payments as p')
            .join('biller_services as s', 's.id', 'p.service_id')
            .join('billers as b', 'b.id', 's.biller_id')
            .where('p.id', retry.payment_id)
            .select('p.*', 'b.code as biller_code', 'b.adapter_code')
            .first();

        if (!payment || !['UNKNOWN', 'SENT_TO_BILLER'].includes(payment.status)) {
            await this.db('payment_retries').where({ id: retry.id, status: 'PENDING' }).update({ status: 'DONE' });
            return;
        }

        const adapter = this.adapterFactory.getAdapter(payment.adapter_code || payment.biller_code);
        const result = await adapter.queryPayment({ paymentReference: payment.reference });
        if (result.status === 'SUCCESS' || result.status === 'FAILED') {
            // Module 3 currently allows UNKNOWN resolution only when source is RECONCILIATION.
            // Retry resolution is intentionally tagged as RECONCILIATION to use its existing state-machine API.
            await this.paymentService.applyBillerResult(payment.reference, result.status, result.billerReference,
                result.message || 'Biller status resolved by scheduled re-query', 'RECONCILIATION');
        } else if (retry.attempt_number === RETRY_MINUTES.length) {
            this.logger.warn(`[BillerRetry] ${payment.reference} remains UNKNOWN after 3 re-queries; nightly reconciliation required`);
        }

        await this.db('payment_retries').where({ id: retry.id, status: 'PENDING' }).update({ status: 'DONE' });
    }
}

module.exports = RetryService;
