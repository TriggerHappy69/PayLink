'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const money = require('../../utils/money');

test('money addition uses exact integer piastres', () => {
    const result = money.toPiastres('0.10') + money.toPiastres('0.20');
    assert.equal(money.fromPiastres(result), '0.30');
});

test('percentage calculations preserve decimal rates exactly', () => {
    const cases = [
        { amount: '100.00', rate: '2.50', expected: '2.50' },
        { amount: '100.00', rate: '1.25', expected: '1.25' },
        { amount: '10.00', rate: '33.33', expected: '3.33' },
        { amount: '2.50', rate: '40.00', expected: '1.00' }
    ];

    for (const item of cases) {
        const amount = money.toPiastres(item.amount);
        const rate = money.toRateHundredths(item.rate);
        assert.equal(money.fromPiastres(money.calculatePercentage(amount, rate)), item.expected);
    }
});

test('money validation rejects zero, negative, malformed and over-precision amounts', () => {
    for (const value of ['0', '0.00', '-1', 'abc', '1.001', '']) {
        assert.equal(money.isPositiveMoney(value), false, `Expected ${value} to be rejected`);
    }
    assert.equal(money.isPositiveMoney('0.01'), true);
});

test('percentage rates are limited to 0 through 100 with at most 2 decimals', () => {
    assert.equal(money.toRateHundredths('100.00'), 10000n);
    for (const value of ['100.01', '-1', '1.001', 'abc']) {
        assert.throws(() => money.toRateHundredths(value));
    }
});
