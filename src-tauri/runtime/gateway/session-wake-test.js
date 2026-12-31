'use strict';
const assert=require('node:assert/strict'),fs=require('fs'),os=require('os'),path=require('path');
const {prepareSession,prepareFreshMuse,requireMuseConnection,canRefresh}=require('./session-wake'),{SendJournal}=require('./send-journal'),{MemberQueue}=require('./member-queue'),{createAdapter}=require('./adapters');
const err=code=>Object.assign(Error(code),{code});
const route='https://muse.ai/thread/verified-session';
const state=(o={})=>({pageKey:route,composer:true,composerText:'',userCount:1,userText:'Halo',count:1,text:'old',generating:false,providerActivity:{state:'idle'},images:[],media:[],...o});
const context=()=>({key:'a-1|chat-dm-one',service:'muse',registry:{get:()=>({url:route}),foreign:()=>false}});
const make=(o={})=>{const calls={wake:0,navigate:[],stage:[]};return {calls,session:{roomContext:context(),transportState:{},recoveryHidden:()=>true,cold:false,wake:async()=>calls.wake++,page:{navigate:async url=>calls.navigate.push(url)},...o}}};
const readyFake=(first,second,snapshot)=>{let n=0;return {waitForReady:async()=>{if(n++===0&&first)throw err(first);return second},readReply:async()=>snapshot}};
const delay=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 let x=make(),s=state();assert.equal(await prepareSession(x.session,readyFake(null,s,s)),s);assert.equal(x.calls.wake,1);assert.deepEqual(x.calls.navigate,[]);
 x=make();assert.equal(await prepareSession(x.session,readyFake('PROVIDER_DORMANT',s,state({providerActivity:{state:'dormant'}})),{onStage:v=>x.calls.stage.push(v)}),s);assert.deepEqual(x.calls.navigate,[route]);assert.equal(x.calls.wake,2);assert.deepEqual(x.calls.stage,['reconnecting']);
 for(const [label,st,extra] of [['draft',state({composerText:'manual'}),{}],['attachment',state({pendingAttachment:true}),{}],['active',state({providerActivity:{state:'active'}}),{}],['unknown',state({providerActivity:{state:'unknown'}}),{}],['wrong route',state({pageKey:'https://muse.ai/thread/other'}),{}],['visible',s,{recoveryHidden:()=>false}],['existing composer unavailable',state({composer:false}),{}],['login',state({authRequired:true}),{}],['quota',state({quotaLimited:true}),{}]]){
  x=make(extra);assert.equal(canRefresh(x.session,st),false,label);await prepareSession(x.session,readyFake('COMPOSER_NOT_FOUND',s,st));assert.equal(x.calls.navigate.length,0,label);
 }
 x=make({cold:true});assert(canRefresh(x.session,state({composer:false})));x=make({transportState:{uncertain:{}}});await assert.rejects(prepareSession(x.session,readyFake(null,s,s)),e=>e.code==='SEND_UNCONFIRMED');assert.equal(x.calls.wake,0);
 for(const code of ['LOGIN_REQUIRED','QUOTA_LIMIT','CONTEXT_MISMATCH']){x=make();await assert.rejects(prepareSession(x.session,readyFake(code,s,s)),e=>e.code===code);assert.equal(x.calls.navigate.length,0);}
 x=make();await prepareSession(x.session,readyFake('GENERATING',s,state({providerActivity:{state:'active'}})));assert.equal(x.calls.navigate.length,0);
 // Fresh hidden Muse context must use the verified provider side-chat UI.
 const blankMuse=state({pageKey:'https://muse.ai/thread/new',userCount:0,count:0,text:'',userText:''});
 const freshContext={...context(),registry:{get:()=>null,foreign:()=>false}};
 let opened=0;const fakeSide={openNewChat:async()=>opened++,waitForReady:async()=>blankMuse};
 const freshSession=make({roomContext:freshContext}).session;
 assert.equal(await prepareFreshMuse(freshSession,fakeSide,blankMuse),blankMuse);assert.equal(opened,1);
 await prepareFreshMuse(make().session,fakeSide,blankMuse);await prepareFreshMuse(make({roomContext:freshContext,recoveryHidden:()=>false}).session,fakeSide,blankMuse);
 await prepareFreshMuse(freshSession,fakeSide,{...blankMuse,composerText:'manual'});
 assert.equal(opened,1);
 await assert.rejects(prepareFreshMuse(freshSession,{openNewChat:async()=>{},waitForReady:async()=>state()},blankMuse),e=>e.code==='CONTEXT_MISMATCH');
 // Connection gate: verified idle passes without reload; a flapping status must
 // settle; a dead page is reloaded once; still dead fails before any send.
 {
 const blankAt=(activity,o={})=>({...blankMuse,providerActivity:{state:activity},...o});
 const gate=async(seq,{strict=true,o={},after=null}={})=>{let i=0,opens=0;const m=make({roomContext:freshContext,...o});const adapter={openNewChat:async()=>{opens++;if(after)seq=after,i=0;},waitForReady:async()=>seq[Math.min(i,seq.length-1)],readReply:async()=>seq[Math.min(++i,seq.length-1)]};
  const out=await requireMuseConnection(m.session,adapter,seq[0],{strict,wait:async()=>{},polls:6}).then(state=>({state}),e=>({code:e.code}));return {...out,nav:m.calls.navigate,opens};};
 let g=await gate([blankAt('idle')]);assert.equal(g.state.providerActivity.state,'idle');assert.deepEqual(g.nav,[]);
 g=await gate([blankAt('unknown'),blankAt('idle'),blankAt('unknown'),blankAt('idle'),blankAt('idle')]);assert(g.state);assert.deepEqual(g.nav,[]);
 g=await gate([blankAt('unknown')],{after:[blankAt('idle')]});assert(g.state);assert.deepEqual(g.nav,['https://muse.ai/thread/new']);assert.equal(g.opens,1);
 g=await gate([blankAt('dormant')]);assert.equal(g.code,'PROVIDER_DORMANT');assert.equal(g.nav.length,1);
 g=await gate([blankAt('unknown')],{strict:false});assert(g.state);assert.equal(g.nav.length,1);
 g=await gate([blankAt('unknown'),blankAt('unknown',{composerText:'manual'})]);assert.equal(g.state.composerText,'manual');assert.equal(g.nav.length,0,'draft is never reloaded away');
 g=await gate([blankAt('unknown')],{after:[blankAt('idle',{userCount:1})]});assert.equal(g.code,'CONTEXT_MISMATCH');
 for(const o of [{recoveryHidden:()=>false},{transportState:{uncertain:{}}},{transportState:{draftPending:true}},{roomContext:context()},{roomContext:{...freshContext,service:'gemini'}}]){g=await gate([blankAt('unknown')],{o});assert(g.state);assert.equal(g.nav.length,0);}
 }
 // Durable receipt survives a new process object. A different member or room
 // is unaffected and an owner-confirmed archive preserves the marker.
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'synera-receipts-'));try{
 const j=new SendJournal(dir),key='a-1|room-a';j.begin(key,'job1');const restarted=new SendJournal(dir);
 assert.throws(()=>restarted.assertClear(key),e=>e.code==='SEND_UNCONFIRMED');assert.equal(restarted.get('a-1|room-b'),null);assert.equal(restarted.get('a-2|room-a'),null);assert.throws(()=>restarted.complete(key,'other'));restarted.complete(key,'job1');restarted.begin(key,'job2');restarted.archive(key);assert.equal(restarted.get(key),null);assert.equal(fs.readdirSync(dir).filter(n=>n.includes('.archived-')).length,1);
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
 // Independent five-account queues, one intentionally failing, a subsequent
 // job on that same account runs after the failure. No global mutex.
 const q=new MemberQueue(8),starts=[],ends=[];let active=0,peak=0;
 const run=(id,fail=false)=>q.enqueue(id,async()=>{starts.push(id);peak=Math.max(peak,++active);try{await delay(30);if(fail)throw Error('isolated failure');return id}finally{active--;ends.push(id)}});
 const all=await Promise.allSettled([run('a',true),run('b'),run('c'),run('d'),run('e'),run('a')]);assert.equal(peak,5);assert.equal(all.filter(v=>v.status==='fulfilled').length,5);assert.equal(q.size('a'),0);assert.equal(starts.at(-1),'a');
 // A loss of read connectivity while waiting for the accepted turn
 // wakes the existing session only; stable reply count starts again.
 const a=createAdapter('muse'),before=state({userCount:0,count:0,text:''}),final=state({count:1,text:'Hasil',userText:'Halo',userTextFull:'Halo'});
 let n=0,wakeCount=0,clock=0;const statuses=[];
 const r=await a.waitForReply({evaluate:async()=>{n++;if(n===2||n===3)throw Error('temporary CDP disconnect');return final},wake:async()=>wakeCount++},{baseline:before,prompt:'Halo',verifyReply:()=>true,stableNeeded:2,pollMs:10,timeoutMs:200,now:()=>clock,delay:async ms=>{clock+=ms},onActivity:v=>statuses.push(v.state)});
 assert(r.ok);assert.equal(wakeCount,1);assert(n>=6);assert(statuses.includes('reconnecting'));
 // A missing provider connection is not a completed job.
 clock=0;const dormant=await a.waitForReply({evaluate:async()=>state({count:2,text:'Pengantar',providerActivity:{state:'dormant'}})},{baseline:before,prompt:'Halo',verifyReply:()=>true,stableNeeded:2,pollMs:10,timeoutMs:100,now:()=>clock,delay:async ms=>{clock+=ms}});
 assert(!dormant.ok&&dormant.providerWorkUnverified);
 // Verify the actual transport invokes the journal before click, and never
 // clears it on a click whose outcome is ambiguous.
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'synera-send-hook-'));try{
 const j=new SendJournal(tmp),key='a|room',prompt='Halo',initial=state({count:0,userCount:0,text:'',userText:'',userTextFull:''});
 let click=0,i=0;const seq=[initial,{ok:true,owned:true},{ok:true},final];
 const ss={transportState:{},evaluate:async expr=>{if(expr.includes(',"send",')){click++;assert(j.get(key),'receipt must exist before click')}return seq[Math.min(i++,seq.length-1)]}};
 const sent=await a.sendMessage(ss,prompt,{delay:async()=>{},confirmTimeoutMs:100,beforeClick:()=>j.begin(key,'job'),afterNoClick:()=>j.complete(key,'job'),verifyConfirmed:cur=>cur.userCount>0});assert(sent.confirmedState);assert.equal(click,1);assert(j.get(key));j.complete(key,'job');
 let k=0;const ambiguous={transportState:{},evaluate:async expr=>{if(expr.includes(',"send",')){assert(j.get(key));throw Error('connection lost after click')}return k++===0?initial:k===2?{ok:true,owned:true}:initial}};
 await assert.rejects(a.sendMessage(ambiguous,prompt,{delay:async()=>{},confirmTimeoutMs:100,beforeClick:()=>j.begin(key,'job2'),afterNoClick:()=>j.complete(key,'job2'),verifyConfirmed:()=>false}),e=>e.code==='SEND_UNCONFIRMED');assert(j.get(key));j.archive(key);
 }finally{fs.rmSync(tmp,{recursive:true,force:true})}
 console.log('PASS wake, reconnect, safe refresh gates, protected draft/attachment/account/route, durable receipt, ambiguous click, five concurrent accounts, independent failure, dormant lifecycle');
})().catch(e=>{console.error(e);process.exitCode=1});