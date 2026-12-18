'use strict';
const test=require('node:test');const assert=require('node:assert/strict');const v=require('../../Modules/Biller Integration/integration.validations');
function invoke(fn,req){let next=false,code,body;const res={status(c){code=c;return this;},json(b){body=b;return this;}};fn(req,res,()=>next=true);return{next,code,body};}
test('integration inquiry accepts service and account number',()=>assert.equal(invoke(v.validateInquiry,{body:{serviceId:'svc-1',accountNumber:'123'}}).next,true));
test('integration inquiry accepts billAccountRef alias',()=>assert.equal(invoke(v.validateInquiry,{body:{serviceId:'svc-1',billAccountRef:'123'}}).next,true));
test('integration inquiry rejects missing account',()=>assert.equal(invoke(v.validateInquiry,{body:{serviceId:'svc-1'}}).code,400));
test('mock mode accepts success failed timeout',()=>{for(const mockMode of ['success','failed','timeout'])assert.equal(invoke(v.validateMockMode,{body:{mockMode}}).next,true);});
test('mock mode rejects unsupported mode',()=>assert.equal(invoke(v.validateMockMode,{body:{mockMode:'unknown'}}).code,400));
test('callback accepts success and failed statuses',()=>{for(const status of ['success','failed'])assert.equal(invoke(v.validateCallback,{body:{paymentReference:'PL-1',status}}).next,true);});
test('callback rejects missing reference or invalid status',()=>assert.equal(invoke(v.validateCallback,{body:{paymentReference:'PL-1',status:'pending'}}).code,400));
test('reference validator rejects missing reference',()=>assert.equal(invoke(v.validateReference,{params:{}}).code,400));
