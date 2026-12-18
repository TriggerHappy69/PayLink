'use strict';

const http = require('node:http');

const PORT = Number(process.env.PORT || 5103);
const CALLBACK_DELAY_MS = Number(process.env.CALLBACK_DELAY_MS || 5000);
const DUPLICATE_CALLBACK = String(process.env.DUPLICATE_CALLBACK || 'false').toLowerCase() === 'true';
const payments = new Map();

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

async function postCallback(callbackUrl, payload) {
    const response = await fetch(callbackUrl, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(5000)
    });
    if (!response.ok) {
        throw new Error(`Callback endpoint returned HTTP ${response.status}`);
    }
}

async function deliverCallback(callbackUrl, payload) {
    await delay(CALLBACK_DELAY_MS);
    try {
        await postCallback(callbackUrl, payload);
        console.log(`Callback delivered for ${payload.paymentReference}`);
        if (DUPLICATE_CALLBACK) {
            await delay(500);
            await postCallback(callbackUrl, payload);
            console.log(`Duplicate callback delivered for ${payload.paymentReference}`);
        }
    } catch (error) {
        console.error(`Callback delivery failed for ${payload.paymentReference}: ${error.message}`);
    }
}

const server = http.createServer(async (req, res) => {
    try {
        const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);

        if (req.method === 'GET' && url.pathname === '/health') {
            return send(res, 200, { service: 'TopUpNet', status: 'UP' });
        }

        if (req.method === 'POST' && url.pathname === '/inquiries') {
            const body = await readJson(req);
            return send(res, 200, {
                status: 'success',
                phoneNumber: body.phoneNumber || null,
                amount: '100.00',
                billerReference: `TOPUP-INQ-${body.phoneNumber || 'UNKNOWN'}`,
                message: 'Top-up inquiry completed'
            });
        }

        if (req.method === 'POST' && url.pathname === '/payments') {
            const mode = String(req.headers['x-mock-mode'] || 'success').toLowerCase();
            if (mode === 'timeout') await delay(12000);
            const body = await readJson(req);
            const reference = String(body.paymentReference || '');
            if (!reference) {
                return send(res, 400, { status: 'failed', errorCode: 'MISSING_REFERENCE', message: 'paymentReference is required' });
            }

            if (payments.has(reference)) {
                return send(res, 200, payments.get(reference).accepted);
            }

            if (!body.callbackUrl) {
                return send(res, 400, { status: 'failed', errorCode: 'MISSING_CALLBACK_URL', message: 'callbackUrl is required' });
            }

            const finalStatus = mode === 'failed' ? 'failed' : 'success';
            const accepted = {
                status: 'accepted',
                paymentReference: reference,
                billerReference: `TOPUP-${reference}`,
                message: 'Request accepted; final result will be sent asynchronously'
            };
            payments.set(reference, {
                accepted,
                final: {
                    status: finalStatus,
                    paymentReference: reference,
                    billerReference: `TOPUP-${reference}`,
                    message: finalStatus === 'success' ? 'Top-up completed' : 'Top-up was rejected'
                }
            });

            // Respond first. The callback is delivered asynchronously afterwards.
            send(res, 202, accepted);
            void deliverCallback(body.callbackUrl, payments.get(reference).final);
            return;
        }

        if (req.method === 'GET' && url.pathname.startsWith('/payments/')) {
            const reference = decodeURIComponent(url.pathname.slice('/payments/'.length));
            const payment = payments.get(reference);
            if (!payment) return send(res, 404, { status: 'unknown', paymentReference: reference, message: 'Payment reference not found' });
            return send(res, 200, payment.final);
        }

        return send(res, 404, { error: 'ROUTE_NOT_FOUND' });
    } catch (error) {
        return send(res, 500, { error: 'MOCK_SERVER_ERROR', message: error.message });
    }
});

server.listen(PORT, '0.0.0.0', () => {
    console.log(`TopUpNet mock listening on port ${PORT}`);
});
