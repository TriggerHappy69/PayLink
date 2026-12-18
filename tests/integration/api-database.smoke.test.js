'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const env = require('./support/environment');

let db;

test('integration environment is explicitly enabled and isolated', { skip: !env.enabled }, async () => {
    env.assertSafeEnvironment();
    db = env.createTestDb();
    const result = await db.select(db.raw('DB_NAME() AS databaseName')).first();
    assert.equal(String(result.databaseName).toLowerCase(), String(process.env.DB_NAME || 'PayLink_Test').toLowerCase());
});

test('PayLink API responds and SQL Server is reachable', { skip: !env.enabled }, async () => {
    if (!db) db = env.createTestDb();
    const [api, database] = await Promise.all([
        env.request('/test-db'),
        db.select(db.raw('1 AS connected')).first()
    ]);
    assert.equal(api.status, 200, `API readiness failed: ${JSON.stringify(api.body)}`);
    assert.equal(api.body.connected, true);
    assert.equal(Number(database.connected), 1);
});

after(async () => {
    if (db) await db.destroy();
});
