'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const ElectroCoAdapter = require('../../Modules/Biller Integration/adapters/ElectroCoAdapter');
const AquaCoAdapter = require('../../Modules/Biller Integration/adapters/AquaCoAdapter');
const TopUpNetAdapter = require('../../Modules/Biller Integration/adapters/TopUpNetAdapter');
const NetCoAdapter = require('../../Modules/Biller Integration/adapters/NetCoAdapter');

test('ElectroCo maps success, failure and indeterminate responses', () => {
    const adapter = new ElectroCoAdapter();

    assert.equal(
        adapter.mapPayment({ status: 'success', billerReference: 'E1' }).status,
        'SUCCESS'
    );

    assert.equal(
        adapter.mapPayment({ status: 'failed', errorCode: 'E42' }).code,
        'E42'
    );

    assert.equal(
        adapter.mapPayment({ status: 'processing' }).status,
        'UNKNOWN'
    );
});

test('AquaCo maps SOAP success, failure and unknown responses', () => {
    const adapter = new AquaCoAdapter();

    assert.equal(
        adapter.mapResponse('<Status>SUCCESS</Status><TransactionId>A1</TransactionId>').status,
        'SUCCESS'
    );

    assert.equal(
        adapter.mapResponse('<Status>FAILED</Status><ErrorCode>A42</ErrorCode>').code,
        'A42'
    );

    assert.equal(
        adapter.mapResponse('<Status>PENDING</Status>').status,
        'UNKNOWN'
    );
});

test('TopUpNet maps success, failure, pending and unknown responses', () => {
    const adapter = new TopUpNetAdapter();

    assert.equal(
        adapter.mapPayment({ status: 'success' }).status,
        'SUCCESS'
    );

    assert.equal(
        adapter.mapPayment({ status: 'failed' }).status,
        'FAILED'
    );

    assert.equal(
        adapter.mapPayment({ status: 'accepted' }).status,
        'PENDING'
    );

    assert.equal(
        adapter.mapPayment({ status: 'other' }).status,
        'UNKNOWN'
    );
});

test('NetCo supports invoice inquiries but rejects individual live payment operations', async () => {
    const adapter = new NetCoAdapter();

    await assert.rejects(
        () => adapter.pay(),
        error => error.statusCode === 405
    );

    await assert.rejects(
        () => adapter.queryPayment(),
        error => error.statusCode === 405
    );
});