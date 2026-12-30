'use strict';
const fs=require('fs'),path=require('path'),os=require('os'),assert=require('node:assert/strict');
const T=require('./human-takeover'),{WorkSupervisor}=require('./work-supervisor');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'synera-drain-recovery-'));
const pending={taskId:'task-b',name:'Aldo',status:'pending',rounds:0};
const ready={taskId:'task-a',name:'Dimas',status:'ready',rounds:1,checkpoint:{stage:'settled'}};
const failed={...ready,status:'blocked',providerCode:'SEND_UNCONFIRMED',report:'Unconfirmed send'};
const job=(w=failed)=>({id:'same-job',root,task:'Create static website',mode:'development',status:'paused',phase:'work',safetyPolicy:'shared-root-serial-write',plan:{},members:[],workers:[{...w},{...pending}],takeoverRequested:true,changed:[],log:[],evidence:[],failover:{requireCanvas:true,history:[]},recoveryState:{allowed:true,ownerPaused:true,boundary:{}}});
try{
 const good=job(ready);assert(T.eligible(good));assert.equal(T.rejectUnsettledRequest(good),false);assert.equal(good.takeoverRequested,true);
 console.log('PASS successful settled wave preserves takeover request');
 const bad=job();assert(T.rejectUnsettledRequest(bad));assert.equal(bad.takeoverRequested,false);assert.equal(bad.status,'paused');assert.equal(bad.workers[0].providerCode,'SEND_UNCONFIRMED');assert.equal(bad.workers[1].rounds,0);assert.equal(bad.recoveryState.ownerPaused,true);assert.equal(bad.recoveryState.boundary,null);assert.equal(T.view(bad).failure.workers[0].taskId,'task-a');assert(!T.view(bad).canBegin);
 console.log('PASS failed wave releases only takeover reservation, preserves uncertainty and pending assignment');
 const file=path.join(root,'job.json');fs.writeFileSync(file,JSON.stringify(job()));
 let sends=0;
 const w=new WorkSupervisor({file,send:()=>{sends++;throw Error('No send')},update:()=>{}});
 assert.equal(w.job.id,'same-job');assert.equal(w.job.takeoverRequested,false);assert.equal(w.job.status,'paused');assert.equal(w.job.workers[0].providerCode,'SEND_UNCONFIRMED');assert.equal(sends,0);assert.equal(JSON.parse(fs.readFileSync(file)).takeoverRequested,false);
 console.log('PASS saved failed takeover checkpoint normalized without replay on reopen');
 const active=job();active.status='running';assert.equal(T.rejectUnsettledRequest(active),false);assert.equal(active.takeoverRequested,true);
 const owner=job();owner.takeover={status:'owner'};assert.equal(T.rejectUnsettledRequest(owner),false);
 console.log('PASS active requests and actual owner checkpoints never cleared');
 const stopped=job();stopped.workers[0].interruptedExecution=true;assert(T.rejectUnsettledRequest(stopped));assert.equal(stopped.workers[0].interruptedExecution,true);
 console.log('PASS interrupted execution protection preserved');
 const supervisor=new WorkSupervisor({file:path.join(root,'wave.json'),send:()=>{sends++},update:()=>{}});supervisor.job=job();supervisor.job.status='running';supervisor.running=true;
 assert(supervisor.settleTakeoverRequest());assert(supervisor.pauseRequested);assert.equal(supervisor.job.status,'paused');assert.equal(supervisor.job.takeoverRequested,false);assert.equal(sends,0);
 console.log('PASS actual scheduler settles failed request without sending or launching next worker');
 console.log('ALL_TAKEOVER_DRAIN_RECOVERY_TESTS_PASSED');
}finally{fs.rmSync(root,{recursive:true,force:true})}