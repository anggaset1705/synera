'use strict';
const assert=require('node:assert/strict'),fs=require('fs'),os=require('os'),path=require('path');
const {WorkSupervisor}=require('./work-supervisor'),{runAgent}=require('./muse-agent-engine'),{WorkspaceTools}=require('./workspace');
const F=require('./agent-failover');
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'synera-016-failover-'));
const member=(name,role,service)=>({name,role,service,accountId:name.toLowerCase(),connected:true});
const master=member('Master','Master Orchestrator','muse'),reviewer=member('Review','QA','gemini'),original=member('Original','Fronted','muse'),backup=member('Backup','Frontend Developer','gemini'),spare=member('Spare','Frontend Developer','claude'),dependent=member('Dependent','Backned','muse'),independent=member('Independent','Developer','chatgpt');
const all=[master,original,backup,spare,dependent,independent,reviewer];
const active=[master,original,dependent,independent,reviewer],standby=[backup,spare];
const tool=(name,args)=>({ok:true,text:JSON.stringify({tool_calls:[{name,arguments:args}]})}),done=()=>({ok:true,text:JSON.stringify({status:'done',summary:'fixture finished',actions:[]})});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function nonce(p){return p.match(/"nonce":"([^"]+)"/)[1]}
function response(p,status,actions=[],report='fixture'){return {ok:true,text:JSON.stringify({nonce:nonce(p),status,actions,report})}}
function auth({job,worker,from,to,stage},opt={}){
 return F.authorizeRoomReplacement({job,worker,from,to,stage,room:opt.room||'global',roster:opt.roster||all,enabled:opt.enabled!==false,root:job.root,revision:opt.revision??7,blockedRoom:!!opt.blockedRoom,permits:()=>!opt.denied,accountBusy:(m,target)=>target&&!!opt.busy,scopeClear:(m,target)=>target?!opt.targetPending:!opt.sourcePending});
}
async function fixture(label,opt={}){
 const root=path.join(temp,label);fs.mkdirSync(root);
 const file=path.join(temp,label+'.json'),counts={},events=[];let reviews=0,originalTaskId,modified=false,quotaObserved=false;
 const inc=n=>{counts[n]=(counts[n]||0)+1;events.push(n)};
 const s=new WorkSupervisor({file,planGroup:true,run:async()=>({ok:false,stderr:'not git'}),toolsFactory:r=>new WorkspaceTools(r),verifyFailover:async()=>!opt.providerActive,authorizeFailover:args=>{
  if(args.stage==='admit'&&opt.modify&&!modified){fs.writeFileSync(path.join(root,'partial.txt'),'owner update');modified=true;}
  return auth(args,opt);
 },workerEngine:async p=>{
  inc('worker:'+p.member.name);let i=0;
  if(p.member.name==='Original'){
   originalTaskId=s.job.workers.find(w=>w.name==='Original').taskId;
   return runAgent({...p,timeoutMs:15000,send:async()=>{
    inc('provider:Original');++i;
    if(i===1)return tool('list_files',{path:'.'});
    if(i===2)return tool('write_file',{path:'partial.txt',content:'verified partial'});
    quotaObserved=true;
    return {ok:false,code:opt.failureCode||'QUOTA_LIMIT',error:'fixture provider failure'};
   }});
  }
  if(p.member.name==='Dependent')assert(fs.existsSync(path.join(root,'remaining.txt')),'dependency started before replacement finished');
  return runAgent({...p,timeoutMs:15000,send:async()=>++i===1?tool('list_files',{path:'.'}):i===2?tool('write_file',{path:p.member.name+'.txt',content:'verified '+p.member.name}):done()});
 },send:async(m,p,ids,meta)=>{
  if(p.includes('TEAM COMMANDER')){
   const assignments=[original,dependent,independent].map(a=>({member:a.name,task:'Fixture '+a.name,acceptance:'Verified files',mode:'files',dependsOn:a===dependent?['Original']:[]}));
   return {ok:true,text:JSON.stringify({nonce:nonce(p),assignments})};
  }
  if(m.name==='Backup'||m.name==='Spare'){
   inc('replacement:'+m.name);
   assert(quotaObserved);assert.equal(meta.failoverTaskId,originalTaskId);assert.match(p,/RECOVERY CONTINUATION/);assert.match(p,/partial\.txt/);
   assert.equal(fs.readFileSync(path.join(root,'partial.txt'),'utf8'),'verified partial');
   const n=counts['replacement:'+m.name];
   if(opt.backupQuota)return {ok:false,code:'QUOTA_LIMIT',error:'backup quota'};
   if(n===1)return response(p,'continue',[{op:'read',path:'partial.txt'}]);
   if(n===2){
    if(opt.overwrite)return response(p,'continue',[{op:'write',path:'partial.txt',expectedHash:'NEW',content:'must not overwrite'}]);
    if(opt.external)return response(p,'continue',[{op:'browser_open',url:'https://example.com'}]);
    return response(p,'continue',[{op:'write',path:'remaining.txt',expectedHash:'NEW',content:'verified continuation'}]);
   }
   return response(p,'ready',[],'Verified remainder complete');
  }
  assert.equal(m.name,'Review');reviews++;return response(p,opt.reviewReject?'revise':'pass',[],'Independent review');
 }});
 const first=await s.start({root,task:'Finish fixture assignment safely',members:active,mode:'files',standby:opt.noStandby?[]:standby,failoverRevision:7});
 for(let n=0;n<1000&&s.running;n++)await sleep(20);
 assert(!s.running,'engine timeout');assert.equal(s.job.id,first.id);
 assert.equal(counts['worker:Original'],1);assert.equal(counts['worker:Independent'],1);
 assert.equal(fs.readFileSync(path.join(root,'partial.txt'),'utf8'),opt.modify?'owner update':'verified partial');
 assert.equal(fs.readFileSync(path.join(root,'Independent.txt'),'utf8'),'verified Independent');
 const disk=JSON.parse(fs.readFileSync(file,'utf8'));assert.equal(disk.id,first.id);
 return {s,root,disk,counts,events,reviews,originalTaskId,file};
}
(async()=>{
 assert.equal(F.role(original),'frontend');assert.equal(F.role(dependent),'backend');assert.equal(F.role(member('Mixed','Frontend and Backend','muse')),null);assert.equal(F.role(reviewer),null);
 assert.deepEqual(F.partitionDevelopment(all,{enabled:false}).standby,[]);
 const p=F.partitionDevelopment(all,{enabled:true});assert.deepEqual(p.active.map(m=>m.name),active.map(m=>m.name));assert.deepEqual(p.standby.map(m=>m.name),['Backup','Spare']);
 console.log('PASS opt-in roster partition, role aliases, reviewer/master preserved');
 const state={quotaLimited:true,composer:true,composerText:'',pageKey:'https://muse.ai/thread/new',userCount:0,count:0,providerActivity:{state:'idle'}};
 assert.equal(F.sourceQuotaSettled({service:'muse',state}),true);
 for(const patch of [{generating:true},{pendingAttachment:true},{composerText:'owner draft'},{providerActivity:{state:'unknown'}},{providerActivity:{state:'active'}},{quotaLimited:false}])assert.equal(F.sourceQuotaSettled({service:'muse',state:{...state,...patch}}),false);
 assert.equal(F.sourceQuotaSettled({service:'muse',state,foreign:true}),false);assert.equal(F.sourceQuotaSettled({service:'muse',state:{...state,pageKey:'https://example.com/'} }),false);console.log('PASS original provider state proof refuses unknown, active, draft, foreign and no-quota states');
 let f=await fixture('success');let j=f.s.job;
 assert.equal(j.status,'completed',JSON.stringify(j.log));assert.equal(f.reviews,1);assert.equal(j.failover.history.length,1);
 const rec=j.failover.history[0];assert.equal(rec.taskId,f.originalTaskId);assert.equal(rec.from.name,'Original');assert.equal(rec.to.name,'Backup');assert.equal(rec.known.length,1);assert.equal(rec.known[0].path,'partial.txt');
 assert.equal(j.workers.find(w=>w.name==='Backup').taskId,f.originalTaskId);assert.deepEqual(j.workers.find(w=>w.name==='Dependent').dependsOn,['Backup']);assert.equal(j.plan.assignments.find(a=>a.name==='Dependent').dependsOn[0],'Backup');
 assert.equal(f.counts['replacement:Backup'],3);assert.equal(f.counts['replacement:Spare'],undefined);assert.equal(f.counts['worker:Dependent'],1);assert(f.events.indexOf('worker:Dependent')>f.events.lastIndexOf('replacement:Backup'));assert.equal(fs.readFileSync(path.join(f.root,'remaining.txt'),'utf8'),'verified continuation');
 assert(j.evidence.some(e=>e.name==='Original'&&e.path==='partial.txt'&&e.hash));assert(j.evidence.some(e=>e.name==='Backup'&&e.path==='remaining.txt'&&e.hash));assert(j.checks.every(c=>c.ok));assert.equal(f.disk.failover.history[0].taskId,f.originalTaskId);
 console.log('PASS actual Rust partial write and typed quota -> cross-provider standby -> same task ID, old hash preserved, dependent waits, independent review PASS');
 for(const [label,opt] of [['off',{noStandby:true}],['permission',{denied:true}],['busy',{busy:true}],['active-provider',{providerActive:true}],['uncertain-source',{sourcePending:true}],['uncertain-target',{targetPending:true}],['wrong-room',{room:'dm:other'}],['membership',{roster:all.filter(x=>x!==backup&&x!==spare)}],['changed-design',{revision:8}],['owner-file-change',{modify:true}],['timeout',{failureCode:'REPLY_TIMEOUT'}]]){
  f=await fixture(label,opt);assert.equal(f.s.job.status,'blocked');assert.equal(f.s.job.failover.history.length,0);assert.equal(f.counts['replacement:Backup'],undefined);assert.equal(f.counts['worker:Dependent'],undefined);assert.equal(f.reviews,0);
  console.log('PASS '+label+' prevents failover and keeps independent result');
 }
 for(const [label,opt] of [['overwrite',{overwrite:true}],['external',{external:true}],['backup-quota',{backupQuota:true}]]){
  f=await fixture(label,opt);assert.equal(f.s.job.status,'blocked');assert.equal(f.s.job.failover.history.length,1);assert.equal(f.counts['replacement:Spare'],undefined);assert.equal(f.counts['worker:Dependent'],undefined);assert.equal(f.reviews,0);assert(!fs.existsSync(path.join(f.root,'remaining.txt')));
  const restored=new WorkSupervisor({file:f.file,authorizeFailover:()=>true});assert.equal(restored.liveFailoverJobId,null);assert.equal(restored.job.failover.history.length,1);
  console.log('PASS '+label+' blocks protected action, no replacement chain; history survives reload');
 }
 f=await fixture('review-reject',{reviewReject:true});assert.equal(f.s.job.status,'blocked');assert.equal(f.reviews,1);assert.equal(f.counts['replacement:Backup'],3);assert.equal(f.counts['worker:Independent'],1);console.log('PASS negative independent review cannot claim completion or silently redo successful workers');
 const root=path.join(temp,'exclusive');fs.mkdirSync(root);fs.writeFileSync(path.join(root,'existing.txt'),'owner');const tools=new WorkspaceTools(root);
 await assert.rejects(tools.execute({op:'write',path:'existing.txt',expectedHash:'NEW',content:'overwrite',newOnly:true}),/existing files/);
 assert.equal(fs.readFileSync(path.join(root,'existing.txt'),'utf8'),'owner');
 await tools.execute({op:'write',path:'new.txt',expectedHash:'NEW',content:'new',newOnly:true});assert.equal(fs.readFileSync(path.join(root,'new.txt'),'utf8'),'new');console.log('PASS exclusive new-file creation, existing owner file protected');
 console.log('ALL_FAILOVER_TESTS_PASSED');
})().catch(e=>{console.error(e.stack);process.exitCode=1}).finally(()=>fs.rmSync(temp,{recursive:true,force:true,maxRetries:5,retryDelay:100}));