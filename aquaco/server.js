'use strict';

const http = require('node:http');

const PORT = Number(process.env.PORT || 5102);
const payments = new Map();
const bills = new Map([
    ['WATER-123456', { amount: '180.00', billerReference: 'AQUA-BILL-001', paid: false, paidBy: null }],
    ['METER-123456', { amount: '180.00', billerReference: 'AQUA-BILL-002', paid: false, paidBy: null }]
]);

function xml(res, status, content) {
    res.writeHead(status, { 'content-type': 'text/xml; charset=utf-8' });
    res.end(content);
}

function escapeXml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;').replace(/</g, '&lt;')
        .replace(/>/g, '&gt;').replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');
}

function tagValue(source, tag) {
    const safe = tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const match = source.match(new RegExp(`<(?:(?:\\w+):)?${safe}\\b[^>]*>([\\s\\S]*?)<\\/(?:(?:\\w+):)?${safe}>`, 'i'));
    return match ? match[1].trim() : '';
}

function soapResponse(action, fields) {
    const body = Object.entries(fields)
        .map(([key, value]) => `<${key}>${escapeXml(value)}</${key}>`)
        .join('');
    return `<?xml version="1.0" encoding="UTF-8"?>
<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">
  <soap:Body><${action}Response>${body}</${action}Response></soap:Body>
</soap:Envelope>`;
}

function delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

const server = http.createServer(async (req, res) => {
    if (req.method === 'GET' && req.url === '/health') {
        res.writeHead(200, { 'content-type': 'application/json' });
        return res.end(JSON.stringify({ service: 'AquaCo', status: 'UP' }));
    }

    if (req.method !== 'POST' || !req.url.startsWith('/soap')) {
        res.writeHead(404, { 'content-type': 'text/plain' });
        return res.end('Route not found');
    }

    let raw = '';
    req.on('data', chunk => { raw += chunk; });
    req.on('end', async () => {
        try {
            await delay(3000); // AquaCo is intentionally slower (2–4 seconds).
            const mode = String(req.headers['x-mock-mode'] || 'success').toLowerCase();
            if (mode === 'timeout') await delay(12000);

            const actionHeader = String(req.headers.soapaction || '').replace(/["']/g, '');
            const action = actionHeader || (raw.includes('PayBill') ? 'PayBill'
                : raw.includes('GetPaymentStatus') ? 'GetPaymentStatus' : 'InquireBill');

            if (mode === 'failed') {
                return xml(res, 200, soapResponse(`${action}`, {
                    Status: 'FAILED',
                    ErrorCode: 'AQUA_SERVICE_UNAVAILABLE',
                    Message: 'AquaCo could not process the request'
                }));
            }

            if (action === 'InquireBill') {
                const accountNo = tagValue(raw, 'AccountNo');
                const bill = bills.get(accountNo);
                if (!bill || bill.paid) {
                    return xml(res, 200, soapResponse(action, {
                        Status: 'FAILED',
                        ErrorCode: bill && bill.paid ? 'AQUA_BILL_ALREADY_PAID' : 'AQUA_BILL_NOT_FOUND',
                        Message: bill && bill.paid ? 'There is no outstanding invoice for this account; the current invoice has already been paid.' : 'Water bill not found'
                    }));
                }
                return xml(res, 200, soapResponse(action, {
                    Status: 'SUCCESS',
                    AccountNo: accountNo,
                    DueAmount: bill.amount,
                    InvoiceId: bill.billerReference,
                    Message: 'Water bill inquiry completed'
                }));
            }

            if (action === 'PayBill') {
                const reference = tagValue(raw, 'PayRef');
                const accountNo = tagValue(raw, 'AccountNo');
                const amountText = tagValue(raw, 'PaidAmount');
                const amount = Number(amountText);
                const bill = bills.get(accountNo);

                if (payments.has(reference)) {
                    return xml(res, 200, soapResponse(action, payments.get(reference)));
                }
                if (!bill || bill.paid) {
                    return xml(res, 200, soapResponse(action, {
                        Status: 'FAILED',
                        ErrorCode: bill && bill.paid ? 'AQUA_BILL_ALREADY_PAID' : 'AQUA_BILL_NOT_FOUND',
                        Message: bill && bill.paid ? 'This invoice has already been paid. Duplicate payment is not allowed.' : 'Water bill not found'
                    }));
                }
                if (!Number.isFinite(amount) || amount <= 0 || amount !== Number(bill.amount)) {
                    return xml(res, 200, soapResponse(action, {
                        Status: 'FAILED', ErrorCode: 'AQUA_INVALID_AMOUNT', Message: `Payment amount must equal the outstanding invoice amount (${bill.amount})`
                    }));
                }
                if (amount > Number(bill.amount)) {
                    const refused = {
                        Status: 'FAILED',
                        ErrorCode: 'AMOUNT_EXCEEDS_BILL',
                        Message: 'Payment amount cannot exceed the outstanding bill amount'
                    };
                    payments.set(reference, refused);
                    return xml(res, 200, soapResponse(action, refused));
                }

                const success = {
                    Status: 'SUCCESS',
                    TransactionId: `AQUA-PAY-${reference}`,
                    Message: 'Payment confirmed by AquaCo'
                };
                bill.paid = true;
                bill.paidBy = reference;
                payments.set(reference, success);
                return xml(res, 200, soapResponse(action, success));
            }

            if (action === 'GetPaymentStatus') {
                const reference = tagValue(raw, 'PayRef');
                const result = payments.get(reference);
                return xml(res, 200, soapResponse(action, result || {
                    Status: 'UNKNOWN', Message: 'Payment reference not found'
                }));
            }

            return xml(res, 200, soapResponse(action, {
                Status: 'FAILED', ErrorCode: 'UNKNOWN_ACTION', Message: 'Unsupported SOAP action'
            }));
        } catch (error) {
            return xml(res, 500, soapResponse('Fault', {
                faultcode: 'SERVER_ERROR', faultstring: error.message
            }));
        }
    });
});

server.listen(PORT, '0.0.0.0', () => {
    console.log(`AquaCo mock listening on port ${PORT}`);
});