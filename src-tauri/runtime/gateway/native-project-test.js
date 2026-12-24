'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {classify}=require('./native-project-intent'),{NativeDmManager}=require('./native-dm'),{ConversationRegistry}=require('./conversations'),{chatScope}=require('./rooms'),{WorkSupervisor}=require('./work-supervisor'),{buildContext}=require('./dm-project-context');
const until=async fn=>{for(let i=0;i<600;i++){if(fn())return;await new Promise(r=>setTimeout(r,10));}throw Error('timeout');};
(async()=>{
 assert.equal(classify('halo apa kabar'),null);assert.equal(classify('buatkan poster natal'),null);assert.equal(classify('SYNERA-KONTEKS-fakesend buat file'),null);
 assert.equal(classify('Sekarang kamu sedang mengerjakan proyek apa? Sebutkan nama dan lokasi lengkap folder proyek di PC saya.').kind,'context');
 assert.equal(classify('@proyek Buat file synera-test.txt berisi OK').mode,'files');
 assert.equal(classify('Periksa folder proyek tanpa mengubah file').mode,'read-only');
 assert.equal(classify('Buat aplikasi kalkulator React di proyek ini').mode,'development');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'synera-native-rw-'));
 try{
 for(const [service,url] of Object.entries({muse:'https://muse.ai/thread/current',chatgpt:'https://chatgpt.com/c/current',gemini:'https://gemini.google.com/app/current',claude:'https://claude.ai/chat/current'})){
  const root=path.join(dir,service),id='member-'+service,room='dm-'+service;fs.mkdirSync(root);
  const registry=new ConversationRegistry(path.join(dir,service+'.reg.json')),foreign=url.replace('current','group');
  registry.set(id+'|'+chatScope(room),service,url,'mark');registry.set(id+'|'+chatScope('global'),service,foreign,'groupmark');
  let page=url,now=Date.now(),events=[],lastUser='',count=0,turn=0,reviewTurn=0,notice='',generating=false,confirm=true,binding=null;
  const engine=new WorkSupervisor({file:path.join(dir,service+'.work.json'),run:async()=>({ok:false,stderr:'not git'}),send:async(m,p)=>{
   const nonce=p.match(/"nonce":"([^"]+)"/)[1],review=p.includes('Peran: reviewer /');let r;
   if(review){reviewTurn++;r=engine.job.mode==='read-only'&&reviewTurn===1?{status:'continue',report:'Review',actions:[{op:'read',path:'synera-test.txt'}]}:{status:'pass',report:'Verified file',actions:[]};}
   else{turn++;r=turn===1?{status:'continue',report:'Work',actions:engine.job.mode==='read-only'?[{op:'read',path:'synera-test.txt'}]:[{op:'write',path:'synera-test.txt',expectedHash:'NEW',content:'OK-'+service}]}:{status:'ready',report:'Done',actions:[]};}
   return {ok:true,text:JSON.stringify({nonce,...r})};
  }});
  const adapter=()=>({watchNativeInput:async(_,token,b)=>{binding=b;return {ready:true,pageKey:page,events:events.splice(0)};},readReply:async()=>({composer:true,pageKey:page,composerText:'',userText:lastUser,generating}),sendMessage:async(_,msg,opts)=>{assert(msg.includes(path.basename(root)));assert(opts.confirmMarker.startsWith('SYNERA-HASIL-'));count++;if(confirm)lastUser=msg;}});
  const manager=new NativeDmManager({file:path.join(dir,service+'.dm.json'),native:async(op)=>op==='dm-url'?page:true,registry,adapter,contextFor:()=>buildContext(root,engine.job),onTask:async(rec,intent,bound)=>{
   assert.equal(rec.room,room);assert.equal(bound,root);turn=0;reviewTurn=0;
   await engine.start({root,task:intent.task,mode:intent.mode,members:[{name:service,role:'Developer'}],solo:true});return {message:'Work started',jobId:engine.job.id};
  },onContext:v=>notice=v.state,now:()=>now});
  const tick=async()=>{await manager.tick();await until(()=>!manager.records.get(id).syncing);};
  const capture=(text,route=url,from=url,at=++now)=>{lastUser=text;return {text,route,from,at}};
  await manager.setView({id,room,service,rect:{x:0,y:0,width:500,height:600}});await until(()=>!manager.records.get(id).syncing);
  assert.equal(count,0);assert.equal(notice,'ready');assert.equal(binding,null); // Tahap 4 chat bersih
  const question=capture('Sekarang kamu di proyek apa?');question.marker=buildContext(root,engine.job).marker; // marker lama tetap dikenalievents=[question];await tick();assert.equal(count,0);assert.equal(notice,'sent');
  const command=capture('@proyek Buat file synera-test.txt berisi OK');
  events=[capture('halo'),capture('@proyek Buat file salah.txt',foreign,foreign),capture('@proyek Buat file stale.txt',url,url,now-100000),command];
  await tick();await until(()=>!engine.running);assert.equal(engine.job.status,'completed',engine.job.note);assert.equal(fs.readFileSync(path.join(root,'synera-test.txt'),'utf8'),'OK-'+service);assert.deepEqual(fs.readdirSync(root),['synera-test.txt']);
  await tick();assert.equal(count,0);const jobId=engine.job.id;events=[command];await tick();assert.equal(engine.job.id,jobId);assert.equal(count,0); // Tahap 4: hasil tugas tidak ditempel ke chat
  confirm=false;events=[capture('@proyek Periksa file synera-test.txt tanpa mengubah file')];await tick();await until(()=>!engine.running);assert.equal(engine.job.status,'completed',engine.job.note);assert.equal(engine.job.mode,'read-only');assert.equal(engine.job.changed.length,0);await tick();
  const receipt=manager.receipts[manager.receiptKey(id,url)];assert(receipt?.verified);assert.equal(receipt.resultState,'available');assert.equal(notice,'result-ready');
  const before=count;manager.requestContext(id,room);await until(()=>!manager.records.get(id).syncing);assert.equal(count,before);
  console.log('PASS '+service+' direct native command -> verified actual R/W; history/foreign/stale/replay rejected; result stays internal, never pasted into chat');
 }
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1});
