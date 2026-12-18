'use strict';

class IntegrationService {
    constructor({ db, paymentService, adapterFactory, retryService, logger = console }) {
        this.db = db;
        this.paymentService = paymentService;
        this.adapterFactory = adapterFactory;
        this.retryService = retryService;
        this.logger = logger;
        // Batch/payment relationships are persisted in SQL Server so settlement
        // processing can resume after an application restart.
    }

    async getPaymentContext(reference) {
        const payment = await this.db('payments as p')
            .join('biller_services as s', 's.id', 'p.service_id')
            .join('billers as b', 'b.id', 's.biller_id')
            .where('p.reference', reference)
            .select('p.*', 's.name as service_name', 'b.code as biller_code',
                'b.adapter_code', 'b.name as biller_name')
            .first();
        if (!payment) {
            const error = new Error('Payment not found');
            error.statusCode = 404;
            throw error;
        }
        return payment;
    }

    accountNumber(payment) {
        const input = payment.input_data && typeof payment.input_data === 'string'
            ? JSON.parse(payment.input_data) : (payment.input_data || {});
        return input.accountNumber || input.meterNumber || input.phoneNumber ||
            input.accountNo || payment.bill_account_ref;
    }

    async inquire(input) {
        const service = await this.db('biller_services as s')
            .join('billers as b', 'b.id', 's.biller_id')
            .where('s.id', input.serviceId)
            .where('s.active', true)
            .where('b.active', true)
            .select('s.id', 's.name as service_name', 'b.code as biller_code',
                'b.adapter_code', 'b.name as biller_name')
            .first();
        if (!service) {
            const error = new Error('Active biller service not found');
            error.statusCode = 404;
            throw error;
        }
        const adapter = this.adapterFactory.getAdapter(service.adapter_code || service.biller_code);
        const result = await adapter.inquire({
            accountNumber: input.accountNumber || input.billAccountRef,
            mockMode: input.mockMode
        });
        if (result.status !== 'SUCCESS') {
            const error = new Error(result.message || 'Biller inquiry failed');
            error.statusCode = 422;
            error.code = result.code;
            throw error;
        }
        return {
            biller: service.biller_name,
            service: service.service_name,
            billAccountRef: input.accountNumber || input.billAccountRef,
            billAmount: result.billAmount,
            billerReference: result.billerReference
        };
    }

    async dispatch(reference, options = {}) {
        let payment = await this.getPaymentContext(reference);
        if (payment.status !== 'FUNDS_HELD') {
            const error = new Error(`Payment must be FUNDS_HELD before dispatch; current status is ${payment.status}`);
            error.statusCode = 409;
            throw error;
        }

        const adapter = this.adapterFactory.getAdapter(payment.adapter_code || payment.biller_code);
        await this.paymentService.markSentToBiller(reference);
        payment = await this.getPaymentContext(reference);

        let result;
        try {
            result = await adapter.pay({
                paymentReference: payment.reference,
                accountNumber: this.accountNumber(payment),
                amount: String(payment.bill_amount),
                mockMode: options.mockMode
            });
        } catch (error) {
            if (error.code === 'BILLER_TIMEOUT' || error.code === 'BILLER_CONNECTION_ERROR') {
                await this.paymentService.applyBillerResult(reference, 'UNKNOWN', null, error.message);
                await this.retryService.schedule(payment.id);
                return { reference, status: 'UNKNOWN', message: 'Payment is being processed; funds remain held' };
            }
            if (error.definitive) {
                await this.paymentService.applyBillerResult(reference, 'FAILED', null, error.message);
                return { reference, status: 'REFUNDED', message: error.message };
            }
            await this.paymentService.applyBillerResult(reference, 'UNKNOWN', null, error.message);
            await this.retryService.schedule(payment.id);
            return { reference, status: 'UNKNOWN', message: 'Biller response was uncertain; funds remain held' };
        }

        if (result.status === 'SUCCESS' || result.status === 'FAILED') {
            const updated = await this.paymentService.applyBillerResult(reference, result.status,
                result.billerReference, result.message || `Biller returned ${result.status}`);
            return { reference, status: updated.status, billerResult: result };
        }

        if (result.status === 'PENDING') {
            return { reference, status: 'SENT_TO_BILLER', billerResult: result, message: 'Biller accepted request; awaiting asynchronous callback' };
        }

        await this.paymentService.applyBillerResult(reference, 'UNKNOWN', result.billerReference,
            result.message || 'Biller did not return a definitive result');
        await this.retryService.schedule(payment.id);
        return { reference, status: 'UNKNOWN', billerResult: result, message: 'Payment is being processed; funds remain held' };
    }


    csvEscape(value) {
        const text = String(value == null ? '' : value);
        return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
    }

    parseNetCoCsv(csv) {
        const lines = String(csv || '').trim().split(/\r?\n/);
        if (lines.length < 2) return [];
        const parseLine = (line) => {
            const values = [];
            let value = '', quoted = false;
            for (let i = 0; i < line.length; i++) {
                const char = line[i];
                if (char === '"' && quoted && line[i + 1] === '"') { value += '"'; i++; }
                else if (char === '"') quoted = !quoted;
                else if (char === ',' && !quoted) { values.push(value); value = ''; }
                else value += char;
            }
            values.push(value);
            return values;
        };
        const headers = parseLine(lines[0]).map(h => h.trim());
        return lines.slice(1).filter(Boolean).map(line => {
            const values = parseLine(line);
            return Object.fromEntries(headers.map((header, index) => [header, values[index] || '']));
        });
    }

    async listPendingNetCoPayments() {
        const rows = await this.db('payments as p')
            .join('biller_services as s', 's.id', 'p.service_id')
            .join('billers as b', 'b.id', 's.biller_id')
            .where('p.status', 'FUNDS_HELD')
            .andWhere(function () {
                this.where('b.code', 'NETCO').orWhere('b.adapter_code', 'NETCO');
            })
            .select('p.reference', 'p.bill_account_ref', 'p.bill_amount', 'p.total_amount',
                'p.created_at', 's.name as service_name', 'b.name as biller_name')
            .orderBy('p.created_at', 'asc');
        return rows;
    }

    async listOutstandingNetCoBatches() {
        return this.db('netco_batches')
            .whereIn('status', ['SUBMITTED', 'PROCESSING'])
            .orderBy('created_at', 'asc');
    }

    async submitNetCoBatch(input = {}) {
        let references = Array.isArray(input.paymentReferences) ? [...new Set(input.paymentReferences.map(String))] : [];
        if (!references.length) {
            const pending = await this.listPendingNetCoPayments();
            references = pending.map(payment => payment.reference);
        }
        if (!references.length) {
            const error = new Error('There are no pending NetCo payments to include in a batch');
            error.statusCode = 400;
            throw error;
        }

        const adapter = this.adapterFactory.getAdapter('NETCO');
        const payments = [];
        for (const reference of references) {
            const payment = await this.getPaymentContext(reference);
            if (payment.adapter_code !== 'NETCO' && payment.biller_code !== 'NETCO') {
                const error = new Error(`Payment ${reference} does not belong to NetCo`);
                error.statusCode = 409;
                throw error;
            }
            if (payment.status !== 'FUNDS_HELD') {
                const error = new Error(`Payment ${reference} must be FUNDS_HELD; current status is ${payment.status}`);
                error.statusCode = 409;
                throw error;
            }
            payments.push(payment);
        }

        const requestedBatchReference = `NETCO-${Date.now()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
        const rows = ['paymentReference,accountNumber,amount'];
        for (const payment of payments) {
            rows.push([payment.reference, this.accountNumber(payment), String(payment.bill_amount)]
                .map(value => this.csvEscape(value)).join(','));
        }
        const csv = `${rows.join('\n')}\n`;

        // Persist the batch and its membership before contacting the provider.
        // A restart at any later point will still be able to identify its payments.
        const batch = await this.db.transaction(async trx => {
            const [created] = await trx('netco_batches').insert({
                batch_reference: requestedBatchReference,
                status: 'UPLOADING',
                payment_count: payments.length
            }).returning(['id', 'batch_reference']);
            await trx('netco_batch_payments').insert(payments.map(payment => ({
                batch_id: created.id,
                payment_id: payment.id,
                payment_reference: payment.reference
            })));
            return created;
        });

        // Funds are already held by Module 3. Mark every item sent before handing the batch to NetCo.
        for (const payment of payments) await this.paymentService.markSentToBiller(payment.reference);

        try {
            const result = await adapter.uploadBatch(csv, requestedBatchReference);
            const providerReference = result.batchReference || requestedBatchReference;
            await this.db('netco_batches').where({ id: batch.id }).update({
                batch_reference: providerReference,
                status: 'SUBMITTED',
                submitted_at: this.db.fn.now(),
                provider_status: result.status || 'ACCEPTED',
                updated_at: this.db.fn.now()
            });
            return {
                batchReference: providerReference,
                status: result.status || 'ACCEPTED',
                acceptedRows: result.acceptedRows,
                paymentReferences: payments.map(payment => payment.reference),
                message: 'CSV batch uploaded to NetCo; settlement results will be available later.'
            };
        } catch (error) {
            // Preserve the batch and membership for investigation/recovery. An uncertain
            // upload must not release funds because the provider may have received it.
            await this.db('netco_batches').where({ id: batch.id }).update({
                status: 'UNKNOWN',
                error_message: String(error.message || 'NetCo batch upload failed').slice(0, 1000),
                updated_at: this.db.fn.now()
            });
            for (const payment of payments) {
                try {
                    await this.paymentService.applyBillerResult(payment.reference, 'UNKNOWN', null,
                        `NetCo batch upload uncertain: ${error.message}`);
                    await this.retryService.schedule(payment.id);
                } catch (stateError) {
                    this.logger.error(`[NetCo] Could not mark ${payment.reference} UNKNOWN: ${stateError.message}`);
                }
            }
            throw error;
        }
    }

    async processNetCoResults(batchReference) {
        const batch = await this.db('netco_batches')
            .where({ batch_reference: batchReference })
            .first();
        if (!batch) {
            const error = new Error(`NetCo batch ${batchReference} was not found in persistent storage`);
            error.statusCode = 404;
            throw error;
        }
        if (batch.status === 'COMPLETED') {
            return { batchReference, ready: true, processedCount: 0, results: [], duplicate: true };
        }

        const adapter = this.adapterFactory.getAdapter('NETCO');
        const download = await adapter.downloadResults(batchReference);
        if (!download.ready) {
            await this.db('netco_batches').where({ id: batch.id }).update({
                status: 'PROCESSING', updated_at: this.db.fn.now()
            });
            return { batchReference, ready: false, message: 'NetCo settlement file is not ready yet' };
        }

        const rows = this.parseNetCoCsv(download.csv);
        if (!rows.length) {
            const error = new Error('NetCo settlement CSV is empty or has no data rows');
            error.statusCode = 422;
            throw error;
        }

        const batchPayments = await this.db('netco_batch_payments')
            .where({ batch_id: batch.id })
            .select('payment_reference');
        const knownReferences = new Set(batchPayments.map(row => row.payment_reference));
        const processed = [];
        for (const row of rows) {
            const reference = String(row.paymentReference || '').trim();
            const status = String(row.status || '').trim().toUpperCase();
            if (!reference || !['SUCCESS', 'FAILED'].includes(status)) continue;
            if (!knownReferences.has(reference)) {
                this.logger.warn(`[NetCo] Ignoring reference ${reference}; it is not part of batch ${batchReference}`);
                continue;
            }
            const payment = await this.getPaymentContext(reference);
            if (payment.adapter_code !== 'NETCO' && payment.biller_code !== 'NETCO') continue;
            if (['COMPLETED', 'REFUNDED', 'FAILED', 'REJECTED'].includes(payment.status)) {
                processed.push({ paymentReference: reference, status: payment.status, duplicate: true });
                continue;
            }
            const updated = await this.paymentService.applyBillerResult(reference, status,
                row.billerReference || batchReference, row.message || `NetCo settlement: ${status}`, 'RECONCILIATION');
            processed.push({ paymentReference: reference, status: updated.status, duplicate: false });
        }

        // Mark complete only after every valid row has been applied. If processing throws,
        // the batch remains PROCESSING and can be retried after restart.
        await this.db('netco_batches').where({ id: batch.id }).update({
            status: 'COMPLETED',
            processed_at: this.db.fn.now(),
            updated_at: this.db.fn.now()
        });
        return { batchReference, ready: true, processedCount: processed.length, results: processed };
    }

    async handleTopUpCallback(payload) {
        const reference = String(payload.paymentReference || '').trim();
        const rawStatus = String(payload.status || '').toUpperCase();
        if (!reference || !['SUCCESS', 'FAILED'].includes(rawStatus)) {
            const error = new Error('Callback must contain paymentReference and status success or failed');
            error.statusCode = 400;
            throw error;
        }

        const payment = await this.getPaymentContext(reference);
        if (payment.biller_code !== 'TOPUPNET' && payment.adapter_code !== 'TOPUPNET') {
            const error = new Error('Callback biller does not match TopUpNet');
            error.statusCode = 409;
            throw error;
        }

        const duplicate = ['COMPLETED', 'REFUNDED', 'FAILED', 'REJECTED'].includes(payment.status);
        await this.db('biller_callbacks').insert({
            payment_id: payment.id,
            biller_reference: payload.billerReference || null,
            result: rawStatus,
            duplicate
        });

        if (duplicate) {
            this.logger.warn(`[TopUpNet] Duplicate/late callback ignored for ${reference}`);
            return { accepted: true, duplicate: true, paymentStatus: payment.status };
        }

        try {
            const updated = await this.paymentService.applyBillerResult(
                reference, rawStatus, payload.billerReference || null,
                payload.message || `TopUpNet callback: ${rawStatus}`, 'CALLBACK'
            );
            return { accepted: true, duplicate: false, paymentStatus: updated.status };
        } catch (error) {
            // The current Module 3 service rejects resolving UNKNOWN from a normal callback.
            // Keep the callback recorded; report the conflict rather than bypassing Module 3's ledger/state machine.
            throw error;
        }
    }
}

module.exports = IntegrationService;