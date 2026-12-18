'use strict';

const BillerAdapter = require('./BillerAdapter');
const { requestJson } = require('./httpClient');

class TopUpNetAdapter extends BillerAdapter {
    constructor(options = {}) {
        super('TopUpNet');
        this.baseUrl = (options.baseUrl || process.env.TOPUPNET_BASE_URL || 'http://topupnet:5103').replace(/\/$/, '');
        this.callbackUrl = options.callbackUrl || process.env.TOPUPNET_CALLBACK_URL || 'http://app:5000/api/integration/topupnet/callback';
        this.timeoutMs = Number(options.timeoutMs || process.env.BILLER_TIMEOUT_MS || 10000);
    }

    async inquire(request) {
        const data = await requestJson(`${this.baseUrl}/inquiries`, {
            method: 'POST', timeoutMs: this.timeoutMs,
            body: { phoneNumber: request.accountNumber }
        });
        return { status: 'SUCCESS', billAmount: String(data.amount), billerReference: data.billerReference || null };
    }

    async pay(request) {
        const data = await requestJson(`${this.baseUrl}/payments`, {
            method: 'POST', timeoutMs: this.timeoutMs,
            headers: request.mockMode ? { 'x-mock-mode': request.mockMode } : {},
            body: {
                paymentReference: request.paymentReference,
                phoneNumber: request.accountNumber,
                amount: String(request.amount),
                callbackUrl: this.callbackUrl
            }
        });
        if (String(data.status).toLowerCase() === 'accepted') {
            return { status: 'PENDING', billerReference: data.billerReference || null, message: data.message };
        }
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
        if (status === 'failed') return { status: 'FAILED', billerReference: data.billerReference || null, message: data.message };
        if (status === 'accepted' || status === 'pending') return { status: 'PENDING', billerReference: data.billerReference || null, message: data.message };
        return { status: 'UNKNOWN', billerReference: data.billerReference || null, message: data.message || 'TopUpNet status is unknown' };
    }
}

module.exports = TopUpNetAdapter;
