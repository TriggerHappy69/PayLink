'use strict';const test=require('node:test');const assert=require('node:assert/strict');const v=require('../../Modules/Reconciliation/reconciliation.validations');
function invoke(fn,req){let next=false,code,body;const res={status(c){code=c;return this;},json(b){body=b;return this;}};fn(req,res,()=>next=true);return{next,code,body};}
const uuid='123e4567-e89b-42d3-a456-426614174000';
test('settlement import accepts valid JSON file metadata',()=>assert.equal(invoke(v.validateImport,{body:{billerCode:'ELECTROCO',settlementDate:'2026-12-13',fileName:'settlement.json',format:'JSON',content:[]}}).next,true));
test('settlement import rejects impossible date and unsupported format',()=>{assert.equal(invoke(v.validateImport,{body:{billerCode:'E',settlementDate:'2026-02-30',fileName:'x',format:'JSON',content:[]}}).code,400);assert.equal(invoke(v.validateImport,{body:{billerCode:'E',settlementDate:'2026-02-28',fileName:'x',format:'XML',content:[]}}).code,400);});
test('file and difference ID validators accept UUID',()=>{assert.equal(invoke(v.validateFileId,{params:{fileId:uuid}}).next,true);assert.equal(invoke(v.validateDifferenceId,{params:{differenceId:uuid}}).next,true);});
test('file ID validator rejects malformed ID',()=>assert.equal(invoke(v.validateFileId,{params:{fileId:'bad'}}).code,400));
test('run validator accepts boolean completeFile and rejects string',()=>{assert.equal(invoke(v.validateRun,{body:{completeFile:true}}).next,true);assert.equal(invoke(v.validateRun,{body:{completeFile:'true'}}).code,400);});
test('review validator accepts supported status and bounded note',()=>assert.equal(invoke(v.validateReview,{body:{reviewStatus:'UNDER_REVIEW',note:'Investigating'}}).next,true));
test('review validator rejects unsupported status and long note',()=>{assert.equal(invoke(v.validateReview,{body:{reviewStatus:'CLOSED'}}).code,400);assert.equal(invoke(v.validateReview,{body:{reviewStatus:'OPEN',note:'x'.repeat(2001)}}).code,400);});
