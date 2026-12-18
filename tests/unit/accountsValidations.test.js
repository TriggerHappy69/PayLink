'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const v = require('../../Modules/Accounts and Wallets/accounts.validations');
const validId = '123e4567-e89b-42d3-a456-426614174000';
function invoke(fn, req) {
  let nextCalled = false; let statusCode; let payload;
  const res = { status(code) { statusCode = code; return this; }, json(body) { payload = body; return this; } };
  fn(req, res, () => { nextCalled = true; });
  return { nextCalled, statusCode, payload };
}
test('registration accepts valid customer data', () => assert.equal(invoke(v.validateRegistration,{body:{name:'Ahmed',phone:'01012345678',nationalId:'12345678901234',email:'a@b.com'}}).nextCalled,true));
test('registration rejects blank name', () => assert.equal(invoke(v.validateRegistration,{body:{name:' ',phone:'01012345678',nationalId:'12345678901234'}}).statusCode,400));
test('registration rejects invalid phone and national ID', () => { assert.equal(invoke(v.validateRegistration,{body:{name:'A',phone:'123',nationalId:'123'}}).statusCode,400); });
test('verification accepts valid IDs and reason', () => assert.equal(invoke(v.validateVerification,{params:{id:validId},body:{approvedBy:validId,reason:'Verified'}}).nextCalled,true));
test('verification rejects invalid approver', () => assert.equal(invoke(v.validateVerification,{params:{id:validId},body:{approvedBy:'bad',reason:'ok'}}).statusCode,400));
test('top-up accepts simulated card', () => assert.equal(invoke(v.validateTopUp,{body:{amount:'100.50',source:'SIMULATED_CARD'}}).nextCalled,true));
test('top-up accepts agent cash with agent ID', () => assert.equal(invoke(v.validateTopUp,{body:{amount:100,source:'AGENT_CASH',agentId:validId}}).nextCalled,true));
test('top-up rejects zero, malformed amount and unsupported source', () => { for (const body of [{amount:0,source:'SIMULATED_CARD'},{amount:'1.001',source:'SIMULATED_CARD'},{amount:5,source:'CASH'}]) assert.equal(invoke(v.validateTopUp,{body}).statusCode,400); });
test('top-up rejects missing agent ID for agent cash', () => assert.equal(invoke(v.validateTopUp,{body:{amount:5,source:'AGENT_CASH'}}).statusCode,400));
test('top-up rejects agent ID for simulated card', () => assert.equal(invoke(v.validateTopUp,{body:{amount:5,source:'SIMULATED_CARD',agentId:validId}}).statusCode,400));
test('customer ID validator accepts UUID and rejects invalid ID', () => { assert.equal(invoke(v.validateCustomerId,{params:{id:validId}}).nextCalled,true); assert.equal(invoke(v.validateCustomerId,{params:{id:'x'}}).statusCode,400); });
test('update validator accepts partial update and rejects invalid phone', () => { assert.equal(invoke(v.validateUpdate,{body:{name:'New name'}}).nextCalled,true); assert.equal(invoke(v.validateUpdate,{body:{phone:'abc'}}).statusCode,400); });
