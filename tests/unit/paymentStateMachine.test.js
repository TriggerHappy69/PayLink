'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { TRANSITIONS, canTransition, assertTransition } = require('../../Modules/Payment Processing/paymentStateMachine');

test('allows every transition explicitly defined by the payment lifecycle', () => {
    for (const [from, destinations] of Object.entries(TRANSITIONS)) {
        for (const to of destinations) assert.equal(canTransition(from, to), true, `${from} -> ${to}`);
    }
});

test('allows UNKNOWN to resolve only to COMPLETED or FAILED', () => {
    assert.equal(canTransition('UNKNOWN', 'COMPLETED'), true);
    assert.equal(canTransition('UNKNOWN', 'FAILED'), true);
    assert.equal(canTransition('UNKNOWN', 'REFUNDED'), false);
    assert.equal(canTransition('UNKNOWN', 'SENT_TO_BILLER'), false);
});

test('does not allow terminal states to transition again', () => {
    for (const status of ['COMPLETED', 'REJECTED', 'REFUNDED']) {
        assert.equal(canTransition(status, 'INITIATED'), false);
        assert.equal(canTransition(status, 'FAILED'), false);
    }
});

test('rejects transitions that are not part of the lifecycle', () => {
    assert.equal(canTransition('INITIATED', 'COMPLETED'), false);
    assert.equal(canTransition('FUNDS_HELD', 'REFUNDED'), false);
    assert.equal(canTransition('NOT_A_STATUS', 'COMPLETED'), false);
});

test('assertTransition returns normally for a valid transition', () => {
    assert.doesNotThrow(() => assertTransition('SENT_TO_BILLER', 'UNKNOWN'));
});

test('assertTransition throws a conflict error for an invalid transition', () => {
    assert.throws(
        () => assertTransition('COMPLETED', 'REFUNDED'),
        (error) => error.statusCode === 409 && /COMPLETED -> REFUNDED/.test(error.message)
    );
});
