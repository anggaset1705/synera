'use strict';
const fs=require('fs'),os=require('os'),path=require('path'),assert=require('node:assert/strict');
const {observeConfirmedReply}=require('./confirmed-recovery'),{SendJournal}=require('./send-journal'),{ConversationRegistry}=require('./conversations'),{ProviderTurn}=require('./provider-turn'),{createAdapter}=require('./adapters');
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'synera-observe-'));
const routes={muse:['https://muse.ai/thread/new','https://muse.ai/thread/abc','https://muse.ai/thread/other'],gemini:['https://gemini.google.com/app','https://gemini.google.com/app/abc','https://gemini.google.com/app/other'],chatgpt:['https://chatgpt.com/','https://chatgpt.com/c/abc','https://chatgpt.com/c/other'],claude:['https://claude.ai/new','https://claude.ai/chat/abc','https://claude.ai/chat/other']};
function setup(label,service='muse'){
 const dir=path.join(temp,label);fs.mkdirSync(dir);
 const registry=new ConversationRegistry(path.join(dir,'registry.json')),journal=new SendJournal(path.join(dir,'receipts')),key='agent|task-fixture',jobId='fixture-turn',prompt='Read verified source',c={key,registry,service};
 const [fresh,url,foreign]=routes[service];
 const base={pageKey:fresh,userCount:0,count:0,text:'',userText:'',userTextFull:'',composer:true,composerText:'',generating:false,mediaPending:false,pendingAttachment:false,images:[],media:[],providerActivity:service==='muse'?{state:'idle'}:null};
 const active={...base,pageKey:url,userCount:1,userText:prompt,userTextFull:prompt,generating:true,providerActivity:service==='muse'?{state:'active'}:null};
 const final={...active,generating:false,providerActivity:service==='muse'?{state:'idle'}:null,count:1,messageId:'reply-1',text:'Verified reply'};
 const turn=new ProviderTurn(c,base,prompt);assert(turn.accept(active));journal.begin(key,jobId);turn.bind(jobId);
 let reads=0,waits=0,sends=0,seq=[active,final,final,final,final,final],i=0;
 const session={roomContext:c,transportState:{uncertain:{acceptedRoute:url}},evaluate:async expr=>{
  // No provider click or navigation during observation.
  if(expr.includes(',"send",')||expr.includes(',"fill",')){sends++;throw Error('Unexpected mutation');}
  reads++;const item=seq[Math.min(i++,seq.length-1)];if(item instanceof Error)throw item;return {...item};
 },page:{navigate:()=>{throw Error('Unexpected navigation')}},wake:()=>{throw Error('Unexpected wake')}};
 const actual=createAdapter(service);
 const adapter={readReply:s=>actual.readReply(s),waitForReply:(s,o)=>{waits++;assert.equal(o.timeoutMs,60000);assert.equal(o.prompt,prompt);assert.equal(o.baseline,base);let tick=0;return actual.waitForReply(s,{...o,now:()=>tick,delay:async ms=>{tick+=ms},timeoutMs:120,pollMs:10,stableNeeded:2})},sendMessage:()=>{sends++;throw Error('Unexpected resend')}};
 const args={session,adapter,journal,key,jobId,turn,sent:{before:base,prompt},enabled:()=>true};
 return {args,dir,registry,journal,key,jobId,turn,active,final,foreign,set:states=>{seq=states;i=0},stats:()=>({reads,waits,sends})};
}
(async()=>{
 for(const service of Object.keys(routes)){
  const f=setup(service,service),result=await observeConfirmedReply(f.args);assert(result?.ok,service);assert.equal(result.text,'Verified reply');assert.equal(f.stats().sends,0);assert.equal(f.stats().waits,1);
  assert.equal(new SendJournal(path.join(f.dir,'receipts')).get(f.key).observationAttempts,1);assert(f.registry.get(f.key,service).pending);assert.equal(await observeConfirmedReply(f.args),null);assert.equal(f.stats().waits,1);f.journal.complete(f.key,f.jobId);assert.equal(f.journal.get(f.key),null);
  console.log('PASS '+service+' exact original confirmed turn, actual reply observer, no resend, durable once-only budget');
 }
 for(const [label,patch] of [['foreign',{pageKey:routes.muse[2]}],['new-user',{userCount:2,userText:'different',userTextFull:'different'}],['draft',{composerText:'owner draft'}],['attachment',{pendingAttachment:true}],['login',{authRequired:true}],['approval',{providerActionRequired:true}],['quota',{quotaLimited:true}],['unknown',{providerActivity:{state:'unknown'}}],['dormant',{providerActivity:{state:'dormant'}}],['missing-activity',{providerActivity:null}]]){
  const f=setup(label);f.set([{...f.active,...patch}]);assert.equal(await observeConfirmedReply(f.args),null);assert.equal(f.stats().waits,0);assert.equal(f.stats().sends,0);assert(f.journal.get(f.key));assert(f.registry.get(f.key,'muse').pending);console.log('PASS '+label+' prevents observation from accepting a reply; receipt retained');
 }
 let f=setup('changed-after');f.set([f.active,f.final,f.final,f.final,{...f.final,messageId:'different-reply'}]);assert.equal(await observeConfirmedReply(f.args),null);assert(f.journal.get(f.key));console.log('PASS changed final message identity rejected');
 f=setup('active-timeout');f.set([f.active]);assert.equal(await observeConfirmedReply(f.args),null);assert.equal(f.stats().waits,1);assert(f.journal.get(f.key));assert.equal(await observeConfirmedReply(f.args),null);console.log('PASS still-active provider timeout consumes no new send; receipt remains');
 f=setup('receipt-mismatch');f.args.jobId='different';assert.equal(await observeConfirmedReply(f.args),null);assert.equal(f.stats().reads,0);assert(!f.journal.get(f.key).observationAttempts);
 f=setup('disabled');f.args.enabled=()=>false;assert.equal(await observeConfirmedReply(f.args),null);assert.equal(f.stats().reads,0);
 f=setup('owner-stop');f.args.cancel={requested:true};assert.equal(await observeConfirmedReply(f.args),null);assert.equal(f.stats().reads,0);
 console.log('PASS wrong receipt, opt-out and owner stop block before observation');
 console.log('ALL_CONFIRMED_RECOVERY_TESTS_PASSED');
})().catch(e=>{console.error(e.stack);process.exitCode=1}).finally(()=>fs.rmSync(temp,{recursive:true,force:true}));