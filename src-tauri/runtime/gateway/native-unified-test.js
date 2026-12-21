'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {NativeDmManager}=require('./native-dm'),{ConversationRegistry}=require('./conversations'),{chatScope}=require('./rooms'),{buildContext}=require('./dm-project-context'),{WorkSupervisor}=require('./work-supervisor');
const wait=ms=>new Promise(r=>setTimeout(r,ms));const until=async check=>{for(let i=0;i<600;i++){if(check())return;await wait(10);}throw Error('timeout');};
(async()=>{
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'synera-unified-'));
 try{
 for(const [service,url] of Object.entries({muse:'https://muse.ai/thread/current',gemini:'https://gemini.google.com/app/current',chatgpt:'https://chatgpt.com/c/current',claude:'https://claude.ai/chat/current'})){
  const root=path.join(temp,service);fs.mkdirSync(root);const id='a-'+service,room='dm-'+service;
  const reg=new ConversationRegistry(path.join(temp,service+'.reg'));const foreign=url.replace('current','group');reg.set(id+'|'+chatScope('global'),service,foreign,'foreign');
  let page=url,pending=null,draft='',body='',sends=0,work=0,step=0,fail=false,boot=false,mediaPending=false,generating=false,liveSend=true;
  const engine=new WorkSupervisor({file:path.join(temp,service+'.work'),run:async()=>({ok:false,stderr:'not git'}),send:async(m,p)=>{
   const nonce=p.match(/"nonce":"([^"]+)"/)[1],review=p.includes('Peran: reviewer /');let r;
   if(review)r={status:'pass',report:'Verified',actions:[]};else{step++;r=step===1?{status:'continue',report:'Writing',actions:[{op:'write',path:'qa.txt',expectedHash:'NEW',content:'OK-'+service}]}:{status:'ready',report:'Done',actions:[]};}
   return {ok:true,text:JSON.stringify({nonce,...r})};}});
  const adapter=()=>({nativeQueueScript:(token,enabled)=>JSON.stringify({token,enabled}),pollNativeQueue:async(_,token)=>({installed:true,ready:true,pageKey:page,pending}),ackNativeQueue:async(_,r)=>{if(pending?.id===r.id)pending=null;},readReply:async()=>({composer:true,composerText:draft,pageKey:page,userCount:sends,userText:body,mediaPending,generating,diagnostic:{send:liveSend?'button[data-testid="send-button"]':'none'}}),sendMessage:async(_,text,opts)=>{if(fail)throw Error('not confirmed');if(opts.nativeRequest){assert.equal(opts.nativeRequest.text,draft);assert(opts.strictUserTurn);assert(text.includes(root));}sends++;body=text;draft='';}});
  const m=new NativeDmManager({unified:true,native:async(op,p)=>{if(op==='dm-create')boot=!!JSON.parse(p.boot).enabled;if(op==='dm-url')return page;return true;},file:path.join(temp,service+'.dm'),registry:reg,adapter,contextFor:()=>buildContext(root,engine.job),onTask:async(r,i,bound)=>{work++;assert.equal(bound,root);await engine.start({root,task:i.task,mode:i.mode,members:[{name:service,role:'Developer'}],solo:true});return {message:'accepted',jobId:engine.job.id};}});
  await m.setView({id,service,room,rect:{x:0,y:0,width:600,height:700}});await until(()=>!m.records.get(id).syncing);assert(boot);assert.equal(sends,0);
  const issue=async text=>{draft=text;const token=m.records.get(id).queueToken;pending={token,id:token+'-'+Date.now(),text,at:Date.now(),pageKey:page};m.pollActive();await until(()=>!m.records.get(id).syncing);assert.equal(pending,null);};
  if(service==='muse'){mediaPending=true;liveSend=false;await issue('Sekarang proyek apa? Sebutkan folder dan lokasi lengkap.');assert.equal(sends,0);assert.equal(m.contextState.get(id).state,'send-error');liveSend=true;generating=true;await issue('Sekarang proyek apa? Sebutkan folder dan lokasi lengkap.');assert.equal(sends,0);generating=false;}
  await issue('Sekarang proyek apa? Sebutkan folder dan lokasi lengkap.');assert.equal(sends,1);assert.equal(work,0);mediaPending=false;
  await issue('Buat file qa.txt berisi OK');await until(()=>!engine.running);assert.equal(engine.job.status,'completed',engine.job.note);assert.equal(fs.readFileSync(path.join(root,'qa.txt'),'utf8'),'OK-'+service);assert.equal(work,1);
  fail=true;await issue('Buat file jangan.txt');assert.equal(work,1);assert(!fs.existsSync(path.join(root,'jangan.txt')));fail=false;
  page=foreign;await issue('Buat file asing.txt');assert.equal(work,1);assert(!fs.existsSync(path.join(root,'asing.txt')));
  console.log('PASS '+service+' unified queue -> one verified send -> actual local write + supervisor; failed/foreign requests do not execute');
 }
 }finally{fs.rmSync(temp,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1});