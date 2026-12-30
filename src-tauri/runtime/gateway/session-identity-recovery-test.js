'use strict';
const assert=require('node:assert/strict'),{restoreSession,receiptIdentity}=require('./session-recover'),{fingerprint}=require('./conversations');
const id='a-1',scope='task-fixture',key=id+'|'+scope,jobId='12345678-abcd-1234-abcd-123456789abc',otherId='22345678-abcd-1234-abcd-123456789abc';
const state={pageKey:'https://muse.ai/thread/fixture-1',userCount:1,userText:'Fixture\nSYNERA TURN ID: '+jobId,composer:true,composerText:'',providerActivity:{state:'idle'}};
function setup(seq,{mapped=null,foreign=false,receipt={jobId}}={}){
 let n=0,archived=0,reset=0,journals=0;
 const registry={get:()=>mapped,foreign:()=>foreign,archiveContext:()=>archived++};
 return {manager:{registry,ensureBrowser:async()=>({roomContext:{key}}),reset:()=>{reset++;return true}},member:{id,service:'muse'},scope,adapter:{readReply:async()=>seq[Math.min(n++,seq.length-1)]},journal:{get:()=>receipt,archive:()=>journals++},isBusy:()=>false,locks:new Set(),wait:async()=>{},stats:()=>[archived,reset,journals]};
}
(async()=>{
 const good=setup([state,state]);assert.equal((await restoreSession(good)).ok,true);assert.deepEqual(good.stats(),[1,1,1]);console.log('PASS original Muse turn stable and idle; archive only');
 const blank={...state,pageKey:'https://muse.ai/thread/new',userCount:0,userText:''};
 const wrong={...state,userText:'Fixture\nSYNERA TURN ID: '+otherId};
 for(const [label,seq,opts] of [['blank new conversation',[blank],{}],['wrong marker',[wrong],{}],['foreign owned route',[state],{foreign:true}],['changed route',[state,{...state,pageKey:'https://muse.ai/thread/fixture-2'}],{}],['changed user turn',[state,wrong],{}],['active on second probe',[state,{...state,providerActivity:{state:'active'}}],{}],['mapped other route',[state],{mapped:{url:'https://muse.ai/thread/fixture-other'}}],['conflicting turn markers',[{...state,userTextFull:'Different\nSYNERA TURN ID: '+otherId}],{}],['no explicit idle state',[{...state,providerActivity:null}],{}]]){
  const x=setup(seq,opts);await assert.rejects(restoreSession(x));assert.deepEqual(x.stats(),[0,0,0]);console.log('PASS '+label+' rejected; no archive/reset');
 }
 const mapped={url:state.pageKey,mark:fingerprint(state),pending:{jobId}};
 const x=setup([state,state],{mapped});assert(await restoreSession(x));assert.deepEqual(x.stats(),[1,1,1]);console.log('PASS matching mapped pending turn with fingerprint');
 const g={...state,pageKey:'https://gemini.google.com/app/fixture',userText:'Gemini fixture',providerActivity:null};const gg={url:g.pageKey,mark:fingerprint(g),pending:{jobId}};
 assert(receiptIdentity({key,service:'gemini',receipt:{jobId},state:g,registry:{get:()=>gg,foreign:()=>false}}));
 assert(!receiptIdentity({key,service:'gemini',receipt:{jobId},state:g,registry:{get:()=>null,foreign:()=>false}}));
 console.log('PASS non-Muse pending route requires exact receipt and fingerprint');
})().catch(e=>{console.error(e.stack);process.exitCode=1});