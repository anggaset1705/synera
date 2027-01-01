'use strict';
const fs=require('fs'),os=require('os'),path=require('path'),cp=require('child_process'),assert=require('node:assert/strict');
const {WorkSupervisor}=require('./work-supervisor'),{runAgent}=require('./muse-agent-engine'),{WorkspaceTools,hash}=require('./workspace'),P=require('./persistent-task');
const m=(name,role,service)=>({name,role,service,accountId:name.toLowerCase()});
const master=m('Master','Master Orchestrator','muse'),first=m('First','Frontend Developer','muse'),second=m('Second','Backend Developer','gemini'),review=m('Review','QA','claude'),members=[master,first,second,review];
const tool=(name,args)=>({ok:true,text:JSON.stringify({tool_calls:[{name,arguments:args}]})});
const done=()=>({ok:true,text:JSON.stringify({status:'done',summary:'Verified work',actions:[]})});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function make(dir,trigger=()=>{},calls=[]){
 const root=path.join(dir,'project'),file=path.join(dir,'work.json');
 return new WorkSupervisor({file,planGroup:true,run:async()=>({ok:false,stderr:'not git'}),toolsFactory:r=>new WorkspaceTools(r),update:trigger,
  workerEngine:async p=>{
   calls.push('worker:'+p.member.name);
   let turn=0;
   return runAgent({...p,timeoutMs:15000,send:async()=>{
    calls.push('provider:'+p.member.name);++turn;
    if(turn===1)return tool('list_files',{path:'.'});
    if(turn===2)return tool('write_file',{path:p.member.name+'.txt',content:'verified '+p.member.name});
    return done();
   }});
  },
  send:async(member,prompt)=>{
   const nonce=prompt.match(/"nonce":"([^"]+)"/)[1];calls.push('send:'+member.name);
   if(prompt.includes('TEAM COMMANDER'))return {ok:true,text:JSON.stringify({nonce,assignments:[{member:'First',task:'Make First.txt',acceptance:'Verified file',mode:'files',dependsOn:[]},{member:'Second',task:'Make Second.txt',acceptance:'Verified file',mode:'files',dependsOn:['First']}]})};
   assert.equal(member.name,'Review');return {ok:true,text:JSON.stringify({nonce,status:'pass',report:'Independent review',actions:[]})};
  }
 });
}
const start=(s,dir,allowed=true)=>s.start({root:path.join(dir,'project'),task:'Create both assigned fixture files',members,mode:'files',persistentRecovery:allowed,failoverRevision:7});
const settle=async s=>{for(let i=0;i<1000&&s.running;i++)await sleep(10);assert(!s.running,'wait timeout')};
async function child(mode,dir){
 const s=make(dir,j=>{
  const w=j.workers.find(w=>w.name==='First');
  if(mode==='crash-boundary'&&j.recoveryState?.boundary&&w.status==='ready'&&j.workers.some(x=>x.name==='Second'&&x.status==='pending'))process.exit(77);
  if(mode==='crash-write'&&w.checkpoint?.writes?.some(f=>f.path==='First.txt')&&w.status==='pending')process.exit(78);
 });
 await start(s,dir);await settle(s);console.error('Crash trigger not reached',JSON.stringify(s.job.workers));process.exitCode=2;
}
if(process.argv[2]?.startsWith('crash-')){
 child(process.argv[2],process.argv[3]).catch(e=>{console.error(e);process.exitCode=1});
}else{
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'synera-persistent-'));
 const mk=label=>{const d=path.join(temp,label);fs.mkdirSync(path.join(d,'project'),{recursive:true});return d};
 const crash=(mode,dir,code)=>{
  const result=cp.spawnSync(process.execPath,[__filename,mode,dir],{encoding:'utf8',timeout:30000,windowsHide:true});assert.equal(result.status,code,result.stderr||result.stdout);return JSON.parse(fs.readFileSync(path.join(dir,'work.json'),'utf8'));
 };
 (async()=>{
  let dir=mk('boundary'),before=crash('crash-boundary',dir,77),calls=[];
  assert.equal(before.status,'running');assert(before.recoveryState.boundary);assert.equal(before.workers[0].status,'ready');assert.equal(before.workers[1].rounds,0);
  let s=make(dir,undefined,calls);assert.equal(s.job.status,'paused');assert.equal(s.job.recoveryState.interrupted,true);assert(P.canContinue(s.job));
  assert.equal(s.resumeBoundary(s.job.root,()=>false),false);assert.equal(s.job.recoveryState.attempts,0);
  assert.equal(s.resumeBoundary(s.job.root,()=>true),true);await settle(s);
  assert.equal(s.job.id,before.id);assert.deepEqual(s.job.workers.map(w=>w.taskId),before.workers.map(w=>w.taskId));assert.equal(s.job.status,'completed',JSON.stringify(s.job.log));
  assert(!calls.includes('worker:First'));assert(!calls.includes('send:Master'));assert.equal(calls.filter(x=>x==='worker:Second').length,1);assert.equal(calls.filter(x=>x==='send:Review').length,1);
  assert.equal(fs.readFileSync(path.join(dir,'project','First.txt'),'utf8'),'verified First');assert.equal(s.job.recoveryState.attempts,1);assert.equal(make(dir).resumeBoundary(s.job.root,()=>true),false);
  console.log('PASS actual Node process crash at persisted worker boundary; same job/task IDs, no plan/worker replay, only untouched dependent resumes, independent review');
  dir=mk('write');before=crash('crash-write',dir,78);let w=before.workers[0];assert(w.checkpoint.writes.some(f=>f.path==='First.txt'&&f.hash===hash('verified First')));assert.equal(w.status,'pending');
  calls=[];s=make(dir,undefined,calls);w=s.job.workers[0];assert.equal(w.status,'blocked');assert.equal(w.providerCode,'INTERRUPTED_EXECUTION');assert(w.interruptedExecution);assert.equal(s.resumeBoundary(s.job.root,()=>true),false);assert.throws(()=>s.resume(s.job.root),/no blind replay/);assert.deepEqual(calls,[]);assert.equal(fs.readFileSync(path.join(dir,'project','First.txt'),'utf8'),'verified First');assert.equal(w.checkpoint.writes[0].hash,hash('verified First'));console.log('PASS actual process crash immediately after Rust write; per-operation hash survives, uncertain worker not replayed');
  for(const [label,alter] of [['modified',j=>fs.writeFileSync(path.join(j.root,'First.txt'),'owner edit')],['added',j=>fs.writeFileSync(path.join(j.root,'new.txt'),'owner file')],['owner-paused',j=>j.recoveryState.ownerPaused=true],['opt-out',j=>j.recoveryState.allowed=false],['budget',j=>j.recoveryState.attempts=1],['pending-started',j=>{j.workers[1].rounds=1;j.workers[1].startedAt='2026-12-29';}],['changed-plan',j=>j.workers[1].taskId='different-task'],['changed-assignment',j=>j.workers[1].assignment='altered scope'],['external-proof',j=>j.evidence.push({op:'browser',ok:true})]]){
   dir=mk(label);before=crash('crash-boundary',dir,77);alter(before);P.atomicSave(path.join(dir,'work.json'),before);calls=[];s=make(dir,undefined,calls);assert(!P.canContinue(s.job),label);assert.equal(s.resumeBoundary(s.job.root,()=>true),false);assert.deepEqual(calls,[]);console.log('PASS '+label+' refuses automatic continuation');
  }
  dir=mk('pause');let paused=false;
  s=make(dir,j=>{if(!paused&&j.recoveryState?.boundary&&j.workers[0].status==='ready'&&j.workers[1].status==='pending'){paused=true;s.pause();}});
  await start(s,dir);await settle(s);assert.equal(s.job.status,'paused');assert(s.job.recoveryState.ownerPaused);const re=make(dir);assert.equal(re.resumeBoundary(re.job.root,()=>true),false);console.log('PASS explicit owner pause never converts into restart recovery');
  dir=mk('shutdown');let stopped=false;
  s=make(dir,j=>{if(!stopped&&j.recoveryState?.boundary&&j.workers[0].status==='ready'&&j.workers[1].status==='pending'){stopped=true;s.stop();}});
  await start(s,dir);await settle(s);assert.equal(s.job.status,'paused');assert(s.job.recoveryState.shutdownRequested);const reopened=make(dir);assert(P.canContinue(reopened.job));assert(reopened.resumeBoundary(reopened.job.root,()=>true));await settle(reopened);assert.equal(reopened.job.status,'completed');console.log('PASS clean application stop at saved boundary resumes only unfinished work');
  console.log('ALL_PERSISTENT_TASK_TESTS_PASSED');
 })().catch(e=>{console.error(e.stack);process.exitCode=1}).finally(()=>fs.rmSync(temp,{recursive:true,force:true,maxRetries:10,retryDelay:100}));
}