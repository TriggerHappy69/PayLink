'use strict';
const test=require('node:test'); const assert=require('node:assert/strict');
const v=require('../../Modules/Payment Processing/payments.validations');
const id='123e4567-e89b-42d3-a456-426614174000';
function invoke(fn,req){let next=false,code,body;const res={status(c){code=c;return this;},json(b){body=b;return this;}};fn(req,res,()=>next=true);return{next,code,body};}
const inquiry={body:{serviceId:id,billAccountRef:'ACC-1',billAmount:'100.00'}};
test('payment inquiry accepts valid input',()=>assert.equal(invoke(v.validateInquiry,inquiry).next,true));
test('payment inquiry rejects missing service ID',()=>assert.equal(invoke(v.validateInquiry,{body:{...inquiry.body,serviceId:'bad'}}).code,400));
test('payment inquiry rejects blank account and invalid money precision',()=>{assert.equal(invoke(v.validateInquiry,{body:{...inquiry.body,billAccountRef:' '}}).code,400);assert.equal(invoke(v.validateInquiry,{body:{...inquiry.body,billAmount:'1.234'}}).code,400);});
test('payment inquiry rejects array inputData',()=>assert.equal(invoke(v.validateInquiry,{body:{...inquiry.body,inputData:[]}}).code,400));
const payment={body:{customerId:id,serviceId:id,billAccountRef:'ACC-1',billAmount:'50',idempotencyKey:'key-1'},get:()=>undefined};
test('payment creation accepts valid body idempotency key',()=>assert.equal(invoke(v.validateCreatePayment,payment).next,true));
test('payment creation accepts header idempotency key',()=>assert.equal(invoke(v.validateCreatePayment,{...payment,get:()=> 'header-key'}).next,true));
test('payment creation rejects missing idempotency key and invalid agent ID',()=>{assert.equal(invoke(v.validateCreatePayment,{...payment,body:{...payment.body,idempotencyKey:undefined}}).code,400);assert.equal(invoke(v.validateCreatePayment,{...payment,body:{...payment.body,agentId:'bad'}}).code,400);});
test('payment reference validator rejects blank reference',()=>assert.equal(invoke(v.validateReference,{params:{reference:' '}}).code,400));
test('payment reference validator accepts a reference',()=>assert.equal(invoke(v.validateReference,{params:{reference:'PL-123'}}).next,true));
