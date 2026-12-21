'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {ConversationRegistry,fingerprint}=require('./conversations');
const {prepareGroupContext,assertGroupBaseline}=require('./group-context');
const {explicitUserTargets,planRelayWave}=require('./routing');
const start={muse:'https://muse.ai/thread/new',gemini:'https://gemini.google.com/app',chatgpt:'https://chatgpt.com/',claude:'https://claude.ai/new'};
const routes={muse:'https://muse.ai/thread/',gemini:'https://gemini.google.com/app/',chatgpt:'https://chatgpt.com/c/',claude:'https://claude.ai/chat/'};
const clean=pageKey=>({pageKey,composer:true,userCount:0,count:0,text:'',userText:'',composerText:''});
const history=(pageKey,userText='previous')=>({...clean(pageKey),userCount:1,count:1,userText,text:'reply'});
(async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'synera-group-'));
 try{
 const roster=Object.keys(start).map(service=>({id:service,name:service,service}));
 const targets=explicitUserTargets('@semuanya halo',roster);assert.equal(targets.length,4);
 const got=await Promise.all(targets.map(async ({id,service})=>{
  const registry=new ConversationRegistry(path.join(dir,id+'.json')),key=id+'|chat-global',dmkey=id+'|chat-dm-123',old=routes[service]+'old',dm=routes[service]+'dm';
  registry.set(key,service,old,fingerprint(history(old)));registry.set(dmkey,service,dm,'dm');
  // Simulate wrong route, including an old unsent ChatGPT draft, and a provider which fails to restore stale mappings.
  let s=service==='claude'?history(old):{...history(dm),composerText:service==='chatgpt'?'unsent draft':''},navs=0,sends=0;
  const session={roomContext:{key,service,registry,restored:true,lastMark:fingerprint(history(old))},transportState:{},page:{navigate:async url=>{navs++;s=url===start[service]?{...clean(url),composerText:service==='chatgpt'?'unsent draft':''}:history(dm);}}};
  const adapter={readReply:async()=>s,openNewChat:async()=>{s=clean(start[service]);},clearArchivedGroupDraft:async(_,saved)=>{assert.equal(saved.text,s.composerText);s=clean(s.pageKey);return true;}};
  const opts={wait:async()=>{},polls:4,dm:()=>dm};
  const ready=await prepareGroupContext(session,adapter,s,opts);
  assertGroupBaseline(session,ready,opts.dm);sends++;
  assert.equal(sends,1);assert.equal(registry.get(dmkey,service).url,dm);
  if(service==='claude'){assert.equal(navs,0);assert.equal(registry.get(key,service).url,old);}
  else{assert.equal(registry.get(key,service),null);assert.equal(ready.pageKey,start[service]);assert(fs.readdirSync(dir).some(x=>x.startsWith(id+'.json.group-recovery-')));}
  if(service==='chatgpt'){const archives=fs.readdirSync(dir).filter(x=>x.startsWith(id+'.json.group-recovery-'));assert(archives.some(x=>JSON.parse(fs.readFileSync(path.join(dir,x))).draft==='unsent draft'));}
  assert.throws(()=>assertGroupBaseline(session,history(dm),opts.dm),e=>e.code==='CONTEXT_MISMATCH');
  session.transportState.uncertain={};const prior=navs;await assert.rejects(prepareGroupContext(session,adapter,s,opts),e=>e.code==='SEND_UNCONFIRMED');assert.equal(navs,prior);
  session.transportState.uncertain=null;s={...history(dm),pendingAttachment:true};await assert.rejects(prepareGroupContext(session,adapter,s,opts));assert.equal(navs,prior);
  return {ok:true,name:id,text:'@'+(id==='muse'?'gemini':'muse')+' cek hasil'};
 }));
 assert.equal(got.length,4);const wave=planRelayWave(got,roster,new Set());assert(wave.length>0);
 // Delayed SPA transition: exact mapped route eventually loads; keep binding.
 const registry=new ConversationRegistry(path.join(dir,'delayed.json')),key='m|chat-global',url=routes.gemini+'valid',other=routes.gemini+'wrong';registry.set(key,'gemini',url,fingerprint(history(url)));
 let n=0;const session={roomContext:{key,service:'gemini',registry,restored:true},transportState:{},page:{navigate:async()=>{n=1;}}};
 const a={readReply:async()=>n++>=4?history(url):history(other)};
 await prepareGroupContext(session,a,history(other),{wait:async()=>{},polls:12});assert.equal(registry.get(key,'gemini').url,url);
 console.log('PASS: four-provider broadcast, stale pointer and draft recovery, intact DM bindings, delayed route, no duplicate send, attachment and uncertain protection, relay wave');
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1});
