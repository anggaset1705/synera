'use strict';
const assert=require('node:assert/strict');
const {classifyFailure,mayRetryWorker}=require('./task-recovery');
const cases=[['SEND_UNCONFIRMED: timeout','unconfirmed_send'],['Provider reply unverified','unconfirmed_send'],['PROVIDER_ACTION_REQUIRED','owner_action'],['LOGIN_REQUIRED','session_expired'],['QUOTA_LIMIT','quota'],['UNSENT_DRAFT','context_conflict'],['GENERATING','provider_active'],['timeout','timeout'],['ECONNRESET','connection'],['Provider returned invalid design JSON: unexpected token','verified_format'],['Menunggu bagian A','dependency'],['unrecognized failure','unknown']];
for(const [report,kind] of cases){assert.equal(classifyFailure(report),kind);assert.equal(mayRetryWorker({report}),kind==='verified_format');}
assert.equal(mayRetryWorker({report:'validation failed',quota:true}),false);
assert.equal(mayRetryWorker({report:'validation failed'}),true);
assert.equal(classifyFailure({code:'QUOTA_LIMIT',message:'ambiguous failure'}),'quota');assert.equal(classifyFailure({code:'REPLY_TIMEOUT',message:'unconfirmed reply'}),'timeout');assert.equal(mayRetryWorker({report:'validation failed',providerCode:'SEND_UNCONFIRMED'}),false);console.log('PASS 12 recovery classifications and fail-closed worker retry policy');