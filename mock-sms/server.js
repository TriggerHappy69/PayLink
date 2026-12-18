'use strict';

const http = require('node:http');

const PORT = Number(process.env.PORT || 5201);
const FAIL_REQUESTS = String(process.env.MOCK_SMS_FAIL || 'false').toLowerCase() === 'true';
const messages = new Map();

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

const server = http.createServer(async (req, res) => {
    try {
        const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);

        if (req.method === 'GET' && url.pathname === '/health') {
            return send(res, 200, { service: 'MockSMS', status: 'UP' });
        }

        if (req.method === 'POST' && url.pathname === '/send') {
            const body = await readJson(req);

            // Deterministic outage mode for HC-05: reject every provider attempt.
            if (FAIL_REQUESTS) {
                console.log(`SMS provider outage simulated for ${body.paymentReference || 'unknown payment'}`);
                return send(res, 503, {
                    status: 'failed',
                    errorCode: 'MOCK_SMS_OUTAGE',
                    message: 'Mock SMS provider is unavailable'
                });
            }

            if (!body.recipient || !body.message) {
                return send(res, 400, {
                    status: 'failed',
                    errorCode: 'MISSING_REQUIRED_FIELDS',
                    message: 'recipient and message are required'
                });
            }

            const messageId = body.paymentReference
                ? `SMS-${body.paymentReference}`
                : `SMS-${Date.now()}`;

            if (messages.has(messageId)) {
                return send(res, 200, messages.get(messageId));
            }

            const result = {
                status: 'sent',
                provider: 'MockSMS',
                messageId,
                recipient: body.recipient,
                paymentReference: body.paymentReference || null,
                message: 'SMS accepted by mock provider'
            };

            messages.set(messageId, result);
            console.log(`SMS accepted for ${body.recipient}: ${messageId}`);
            return send(res, 200, result);
        }

        return send(res, 404, { error: 'ROUTE_NOT_FOUND' });
    } catch (error) {
        return send(res, 500, {
            error: 'MOCK_SERVER_ERROR',
            message: error.message
        });
    }
});

server.listen(PORT, '0.0.0.0', () => {
    console.log(`Mock SMS provider listening on port ${PORT}`);
});
