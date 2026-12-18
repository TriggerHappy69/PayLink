'use strict';

const http = require('node:http');
const PORT = Number(process.env.PORT || 5104);
const RESULT_DELAY_MS = Number(process.env.RESULT_DELAY_MS || 15000);

// Fixed demo invoices live in the NetCo mock itself (no PayLink DB dependency).
const invoices = new Map([
    ['NETCO-10001', { accountNumber: 'NETCO-10001', invoiceId: 'INV-1001', amount: 150, currency: 'EGP', status: 'UNPAID' }],
    ['NETCO-10002', { accountNumber: 'NETCO-10002', invoiceId: 'INV-1002', amount: 275, currency: 'EGP', status: 'UNPAID' }],
    ['NETCO-10003', { accountNumber: 'NETCO-10003', invoiceId: 'INV-1003', amount: 420, currency: 'EGP', status: 'UNPAID' }],
    // A dedicated rejected fixture for demonstrating a failed settlement.
    ['NETCO-10999', { accountNumber: 'NETCO-10999', invoiceId: 'INV-1099', amount: 200, currency: 'EGP', status: 'UNPAID' }]
]);
const batches = new Map();

function sendJson(res, status, payload) {
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(payload));
}
function readBody(req) {
    return new Promise((resolve, reject) => {
        const chunks = [];
        req.on('data', chunk => chunks.push(chunk));
        req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
        req.on('error', reject);
    });
}
function parseCsvLine(line) {
    const result = []; let value = ''; let quoted = false;
    for (let i = 0; i < line.length; i++) {
        const c = line[i];
        if (c === '"' && quoted && line[i + 1] === '"') { value += '"'; i++; }
        else if (c === '"') quoted = !quoted;
        else if (c === ',' && !quoted) { result.push(value); value = ''; }
        else value += c;
    }
    result.push(value);
    return result;
}
function parseCsv(csv) {
    const lines = String(csv || '').trim().split(/\r?\n/);
    if (lines.length < 2) return [];
    const headers = parseCsvLine(lines[0]).map(header => header.trim());
    return lines.slice(1).filter(Boolean).map(line => {
        const values = parseCsvLine(line);
        return Object.fromEntries(headers.map((header, i) => [header, (values[i] || '').trim()]));
    });
}
function escapeCsv(value) {
    const text = String(value == null ? '' : value);
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}
function invoiceView(invoice) {
    return {
        accountNumber: invoice.accountNumber,
        invoiceId: invoice.invoiceId,
        amount: invoice.amount,
        currency: invoice.currency,
        status: invoice.status,
        payable: invoice.status === 'UNPAID'
    };
}
function createResults(rows) {
    const claimedInThisBatch = new Set();
    return rows.map(row => {
        const accountNumber = String(row.accountNumber || '').trim();
        const invoice = invoices.get(accountNumber);
        const amount = Number(row.amount);
        let failed = !row.paymentReference || !invoice || !Number.isFinite(amount) || amount <= 0;
        let message = 'NetCo rejected the batch payment';

        if (!failed && (invoice.status !== 'UNPAID' || claimedInThisBatch.has(accountNumber))) {
            failed = true;
            message = 'Invoice is already paid or being processed';
        } else if (!failed && amount !== invoice.amount) {
            failed = true;
            message = 'Payment amount does not match the invoice amount';
        } else if (!failed && accountNumber === 'NETCO-10999') {
            failed = true;
            message = 'NetCo rejected this demo invoice';
        } else if (!failed) {
            claimedInThisBatch.add(accountNumber);
            invoice.status = 'PROCESSING';
            message = 'NetCo settlement completed';
        }

        return {
            paymentReference: row.paymentReference,
            accountNumber,
            status: failed ? 'FAILED' : 'SUCCESS',
            billerReference: `NETCO-${row.paymentReference}`,
            message
        };
    });
}
function settleBatch(batch) {
    if (batch.settled) return;
    for (const row of batch.results) {
        const invoice = invoices.get(row.accountNumber);
        if (!invoice || invoice.status !== 'PROCESSING') continue;
        invoice.status = row.status === 'SUCCESS' ? 'PAID' : 'UNPAID';
    }
    batch.settled = true;
}

const server = http.createServer(async (req, res) => {
    try {
        const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);

        if (req.method === 'GET' && url.pathname === '/health') {
            return sendJson(res, 200, { service: 'NetCo', status: 'UP', protocol: 'daily-batch-csv' });
        }

        // PayLink can inquire about an account before creating a payment.
        if (req.method === 'POST' && url.pathname === '/inquiries') {
            let body;
            try { body = JSON.parse(await readBody(req)); }
            catch { return sendJson(res, 400, { error: 'INVALID_JSON', message: 'Request body must be valid JSON' }); }
            const accountNumber = String(body.accountNumber || '').trim();
            const invoice = invoices.get(accountNumber);
            if (!invoice) return sendJson(res, 404, { error: 'INVOICE_NOT_FOUND', message: 'No NetCo invoice found for this account number' });
            if (invoice.status !== 'UNPAID') {
                return sendJson(res, 409, { error: 'INVOICE_NOT_PAYABLE', message: `Invoice is ${invoice.status}`, invoice: invoiceView(invoice) });
            }
            return sendJson(res, 200, { biller: 'NetCo', invoice: invoiceView(invoice) });
        }

        // Simple lookup route, useful for checking fixture status during the demo.
        const invoiceMatch = url.pathname.match(/^\/invoices\/([^/]+)$/);
        if (req.method === 'GET' && invoiceMatch) {
            const invoice = invoices.get(decodeURIComponent(invoiceMatch[1]));
            if (!invoice) return sendJson(res, 404, { error: 'INVOICE_NOT_FOUND', message: 'Invoice not found' });
            return sendJson(res, 200, { invoice: invoiceView(invoice) });
        }

        if (req.method === 'POST' && url.pathname === '/batches') {
            const csv = await readBody(req);
            const rows = parseCsv(csv);
            if (!rows.length || !['paymentReference', 'accountNumber', 'amount'].every(key => Object.hasOwn(rows[0], key))) {
                return sendJson(res, 400, { error: 'INVALID_CSV', message: 'CSV headers must be paymentReference,accountNumber,amount and contain at least one row' });
            }
            const batchReference = String(req.headers['x-batch-reference'] || `NETCO-${Date.now()}`);
            if (batches.has(batchReference)) return sendJson(res, 200, batches.get(batchReference).accepted);

            const results = createResults(rows);
            const accepted = { batchReference, status: 'ACCEPTED', acceptedRows: rows.length, resultAvailableAfterMs: RESULT_DELAY_MS };
            batches.set(batchReference, { accepted, results, readyAt: Date.now() + RESULT_DELAY_MS, settled: false });
            console.log(`Accepted NetCo batch ${batchReference} (${rows.length} rows)`);
            return sendJson(res, 202, accepted);
        }

        const batchMatch = url.pathname.match(/^\/batches\/([^/]+)\/results$/);
        if (req.method === 'GET' && batchMatch) {
            const batchReference = decodeURIComponent(batchMatch[1]);
            const batch = batches.get(batchReference);
            if (!batch) return sendJson(res, 404, { error: 'BATCH_NOT_FOUND', message: 'Batch reference not found' });
            if (Date.now() < batch.readyAt) {
                return sendJson(res, 202, { batchReference, status: 'PROCESSING', message: 'Settlement file is not ready yet' });
            }
            settleBatch(batch);
            const lines = ['paymentReference,status,billerReference,message'];
            for (const row of batch.results) {
                lines.push([row.paymentReference, row.status, row.billerReference, row.message].map(escapeCsv).join(','));
            }
            res.writeHead(200, { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="${batchReference}-results.csv"` });
            return res.end(`${lines.join('\n')}\n`);
        }

        return sendJson(res, 404, { error: 'ROUTE_NOT_FOUND' });
    } catch (error) {
        return sendJson(res, 500, { error: 'MOCK_SERVER_ERROR', message: error.message });
    }
});

server.listen(PORT, '0.0.0.0', () => console.log(`NetCo mock listening on port ${PORT}`));