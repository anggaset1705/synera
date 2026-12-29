
'use strict';
const assert=require('node:assert/strict'),{browserCommand}=require('./browser-command'),{SyneraBrowser}=require('./synera-browser');
(async()=>{
 const yes=['carikan informasi BasuniPay','berapa harga emas hari ini?','buka browse cari pencarian facebook','daftarkan akun di contoh.com','analisis kompetitor BasuniPay'];
 for(const x of yes)assert(browserCommand(x),x);
 assert.equal(browserCommand(yes[0]).search.query,'BasuniPay');assert.equal(browserCommand(yes[2]).search.query,'facebook');assert.equal(browserCommand(yes[3]).simple,false);
 for(const x of ['apa itu HTML?','halo apa kabar','jangan buka browser','cari file app.js','cari bug di aplikasi','bagaimana cara daftar akun?'])assert.equal(browserCommand(x),null,x);
 console.log('PASS natural intent route and negative controls');
 const calls=[],cards=[],tabState=new Map();
 const native=async(op,p)=>{
  calls.push({op,...p});
  if(op==='browser-create')tabState.set(p.id,{url:p.url,title:'Fixture'});
  if(op==='browser-navigate')tabState.get(p.id).url=p.url;
  if(op==='destroy')tabState.delete(p.id);
  if(op==='cdp'){
   const state=tabState.get(p.id);
   if(p.method==='Page.captureScreenshot')return {data:'aGVsbG8='};
   const x=p.params.expression||'';
   if(x.includes('sensitive'))return {result:{value:{sensitive:false}}};
   return {result:{value:{...state,href:state.url,state:'complete'}}};
  }
  return true;
 };
 const g=new SyneraBrowser({native,memberName:'QA',root:process.cwd(),onCard:b=>cards.push(b)});
 await g.ensure('https://example.com/');g.begin('https://example.com/');await g.card();await new Promise(r=>setTimeout(r,25));
 assert(cards.at(-1).preview);
 assert.equal(g.classifyPage({text:'Article about captcha and verification',elements:[{tag:'a',label:'OTP verification tutorial'}]}).kind,'page');
 assert.equal(g.classifyPage({text:'Verify you are human'}).kind,'captcha');
 assert.equal(g.classifyPage({elements:[{tag:'input',type:'text',name:'otp'}]}).kind,'otp');
 assert.equal(g.classifyPage({}, {sensitive:true,kind:'kata sandi'}).kind,'password');
 await assert.rejects(g.ownerControl('new'),/Kontrol browser/);
 const frozen=cards.at(-1).preview;g.ownerPreviousStatus=g.cardStatus;g.takenOver=true;await g.card('Diambil alih pemilik');await new Promise(r=>setTimeout(r,25));assert.equal(cards.at(-1).preview,frozen);assert(cards.at(-1).transient,'manual frame must never persist');g.sensitive=async()=>({sensitive:true});const captureCount=calls.filter(c=>c.method==='Page.captureScreenshot').length;await g.captureFrame();assert.equal(calls.filter(c=>c.method==='Page.captureScreenshot').length,captureCount);assert.equal(cards.at(-1).preview,frozen);g.sensitive=async()=>({sensitive:false});
 const primary=g.pageId,r=await g.ownerControl('new');assert.equal(r.tabs.length,2);
 assert.notEqual(r.tabId,primary);assert(calls.some(x=>x.op==='browser-create'&&x.profile_id===primary&&x.id===r.tabId));
 const child=r.tabId;assert.equal((await g.ownerControl('navigate',{url:'example.org'})).url,'https://example.org/');
 await assert.rejects(g.ownerControl('navigate',{url:'javascript:alert(1)'}));
 assert.equal((await g.ownerControl('switch',{tabId:primary})).tabId,primary);
 assert.equal((await g.ownerControl('close',{tabId:child})).tabs.length,1);const reuse=await g.ownerControl('new');assert.equal(reuse.tabId,child);assert.equal(reuse.url,'about:blank');assert(!calls.some(x=>x.op==='destroy'));
 g.waitReady=()=>new Promise(()=>{});const start=Date.now();await g.handBack();assert(Date.now()-start<500);assert(!g.takenOver);g.active=false;g.stopLivePreview();
 console.log('PASS same profile, owner-only navigation, new/switch/close tabs, sensitive previews and handoff');
})().catch(e=>{console.error(e);process.exit(1)});
