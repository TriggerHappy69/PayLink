'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const ElectroCoAdapter = require('../../Modules/Biller Integration/adapters/ElectroCoAdapter');
const AquaCoAdapter = require('../../Modules/Biller Integration/adapters/AquaCoAdapter');
const TopUpNetAdapter = require('../../Modules/Biller Integration/adapters/TopUpNetAdapter');
const NetCoAdapter = require('../../Modules/Biller Integration/adapters/NetCoAdapter');

function withFetch(handler, run) {
  const original = global.fetch;
  global.fetch = handler;
  return Promise.resolve().then(run).finally(() => { global.fetch = original; });
}
const json = (status, data) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });

test('ElectroCo inquiry maps bill details and sends mock mode header', async () => withFetch(async (_url, options) => {
  assert.equal(options.method, 'POST');
  assert.equal(options.headers['x-mock-mode'], 'success');
  assert.deepEqual(JSON.parse(options.body), { meterNumber: 'M-1' });
  return json(200, { status: 'success', billAmount: 250, billerReference: 'B-1', meterNumber: 'M-1' });
}, async () => {
  const result = await new ElectroCoAdapter({ baseUrl: 'http://mock', timeoutMs: 50 }).inquire({ accountNumber: 'M-1', mockMode: 'success' });
  assert.deepEqual(result, { status: 'SUCCESS', billAmount: '250', billerReference: 'B-1', accountNumber: 'M-1' });
}));

test('ElectroCo pay and query encode references and map server outcomes', async () => withFetch(async (url) => {
  if (url.endsWith('/payments')) return json(200, { status: 'failed', errorCode: 'NO_FUNDS' });
  assert.match(url, /PAY%2F1$/);
  return json(200, { status: 'processing', message: 'pending' });
}, async () => {
  const adapter = new ElectroCoAdapter({ baseUrl: 'http://mock' });
  assert.equal((await adapter.pay({ paymentReference: 'PAY/1', accountNumber: 'M-1', amount: '10' })).code, 'NO_FUNDS');
  assert.equal((await adapter.queryPayment({ paymentReference: 'PAY/1' })).status, 'UNKNOWN');
}));

test('AquaCo inquiry, pay and query send SOAP actions and parse namespaced XML', async () => withFetch(async (_url, options) => {
  const action = options.headers.SOAPAction;
  if (action === 'InquireBill') return new Response('<s:Envelope><s:Body><Status>SUCCESS</Status><DueAmount>180.00</DueAmount><InvoiceId>I-1</InvoiceId><AccountNo>A-1</AccountNo></s:Body></s:Envelope>', { status: 200 });
  if (action === 'PayBill') return new Response('<Status>FAILED</Status><ErrorCode>DECLINED</ErrorCode><Message>No</Message>', { status: 200 });
  return new Response('<Status>PENDING</Status><Message>Still processing</Message>', { status: 200 });
}, async () => {
  const adapter = new AquaCoAdapter({ url: 'http://mock/soap' });
  assert.equal((await adapter.inquire({ accountNumber: 'A-1' })).billAmount, '180.00');
  assert.equal((await adapter.pay({ accountNumber: 'A-1', paymentReference: 'P-1', amount: '10' })).code, 'DECLINED');
  assert.equal((await adapter.queryPayment({ paymentReference: 'P-1' })).status, 'UNKNOWN');
}));

test('AquaCo surfaces non-success HTTP response with status code', async () => withFetch(async () => new Response('down', { status: 503 }), async () => {
  const adapter = new AquaCoAdapter({ url: 'http://mock/soap' });
  await assert.rejects(adapter.inquire({ accountNumber: 'A' }), e => e.statusCode === 503);
}));

test('TopUpNet inquiry and accepted payment map to pending; query maps final result', async () => withFetch(async (url) => {
  if (url.endsWith('/inquiries')) return json(200, { amount: '55.00', billerReference: 'T-1' });
  if (url.endsWith('/payments')) return json(200, { status: 'accepted', message: 'queued' });
  return json(200, { status: 'success', billerReference: 'T-2' });
}, async () => {
  const adapter = new TopUpNetAdapter({ baseUrl: 'http://mock' });
  assert.equal((await adapter.inquire({ accountNumber: '010' })).billAmount, '55.00');
  assert.equal((await adapter.pay({ paymentReference: 'P-1', accountNumber: '010', amount: '55' })).status, 'PENDING');
  assert.equal((await adapter.queryPayment({ paymentReference: 'P-1' })).status, 'SUCCESS');
}));

test('TopUpNet preserves definitive and retryable HTTP error classification', async () => withFetch(async () => json(422, { message: 'invalid account', errorCode: 'BAD_ACCOUNT' }), async () => {
  const adapter = new TopUpNetAdapter({ baseUrl: 'http://mock' });
  await assert.rejects(adapter.inquire({ accountNumber: 'bad' }), e => e.status === 422 && e.definitive === true && e.code === 'BAD_ACCOUNT');
}));

test('NetCo batch upload handles success and rejected response', async () => {
  await withFetch(async (_url, options) => {
    assert.equal(options.method, 'POST');
    assert.equal(options.headers['x-batch-reference'], 'B-1');
    return json(202, { batchReference: 'B-1', status: 'ACCEPTED', acceptedRows: 2 });
  }, async () => {
    const result = await new NetCoAdapter({ baseUrl: 'http://mock' }).uploadBatch('a,b', 'B-1');
    assert.equal(result.acceptedRows, 2);
  });
  await withFetch(async () => new Response('bad batch', { status: 422 }), async () => {
    await assert.rejects(new NetCoAdapter({ baseUrl: 'http://mock' }).uploadBatch('bad', 'B-2'), e => e.statusCode === 422 && e.definitive === true);
  });
});

test('NetCo result download handles not-ready, CSV success and server error', async () => {
  await withFetch(async () => new Response('', { status: 202 }), async () => {
    assert.deepEqual(await new NetCoAdapter({ baseUrl: 'http://mock' }).downloadResults('B-1'), { ready: false, csv: null });
  });
  await withFetch(async () => new Response('reference,status\nP-1,success', { status: 200 }), async () => {
    const result = await new NetCoAdapter({ baseUrl: 'http://mock' }).downloadResults('B-1');
    assert.equal(result.ready, true);
    assert.match(result.csv, /P-1/);
  });
  await withFetch(async () => new Response('offline', { status: 503 }), async () => {
    await assert.rejects(new NetCoAdapter({ baseUrl: 'http://mock' }).downloadResults('B-1'), e => e.statusCode === 503);
  });
});
