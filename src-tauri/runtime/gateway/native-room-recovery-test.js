'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {ConversationRegistry,fingerprint,ensureContext}=require('./conversations'),{NativeDmManager}=require('./native-dm'),{chatScope,taskScope}=require('./rooms'),{buildContext}=require('./dm-project-context');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const until=async fn=>{for(let i=0;i<300;i++){if(fn())return;await sleep(10);}throw Error('timeout');};
(async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'synera-claim-'));
 try{
  const id='a-muse',room='dm-muse',dest=id+'|'+chatScope(room),oldOwner=id+'|'+chatScope('global'),taskOwner=id+'|'+taskScope(room,'old'),other='other|'+chatScope('global');
  const original='https://muse.ai/thread/old-group',task='https://muse.ai/thread/old-task',oldDm='https://muse.ai/thread/old-dm';
  const reg=new ConversationRegistry(path.join(dir,'registry.json'));
  reg.set(oldOwner,'muse',original,'old');reg.set(taskOwner,'muse',task,'task');reg.set(dest,'muse',oldDm,'dm');reg.set(other,'muse',original,'other');
  let page=original,draft='',body='Prior chat',pending=null,sends=0,work=0,allowAuto=false,claims=0;const root=path.join(dir,'project');fs.mkdirSync(root);
  const adapter=()=>({nativeQueueScript:(t,en)=>JSON.stringify({t,en}),pollNativeQueue:async()=>({installed:true,ready:true,pageKey:page,pending}),ackNativeQueue:async()=>{pending=null;},readReply:async()=>({composer:true,composerText:draft,pageKey:page,userText:body,userCount:sends+1,diagnostic:{send:'send'}}),sendMessage:async(_,p)=>{sends++;body=p;draft='';}});
  const manager=new NativeDmManager({unified:true,native:async(op)=>op==='dm-url'?page:true,file:path.join(dir,'dm.json'),registry:reg,adapter,contextFor:()=>buildContext(root,null),onClaim:(r,b,permission)=>{if(permission.automatic&&!allowAuto)return false;claims++;if(permission.automatic)allowAuto=false;return reg.reassignNative(dest,'muse',b.pageKey,fingerprint(b));},onTask:async()=>{work++;return {message:'accepted'};}});
  await manager.setView({id,room,service:'muse',rect:{x:0,y:0,width:600,height:600}});await until(()=>!manager.records.get(id).syncing);
  assert.equal(manager.contextState.get(id).state,'foreign');const token=manager.contextState.get(id).claimToken;
  const submit=async text=>{draft=text;const t=manager.records.get(id).queueToken;pending={id:t+'-'+Date.now(),token:t,text,pageKey:page,at:Date.now()};manager.pollActive();await until(()=>!manager.records.get(id).syncing);assert.equal(pending,null);};
  await submit('Halo, balas singkat saja: OK');assert.equal(sends,0);assert.equal(claims,0);assert.equal(draft,'Halo, balas singkat saja: OK');assert.equal(manager.contextState.get(id).state,'foreign');
  await assert.rejects(manager.claimCurrent(id,room,'wrong'));
  await manager.claimCurrent(id,room,token);
  assert.equal(sends,0);assert.equal(claims,1);assert.equal(draft,'Halo, balas singkat saja: OK');assert.equal(reg.get(oldOwner,'muse'),null);assert.equal(reg.get(dest,'muse').url,original);assert.equal(reg.get(other,'muse').url,original);assert(reg.foreign('muse',original,oldOwner));assert.equal(reg.get(taskOwner,'muse').url,task);
  const archive=fs.readdirSync(dir).find(x=>x.startsWith('registry.json.native-reassigned-'));assert(archive);const audit=JSON.parse(fs.readFileSync(path.join(dir,archive),'utf8'));assert.equal(audit.displaced[oldOwner].url,original);assert.equal(audit.displaced[dest].url,oldDm);
  // Context questions are answered locally; use an ordinary DM for route-claim coverage.
  await submit('Sekarang proyek apa?');assert.equal(sends,0);assert.equal(work,0);assert.equal(manager.contextState.get(id).state,'context-answer');
  await submit('Halo, balas singkat saja: OK');assert.equal(sends,1);assert.equal(body,'Halo, balas singkat saja: OK');assert.equal(work,0);
  page=task;allowAuto=true;await submit('Halo, balas singkat saja: SIAP');assert.equal(sends,2);assert.equal(body,'Halo, balas singkat saja: SIAP');assert.equal(work,0);assert.equal(claims,2);assert(!allowAuto);assert.equal(reg.get(taskOwner,'muse'),null);assert(reg.foreign('muse',task,taskOwner));
  const restored=new ConversationRegistry(reg.file);assert.equal(restored.get(dest,'muse').url,task);assert.equal(restored.get(other,'muse').url,original);
  // A subsequent automated room is forced to use a clean new route instead of the reassigned one.
  let ready={composer:true,userCount:1,count:1,userText:'prior',pageKey:task},newChats=0;
  const fresh={composer:true,userCount:0,count:0,pageKey:'https://muse.ai/thread/new',userText:'',text:''};
  await ensureContext({roomContext:{key:taskOwner,service:'muse',registry:restored},transportState:{}},{openNewChat:async()=>{newChats++;ready=fresh;},waitForReady:async()=>ready},ready,{wait:async()=>{}});
  assert.equal(newChats,1);
  console.log('PASS Muse: foreign route never sends without consent; explicit claim preserves draft/history, archive old pointers, other account unaffected, one-shot grant sends once, next automated room starts fresh');
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1});