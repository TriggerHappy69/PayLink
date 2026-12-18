'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const commissionService = require('../../Modules/Fees and Commission/commission.service');

function makeDb({ payment, wallet, commission = null, ledger = [] }) {
  return (table) => {
    const builder = {
      where() { return this; },
      orderBy() { return this; },
      first() {
        if (table === 'payments') return Promise.resolve(payment);
        if (table === 'wallets') return Promise.resolve(wallet);
        if (table === 'commissions') return Promise.resolve(commission);
        return Promise.resolve(null);
      },
      then(resolve, reject) { return Promise.resolve(ledger).then(resolve, reject); }
    };
    return builder;
  };
}

test('commission report requires initialized database', async () => {
  commissionService.setDatabase(null);
  await assert.rejects(() => commissionService.getCommissionDetails('PL-1'), /not initialized/);
});
test('commission report requires payment reference', async () => {
  commissionService.setDatabase(makeDb({}));
  await assert.rejects(() => commissionService.getCommissionDetails(''), /paymentReference is required/);
});
test('commission report returns not-found for unknown payment', async () => {
  commissionService.setDatabase(makeDb({ payment: null }));
  await assert.rejects(() => commissionService.getCommissionDetails('PL-X'), e => e.statusCode === 404);
});
test('commission report handles customer payment without an agent', async () => {
  commissionService.setDatabase(makeDb({ payment: { id: 'P1', reference: 'PL-1', status: 'COMPLETED', agent_id: null } }));
  const result = await commissionService.getCommissionDetails('PL-1');
  assert.equal(result.agentId, null);
  assert.equal(result.commission, null);
});
test('commission report rejects missing agent wallet', async () => {
  commissionService.setDatabase(makeDb({ payment: { id: 'P1', reference: 'PL-1', status: 'COMPLETED', agent_id: 'A1' }, wallet: null }));
  await assert.rejects(() => commissionService.getCommissionDetails('PL-1'), e => e.statusCode === 404);
});
test('commission report calculates available and held balances from ledger', async () => {
  const payment = { id: 'P1', reference: 'PL-1', status: 'COMPLETED', agent_id: 'A1' };
  const wallet = { id: 'W1', currency: 'EGP' };
  const ledger = [
    { payment_id: 'P0', entry_type: 'TOPUP', amount: '100.00' },
    { payment_id: 'P1', entry_type: 'HOLD', amount: '30.00' },
    { payment_id: 'P1', entry_type: 'CHARGE', amount: '30.00' },
    { payment_id: 'P1', entry_type: 'COMMISSION', amount: '2.50' }
  ];
  commissionService.setDatabase(makeDb({ payment, wallet, commission: { amount: '2.50' }, ledger }));
  const result = await commissionService.getCommissionDetails('PL-1');
  assert.deepEqual(result.walletBalance, { available: '72.50', held: '0.00', currency: 'EGP' });
  assert.equal(result.paymentLedger.length, 3);
});
test('commission report rejects unsupported ledger entry', async () => {
  commissionService.setDatabase(makeDb({
    payment: { id: 'P1', reference: 'PL-1', status: 'COMPLETED', agent_id: 'A1' },
    wallet: { id: 'W1', currency: 'EGP' }, ledger: [{ entry_type: 'UNKNOWN', amount: '1.00' }]
  }));
  await assert.rejects(() => commissionService.getCommissionDetails('PL-1'), /Unsupported ledger entry type/);
});
test('commission report rejects ledger sequence that creates negative available balance', async () => {
  commissionService.setDatabase(makeDb({
    payment: { id: 'P1', reference: 'PL-1', status: 'COMPLETED', agent_id: 'A1' },
    wallet: { id: 'W1', currency: 'EGP' }, ledger: [{ entry_type: 'CHARGE', amount: '1.00' }]
  }));
  await assert.rejects(() => commissionService.getCommissionDetails('PL-1'), /negative balance/);
});

// Transaction-aware in-memory Knex fake for commission-crediting paths.
function makeCommissionDb(seed = {}) {
  const tables = {
    payments: seed.payments || [],
    users: seed.users || [],
    wallets: seed.wallets || [],
    commissions: seed.commissions || [],
    ledger_entries: seed.ledger_entries || [],
    audit_log: seed.audit_log || []
  };
  let nextId = 1;
  const query = (table) => {
    let criteria = {};
    const builder = {
      where(value) { criteria = value || {}; return this; },
      first() { return Promise.resolve(tables[table].find(row => Object.entries(criteria).every(([key, value]) => row[key] === value)) || null); },
      update() {
        const matches = tables[table].filter(row => Object.entries(criteria).every(([key, value]) => row[key] === value));
        matches.forEach(row => { row.version = (row.version || 0) + 1; });
        return Promise.resolve(seed.walletUpdateCount === undefined ? matches.length : seed.walletUpdateCount);
      },
      insert(row) {
        const inserted = { id: `NEW-${nextId++}`, ...row };
        tables[table].push(inserted);
        return {
          returning() { return Promise.resolve([inserted]); },
          then(resolve, reject) { return Promise.resolve([inserted]).then(resolve, reject); }
        };
      },
      orderBy() { return this; },
      then(resolve, reject) { return Promise.resolve(tables[table].filter(row => Object.entries(criteria).every(([key, value]) => row[key] === value))).then(resolve, reject); }
    };
    return builder;
  };
  const trx = (table) => query(table);
  trx.raw = value => value;
  const db = (table) => query(table);
  db.raw = value => value;
  db.transaction = async callback => callback(trx);
  db.snapshot = () => tables;
  if (seed.transactionError) db.transaction = async () => { throw seed.transactionError; };
  return db;
}

const completedAgentPayment = (overrides = {}) => ({
  id: 'PAY-1', reference: 'PL-AGENT-1', status: 'COMPLETED',
  agent_id: 'AGENT-1', fee_amount: '10.00', ...overrides
});
const activeAgent = () => ({ id: 'AGENT-1', user_type: 'AGENT', status: 'ACTIVE' });
const agentWallet = () => ({ id: 'WALLET-1', user_id: 'AGENT-1', currency: 'EGP', version: 0 });

 test('commission credit rejects invalid rates and missing, incomplete or non-agent payments', async () => {
  const trx = makeCommissionDb({ payments: [], users: [activeAgent()], wallets: [agentWallet()] });
  const transaction = trx.transaction;
  await assert.rejects(() => commissionService.creditAgentCommissionInTransaction(trx, 'PL-MISSING'), e => e.statusCode === 404);
  await assert.rejects(() => commissionService.creditAgentCommissionInTransaction(trx, completedAgentPayment({ status: 'FAILED' })), e => e.statusCode === 409);
  await assert.rejects(() => commissionService.creditAgentCommissionInTransaction(trx, completedAgentPayment({ agent_id: null })), e => e.statusCode === 409);
  await assert.rejects(() => commissionService.creditAgentCommissionInTransaction(trx, completedAgentPayment(), '100.01'), e => e.statusCode === 400);
  assert.equal(typeof transaction, 'function');
});

test('commission credit requires an active agent and an agent wallet', async () => {
  const noAgent = makeCommissionDb({ users: [], wallets: [agentWallet()] });
  await assert.rejects(() => commissionService.creditAgentCommissionInTransaction(noAgent, completedAgentPayment()), e => e.statusCode === 404);
  const noWallet = makeCommissionDb({ users: [activeAgent()], wallets: [] });
  await assert.rejects(() => commissionService.creditAgentCommissionInTransaction(noWallet, completedAgentPayment()), e => e.statusCode === 404);
});

test('commission credit locks wallet, records commission, ledger and audit entry', async () => {
  const db = makeCommissionDb({ users: [activeAgent()], wallets: [agentWallet()] });
  const result = await commissionService.creditAgentCommissionInTransaction(db, completedAgentPayment(), '40.00');
  assert.equal(result.alreadyCredited, false);
  assert.equal(result.amount, '4.00');
  assert.equal(result.agentId, 'AGENT-1');
  assert.equal(result.walletId, 'WALLET-1');
  assert.equal(db.snapshot().commissions.length, 1);
  assert.equal(db.snapshot().ledger_entries[0].entry_type, 'COMMISSION');
  assert.equal(db.snapshot().ledger_entries[0].amount, '4.00');
  assert.equal(db.snapshot().audit_log[0].action, 'AGENT_COMMISSION_CREDITED');
  assert.equal(db.snapshot().wallets[0].version, 1);
});

test('commission credit is idempotent after wallet lock and creates no duplicate records', async () => {
  const existing = { id: 'COM-OLD', payment_id: 'PAY-1', amount: '4.00' };
  const db = makeCommissionDb({ users: [activeAgent()], wallets: [agentWallet()], commissions: [existing] });
  const result = await commissionService.creditAgentCommissionInTransaction(db, completedAgentPayment());
  assert.equal(result.alreadyCredited, true);
  assert.equal(result.commission.id, 'COM-OLD');
  assert.equal(db.snapshot().ledger_entries.length, 0);
  assert.equal(db.snapshot().audit_log.length, 0);
});

test('commission credit reports wallet lock conflict', async () => {
  const db = makeCommissionDb({ users: [activeAgent()], wallets: [agentWallet()], walletUpdateCount: 0 });
  await assert.rejects(() => commissionService.creditAgentCommissionInTransaction(db, completedAgentPayment()), e => e.statusCode === 409 && /lock/.test(e.message));
});

test('zero commission is recorded without an invalid zero-value ledger entry', async () => {
  const db = makeCommissionDb({ users: [activeAgent()], wallets: [agentWallet()] });
  const result = await commissionService.creditAgentCommissionInTransaction(db, completedAgentPayment({ fee_amount: '0.00' }));
  assert.equal(result.amount, '0.00');
  assert.match(result.message, /Zero commission/);
  assert.equal(db.snapshot().commissions.length, 1);
  assert.equal(db.snapshot().ledger_entries.length, 0);
  assert.equal(db.snapshot().audit_log.length, 1);
});

test('commission credit uses default rate and accepts payment reference through public method', async () => {
  const db = makeCommissionDb({ payments: [completedAgentPayment()], users: [activeAgent()], wallets: [agentWallet()] });
  commissionService.setDatabase(db);
  const result = await commissionService.creditAgentCommission('PL-AGENT-1');
  assert.equal(result.amount, '4.00');
  assert.equal(result.commission.rate, commissionService.DEFAULT_COMMISSION_RATE);
});

test('public commission credit validates database, reference and rate', async () => {
  commissionService.setDatabase(null);
  await assert.rejects(() => commissionService.creditAgentCommission('PL-1'), e => e.statusCode === 500);
  commissionService.setDatabase(makeCommissionDb());
  await assert.rejects(() => commissionService.creditAgentCommission(''), /paymentReference is required/);
  await assert.rejects(() => commissionService.creditAgentCommission('PL-1', '101'), e => e.statusCode === 400);
});

test('public commission credit returns existing commission after a duplicate-key race', async () => {
  const duplicateError = Object.assign(new Error('duplicate key'), { number: 2627 });
  const existing = { id: 'COM-EXISTING', payment_id: 'PAY-1', amount: '4.00' };
  const db = makeCommissionDb({ payments: [completedAgentPayment()], commissions: [existing], transactionError: duplicateError });
  commissionService.setDatabase(db);
  const result = await commissionService.creditAgentCommission('PL-AGENT-1');
  assert.equal(result.alreadyCredited, true);
  assert.equal(result.commission.id, 'COM-EXISTING');
});

test('public commission credit rethrows duplicate error when no matching commission exists', async () => {
  const duplicateError = Object.assign(new Error('duplicate key'), { number: 2601 });
  const db = makeCommissionDb({ payments: [completedAgentPayment()], transactionError: duplicateError });
  commissionService.setDatabase(db);
  await assert.rejects(() => commissionService.creditAgentCommission('PL-AGENT-1'), error => error === duplicateError);
});

test('public commission credit rethrows unrelated transaction errors', async () => {
  const failure = new Error('database unavailable');
  const db = makeCommissionDb({ transactionError: failure });
  commissionService.setDatabase(db);
  await assert.rejects(() => commissionService.creditAgentCommission('PL-AGENT-1'), error => error === failure);
});

test('commission report accounts for refund, fee income and released holds', async () => {
  const payment = { id: 'P1', reference: 'PL-LEDGER', status: 'COMPLETED', agent_id: 'A1' };
  const wallet = { id: 'W1', currency: 'EGP' };
  const ledger = [
    { payment_id: 'P0', entry_type: 'TOPUP', amount: '100.00' },
    { payment_id: 'P1', entry_type: 'HOLD', amount: '10.00' },
    { payment_id: 'P1', entry_type: 'HOLD_RELEASE', amount: '10.00' },
    { payment_id: 'P1', entry_type: 'HOLD', amount: '5.00' },
    { payment_id: 'P1', entry_type: 'CHARGE', amount: '5.00' },
    { payment_id: 'P1', entry_type: 'REFUND', amount: '1.00' },
    { payment_id: 'P1', entry_type: 'FEE_INCOME', amount: '1.00' },
    { payment_id: 'P1', entry_type: 'COMMISSION', amount: '1.00' }
  ];
  commissionService.setDatabase(makeDb({ payment, wallet, ledger }));
  const result = await commissionService.getCommissionDetails('PL-LEDGER');
  assert.deepEqual(result.walletBalance, { available: '98.00', held: '0.00', currency: 'EGP' });
  assert.equal(result.paymentLedger.length, 7);
});

test('commission report rejects malformed monetary ledger amounts', async () => {
  commissionService.setDatabase(makeDb({
    payment: { id: 'P1', reference: 'PL-BAD-AMOUNT', status: 'COMPLETED', agent_id: 'A1' },
    wallet: { id: 'W1', currency: 'EGP' },
    ledger: [{ payment_id: 'P1', entry_type: 'TOPUP', amount: '1.234' }]
  }));
  await assert.rejects(() => commissionService.getCommissionDetails('PL-BAD-AMOUNT'), e => e.statusCode === 400 && /Invalid monetary amount/.test(e.message));
});
