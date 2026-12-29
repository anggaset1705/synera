'use strict';
const assert=require('node:assert/strict'),{createAdapter}=require('./adapters');
function state(extra={}){return {text:'',count:1,userCount:1,userText:'Fixture',composer:true,composerText:'',pageKey:'https://fixture.invalid/chat/1',generating:false,images:[],media:[],...extra};}
function clock(){let t=0;return {now:()=>t,delay:async ms=>{t+=ms},timeoutMs:100,pollMs:10,stableNeeded:2}}
(async()=>{
 for(const provider of ['muse','gemini','chatgpt','claude']){
  const adapter=createAdapter(provider),cancel={requested:true},base=state({userCount:0});let clicks=0,polls=0;
  const session={evaluate:async expr=>{new Function('return '+expr);if(expr.includes(',"stop-turn",')){clicks++;return {ok:true}}polls++;return state({generating:clicks===0,providerActivity:provider==='muse'?{state:clicks?'idle':'active'}:undefined});}};
  const r=await adapter.waitForReply(session,{...clock(),baseline:base,prompt:'Fixture',cancel,verifyReply:()=>true});
  assert.equal(r.stopped,true);assert.equal(r.stopVerified,true);assert.equal(clicks,1);assert.ok(polls>=3);
  console.log('PASS '+provider+' cancellation clicks exactly once and waits for idle (provider simulation)');
 }
 const adapter=createAdapter('muse');let clicks=0;
 const foreign={evaluate:async expr=>{if(expr.includes(',"stop-turn",'))clicks++;return state({generating:true})}};
 const wrong=await adapter.waitForReply(foreign,{...clock(),baseline:state({userCount:0}),prompt:'Fixture',cancel:{requested:true},verifyReply:()=>false});assert.equal(wrong.stopped,undefined);assert.equal(clicks,0);
 console.log('PASS context mismatch never clicks Stop');
 const active={evaluate:async expr=>{if(expr.includes(',"stop-turn",')){clicks++;return {ok:true}}return state({generating:true,providerActivity:{state:'active'}})}};
 const pending=await adapter.waitForReply(active,{...clock(),baseline:state({userCount:0}),prompt:'Fixture',cancel:{requested:true},verifyReply:()=>true});assert.equal(pending.stopped,undefined);assert.equal(clicks,1);
 console.log('PASS provider still active never reported stopped');
 let sends=0;const queued={evaluate:async expr=>{if(expr.includes(',"send",'))sends++;return state()}};
 await assert.rejects(adapter.sendMessage(queued,'Fixture',{delay:async()=>{},cancel:{requested:true}}),e=>e.code==='STOPPED');assert.equal(sends,0);
 console.log('PASS canceled before send never sends');
})().catch(e=>{console.error(e.stack);process.exitCode=1});
