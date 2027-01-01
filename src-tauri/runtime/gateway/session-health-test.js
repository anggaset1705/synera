'use strict';
const assert=require('node:assert/strict'),{shape,inspectHealth}=require('./session-health');
const base={pageKey:'https://muse.ai/thread/new',composer:true,composerText:'',authRequired:false,providerActionRequired:false,quotaLimited:false,generating:false,mediaPending:false,pendingAttachment:false,userCount:0,count:0,providerActivity:{state:'idle'},text:'SECRET QA MESSAGE',userText:'PRIVATE QA PAYLOAD'};
const inspect=async(list,service='muse')=>{let reads=0;return inspectHealth({readReply:async()=>list[Math.min(reads++,list.length-1)]},{},service,{wait:async()=>{}});};
(async()=>{
 let r=await inspect([base,base]);assert(r.stable&&r.idleVerified&&r.readOnly);assert.equal(r.route,'start');assert(!JSON.stringify(r).includes('SECRET QA MESSAGE'));assert(!JSON.stringify(r).includes('PRIVATE QA PAYLOAD'));assert(!JSON.stringify(r).includes('https://'));
 for(const s of [{providerActivity:{state:'unknown'}},{providerActivity:{state:'active'}},{providerActivity:{state:'waiting'}},{providerActivity:{state:'dormant'}},{generating:true},{composerText:'private draft'},{authRequired:true},{providerActionRequired:true},{quotaLimited:true},{mediaPending:true},{pendingAttachment:true},{composer:false}]){
  r=await inspect([{...base,...s},{...base,...s}]);assert(!r.idleVerified,JSON.stringify(s));assert(!JSON.stringify(r).includes('private draft'));
 }
 for(const s of [{pageKey:'https://muse.ai/thread/new?changed'},{userCount:1},{count:1}]){
  r=await inspect([base,{...base,...s}]);assert(!r.idleVerified,JSON.stringify(s));
 }
 r=await inspect([base,null]);assert(!r.idleVerified);
 r=await inspectHealth({readReply:async()=>{throw Error('unavailable')}},{},'muse',{wait:async()=>{}});assert(!r.idleVerified);
 const gem={...base,pageKey:'https://gemini.google.com/app',providerActivity:undefined};r=await inspect([gem,gem],'gemini');assert(r.idleVerified);
 console.log('PASS read-only health: two stable samples, 12 unsafe states, 3 changed baselines, unavailable, no content/URL leakage');
})().catch(e=>{console.error(e);process.exitCode=1});