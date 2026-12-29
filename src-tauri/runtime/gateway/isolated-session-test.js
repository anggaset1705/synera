'use strict';
const assert=require('node:assert/strict'),{createSessionGate}=require('./isolated-session');
const delay=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const members=['A','B','C'].map(name=>({name,accountId:name,service:'muse'}));let boot=0,peakBoot=0,work=0,peakWork=0,bootCount=0,workCount=0,stop=false;
 const send=async(m,p,meta)=>{
  if(meta.phase==='bootstrap'){bootCount++;boot++;peakBoot=Math.max(peakBoot,boot);await delay(20);boot--;return {ok:true,text:p.match(/SYNERA_READY_[a-f0-9]+/)[0]};}
  workCount++;work++;peakWork=Math.max(peakWork,work);await delay(150);work--;return {ok:true,text:m.name};
 };
 const gate=createSessionGate(send,{shouldStop:()=>stop});
 await Promise.all(members.map(m=>gate(m,'work',{phase:'task'})));
 assert.equal(peakBoot,1);assert.equal(peakWork,3);assert.equal(bootCount,3);assert.equal(workCount,3);
 await gate(members[0],'another task');assert.equal(bootCount,3);
 stop=true;await assert.rejects(gate(members[0],'must not send'),e=>e.code==='STOPPED_SAFE');assert.equal(workCount,4);
 let calls=0;const fail=createSessionGate(async()=>{calls++;return {ok:false,code:'SEND_UNCONFIRMED'}});
 await assert.rejects(fail(members[0],'work'),e=>e.code==='SEND_UNCONFIRMED');assert.equal(calls,1);
 // Production scheduler calls prepare on the whole wave before dispatch.
 let initialized=0,dispatches=0,geminiBoot=0;
 const all=[...members,{name:'R',accountId:'R',service:'gemini'}];
 const barrier=createSessionGate(async(m,p,meta)=>{
  if(meta.phase==='bootstrap'){await delay(10);initialized++;if(m.service==='gemini')geminiBoot++;return {ok:true,text:p.match(/SYNERA_READY_[a-f0-9]+/)[0]};}
  assert.equal(initialized,4);dispatches++;return {ok:true,text:'done'};
 });
 await Promise.all(all.map(m=>barrier.prepare(m)));
 await Promise.all(all.map(m=>barrier(m,'work',{phase:'task'})));
 assert.equal(initialized,4);assert.equal(dispatches,4);assert.equal(geminiBoot,1);
 let rejected=0;const reject=createSessionGate(async()=>{rejected++;return {ok:true,text:'wrong token'}});
 await assert.rejects(reject.prepare(all[3]),e=>e.code==='BOOTSTRAP_INVALID');assert.equal(rejected,1);
 console.log('PASS explicit preflight barrier, Gemini acknowledgement, wrong token rejected, no work sent before preflight');
 console.log('PASS serialized Muse cold start, three parallel work turns, no duplicate handshake, stop guard, no replay on ambiguous send');
})().catch(e=>{console.error(e.stack);process.exitCode=1});
