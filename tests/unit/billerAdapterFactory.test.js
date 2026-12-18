'use strict';const test=require('node:test');const assert=require('node:assert/strict');const Factory=require('../../Modules/Biller Integration/factories/BillerAdapterFactory');
test('factory resolves registered billers case-insensitively',()=>{const f=new Factory();for(const code of ['ELECTROCO','electroco','TEST_ELECTRO','AQUACO','TOPUPNET','NETCO'])assert.ok(f.getAdapter(code));});
test('factory normalizes separators and whitespace',()=>{const f=new Factory();assert.equal(f.getAdapter(' test-electro '),f.getAdapter('TESTELECTRO'));});
test('factory rejects unregistered biller with client error',()=>{const f=new Factory();assert.throws(()=>f.getAdapter('UNKNOWN'),e=>e.statusCode===400);});
test('factory supports injected adapters',()=>{const custom={name:'custom'};const f=new Factory({electroco:custom});assert.equal(f.getAdapter('ELECTROCO'),custom);});
