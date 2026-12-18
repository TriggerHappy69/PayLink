'use strict';

const http = require('node:http');

const PORT = Number(process.env.PORT || 5202);
const notifications = new Map();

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
            return send(res, 200, { service: 'MockPush', status: 'UP' });
        }

        if (req.method === 'POST' && url.pathname === '/send') {
            const body = await readJson(req);

            if (!body.recipient || !body.message) {
                return send(res, 400, {
                    status: 'failed',
                    errorCode: 'MISSING_REQUIRED_FIELDS',
                    message: 'recipient and message are required'
                });
            }

            const notificationId = body.paymentReference
                ? `PUSH-${body.paymentReference}`
                : `PUSH-${Date.now()}`;

            if (notifications.has(notificationId)) {
                return send(res, 200, notifications.get(notificationId));
            }

            const result = {
                status: 'sent',
                provider: 'MockPush',
                notificationId,
                recipient: body.recipient,
                paymentReference: body.paymentReference || null,
                message: 'Push notification accepted by mock provider'
            };

            notifications.set(notificationId, result);
            console.log(`Push notification accepted for ${body.recipient}: ${notificationId}`);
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
    console.log(`Mock Push provider listening on port ${PORT}`);
});
