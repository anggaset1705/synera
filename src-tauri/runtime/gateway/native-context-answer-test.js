'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {NativeDmManager}=require('./native-dm'),{ConversationRegistry}=require('./conversations'),{buildContext}=require('./dm-project-context'),{classify}=require('./native-project-intent');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const until=async check=>{for(let i=0;i<600;i++){if(check())return;await wait(10);}throw Error('timeout');};
(async()=>{
 assert.equal(classify('Folder proyek saya ada di mana?').kind,'context');
 assert.equal(classify('Status proyek sekarang apa?').kind,'context');
 assert.equal(classify('Proyek apa yang aktif?').kind,'context');
 assert.equal(classify('Halo, balas singkat saja: OK'),null);
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'synera-dm-context-'));
 try{
  const root=path.join(dir,'ProyekUji');fs.mkdirSync(root);
  let ctx=null,pending=null,draft='',sends=0,answers=[],bootMode=null;
  const page='https://muse.ai/thread/current',id='a-muse',room='dm-muse';
  const reg=new ConversationRegistry(path.join(dir,'reg.json'));
  const adapter=()=>({
   nativeQueueScript:(token,enabled)=>JSON.stringify({token,enabled}),
   pollNativeQueue:async()=>({installed:true,ready:true,pageKey:page,pending}),
   ackNativeQueue:async(_,r)=>{if(pending?.id===r.id)pending=null;},
   readReply:async()=>({composer:true,composerText:draft,pageKey:page,userCount:sends,diagnostic:{send:'button'}}),
   clearContextDraft:async(_,saved)=>{if(draft.trim()===saved.text.trim()){draft='';return true;}return false;},
   clearGroupDraft:async()=>false,
   sendMessage:async()=>{sends++;draft='';}
  });
  const m=new NativeDmManager({unified:true,native:async(op,p)=>{if(op==='dm-create')bootMode=JSON.parse(p.boot).enabled;if(op==='dm-url')return page;return true;},
   file:path.join(dir,'dm.json'),registry:reg,adapter,contextFor:()=>ctx,
   onAnswer:(rec,text)=>answers.push(text),onTask:async()=>{throw Error('tidak boleh tugas');}});
  await m.setView({id,service:'muse',room,rect:{x:0,y:0,width:600,height:700}});
  await until(()=>!m.records.get(id).syncing);
  assert.equal(bootMode,'context'); // tanpa folder: hanya pertanyaan konteks dicegat
  const issue=async text=>{draft=text;const token=m.records.get(id).queueToken;pending={token,id:token+'-'+Date.now()+Math.random(),text,at:Date.now(),pageKey:page};m.pollActive();await until(()=>!m.records.get(id).syncing);assert.equal(pending,null);};
  await issue('Folder proyek saya ada di mana?');
  assert.equal(sends,0);assert.equal(draft,'');
  assert.match(answers.at(-1),/Belum ada folder proyek/);
  assert.equal(m.contextState.get(id).state,'context-answer');
  ctx=buildContext(root,null);m.pollActive();await until(()=>!m.records.get(id).syncing);
  await issue('Folder proyek saya ada di mana?');
  assert.equal(sends,0);assert.match(answers.at(-1),/Proyek terpilih: ProyekUji/);assert(answers.at(-1).includes(root));
  await issue('Halo, balas singkat saja: OK');
  assert.equal(sends,1); // DM biasa tetap terkirim ke anggota
  console.log('PASS DM context answered by SYNERA without forwarding (no project + with project), ordinary DM still sent');
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
