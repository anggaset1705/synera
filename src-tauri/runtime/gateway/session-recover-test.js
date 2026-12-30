'use strict';
const assert=require('node:assert/strict'),{restoreSession}=require('./session-recover');
(async()=>{
 const setup=(seq,{busy=false,wrong=false,reset=true}={})=>{let i=0,archive=0,journal=0,wake=0,ready=0,resets=0;const locks=new Set(),member={id:'a-1',service:'muse'},scope='chat-fixture',key=member.id+'|'+scope;return {locks,member,scope,isBusy:()=>busy,adapter:{readReply:async()=>seq[Math.min(i++,seq.length-1)],waitForReady:async()=>{ready++}},manager:{ensureBrowser:async()=>({roomContext:{key:wrong?'foreign':key},wake:async()=>{wake++}}),registry:{archiveContext:(k)=>{assert.equal(k,key);archive++}},reset:()=>{resets++;return reset}},journal:{get:()=>null,archive:k=>{assert.equal(k,key);journal++}},stats:()=>({archive,journal,wake,ready,resets})}};
 const idle={composer:true,providerActivity:{state:'idle'},composerText:''},cold={composer:false,providerActivity:{state:'dormant'}};
 const good=setup([cold,idle]);assert.deepEqual(await restoreSession(good),{ok:true});assert.deepEqual(good.stats(),{archive:1,journal:1,wake:1,ready:1,resets:1});assert.equal(good.locks.size,0);
 console.log('PASS cold session waits then restores in a single call');
 for(const state of [{...idle,composerText:'owner draft'},{...idle,pendingAttachment:true},{...idle,generating:true},{...idle,providerActivity:{state:'active'}},{...idle,authRequired:true},{...idle,providerActionRequired:true},{...idle,providerActivity:{state:'unknown'}}]){
  const s=setup([state]);await assert.rejects(restoreSession(s),/belum aman/);assert.equal(s.stats().resets,0);assert.equal(s.stats().archive,0);assert.equal(s.stats().journal,0);assert.equal(s.locks.size,0);
 }
 for(const [s,reason] of [[{...idle,providerActionRequired:true},'Provider requires owner action'],[{...idle,composerText:'owner draft'},'Unsent draft retained'],[{...idle,providerActivity:{state:'unknown'}},'Provider activity not verified idle'],[{...idle,generating:true},'Provider still processing']]){
  const x=setup([s]);await assert.rejects(restoreSession(x),e=>e.message.includes(reason));assert.equal(x.stats().journal,0);assert.equal(x.stats().archive,0);
 }
 console.log('PASS specific recovery refusal reason without clearing journal or draft');
 const b=setup([idle],{busy:true});await assert.rejects(restoreSession(b),/masih bekerja/);assert.equal(b.stats().wake,0);
 const w=setup([idle],{wrong:true});await assert.rejects(restoreSession(w),/Identitas/);assert.equal(w.stats().resets,0);
 const simultaneous=setup([cold,idle]);const first=restoreSession(simultaneous);await assert.rejects(restoreSession(simultaneous),/masih bekerja/);await first;assert.equal(simultaneous.stats().resets,1);
 console.log('PASS draft, pending attachment, active provider, login, unknown, foreign route and overlapping recovery refused');
})().catch(e=>{console.error(e.stack);process.exitCode=1});
