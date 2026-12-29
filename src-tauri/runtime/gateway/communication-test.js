'use strict';
const assert=require('node:assert/strict');
const {createAdapter}=require('./adapters');
const {waitForReady,sendMessage,waitForReply,mediaRequested,confirmedAfterClick}=require('./chat-transport');
const {MemberQueue}=require('./member-queue');
const adapter=createAdapter('gemini');
const state=(opts={})=>({composer:true,composerText:'',generating:false,mediaPending:false,text:'',count:0,userCount:0,userText:'',pageKey:'https://gemini.google.com/app',images:[],media:[],...opts});
const fake=(seq)=>{let i=0;return{evaluate:async expr=>{new Function('return '+expr);const x=seq[Math.min(i++,seq.length-1)];if(x instanceof Error)throw x;return x;}};};
async function run(){
  const ready=await waitForReady(adapter,fake([new Error('navigating'),state({composer:false}),state({generating:true}),state()]),{delay:async()=>{},timeoutMs:4000,pollMs:1000});
  assert.equal(ready.composer,true);
  await assert.rejects(()=>waitForReady(adapter,fake([state({composer:false,authRequired:true})]),{delay:async()=>{},timeoutMs:5000}),{code:'LOGIN_REQUIRED'});
  assert(!confirmedAfterClick(state(),state(),'halo'),'composer clearing alone must not acknowledge');
  assert(confirmedAfterClick(state({userCount:1,userText:'Gemini user: halo'}),state(),'halo'));
  assert(confirmedAfterClick(state({text:'jawaban',count:1}),state(),'halo'));
  assert(mediaRequested('Buatkan gambar rumah minimalis'));
  assert(mediaRequested('Generate a video of a river'));
  assert(!mediaRequested('Tolong analisis gambar ini'));
  assert(!mediaRequested('Selamat pagi'));
  let probes=0,clicks=0;
  const sess={transportState:{},evaluate:async expr=>{
    const a=expr.match(/,"(probe|fill|send)",/)?.[1];
    if(a==='fill')return{ok:true};
    if(a==='send'){clicks++;return{ok:true};}
    probes++;
    return probes<40?state({composerText:probes===1?'':'halo'}):state({userCount:1,userText:'halo'});
  }};
  const send=await sendMessage(adapter,sess,'halo',{delay:async()=>{},readyTimeoutMs:5000,confirmTimeoutMs:90000});
  assert.equal(send.prompt,'halo');assert.equal(clicks,1);assert(probes>=40);
  assert.equal(sess.transportState.uncertain,null);
  const crashSession={transportState:{},evaluate:async expr=>{
    const a=expr.match(/,"(probe|fill|send)",/)?.[1];
    if(a==='fill')return{ok:true};
    if(a==='send'){clicks++;throw Error('navigation while clicking');}
    return state({composerText:'halo'});
  }};
  await assert.rejects(()=>sendMessage(adapter,crashSession,'halo',{delay:async()=>{},confirmTimeoutMs:1000}),{code:'SEND_UNCONFIRMED'});
  assert.equal(clicks,2,'no second click after uncertain evaluation');
  await assert.rejects(()=>sendMessage(adapter,crashSession,'halo',{delay:async()=>{},confirmTimeoutMs:1000}),{code:'SEND_UNCONFIRMED'});
  assert.equal(clicks,2);
  let time=0;
  const mediaReply=await waitForReply(adapter,fake([state({text:'sedang membuat',count:1,mediaPending:true}),state({text:'selesai',count:1,media:[{kind:'image',url:'https://example.com/image.png'}]})]),{baseline:state(),prompt:'buatkan gambar rumah',delay:async ms=>{time+=ms;},now:()=>time,pollMs:100,stableNeeded:2,timeoutMs:3000});
  assert(mediaReply.ok);assert.equal(mediaReply.media.length,1);
  const q=new MemberQueue(1),order=[];let release;
  const first=q.enqueue('aldo',async()=>{order.push('a1-start');await new Promise(r=>{release=r;});order.push('a1-end');});
  const second=q.enqueue('aldo',async()=>{order.push('a2');});
  const other=q.enqueue('roland',async()=>{order.push('r1');});
  await other;assert(order.includes('r1'));assert(!order.includes('a2'));assert(q.has('aldo'));
  await assert.rejects(()=>q.enqueue('aldo',async()=>{}),{code:'QUEUE_FULL'});
  release();await Promise.all([first,second]);assert(order.indexOf('a1-end')<order.indexOf('a2'));assert.equal(q.size('aldo'),0);
  await assert.rejects(()=>q.enqueue('x',async()=>{throw Error('task failure')}),/task failure/);
  assert.equal(await q.enqueue('x',async()=>42),42);
  console.log('PASS readiness, login detection, delayed confirmation, no blind retry, media completion, FIFO, parallel members, queue cap');
}
run().catch(e=>{console.error(e);process.exitCode=1;});
