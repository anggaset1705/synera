'use strict';
const assert=require('node:assert/strict'),fs=require('fs'),os=require('os'),path=require('path'),Module=require('module');
const oldLoad=Module._load;Module._load=function(id,...args){if(id==='electron')return {BrowserWindow:class{},session:{fromPartition(){throw Error('must not clear persistent profile');}}};return oldLoad.call(this,id,...args);};
const {ElectronBrowserManager}=require('./electron-manager');
const adapters=require('./adapters');
Module._load=oldLoad;
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'synera-idle102-'));
(async()=>{
 const base={composer:true,pageKey:'https://muse.ai/thread/new',userCount:0,count:0,composerText:'',providerActivity:{state:'idle'}};
 const prior=adapters.createAdapter;adapters.createAdapter=()=>({readReply:s=>s.evaluate('fixture')});
 try{
 const receiptKeys=new Set(['a-receipt|login']);
 const m=new ElectronBrowserManager({conversationFile:path.join(tmp,'registry.json'),hasReceipt:k=>receiptKeys.has(k)});
 const destroyed=[];
 function add(id,{visible=false,verified=true,state=base,scope='login',lastUsed=Date.now()-2000000}={}){
  const key=id+'|'+scope;let gone=false;
  const rec={id,key,scope,service:'muse',lastUsed,loginVerified:verified,win:{isDestroyed:()=>gone,isVisible:()=>visible,destroy:()=>{gone=true;destroyed.push(id)},webContents:{executeJavaScript:async()=>typeof state==='function'?state():state}}};
  m.windows.set(key,rec);return rec;
 }
 add('a-safe');add('a-visible',{visible:true});add('a-unverified',{verified:false});add('a-draft',{state:{...base,composerText:'keep this draft'}});add('a-active',{state:{...base,providerActivity:{state:'active'}}});add('a-unknown',{state:{...base,providerActivity:{state:'unknown'}}});add('a-attach',{state:{...base,pendingAttachment:true}});add('a-no-composer',{state:{...base,composer:false}});add('a-auth',{state:{...base,authRequired:true}});add('a-receipt');add('a-busy');m.busy.add('a-busy');add('a-journal');m.transportStates.set('a-journal|login',{draftPending:true});
 let calls=0;add('a-changing',{state:()=>++calls===1?base:{...base,userCount:1}});
 add('a-recent',{lastUsed:Date.now()});
 await m.sleepIdle(1800000);
 assert.deepEqual(destroyed,['a-safe']);assert.equal(m.windows.size,13);
 assert(m.windows.has('a-receipt|login'));assert(m.windows.has('a-changing|login'));
 const verified=add('a-new',{verified:false});m.markLoginVerified('a-new');assert.equal(verified.loginVerified,true);assert(Date.now()-verified.lastUsed<1000);
 console.log('PASS: verified hidden idle login retired; 13 protected/uncertain/recent sessions retained; no storage/profile clear');
 }finally{adapters.createAdapter=prior;fs.rmSync(tmp,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exit(1)});