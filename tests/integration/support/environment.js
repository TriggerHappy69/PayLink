'use strict';

const assert = require('node:assert/strict');
const knexFactory = require('knex');

const enabled = process.env.RUN_INTEGRATION_TESTS === 'true';
const baseUrl = (process.env.PAYLINK_API_URL || 'http://127.0.0.1:5001').replace(/\/$/, '');

function assertSafeEnvironment() {
    assert.equal(process.env.NODE_ENV, 'test', 'Integration tests require NODE_ENV=test');
    assert.equal(process.env.RUN_INTEGRATION_TESTS, 'true', 'Set RUN_INTEGRATION_TESTS=true to enable integration tests');
    assert.equal(process.env.PAYLINK_TEST_STACK, 'isolated-compose', 'Use the isolated docker-compose.test.yml stack; refusing to touch an unverified database');
}

function createTestDb() {
    assertSafeEnvironment();
    const password = process.env.DB_PASSWORD || process.env.MSSQL_SA_PASSWORD;
    assert.ok(password, 'DB_PASSWORD (or MSSQL_SA_PASSWORD) is required');
    return knexFactory({
        client: 'mssql',
        connection: {
            server: process.env.DB_HOST || '127.0.0.1',
            port: Number(process.env.DB_PORT || 1434),
            user: process.env.DB_USER || 'sa',
            password,
            database: process.env.DB_NAME || 'PayLink_Test',
            options: { encrypt: false, trustServerCertificate: true }
        },
        pool: { min: 0, max: 3 }
    });
}

async function request(path, options = {}) {
    const response = await fetch(`${baseUrl}${path}`, {
        ...options,
        headers: {
            ...(options.body ? { 'content-type': 'application/json' } : {}),
            ...(options.headers || {})
        }
    });
    const text = await response.text();
    let body;
    try { body = text ? JSON.parse(text) : null; }
    catch { body = text; }
    return { status: response.status, body, headers: response.headers };
}

module.exports = { enabled, baseUrl, assertSafeEnvironment, createTestDb, request };
