'use strict';

const BillerAdapter = require('./BillerAdapter');
const { request } = require('./httpClient');

function escapeXml(value) {
    return String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;')
        .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}
function readTag(xml, tag) {
    const safe = tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const match = String(xml).match(new RegExp(`<(?:(?:[\\w.-]+):)?${safe}\\b[^>]*>([\\s\\S]*?)<\\/(?:(?:[\\w.-]+):)?${safe}>`, 'i'));
    return match ? match[1].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').trim() : '';
}
function soapEnvelope(action, fields) {
    const body = Object.entries(fields).map(([key, value]) => `<${key}>${escapeXml(value)}</${key}>`).join('');
    return `<?xml version="1.0" encoding="UTF-8"?><soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body><${action}>${body}</${action}></soap:Body></soap:Envelope>`;
}

class AquaCoAdapter extends BillerAdapter {
    constructor(options = {}) {
        super('AquaCo');
        this.url = options.url || process.env.AQUACO_SOAP_URL || 'http://aquaco:5102/soap';
        this.timeoutMs = Number(options.timeoutMs || process.env.BILLER_TIMEOUT_MS || 10000);
    }

    async call(action, fields, mockMode) {
        const headers = { 'content-type': 'text/xml; charset=utf-8', SOAPAction: action };
        if (mockMode) headers['x-mock-mode'] = mockMode;
        const response = await request(this.url, {
            method: 'POST', timeoutMs: this.timeoutMs, headers,
            body: soapEnvelope(action, fields)
        });
        if (!response.ok) throw Object.assign(new Error(`AquaCo HTTP ${response.status}`), { code: 'AQUA_HTTP_ERROR', statusCode: response.status });
        return String(response.data);
    }

    async inquire(request) {
        const xml = await this.call('InquireBill', { AccountNo: request.accountNumber }, request.mockMode);
        const status = readTag(xml, 'Status').toUpperCase();
        if (status !== 'SUCCESS') return { status: 'FAILED', code: readTag(xml, 'ErrorCode'), message: readTag(xml, 'Message') };
        return {
            status: 'SUCCESS',
            billAmount: readTag(xml, 'DueAmount'),
            billerReference: readTag(xml, 'InvoiceId') || null,
            accountNumber: readTag(xml, 'AccountNo')
        };
    }

    async pay(request) {
        const xml = await this.call('PayBill', {
            AccountNo: request.accountNumber,
            PayRef: request.paymentReference,
            PaidAmount: String(request.amount)
        }, request.mockMode);
        return this.mapResponse(xml);
    }

    async queryPayment(request) {
        const xml = await this.call('GetPaymentStatus', { PayRef: request.paymentReference }, request.mockMode);
        return this.mapResponse(xml);
    }

    mapResponse(xml) {
        const status = readTag(xml, 'Status').toUpperCase();
        if (status === 'SUCCESS') return { status: 'SUCCESS', billerReference: readTag(xml, 'TransactionId') || null, message: readTag(xml, 'Message') };
        if (status === 'FAILED') return { status: 'FAILED', code: readTag(xml, 'ErrorCode') || null, message: readTag(xml, 'Message') };
        return { status: 'UNKNOWN', message: readTag(xml, 'Message') || 'AquaCo status is not definitive' };
    }
}

module.exports = AquaCoAdapter;
