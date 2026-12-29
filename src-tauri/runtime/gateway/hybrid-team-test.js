'use strict';
const assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),os=require('os');
const {WorkSupervisor}=require('./work-supervisor'),{runAgent}=require('./muse-agent-engine'),{localIntent}=require('./custom-chat-project'),{parsePlan}=require('./team-plan'),{ensureContext,ConversationRegistry,fingerprint}=require('./conversations');
const roster=[{name:'Soukle',role:'Frontend',service:'muse'},{name:'Roland',role:'Backend',service:'gemini'},{name:'Baskara',role:'APK Developer',service:'claude'},{name:'Aldo',role:'DevOps',service:'chatgpt'}].map(m=>({...m,id:'a-'+m.service,accountId:'a-'+m.service,dmRoom:'dm-'+m.service,connected:true}));
const files={Soukle:'frontend.txt',Roland:'backend.txt',Baskara:'apk.txt'};
const tool=(name,args)=>({ok:true,text:JSON.stringify({tool_calls:[{name,arguments:args}]})});
const done=s=>({ok:true,text:JSON.stringify({status:'done',summary:s,actions:[]})});
(async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'synera-hybrid-team-'));
 try{
  const root=path.join(dir,'project');fs.mkdirSync(root);
  const message='@semuanya buat tiga file frontend.txt, backend.txt dan apk.txt sesuai peran, lalu baca ulang dan review.';
  const choice=localIntent({text:message,root,roster,thread:'global',group:true});
  assert(choice?.kind==='work');assert.equal(choice.selected.length,4);
  let active=0,maxActive=0,commander=0,review=0;const order=[];const spans={};
  const engine=new WorkSupervisor({file:path.join(dir,'group.job'),planGroup:true,run:async()=>({ok:false,stderr:'not git'}),workerEngine:async p=>{
   active++;maxActive=Math.max(maxActive,active);order.push(p.member.name);spans[p.member.name]={start:Date.now()};
   assert(p.task.includes(files[p.member.name]));assert(p.task.includes(message));
   
   let n=0;
   try{return await runAgent({...p,send:async()=>{n++;if(n===1)return tool('list_files',{path:'.'});if(n===2)return tool('write_file',{path:files[p.member.name],content:'QA '+p.member.service});if(n===3)return tool('read_file',{path:files[p.member.name]});return done('DONE '+p.member.name);}});}
   finally{active--;spans[p.member.name].end=Date.now();}
  },send:async(m,prompt)=>{
   assert.equal(m.name,'Aldo');
   const nonce=prompt.match(/"nonce":"([^"]+)"/)[1];
   if(prompt.includes('TEAM COMMANDER')){commander++;return {ok:true,text:JSON.stringify({nonce,assignments:Object.entries(files).map(([member,file])=>({member,task:'Buat '+file,acceptance:'Baca ulang '+file,mode:'files'}))})};}
   review++;
   const r=review===1?{status:'continue',report:'Membaca semua hasil',actions:Object.values(files).map(file=>({op:'read',path:file}))}:{status:'pass',report:'Semua file telah diperiksa',actions:[]};
   return {ok:true,text:JSON.stringify({nonce,...r})};
  }});
  await engine.start({root,task:choice.intent.task,mode:'files',members:choice.selected,solo:false});
  for(let i=0;i<1200&&engine.running;i++)await new Promise(r=>setTimeout(r,25));
  assert.equal(engine.job.status,'completed',JSON.stringify(engine.job));
  assert.equal(commander,1);assert(review>=2);assert.deepEqual([...order].sort(),['Baskara','Roland','Soukle']);assert.equal(maxActive,1,'shared-root writes must be serialized until isolated worktrees');assert(engine.job.workers.every(w=>w.startedAt&&w.finishedAt));
  for(const m of roster.slice(0,3))assert.equal(fs.readFileSync(path.join(root,files[m.name]),'utf8'),'QA '+m.service);
  assert.equal(engine.job.plan.source,'commander');assert.equal(engine.job.checks.length,3);assert(engine.job.checks.every(x=>x.ok));
  assert.equal(engine.job.evidence.filter(x=>x.reviewer&&x.op==='read'&&x.ok).length,3);
  assert.throws(()=>parsePlan(JSON.stringify({nonce:'x',assignments:[{member:'Foreign'}]}),engine.job,'x'));
  console.log('PASS actual Rust four-member group: commander, three separate role assignments, serialized writes/readback, review read proof, hashes verified (simulated provider replies)');
  const reg=new ConversationRegistry(path.join(dir,'reg.json')),key='a-muse|task-test',url='https://muse.ai/thread/owned',foreign='https://muse.ai/thread/foreign',known={pageKey:url,userText:'verified',composer:true};reg.set(key,'muse',url,fingerprint(known));reg.set('a-muse|chat-other','muse',foreign,'foreign-mark');
  let navigated=0;
  const session={roomContext:{registry:reg,key,service:'muse',restored:true},transportState:{},page:{navigate:async u=>{assert.equal(u,url);navigated++;}}};
  const adapter={waitForReady:async()=>known};const opts={recoverMapped:true,wait:async()=>{}};
  assert.equal((await ensureContext(session,adapter,{composer:true,pageKey:foreign},opts)).pageKey,url);assert.equal(navigated,1);
  await assert.rejects(()=>ensureContext(session,adapter,{composer:true,pageKey:foreign,composerText:'keep draft'},opts));assert.equal(navigated,1);
  await assert.rejects(()=>ensureContext(session,adapter,{composer:true,pageKey:foreign,generating:true},opts));assert.equal(navigated,1);
  console.log('PASS exact conversation recovery; foreign, draft, active-generation safeguards');
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1});
