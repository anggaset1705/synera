'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {NativeDmManager}=require('./native-dm'),{ConversationRegistry}=require('./conversations');
const until=async fn=>{for(let i=0;i<200;i++){if(fn())return;await new Promise(r=>setTimeout(r,5));}throw Error('timeout');};
(async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'synera-silent-'));
 try{
 for(const service of ['muse','gemini','chatgpt','claude']){
  const host={muse:'muse.ai/thread/',gemini:'gemini.google.com/app/',chatgpt:'chatgpt.com/c/',claude:'claude.ai/chat/'}[service];
  const page='https://'+host+'test',id='member-'+service,room='dm-'+service;
  let draft='[Grup SYNERA: kamu Aldo (DevOps). Anggota lain: SOUKLE.]',sends=0,clears=0;
  const state=()=>({composer:true,pageKey:page,composerText:draft,userText:'old',count:1,userCount:1});
  const a={nativeQueueScript:()=>'',pollNativeQueue:async()=>({installed:true,ready:true,pageKey:page,pending:null}),readReply:async()=>state(),
   clearAutomationDraft:async(_,saved)=>{assert.equal(saved.text,draft);assert.equal(saved.pageKey,page);clears++;draft='';return true;},
   sendMessage:async()=>{sends++;throw Error('No automatic send allowed');}};
  const ctx={info:{root:dir,jobId:'old-job',jobStatus:'blocked'},resultMarker:'SYNERA-HASIL-old',resultMessage:'old report',resultRevision:'revision'};
  const file=path.join(dir,service+'.dm');
  const m=new NativeDmManager({unified:true,file,registry:new ConversationRegistry(path.join(dir,service+'.registry')),adapter:()=>a,native:async op=>op==='dm-url'?page:true,contextFor:()=>ctx});
  const key=m.receiptKey(id,page);m.receipts[key]={pendingJobId:'old-job',resultState:'pending'};
  await m.setView({id,service,room,rect:{x:0,y:0,width:500,height:600}});await until(()=>!m.records.get(id).syncing);
  assert.equal(sends,0);assert.equal(clears,1);assert.equal(draft,'');assert.equal(m.receipts[key].resultState,'available');
  assert.equal(m.contextState.get(id).state,'result-ready');
  assert(fs.readdirSync(dir).some(f=>f.startsWith(service+'.dm.draft-recovery-')));
  draft='Pesan pribadi saya';await m.tick();await until(()=>!m.records.get(id).syncing);assert.equal(draft,'Pesan pribadi saya');assert.equal(clears,1);
  await m.setView(null);await m.setView({id,service,room,rect:{x:0,y:0,width:500,height:600}});await until(()=>!m.records.get(id).syncing);assert.equal(sends,0);assert.equal(draft,'Pesan pribadi saya');
 }
 console.log('PASS four providers: opening/reopening/ticking never sends old results, group draft archived and removed, manual draft preserved');
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
