'use strict';
const assert=require('node:assert/strict'),{fingerprint}=require('./conversations'),{settledConfirmedTurn}=require('./isolated-recovery');
const state={pageKey:'https://muse.ai/thread/fixture',userText:'Verified task request',userCount:2,composer:true,composerText:'',providerActivity:{state:'idle'},generating:false};
const receipt={jobId:'receipt-1'},mapped={url:state.pageKey,mark:fingerprint(state),pending:{jobId:receipt.jobId,userCount:2}};
const x={service:'muse',state,receipt,mapped};
assert(settledConfirmedTurn(x));
for(const change of [{generating:true},{providerActivity:{state:'unknown'}},{providerActivity:{state:'active'}},{composerText:'manual draft'},{userCount:3},{userText:'foreign'},{pageKey:'https://muse.ai/thread/other'},{authRequired:true}]){
 assert(!settledConfirmedTurn({...x,state:{...state,...change}}));
}
assert(!settledConfirmedTurn({...x,foreign:true}));
assert(!settledConfirmedTurn({...x,receipt:{jobId:'other'}}));
assert(!settledConfirmedTurn({...x,mapped:{...mapped,pending:null}}));
console.log('PASS settled confirmed timeout guard rejects active, unknown, foreign, draft, changed turn and missing receipt');
