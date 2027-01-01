'use strict';
const assert=require('node:assert/strict'),fs=require('fs'),os=require('os'),path=require('path');
const {NativeDmManager}=require('./native-dm'),{ConversationRegistry}=require('./conversations');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'synera-dm-priority102-'));
(async()=>{
 let now=0,release,probeStarted=false;const views=new Map(),closed=[];
 const native=async(method,p)=>{
  if(method==='dm-create')views.set(p.id,p.url);
  if(method==='dm-url')return views.get(p.id);
  if(method==='dm-downloads')return 0;
  if(method==='dm-evaluate'){if(p.id==='a-hidden'){probeStarted=true;return new Promise(resolve=>release=resolve)}return {composer:true,pageKey:views.get(p.id),providerActivity:{state:'idle'}};}
  if(method==='dm-close'||method==='dm-sleep'){closed.push(p.id);views.delete(p.id);}
  return true;
 };
 const m=new NativeDmManager({native,file:path.join(dir,'dm.json'),registry:new ConversationRegistry(path.join(dir,'rooms.json')),now:()=>now,idleMs:1000,adapter:()=>({readReply:s=>s.evaluate('probe')})});
 const rect={x:0,y:0,width:500,height:600};
 const a={id:'a-hidden',service:'muse',room:'dm-hidden',rect},b={id:'a-active',service:'gemini',room:'dm-active',rect},c={id:'a-next',service:'gemini',room:'dm-next',rect};
 await m.setView(a);await m.setView(b);now=2000;
 const tick=m.tick();
 for(let i=0;!probeStarted&&i<50;i++)await new Promise(r=>setTimeout(r,5));assert(probeStarted);
 let timer;await Promise.race([m.setView(c),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('navigation blocked by hidden probe')),500)})]).finally(()=>clearTimeout(timer));assert.equal(m.current,c.id);
 await m.setView(a);release({composer:true,pageKey:'https://muse.ai/thread/new',providerActivity:{state:'idle'},userCount:0,count:0});await tick;
 assert.equal(m.current,a.id);assert.equal(closed.length,0);assert(views.has(a.id));
 console.log('PASS hidden read does not block view navigation; reactivated view cannot be closed by stale idle observation');
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>fs.rmSync(dir,{recursive:true,force:true}));