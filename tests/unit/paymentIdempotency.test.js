'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
    stableStringify,
    hashRequest,
    getIdempotencyKey,
    isDuplicateKeyError
} = require('../../Modules/Payment Processing/paymentIdempotency');

test('stableStringify sorts object keys recursively', () => {
    assert.equal(stableStringify({ b: 2, a: { d: 4, c: 3 } }), '{"a":{"c":3,"d":4},"b":2}');
});

test('stableStringify preserves array order', () => {
    assert.notEqual(stableStringify([1, 2]), stableStringify([2, 1]));
});

test('hashRequest is stable when object key order differs', () => {
    assert.equal(hashRequest({ amount: 100, customer: { id: 'C1', name: 'A' } }),
        hashRequest({ customer: { name: 'A', id: 'C1' }, amount: 100 }));
});

test('hashRequest changes when a payload value changes', () => {
    assert.notEqual(hashRequest({ amount: 100 }), hashRequest({ amount: 101 }));
});

test('getIdempotencyKey prefers the HTTP header', () => {
    const req = { get: () => 'header-key', body: { idempotencyKey: 'body-key' } };
    assert.equal(getIdempotencyKey(req), 'header-key');
});

test('getIdempotencyKey falls back to the body and then null', () => {
    assert.equal(getIdempotencyKey({ get: () => undefined, body: { idempotencyKey: 'body-key' } }), 'body-key');
    assert.equal(getIdempotencyKey({ get: () => undefined, body: {} }), null);
});

test('recognises SQL Server duplicate key error numbers', () => {
    assert.equal(isDuplicateKeyError({ number: 2601 }), true);
    assert.equal(isDuplicateKeyError({ number: 2627 }), true);
});

test('recognises duplicate-key request errors by code and message', () => {
    assert.equal(isDuplicateKeyError({ code: 'EREQUEST', message: 'Violation of UNIQUE KEY constraint' }), true);
    assert.equal(isDuplicateKeyError({ code: 'EREQUEST', message: 'Connection timeout' }), false);
});

test('does not classify unrelated errors as duplicate-key errors', () => {
    assert.equal(isDuplicateKeyError(null), false);
    assert.equal(isDuplicateKeyError(new Error('Something else')), false);
});
