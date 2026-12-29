'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {NativeDmManager}=require('./native-dm'),{ConversationRegistry}=require('./conversations'),{chatScope}=require('./rooms'),{buildContext}=require('./dm-project-context');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'synera-project-input-'));
 try{
 for(const [service,url] of Object.entries({muse:'https://muse.ai/thread/current',gemini:'https://gemini.google.com/app/current',chatgpt:'https://chatgpt.com/c/current',claude:'https://claude.ai/chat/current'})){
  const id='member-'+service,room='dm-'+service,root=path.join(dir,service);fs.mkdirSync(root);
  const registry=new ConversationRegistry(path.join(dir,service+'.reg'));registry.set(id+'|'+chatScope(room),service,url,'mark');
  const foreign=url.replace('current','foreign');registry.set(id+'|'+chatScope('global'),service,foreign,'group');
  let sends=0,work=0,page=url,body='',draft='',fail=false,mode=false,ctxRoot=root;
  const adapter=()=>({setProjectInputMode:async(_,active)=>{mode=active;return {ready:true,pageKey:page};},readReply:async()=>({composer:true,pageKey:page,composerText:draft,userText:body,userCount:sends}),sendMessage:async(_,p,opts)=>{assert(opts.strictUserTurn);assert.match(p,/^Buat file /);if(fail)throw Error('not confirmed');body=p;sends++;}});
  const m=new NativeDmManager({controlled:true,registry,file:path.join(dir,service+'.dm'),native:async(op)=>op==='dm-url'?page:true,adapter,contextFor:()=>buildContext(ctxRoot,null),onTask:async(r,intent,bound)=>{assert.equal(bound,root);assert.equal(intent.mode,'files');work++;fs.writeFileSync(path.join(bound,'qa.txt'),'OK');return {message:'accepted',jobId:'test'};}});
  const view=projectMode=>m.setView({id,service,room,projectMode,rect:{x:0,y:0,width:500,height:600}});
  const settle=async()=>{while(m.records.get(id).syncing)await sleep(10);};
  await view(true);await settle();assert(mode);assert.equal(sends,0);
  const context=await m.sendProjectInput(id,room,'Sekarang berada di proyek apa? Sebutkan lokasi lengkap.');assert.equal(context.sent,false);assert.equal(context.context,true);assert.equal(sends,0);assert.equal(work,0);assert(context.state.message.includes(root));
  await m.sendProjectInput(id,room,'Buat file qa.txt berisi OK');assert.equal(sends,1);assert.equal(work,1);assert.equal(fs.readFileSync(path.join(root,'qa.txt'),'utf8'),'OK');
  draft='existing';await assert.rejects(()=>m.sendProjectInput(id,room,'Buat file lain.txt'));draft='';assert.equal(sends,1);
  fail=true;await assert.rejects(()=>m.sendProjectInput(id,room,'Buat file gagal.txt'));fail=false;assert.equal(work,1);
  page=foreign;await assert.rejects(()=>m.sendProjectInput(id,room,'Buat file asing.txt'));page=url;
  await view(false);await settle();assert(!mode);await assert.rejects(()=>m.sendProjectInput(id,room,'Buat file lain.txt'));assert.equal(sends,1);
  console.log('PASS '+service+': no auto send, context on explicit message, verified local routing, draft/foreign/failed send rejected');
 }
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1});