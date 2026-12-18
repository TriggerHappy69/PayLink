'use strict';

const http = require('node:http');

const PORT = Number(process.env.PORT || 5101);
const payments = new Map();

// One outstanding invoice per meter in this mock cycle. A successful payment
// marks that invoice as paid; subsequent inquiries cannot return it again.
// A future billing cycle can provision a new invoice for the same meter.
const bills = new Map([
    ['METER-123456', { amount: '250.00', billerReference: 'ECO-BILL-001', paid: false, paidBy: null }],
    ['METER-999999', { amount: '350.00', billerReference: 'ECO-BILL-002', paid: false, paidBy: null }]
]);

function send(res, status, payload) {
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(payload));
}

function readJson(req) {
    return new Promise((resolve, reject) => {
        let raw = '';
        req.on('data', chunk => { raw += chunk; });
        req.on('end', () => {
            try { resolve(raw ? JSON.parse(raw) : {}); }
            catch (error) { reject(error); }
        });
        req.on('error', reject);
    });
}

function delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

async function applyMockMode(req) {
    const mode = String(req.headers['x-mock-mode'] || 'success').toLowerCase();
    if (mode === 'timeout') await delay(12000);
    return mode;
}

const server = http.createServer(async (req, res) => {
    try {
        const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);

        if (req.method === 'GET' && url.pathname === '/health') {
            return send(res, 200, { service: 'ElectroCo', status: 'UP' });
        }

        if (req.method === 'POST' && url.pathname === '/inquiries') {
            const mode = await applyMockMode(req);
            const body = await readJson(req);
            if (mode === 'failed') {
                return send(res, 422, { status: 'failed', errorCode: 'INVALID_METER', message: 'Meter number was not found' });
            }

            const meterNumber = String(body.meterNumber || '').trim();
            const bill = bills.get(meterNumber);
            if (!bill || bill.paid) {
                return send(res, 404, {
                    status: 'failed',
                    errorCode: bill && bill.paid ? 'BILL_ALREADY_PAID' : 'BILL_NOT_FOUND',
                    message: bill && bill.paid
                        ? 'There is no unpaid bill for this meter. The current invoice has already been paid.'
                        : 'No unpaid bill found for this meter'
                });
            }

            return send(res, 200, {
                status: 'success',
                meterNumber,
                billAmount: bill.amount,
                billerReference: bill.billerReference,
                message: 'Bill inquiry completed'
            });
        }

        if (req.method === 'POST' && url.pathname === '/payments') {
            const mode = await applyMockMode(req);
            const body = await readJson(req);
            const paymentReference = String(body.paymentReference || '').trim();
            if (!paymentReference) {
                return send(res, 400, { status: 'failed', errorCode: 'MISSING_REFERENCE', message: 'paymentReference is required' });
            }

            // Same payment reference is idempotent: return the original outcome.
            if (payments.has(paymentReference)) {
                return send(res, 200, payments.get(paymentReference));
            }

            if (mode === 'failed') {
                const failed = {
                    status: 'failed', paymentReference,
                    errorCode: 'PAYMENT_REJECTED',
                    message: 'ElectroCo rejected the payment'
                };
                payments.set(paymentReference, failed);
                return send(res, 422, failed);
            }

            const meterNumber = String(body.meterNumber || '').trim();
            const bill = bills.get(meterNumber);
            if (!bill) {
                return send(res, 404, { status: 'failed', paymentReference, errorCode: 'BILL_NOT_FOUND', message: 'No bill found for this meter' });
            }
            if (bill.paid) {
                return send(res, 409, {
                    status: 'failed', paymentReference,
                    errorCode: 'BILL_ALREADY_PAID',
                    message: 'This invoice has already been paid. Duplicate payment is not allowed.'
                });
            }

            const amount = Number(body.amount);
            const expectedAmount = Number(bill.amount);
            if (!Number.isFinite(amount) || amount <= 0 || amount !== expectedAmount) {
                return send(res, 400, {
                    status: 'failed', paymentReference,
                    errorCode: 'INVALID_AMOUNT',
                    message: `The payment amount must equal the outstanding bill amount (${bill.amount})`
                });
            }

            const success = {
                status: 'success',
                paymentReference,
                billerReference: `ECO-PAY-${paymentReference}`,
                invoiceReference: bill.billerReference,
                paidAmount: amount.toFixed(2),
                message: 'Payment confirmed by ElectroCo'
            };
            // Only a definitive successful biller payment consumes the invoice.
            bill.paid = true;
            bill.paidBy = paymentReference;
            payments.set(paymentReference, success);
            return send(res, 200, success);
        }

        if (req.method === 'GET' && url.pathname.startsWith('/payments/')) {
            const reference = decodeURIComponent(url.pathname.slice('/payments/'.length));
            const result = payments.get(reference);
            if (!result) return send(res, 404, { status: 'unknown', paymentReference: reference, message: 'Payment reference not found' });
            return send(res, 200, result);
        }

        return send(res, 404, { error: 'ROUTE_NOT_FOUND' });
    } catch (error) {
        return send(res, 500, { error: 'MOCK_SERVER_ERROR', message: error.message });
    }
});

server.listen(PORT, '0.0.0.0', () => {
    console.log(`ElectroCo mock listening on port ${PORT}`);
});