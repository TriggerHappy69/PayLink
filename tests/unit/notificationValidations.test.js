'use strict';const test=require('node:test');const assert=require('node:assert/strict');const v=require('../../Modules/Notifications/notifications.validations');
function invoke(fn,req){let next=false,code,body;const res={status(c){code=c;return this;},json(b){body=b;return this;}};fn(req,res,()=>next=true);return{next,code,body};}
test('notification payment ID accepts UUID',()=>assert.equal(invoke(v.validatePaymentId,{params:{paymentId:'123e4567-e89b-42d3-a456-426614174000'}}).next,true));
test('notification payment ID rejects invalid value',()=>assert.equal(invoke(v.validatePaymentId,{params:{paymentId:'bad'}}).code,400));
