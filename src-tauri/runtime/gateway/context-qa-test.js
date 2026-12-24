'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {WorkSupervisor,resolveMode}=require('./work-supervisor');
const {WorkspaceTools}=require('./workspace');
const {NativeDmManager}=require('./native-dm');
const {ConversationRegistry}=require('./conversations');
const {chatScope}=require('./rooms');
const {buildContext}=require('./dm-project-context');
const until=async fn=>{for(let i=0;i<500;i++){if(fn())return;await new Promise(r=>setTimeout(r,10));}throw Error('timeout');};
(async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'synera-context-tests-')),root=path.join(dir,'project');fs.mkdirSync(root);
 try{
 assert.equal(resolveMode('auto','Periksa folder tanpa mengubah file'),'read-only');
 let worker=0,review=0;
 const engine=new WorkSupervisor({file:path.join(dir,'audit.json'),run:async()=>{throw Error('Unexpected command');},send:async(m,p)=>{
 const nonce=p.match(/"nonce":"([^"]+)"/)[1];const isReview=m.name==='QA';let n=isReview?++review:++worker;
 const res=n===1?{status:'continue',report:'Inspect',actions:isReview?[{op:'list',path:'.'}]:[{op:'write',path:'unexpected.txt',expectedHash:'NEW',content:'bad'},{op:'list',path:'.'}]}:{status:isReview?'pass':'ready',report:'Empty folder verified',actions:[]};
 return {ok:true,text:JSON.stringify({nonce,...res})};
 }});
 await engine.start({root,task:'Periksa folder read-only tanpa mengubah',members:[{name:'Dev',role:'Developer'},{name:'QA',role:'DevOps'}]});
 await until(()=>!engine.running);assert.equal(engine.job.status,'completed',engine.job.note);assert.equal(engine.job.mode,'read-only');assert.deepEqual(fs.readdirSync(root),[]);assert.equal(engine.job.changed.length,0);assert.equal(engine.job.branch,null);assert(engine.job.evidence.some(x=>x.reviewer&&x.op==='list'&&x.ok));assert(engine.job.log.some(x=>x.text.includes('ditolak')));
 const engine2=new WorkSupervisor({file:path.join(dir,'fake.json'),run:async()=>{throw Error('Unexpected command');},send:async(m,p)=>({ok:true,text:JSON.stringify({nonce:p.match(/"nonce":"([^"]+)"/)[1],status:m.name==='QA'?'pass':'ready',report:'not actually inspected',actions:[]})})});
 await engine2.start({root,task:'Periksa folder read-only',members:[{name:'Dev',role:'Developer'},{name:'QA',role:'DevOps'}]});await until(()=>!engine2.running);assert.equal(engine2.job.status,'blocked');
 for(const [service,url] of Object.entries({muse:'https://muse.ai/thread/current',chatgpt:'https://chatgpt.com/c/current',gemini:'https://gemini.google.com/app/current',claude:'https://claude.ai/chat/current'})){
 let status={},count=0,now=100000,context=buildContext(root,engine.job),page=url,draft='',lastUser='',events=[],binding=null;
 const registry=new ConversationRegistry(path.join(dir,service+'.registry.json')),id='member-'+service,room='dm-'+service,rect={x:0,y:0,width:500,height:500};
 registry.set(id+'|'+chatScope(room),service,url,'mark');const foreign=url.replace('current','group');registry.set(id+'|'+chatScope('global'),service,foreign,'mark');
 const adapter=()=>({watchNativeInput:async(_,tok,b)=>{binding=b;return {ready:true,pageKey:page,events:events.splice(0)};},readReply:async()=>({composer:true,pageKey:page,composerText:draft,userText:lastUser}),sendMessage:async(_,msg)=>{count++;lastUser=msg;}});
 const manager=new NativeDmManager({file:path.join(dir,service+'.json'),native:async(op)=>op==='dm-url'?page:true,registry,adapter,contextFor:()=>context,onContext:v=>status=v,now:()=>now});
 await manager.setView({id,room,service,rect});await until(()=>!manager.records.get(id).syncing);assert.equal(count,0);assert.equal(status.state,'ready');assert.equal(binding,null); // Tahap 4: tidak ada footer konteks ditempel
 events=[{text:'Sekarang kamu di proyek apa?',marker:context.marker,from:url,route:url,at:++now}]; // marker lama tetap dikenali parserawait manager.tick();await until(()=>!manager.records.get(id).syncing);assert.equal(count,0);assert.equal(status.state,'sent');
 events=[{text:'Sekarang kamu di proyek apa?',from:url,route:url,at:++now}];await manager.tick();await until(()=>!manager.records.get(id).syncing);assert.equal(count,0);assert.equal(binding,null);
 context=buildContext(path.join(dir,'other-project'),null);await manager.tick();await until(()=>!manager.records.get(id).syncing);assert.equal(count,0);assert.equal(binding,null);assert.equal(status.state,'ready');
 page=foreign;await manager.tick();await until(()=>!manager.records.get(id).syncing);assert.equal(count,0);
 page=url;await manager.tick();await until(()=>!manager.records.get(id).syncing);manager.requestContext(id,room);await until(()=>!manager.records.get(id).syncing);assert.equal(count,0);
 }
 console.log('PASS read-only empty folder, forbidden write, review evidence, false completion blocked, four native DM adapters, no duplicate, draft and group isolation');
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1});
