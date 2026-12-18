'use strict';
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const env = require('./support/environment');
const { createPaymentFixture, createPayment, ledgerTotals, uuid } = require('./support/fixtures');

const dbs = [];
const integration = (name, fn) => test(name, { skip: !env.enabled }, async () => {
  env.assertSafeEnvironment();
  await fn();
});
after(async () => { await Promise.all(dbs.map(db => db.destroy())); });
async function fixture(options) { const f = await createPaymentFixture(options); dbs.push(f.db); return f; }

integration('HC-01 duplicate payment request creates one payment and one hold', async () => {
  const f = await fixture();
  const key = uuid();
  const body = { customerId: f.customerId, serviceId: f.serviceId, billAccountRef: 'DUP-ACCOUNT', billAmount: '100.00', inputData: {} };
  const [a, b] = await Promise.all([
    env.request('/api/payments', { method: 'POST', headers: { 'Idempotency-Key': key }, body: JSON.stringify(body) }),
    env.request('/api/payments', { method: 'POST', headers: { 'Idempotency-Key': key }, body: JSON.stringify(body) })
  ]);
  assert.ok([200, 201].includes(a.status)); assert.ok([200, 201].includes(b.status));
  assert.equal(a.body.data.reference, b.body.data.reference);
  assert.equal(await f.db('payments').where({ reference: a.body.data.reference }).count('* as n').first().then(x => Number(x.n)), 1);
  assert.equal(await f.db('holds').where({ payment_id: a.body.data.id }).count('* as n').first().then(x => Number(x.n)), 1);
  assert.equal(await f.db('ledger_entries').where({ payment_id: a.body.data.id, entry_type: 'HOLD' }).count('* as n').first().then(x => Number(x.n)), 1);
});

integration('HC-02 ElectroCo 12-second timeout leaves payment UNKNOWN and funds held', async () => {
  const f = await fixture();
  const payment = await createPayment(f, { amount: '50.00' });
  const dispatch = await env.request(`/api/integration/payments/${encodeURIComponent(payment.reference)}/dispatch`, { method: 'POST', body: JSON.stringify({ mockMode: 'timeout' }) });
  assert.ok([200, 202, 504].includes(dispatch.status), JSON.stringify(dispatch.body));
  const stored = await f.db('payments').where({ id: payment.id }).first();
  assert.equal(stored.status, 'UNKNOWN');
  const hold = await f.db('holds').where({ payment_id: payment.id }).first();
  assert.equal(hold.status, 'ACTIVE');
  const totals = await ledgerTotals(f.db, f.walletId);
  assert.equal(totals.held, 50);
});

integration('HC-03 AquaCo rejection fails payment, releases hold and records SMS reason', async () => {
  const f = await fixture({ billerCode: 'AQUACO' });
  const payment = await createPayment(f, { amount: '40.00' });
  const dispatch = await env.request(`/api/integration/payments/${encodeURIComponent(payment.reference)}/dispatch`, { method: 'POST', body: JSON.stringify({ mockMode: 'failed' }) });
  assert.ok(dispatch.status < 500, JSON.stringify(dispatch.body));
  const stored = await f.db('payments').where({ id: payment.id }).first();
  assert.equal(stored.status, 'REFUNDED');
  assert.ok(await f.db('payment_events').where({ payment_id: payment.id, to_status: 'FAILED' }).first());
  const hold = await f.db('holds').where({ payment_id: payment.id }).first();
  assert.equal(hold.status, 'RELEASED');
  const sms = await f.db('notifications').where({ payment_id: payment.id, channel: 'SMS' }).first();
  assert.ok(sms); assert.match(sms.message, /fail|could not process|reject/i);
  assert.equal((await ledgerTotals(f.db, f.walletId)).held, 0);
});

integration('HC-04 concurrent payments cannot overspend one wallet', async () => {
  const f = await fixture({ balance: '100.00' });
  const make = () => env.request('/api/payments', { method: 'POST', headers: { 'Idempotency-Key': uuid() }, body: JSON.stringify({ customerId: f.customerId, serviceId: f.serviceId, billAccountRef: `RACE-${uuid()}`, billAmount: '80.00', inputData: {} }) });
  const results = await Promise.all([make(), make()]);
  assert.equal(results.filter(r => r.status === 201).length, 1, JSON.stringify(results.map(r => r.body)));
  assert.equal(results.filter(r => r.status === 409).length, 1, JSON.stringify(results.map(r => r.body)));
  const totals = await ledgerTotals(f.db, f.walletId);
  assert.ok(totals.available >= 0); assert.ok(totals.held <= 100);
  assert.equal(await f.db('holds').where({ wallet_id: f.walletId, status: 'ACTIVE' }).count('* as n').first().then(x => Number(x.n)), 1);
});

integration('HC-05 SMS outage does not roll back completed payment and stores UNDELIVERED', async () => {
  const f = await fixture();
  const payment = await createPayment(f, { amount: '25.00' });
  await env.request(`/api/payments/${encodeURIComponent(payment.reference)}/dispatch`, { method: 'POST' });
  const completed = await env.request(`/api/payments/${encodeURIComponent(payment.reference)}/biller-result`, { method: 'POST', body: JSON.stringify({ result: 'SUCCESS' }) });
  assert.equal(completed.status, 200, JSON.stringify(completed.body));
  const stored = await f.db('payments').where({ id: payment.id }).first();
  assert.equal(stored.status, 'COMPLETED');
  const sms = await f.db('notifications').where({ payment_id: payment.id, channel: 'SMS', template_code: 'PAYMENT_COMPLETED' }).first();
  assert.ok(sms);
  if (process.env.EXPECT_SMS_OUTAGE === 'true') {
    assert.equal(sms.status, 'UNDELIVERED', 'SMS outage must end as UNDELIVERED');
    assert.equal(Number(sms.attempts), 3, 'SMS provider must be retried three times');
  } else {
    assert.equal(sms.status, 'SENT', 'Without outage mode, SMS should be delivered');
  }
});

integration('HC-06 TopUpNet mock sends duplicate success callback and it is applied once', async () => {
  const f = await fixture({ billerCode: 'TOPUPNET' });
  const payment = await createPayment(f, { amount: '30.00' });
  const dispatch = await env.request(`/api/integration/payments/${encodeURIComponent(payment.reference)}/dispatch`, { method: 'POST' });
  assert.ok([200, 202].includes(dispatch.status), JSON.stringify(dispatch.body));

  // The TopUpNet mock is configured with DUPLICATE_CALLBACK=true. Wait for both
  // provider callbacks to be persisted instead of manually posting callbacks here.
  let callbackRows = [];
  const deadline = Date.now() + 12000;
  while (Date.now() < deadline) {
    callbackRows = await f.db('biller_callbacks').where({ payment_id: payment.id });
    if (callbackRows.length >= 2) break;
    await new Promise(resolve => setTimeout(resolve, 250));
  }

  assert.equal(callbackRows.length, 2, 'TopUpNet mock should deliver and persist both callbacks');
  assert.equal(callbackRows.filter(row => row.duplicate === true || row.duplicate === 1).length, 1, 'Second callback must be recorded as duplicate');
  const stored = await f.db('payments').where({ id: payment.id }).first();
  assert.equal(stored.status, 'COMPLETED');
  assert.equal(await f.db('ledger_entries').where({ payment_id: payment.id, entry_type: 'CHARGE' }).count('* as n').first().then(x => Number(x.n)), 1);
});

integration('HC-07 settlement failure against completed payment creates review discrepancy', async () => {
  const f = await fixture();
  const payment = await createPayment(f, { amount: '15.00' });
  await env.request(`/api/payments/${encodeURIComponent(payment.reference)}/dispatch`, { method: 'POST' });
  await env.request(`/api/payments/${encodeURIComponent(payment.reference)}/biller-result`, { method: 'POST', body: JSON.stringify({ result: 'SUCCESS' }) });
  const imported = await env.request('/api/reconciliation/files/import', { method: 'POST', body: JSON.stringify({ billerCode: f.billerCode, settlementDate: new Date().toISOString().slice(0, 10), fileName: `hc07-${uuid()}.json`, format: 'JSON', content: [{ paymentReference: payment.reference, amount: '15.00', status: 'FAILED' }] }) });
  assert.ok([200, 201].includes(imported.status), JSON.stringify(imported.body));
  const fileId = imported.body.fileId || imported.body.data?.fileId;
  assert.ok(fileId);
  const run = await env.request(`/api/reconciliation/files/${fileId}/run`, { method: 'POST', body: JSON.stringify({ completeFile: true }) });
  assert.equal(run.status, 200, JSON.stringify(run.body));
  const diff = await f.db('reconciliation_differences').where({ settlement_file_id: fileId }).first();
  assert.ok(diff); assert.match(diff.difference_type, /STATUS|MISMATCH|FAILED/i);
  assert.ok(['OPEN', 'PENDING_REVIEW', 'NEEDS_REVIEW'].includes(diff.review_status));
});

integration('HC-08 a new biller adapter can be injected without editing existing modules', async () => {
  const Factory = require('../../Modules/Biller Integration/factories/BillerAdapterFactory');
  const adapter = { inquire: async () => ({ status: 'SUCCESS' }), pay: async () => ({ status: 'SUCCESS' }), query: async () => ({ status: 'SUCCESS' }) };
  const factory = new Factory({});
  factory.adapters.NEWTESTBILLER = adapter;
  assert.equal(factory.getAdapter('new-test-biller'), adapter);
  assert.equal((await factory.getAdapter('NEWTESTBILLER').inquire({})).status, 'SUCCESS');
});
