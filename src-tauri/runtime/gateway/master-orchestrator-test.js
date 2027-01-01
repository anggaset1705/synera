'use strict';
const fs=require('fs'),os=require('os'),path=require('path'),assert=require('node:assert/strict');
const {WorkSupervisor}=require('./work-supervisor'),{WorkspaceTools}=require('./workspace'),{runAgent}=require('./muse-agent-engine'),M=require('./master-orchestrator');
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'synera-master-'));
const m=(name,role,service)=>({name,role,service,accountId:name.toLowerCase(),connected:true});
const master=m('Master','Master Orchestrator','muse'),first=m('Front','Frontend Developer','muse'),second=m('Back','Backend Developer','gemini'),qa=m('QA','QA','claude'),members=[master,first,second,qa];
const sleep=ms=>new Promise(r=>setTimeout(r,ms)),answer=o=>({ok:true,text:JSON.stringify(o)}),tool=(name,args)=>answer({tool_calls:[{name,arguments:args}]});
async function run(label,opt={}){
 const dir=path.join(temp,label),root=path.join(dir,'project'),file=path.join(dir,'code.json');fs.mkdirSync(root,{recursive:true});
 let s,masterCalls=0,qaCalls=0,plans=0,allowed=true,brief,states=[],counts={},events=[],validFiles=[];
 const inc=n=>{counts[n]=(counts[n]||0)+1};
 s=new WorkSupervisor({file,planGroup:true,run:async()=>({ok:false,stderr:'not git'}),toolsFactory:r=>new WorkspaceTools(r),authorizeMaster:({stage})=>allowed&&!opt.denied&&!(opt.finishDenied&&stage==='finish'),update:j=>{if(j.masterProjection)states.push(j.masterProjection)},publish:(name,text)=>events.push({name,text}),
 workerEngine:async p=>{
  inc(p.member.name);let i=0;
  return runAgent({...p,timeoutMs:15000,send:async()=>{
   ++i;
   if(i===1)return tool('list_files',{path:'.'});
   if(i===2)return tool('write_file',{path:p.member.name+'.txt',content:'Verified '+p.member.name});
   if(opt.workerBlocked&&p.member.name==='Front')return {ok:false,code:'REPLY_TIMEOUT',error:'fixture timeout'};
   return answer({status:'done',summary:'Verified '+p.member.name,actions:[]});
  }});
 },
 send:async(member,prompt,ids,meta)=>{
  if(prompt.includes('TEAM COMMANDER')){
   plans++;assert.equal(member.name,'Master');const nonce=prompt.match(/"nonce":"([^"]+)"/)[1];
   return answer({nonce,assignments:[{member:'Front',task:'Create Front.txt',acceptance:'Verified file',mode:'files',dependsOn:[]},{member:'Back',task:'Create Back.txt',acceptance:'Verified file',mode:'files',dependsOn:['Front']}]});
  }
  if(meta?.masterDecision){
   masterCalls++;assert.equal(member.name,'Master');assert.equal(ids.length,0);
   assert(prompt.startsWith('SYNERA MASTER DECISION.'));
   const lines=prompt.split('\n'),schema=JSON.parse(lines.at(-1));brief=JSON.parse(lines.at(-2));
   assert.equal(schema.digest,brief.digest);assert.equal(schema.jobId,s.job.id);assert.equal(brief.workers.length,2);assert.equal(brief.files.length,2);assert(brief.files.every(f=>f.sha256.length===64));assert.equal(brief.qa.status,opt.qaReject?'revise':'pass');
   assert.equal(JSON.parse(fs.readFileSync(file,'utf8')).masterState.gate,'awaiting');
   assert(!prompt.includes(root));assert(!prompt.includes('SYNERA LOCAL AGENT'));
   if(opt.transport)return {ok:false,code:'SEND_UNCONFIRMED',error:'unconfirmed'};
    if(opt.notSentOnce&&masterCalls===1)return {ok:false,code:'STOPPED',notSent:true,reason:'MASTER_MEMBER_BUSY',error:'authorization refused before click'};
   if(opt.drift)fs.writeFileSync(path.join(root,'Front.txt'),'owner changed');
   if(opt.revoked)allowed=false;
   if(opt.pause)s.pause();
   const v={nonce:schema.nonce,jobId:schema.jobId,digest:schema.digest,decision:opt.decision||'accept',reason:'Reviewed saved evidence',tasks:opt.decision==='revise'?[s.job.workers[0].taskId]:[]};
   if(opt.badNonce)v.nonce='stale';
   if(opt.badDigest)v.digest='wrong';
   if(opt.badTask)v.tasks=['not-a-task'];
   if(opt.actions)v.actions=[{op:'write',path:'bad.txt',content:'bad'}];
   return answer(v);
  }
  assert.equal(member.name,'QA');qaCalls++;
  if(opt.qaTransport)return {ok:false,code:'REPLY_TIMEOUT',error:'QA timeout'};
  const nonce=prompt.match(/"nonce":"([^"]+)"/)[1];
  return answer({nonce,status:opt.qaReject?'revise':'pass',report:opt.qaReject?'Front.txt requires a concrete fix':'Independent local evidence checked',actions:[]});
 }});
 const initial=await s.start({root,task:'Make two assigned fixture files',members,mode:'files',failoverCanvas:opt.requireCanvas===true,masterIntelligence:opt.enabled!==false});
 for(let i=0;i<1000&&s.running;i++)await sleep(10);assert(!s.running);assert.equal(s.job.id,initial.id);assert.equal(plans,1);assert.equal(counts.Front,1);
 const disk=JSON.parse(fs.readFileSync(file,'utf8'));assert.equal(disk.id,initial.id);
 assert(!fs.existsSync(path.join(root,'bad.txt')));
 assert.equal(fs.readFileSync(path.join(root,'Front.txt'),'utf8'),opt.drift?'owner changed':'Verified Front');
 if(!opt.workerBlocked){assert.equal(counts.Back,1);assert.equal(fs.readFileSync(path.join(root,'Back.txt'),'utf8'),'Verified Back');}
 return {s,counts,masterCalls,qaCalls,brief,states,events,disk,file,live:()=>({masterCalls,qaCalls,plans})};
}
(async()=>{
 let f=await run('success');
 assert.equal(f.s.job.status,'completed',JSON.stringify(f.s.job.log));assert.equal(f.masterCalls,1);assert.equal(f.qaCalls,1);assert.equal(f.disk.masterState.gate,'accepted');assert.equal(f.disk.masterState.decision.digest,f.brief.digest);assert(f.states.some(p=>p.workers.some(w=>w.state==='active')));assert(f.states.some(p=>p.workers.some(w=>w.state==='waiting')));assert(f.states.some(p=>p.counts.ready===2));assert(f.events.some(e=>e.name==='SYNERA Sistem'&&e.text.includes('Keputusan Master Master: ACCEPT')));assert.equal(new WorkSupervisor({file:f.file}).status().masterProjection.gate,'accepted');
 console.log('PASS actual Rust two dependent workers -> independent QA -> separate Master evidence decision -> verified completion, durable verdict and live status');
 f=await run('worker-blocked',{workerBlocked:true});assert.equal(f.s.job.status,'blocked');assert.equal(f.masterCalls,0);assert.equal(f.qaCalls,0);assert(!f.counts.Back);assert(f.states.some(p=>p.workers.some(w=>w.reason==='timeout'&&w.next==='inspect_original_session')));console.log('PASS blocked worker prevents QA/Master acceptance and dependent replay; original session inspection recommended');
 for(const [label,opt,expectedCalls] of [['hold',{decision:'hold'},1],['revision',{qaReject:true,decision:'revise'},1],['override-qa',{qaReject:true},1],['missing-canvas-evidence',{requireCanvas:true},1],['qa-transport',{qaTransport:true},0],['master-transport',{transport:true},1],['stale-nonce',{badNonce:true},1],['stale-digest',{badDigest:true},1],['foreign-task',{decision:'revise',badTask:true},1],['unexpected-actions',{actions:true},1],['owner-file-change',{drift:true},1],['revoked',{revoked:true},1],['final-permission',{finishDenied:true},1],['pause',{pause:true},1]]){
  f=await run(label,opt);assert.equal(f.s.job.status,'blocked',label+': '+f.s.job.status);assert.equal(f.masterCalls,expectedCalls,label);assert.equal(f.qaCalls,1);assert.equal(f.disk.masterState.gate,'blocked');assert.throws(()=>f.s.resume(f.s.job.root),/Master verdict already attempted/);const re=new WorkSupervisor({file:f.file});assert.equal(re.status().masterProjection.gate,'blocked');console.log('PASS '+label+' prevents completion, no worker or Master replay');
 }
 const saved=await run('restart-verdict');const snapshot=saved.disk;snapshot.status='running';snapshot.phase='verify';snapshot.masterState.gate='awaiting';snapshot.masterState.decision=null;
 require('./persistent-task').atomicSave(saved.file,snapshot);let reloaded=new WorkSupervisor({file:saved.file,send:()=>{throw Error('Unexpected replay')}});
 assert.equal(reloaded.job.status,'paused');assert.equal(reloaded.job.masterState.gate,'blocked');assert.throws(()=>reloaded.resume(reloaded.job.root),/Master verdict already attempted/);assert.equal(JSON.parse(fs.readFileSync(saved.file,'utf8')).masterState.gate,'blocked');console.log('PASS restart during pending Master verdict retains checkpoint, requires inspection, no replay');
 // Provably not sent: gate is recoverable, owner Resume retries the Master
 // decision exactly once more, workers are not replayed, job completes.
 f=await run('not-sent-recover',{notSentOnce:true});
 assert.equal(f.s.job.status,'blocked');assert.equal(f.disk.masterState.gate,'blocked');assert.equal(f.disk.masterState.recoverable,true);assert.equal(f.disk.masterState.attempted,false);assert.equal(f.disk.masterState.decision,null);assert.match(f.disk.masterState.reason,/not sent.*MASTER_MEMBER_BUSY.*Resume/);assert.equal(f.s.status().masterProjection.gateRecoverable,true);
 f.s.resume(f.s.job.root);for(let i=0;i<1000&&f.s.running;i++)await sleep(10);
 assert.equal(f.s.job.status,'completed',JSON.stringify(f.s.job.log));assert.equal(f.live().masterCalls,2);assert.equal(f.counts.Front,1);assert.equal(f.counts.Back,1);assert.equal(f.s.job.masterState.gate,'accepted');assert.equal(f.s.job.masterState.recoverable,false);
 console.log('PASS not-sent Master decision recovers via Resume to completed without worker replay or duplicate verdict');
 // Authorization refused before anything was sent is recoverable too, but
 // Resume re-checks every guard: still denied means still blocked, no bypass.
 f=await run('permission-denied',{denied:true});
 assert.equal(f.s.job.status,'blocked');assert.equal(f.masterCalls,0);assert.equal(f.disk.masterState.recoverable,true);
 f.s.resume(f.s.job.root);for(let i=0;i<1000&&f.s.running;i++)await sleep(10);
 assert.equal(f.s.job.status,'blocked');assert.equal(f.live().masterCalls,0);assert.equal(f.s.job.masterState.gate,'blocked');
 console.log('PASS pre-send authorization refusal is recoverable but Resume never bypasses the guard');
 f=await run('off',{enabled:false});assert.equal(f.s.job.status,'completed');assert.equal(f.masterCalls,0);assert(!f.s.status().masterProjection);console.log('PASS opt-out preserves original workflow');
 console.log('ALL_MASTER_ORCHESTRATOR_TESTS_PASSED');
})().catch(e=>{console.error(e.stack);process.exitCode=1}).finally(()=>fs.rmSync(temp,{recursive:true,force:true,maxRetries:5,retryDelay:100}));