'use strict';
const assert=require('node:assert/strict'),fs=require('fs'),os=require('os'),path=require('path');
const {WorkSupervisor}=require('./work-supervisor');
const {runAgent}=require('./muse-agent-engine');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const member=(name,role='Developer',service='muse')=>({name,role,service,id:name,accountId:name,connected:true});
const members=[member('Master','Master Orchestrator'),member('Reviewer','QA','gemini'),member('Blocked'),member('Dependent'),member('Independent')];
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'synera-016-scheduler-'));
const tool=(name,args)=>({ok:true,text:JSON.stringify({tool_calls:[{name,arguments:args}]})});
const done=()=>({ok:true,text:JSON.stringify({status:'done',summary:'verified fixture',actions:[]})});
(async()=>{
 for(const report of ['SEND_UNCONFIRMED: previous send uncertain','transport disconnected','provider timeout','QUOTA_LIMIT','LOGIN_REQUIRED','PROVIDER_ACTION_REQUIRED']){
  const root=fs.mkdtempSync(path.join(tmp,'case-')),calls={};let reviews=0;
  const engine=new WorkSupervisor({file:path.join(root,'job.json'),planGroup:true,run:async()=>({ok:false,stderr:'not git'}),workerEngine:async p=>{
   const n=p.member.name;calls[n]=(calls[n]||0)+1;
   if(n==='Blocked')return {ok:false,summary:report,changed:[],receipts:[]};
   let i=0;return runAgent({...p,timeoutMs:15000,send:async()=>++i===1?tool('list_files',{path:'.'}):i===2?tool('write_file',{path:'verified.txt',content:'independent proof'}):done()});
  },send:async(m,p)=>{
   const nonce=p.match(/"nonce":"([^"]+)"/)[1];
   if(!p.includes('TEAM COMMANDER')){reviews++;return {ok:true,text:JSON.stringify({nonce,status:'pass',report:'review'})};}
   return {ok:true,text:JSON.stringify({nonce,assignments:['Blocked','Dependent','Independent'].map(name=>({member:name,task:'Fixture '+name,acceptance:'Verified tool receipt',mode:'files',dependsOn:name==='Dependent'?['Blocked']:[]}))})};
  }});
  const initial=await engine.start({root,task:'Test recovery dependency isolation',members,mode:'files'});
  for(let n=0;n<1000&&engine.running;n++)await sleep(20);
  assert(!engine.running);assert.equal(engine.job.status,'blocked');assert.equal(engine.job.id,initial.id);assert.equal(calls.Blocked,1);assert.equal(calls.Dependent,undefined);assert.equal(calls.Independent,1);assert.equal(reviews,0);
  assert.equal(fs.readFileSync(path.join(root,'verified.txt'),'utf8'),'independent proof');
  assert.equal(engine.status().workers.find(w=>w.name==='Dependent').recoveryReason,'dependency');
  assert.equal(engine.job.workers.find(w=>w.name==='Independent').status,'ready');
  const restored=new WorkSupervisor({file:path.join(root,'job.json')});assert.equal(restored.job.id,initial.id);assert.equal(restored.job.status,'blocked');assert.equal(restored.job.workers.find(w=>w.name==='Independent').status,'ready');assert.equal(calls.Blocked,1);
  console.log('PASS '+report+' — no replay, dependent held, independent real Rust receipt preserved');
 }
})().catch(e=>{console.error(e.stack);process.exitCode=1}).finally(()=>fs.rmSync(tmp,{recursive:true,force:true,maxRetries:5,retryDelay:100}));