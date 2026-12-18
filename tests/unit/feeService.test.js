'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const feeService = require('../../Modules/Fees and Commission/fee.service');

function makeDb(serviceOverrides = {}, promotion = null) {
  const service = {
    service_id: 'S1', service_name: 'Electricity', fee_rule_id: 'FR1',
    min_amount: '1.00', max_amount: '10000.00', biller_id: 'B1',
    biller_code: 'ELECTROCO', biller_name: 'ElectroCo', service_type: 'UTILITY',
    rule_type: 'FIXED', fixed_amount: '2.50', percentage: null,
    minimum_fee: '0.00', threshold: '100.00', low_fee: '1.00', high_fee: '3.00',
    ...serviceOverrides
  };
  const db = (table) => {
    let isService = String(table).startsWith('biller_services');
    const builder = {
      join() { return this; }, leftJoin() { return this; }, where() { return this; },
      whereRaw() { return this; }, select() { return this; }, orderBy() { return this; },
      first() { return Promise.resolve(isService ? service : promotion); }
    };
    return builder;
  };
  return db;
}

test('fee service requires an initialized database', async () => {
  feeService.setDatabase(null);
  await assert.rejects(() => feeService.calculateFee({ serviceId: 'S1', amount: '10.00' }), /database is not initialized/);
});
test('fee calculation requires serviceId', async () => {
  feeService.setDatabase(makeDb());
  await assert.rejects(() => feeService.calculateFee({ amount: '10.00' }), /serviceId is required/);
});
test('fee calculation rejects malformed decimal and zero amount', async () => {
  feeService.setDatabase(makeDb());
  await assert.rejects(() => feeService.calculateFee({ serviceId: 'S1', amount: '1.001' }), /non-negative decimal/);
  await assert.rejects(() => feeService.calculateFee({ serviceId: 'S1', amount: '0.00' }), /greater than zero/);
});
test('fixed fee strategy returns exact fee and total', async () => {
  feeService.setDatabase(makeDb({ rule_type: 'FIXED', fixed_amount: '2.50' }));
  const result = await feeService.calculateFee({ serviceId: 'S1', amount: '100.00' });
  assert.equal(result.feeAmount, '2.50');
  assert.equal(result.totalAmount, '102.50');
  assert.equal(result.currency, 'EGP');
});
test('percentage fee strategy calculates to two decimal places', async () => {
  feeService.setDatabase(makeDb({ rule_type: 'PERCENTAGE', percentage: '1.50', minimum_fee: '0.00' }));
  const result = await feeService.calculateFee({ serviceId: 'S1', amount: '200.00' });
  assert.equal(result.feeAmount, '3.00');
  assert.equal(result.totalAmount, '203.00');
});
test('percentage fee strategy applies minimum fee', async () => {
  feeService.setDatabase(makeDb({ rule_type: 'PERCENTAGE', percentage: '0.50', minimum_fee: '2.00' }));
  const result = await feeService.calculateFee({ serviceId: 'S1', amount: '100.00' });
  assert.equal(result.feeAmount, '2.00');
});
test('tiered fee uses low fee at threshold', async () => {
  feeService.setDatabase(makeDb({ rule_type: 'TIERED', threshold: '100.00', low_fee: '1.00', high_fee: '3.00' }));
  assert.equal((await feeService.calculateFee({ serviceId: 'S1', amount: '100.00' })).feeAmount, '1.00');
});
test('tiered fee uses high fee above threshold', async () => {
  feeService.setDatabase(makeDb({ rule_type: 'TIERED', threshold: '100.00', low_fee: '1.00', high_fee: '3.00' }));
  assert.equal((await feeService.calculateFee({ serviceId: 'S1', amount: '100.01' })).feeAmount, '3.00');
});
test('active promotion decorates strategy with zero fee', async () => {
  feeService.setDatabase(makeDb({ rule_type: 'FIXED', fixed_amount: '2.50' }, { id: 'PROMO1' }));
  const result = await feeService.calculateFee({ serviceId: 'S1', amount: '100.00' });
  assert.equal(result.feeAmount, '0.00');
  assert.equal(result.totalAmount, '100.00');
  assert.equal(result.promotionApplied, true);
  assert.equal(result.promotionId, 'PROMO1');
});
test('fee calculation rejects inactive or missing service', async () => {
  const db = () => ({ join(){return this;},leftJoin(){return this;},where(){return this;},select(){return this;},first(){return Promise.resolve(null);} });
  feeService.setDatabase(db);
  await assert.rejects(() => feeService.calculateFee({ serviceId: 'S1', amount: '10.00' }), e => e.statusCode === 404);
});
test('fee calculation rejects service without linked fee rule', async () => {
  feeService.setDatabase(makeDb({ fee_rule_id: null }));
  await assert.rejects(() => feeService.calculateFee({ serviceId: 'S1', amount: '10.00' }), e => e.statusCode === 409);
});
test('fee calculation enforces service amount limits', async () => {
  feeService.setDatabase(makeDb({ min_amount: '10.00', max_amount: '500.00' }));
  await assert.rejects(() => feeService.calculateFee({ serviceId: 'S1', amount: '9.99' }), /outside the service limits/);
  await assert.rejects(() => feeService.calculateFee({ serviceId: 'S1', amount: '500.01' }), /outside the service limits/);
});
test('fee calculation rejects unsupported rule type', async () => {
  feeService.setDatabase(makeDb({ rule_type: 'UNKNOWN' }));
  await assert.rejects(() => feeService.calculateFee({ serviceId: 'S1', amount: '10.00' }), e => e.statusCode === 409);
});
