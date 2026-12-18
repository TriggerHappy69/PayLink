'use strict';
const crypto = require('node:crypto');
const { request, createTestDb } = require('./environment');

const uuid = () => crypto.randomUUID();
async function createPaymentFixture({ balance = '1000.00', billerCode = 'ELECTROCO', fee = '0.00' } = {}) {
  const db = createTestDb();
  const customerId = uuid(), walletId = uuid(), billerId = uuid(), serviceId = uuid(), feeRuleId = uuid();
  const suffix = uuid().slice(0, 8);
  await db('users').insert({ id: customerId, name: `IT Customer ${suffix}`, phone: `01${uuid().replace(/\D/g, '').slice(0, 9).padEnd(9, '7')}`, email: `it-${uuid()}@example.test`, user_type: 'CUSTOMER', status: 'ACTIVE' });
  await db('wallets').insert({ id: walletId, user_id: customerId, currency: 'EGP' });
  await db('fee_rules').insert({ id: feeRuleId, rule_type: 'FIXED', fixed_amount: fee });
  await db('billers').insert({ id: billerId, code: `${billerCode}_${suffix}`, name: `Integration ${billerCode}`, service_type: 'UTILITY', adapter_code: billerCode, active: true });
  await db('biller_services').insert({ id: serviceId, biller_id: billerId, fee_rule_id: feeRuleId, name: `Test Service ${suffix}`, min_amount: '1.00', max_amount: '5000.00', active: true });
  await db('ledger_entries').insert({ wallet_id: walletId, entry_type: 'TOPUP', amount: balance, reason: 'Integration test opening balance', created_by: customerId });
  return { db, customerId, walletId, billerId, serviceId, balance, billerCode: `${billerCode}_${suffix}` };
}
async function createPayment(f, { amount = '100.00', key = uuid(), inputData = {} } = {}) {
  const result = await request('/api/payments', { method: 'POST', headers: { 'Idempotency-Key': key }, body: JSON.stringify({ customerId: f.customerId, serviceId: f.serviceId, billAccountRef: `ACC-${uuid()}`, billAmount: amount, inputData }) });
  if (![200, 201].includes(result.status)) throw new Error(`Payment setup failed (${result.status}): ${JSON.stringify(result.body)}`);
  return result.body.data;
}
async function ledgerTotals(db, walletId) {
  const rows = await db('ledger_entries').where({ wallet_id: walletId });
  let available = 0, held = 0;
  for (const r of rows) {
    const n = Number(r.amount);
    if (['TOPUP', 'REFUND', 'FEE_INCOME', 'COMMISSION'].includes(r.entry_type)) available += n;
    if (r.entry_type === 'HOLD') { available -= n; held += n; }
    if (r.entry_type === 'HOLD_RELEASE') { available += n; held -= n; }
    if (r.entry_type === 'CHARGE') held -= n;
  }
  return { available: Number(available.toFixed(2)), held: Number(held.toFixed(2)) };
}
module.exports = { uuid, createPaymentFixture, createPayment, ledgerTotals };
