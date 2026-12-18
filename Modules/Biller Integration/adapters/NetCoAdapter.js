
'use strict';

const BillerAdapter = require('./BillerAdapter');
const { request } = require('./httpClient');

class NetCoAdapter extends BillerAdapter {
    constructor(options = {}) {
        super('NetCo');

        this.baseUrl = (
            options.baseUrl ||
            process.env.NETCO_BASE_URL ||
            'http://netco:5104'
        ).replace(/\/$/, '');

        this.timeoutMs = Number(
            options.timeoutMs ||
            process.env.NETCO_TIMEOUT_MS ||
            30000
        );
    }

    async inquire(input) {
        const accountNumber = typeof input === 'string'
            ? input
            : input?.accountNumber || input?.billAccountRef;

        if (!accountNumber || typeof accountNumber !== 'string') {
            const error = new Error('Valid account number is required');
            error.statusCode = 400;
            throw error;
        }

        const response = await request(`${this.baseUrl}/inquiries`, {
            method: 'POST',
            timeoutMs: this.timeoutMs,
            headers: {
                'content-type': 'application/json'
            },
            body: JSON.stringify({
                accountNumber: accountNumber.trim()
            })
        });

        const data = typeof response.data === 'string'
            ? JSON.parse(response.data)
            : response.data;

        if (!response.ok) {
            const error = new Error(
                data?.message || 'NetCo inquiry failed'
            );

            error.statusCode = response.status;
            error.definitive =
                response.status >= 400 &&
                response.status < 500 &&
                response.status !== 408 &&
                response.status !== 429;

            throw error;
        }

        const invoice = data?.invoice;

        if (!invoice || !Number.isFinite(Number(invoice.amount))) {
            throw new Error('NetCo returned an invalid invoice response');
        }

        return {
            status: 'SUCCESS',
            billAmount: Number(invoice.amount),
            billerReference: invoice.invoiceId,
            message: 'Invoice retrieved successfully',
            invoice
        };
    }

    async pay() {
        const error = new Error(
            'NetCo does not support individual live payments; submit a CSV batch'
        );

        error.statusCode = 405;
        throw error;
    }

    async queryPayment() {
        const error = new Error(
            'NetCo payment status is available through the settlement result CSV'
        );

        error.statusCode = 405;
        throw error;
    }

    async uploadBatch(csv, batchReference) {
        const response = await request(`${this.baseUrl}/batches`, {
            method: 'POST',
            timeoutMs: this.timeoutMs,
            headers: {
                'content-type': 'text/csv; charset=utf-8',
                'x-batch-reference': batchReference
            },
            body: csv
        });

        let data = response.data;

        if (typeof data === 'string') {
            try {
                data = JSON.parse(data);
            } catch {
                data = null;
            }
        }

        if (!response.ok) {
            const error = new Error(
                data?.message ||
                (typeof response.data === 'string' && response.data.trim()) ||
                'NetCo batch upload failed'
            );

            error.statusCode = response.status;
            error.definitive =
                response.status >= 400 &&
                response.status < 500;

            throw error;
        }

        if (!data || typeof data !== 'object') {
            throw new Error(
                'NetCo returned an invalid batch upload response'
            );
        }

        return {
            batchReference: data.batchReference,
            status: data.status,
            acceptedRows: data.acceptedRows
        };
    }

    async downloadResults(batchReference) {
        const response = await request(
            `${this.baseUrl}/batches/${encodeURIComponent(batchReference)}/results`,
            {
                method: 'GET',
                timeoutMs: this.timeoutMs,
                headers: {
                    accept: 'text/csv'
                }
            }
        );

        if (response.status === 202) {
            return {
                ready: false,
                csv: null
            };
        }

        if (!response.ok) {
            const error = new Error(
                typeof response.data === 'string'
                    ? response.data
                    : response.data?.message || 'NetCo result download failed'
            );

            error.statusCode = response.status;
            throw error;
        }

        return {
            ready: true,
            csv: String(response.data || '')
        };
    }
}

module.exports = NetCoAdapter;