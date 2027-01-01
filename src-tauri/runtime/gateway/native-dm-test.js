'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {NativeDmManager}=require('./native-dm');
const {ConversationRegistry}=require('./conversations');
const {chatScope}=require('./rooms');
(async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'synera-native-dm-'));
 try{
  const file=path.join(dir,'native-dm.json'),registry=new ConversationRegistry(path.join(dir,'registry.json'));
  let now=0;const views=new Map(),calls=[],downloads=new Map(),states=new Map();
  const native=async(method,p)=>{
   calls.push([method,p.id,p.url]);
   if(method==='dm-create'){assert(!views.has(p.id));views.set(p.id,p.url);}
   if(method==='dm-close'||method==='dm-sleep')views.delete(p.id);
   if(method==='dm-url')return views.get(p.id);
   if(method==='dm-downloads')return downloads.get(p.id)||0;
   if(method==='dm-evaluate')return states.get(p.id);
   return true;
  };
  const adapter=()=>({readReply:session=>session.evaluate('probe')});
  const make=()=>new NativeDmManager({native,file,registry,now:()=>now,adapter,idleMs:1000});
  const mgr=make(),rect={x:10,y:20,width:500,height:700},a={id:'a-one',service:'muse',room:'dm-a',rect},b={id:'a-two',service:'gemini',room:'dm-b',rect};
  registry.set(a.id+'|'+chatScope(a.room),'muse','https://muse.ai/thread/previous','mark');
  registry.set(a.id+'|'+chatScope('global'),'muse','https://muse.ai/thread/group-history','mark2');
  await mgr.setView(a);assert.equal(views.get(a.id),'https://muse.ai/thread/previous');
  views.set(a.id,'https://muse.ai/thread/new-dm');
  await mgr.setView(b);assert.equal(mgr.current,b.id);assert.ok(calls.some(x=>x[0]==='dm-hide'&&x[1]===a.id));
  assert.equal(JSON.parse(fs.readFileSync(file))['a-one']?.url,'https://muse.ai/thread/new-dm');
  states.set(a.id,{composer:true,pageKey:'https://muse.ai/thread/new-dm',generating:true});
  now=2000;await mgr.tick();assert(views.has(a.id),'generation must stay awake');
  states.set(a.id,{composer:true,pageKey:'https://muse.ai/thread/new-dm',composerText:'draft'});
  now=4000;await mgr.tick();assert(views.has(a.id),'draft must stay awake');
  states.set(a.id,{composer:true,pageKey:'https://muse.ai/thread/new-dm',text:'done',userCount:1,count:1,providerActivity:{state:'idle'}});
  downloads.set(a.id,1);now=6000;await mgr.tick();assert(views.has(a.id),'download must stay awake');
  downloads.set(a.id,0);now=8000;await mgr.tick();assert(views.has(a.id));
  now=24000;await mgr.tick();assert(!views.has(a.id),'safe hidden DM should sleep');
  await mgr.setView(a);assert.equal(views.get(a.id),'https://muse.ai/thread/new-dm');
  views.set(a.id,'https://muse.ai/thread/group-history');await mgr.tick();assert.equal(JSON.parse(fs.readFileSync(file))['a-one'].url,'https://muse.ai/thread/new-dm','never save group conversation to DM');
  await mgr.setView(null);assert.equal(mgr.current,null);
  await assert.rejects(()=>mgr.setView({...a,room:'global'}),/tidak valid/);
  console.log('PASS native DM owner, old history restore, switch/hide, active generation/draft/download preservation, idle sleep and separate group context');
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exitCode=1});