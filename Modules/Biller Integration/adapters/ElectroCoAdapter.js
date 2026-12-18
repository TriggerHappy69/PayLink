'use strict';

const BillerAdapter = require('./BillerAdapter');
const { requestJson } = require('./httpClient');

class ElectroCoAdapter extends BillerAdapter {
    constructor(options = {}) {
        super('ElectroCo');
        this.baseUrl = (options.baseUrl || process.env.ELECTROCO_BASE_URL || 'http://electroco:5101').replace(/\/$/, '');
        this.timeoutMs = Number(options.timeoutMs || process.env.BILLER_TIMEOUT_MS || 10000);
    }

    async inquire(request) {
        const data = await requestJson(`${this.baseUrl}/inquiries`, {
            method: 'POST', timeoutMs: this.timeoutMs,
            headers: request.mockMode ? { 'x-mock-mode': request.mockMode } : {},
            body: { meterNumber: request.accountNumber }
        });
        if (data.status !== 'success') return { status: 'FAILED', code: data.errorCode, message: data.message };
        return {
            status: 'SUCCESS',
            billAmount: String(data.billAmount),
            billerReference: data.billerReference || null,
            accountNumber: data.meterNumber
        };
    }

    async pay(request) {
        const data = await requestJson(`${this.baseUrl}/payments`, {
            method: 'POST', timeoutMs: this.timeoutMs,
            headers: request.mockMode ? { 'x-mock-mode': request.mockMode } : {},
            body: {
                paymentReference: request.paymentReference,
                meterNumber: request.accountNumber,
                amount: String(request.amount)
            }
        });
        return this.mapPayment(data);
    }

    async queryPayment(request) {
        const data = await requestJson(`${this.baseUrl}/payments/${encodeURIComponent(request.paymentReference)}`, {
            method: 'GET', timeoutMs: this.timeoutMs
        });
        return this.mapPayment(data);
    }

    mapPayment(data) {
        const status = String(data.status || '').toLowerCase();
        if (status === 'success') return { status: 'SUCCESS', billerReference: data.billerReference || null, message: data.message };
        if (status === 'failed') return { status: 'FAILED', code: data.errorCode || null, message: data.message };
        return { status: 'UNKNOWN', billerReference: data.billerReference || null, message: data.message || 'Payment status is not definitive' };
    }
}

module.exports = ElectroCoAdapter;
