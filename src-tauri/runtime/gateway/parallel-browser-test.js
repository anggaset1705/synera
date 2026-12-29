'use strict';
const assert=require('assert'),fs=require('fs'),os=require('os'),path=require('path');
const {WorkSupervisor}=require('./work-supervisor');
const {parsePlan}=require('./team-plan');
const {SyneraBrowser,parseBrowserCalls}=require('./synera-browser');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 // dependsOn parse
 const job={mode:'files',workers:[{name:'Roland'},{name:'SOUKLE'}]};
 const plan=parsePlan(JSON.stringify({nonce:'n',assignments:[
  {member:'Roland',task:'frontend file sendiri',acceptance:'file',mode:'files',dependsOn:[]},
  {member:'SOUKLE',task:'backend file sendiri',acceptance:'file',mode:'files',dependsOn:['Roland']},
 ]}),job,'n');
 assert.deepStrictEqual(plan.find(x=>x.name==='SOUKLE').dependsOn,['Roland']);

 // browser call parse + sensitive type never typed by member
 assert.strictEqual(parseBrowserCalls('{"tool_calls":[{"name":"browser_open","arguments":{"url":"http://127.0.0.1:8765/"}}]}')[0].name,'browser_open');
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'synera-par-'));
 fs.writeFileSync(path.join(root,'unggah.txt'),'isi uji');
 let typed=false,helped=0,sensitive=true;
 const fakeNative=async(method,p)=>{
  if(method==='browser-create'||method==='browser-navigate'||method==='show'||method==='title')return true;
  if(method==='cdp'){
   if(p.method==='Runtime.evaluate'){
    const ex=p.params.expression;
    if(ex.includes("querySelectorAll('input')")&&ex.includes('sensitive'))return {result:{value:{sensitive,kind:'kata sandi'}}};
    if(ex.includes('scrollIntoView'))return {result:{value:{x:10,y:10,type:'password',tag:'input',name:'password',id:'password',autocomplete:''}}};
    if(ex.includes('fields'))return {result:{value:{url:'http://127.0.0.1:8765/login',title:'Uji',text:'masuk',fields:[{tag:'input',type:'password',value:'[tersembunyi]'}]}}};
    return {result:{value:{href:'http://127.0.0.1:8765/login',state:'complete',title:'Uji'}}};
   }
   if(p.method==='Input.insertText'){typed=true;return {};}
   if(p.method==='Page.captureScreenshot')return {data:'aGVsbG8='};
   return {};
  }
  return true;
 };
 const browser=new SyneraBrowser({native:fakeNative,memberName:'SOUKLE',root,onHelp:()=>{helped++;setTimeout(()=>{sensitive=false;},100);}});
 await browser.execute({name:'browser_open',arguments:{url:'http://127.0.0.1:8765/login'}});
 // open already triggers help pause; reset counters then type attempt
 typed=false;const helpBefore=helped;sensitive=true;
 const r=await browser.execute({name:'browser_type',arguments:{selector:'#password',text:'rahasia-anggota'}});
 assert.strictEqual(typed,false,'anggota tidak mengetik kata sandi');
 assert.ok(helped>helpBefore,'minta bantuan pemilik');
 assert.ok(!JSON.stringify(r).includes('rahasia-anggota'));

 // parallel workers overlap + status lines + process logs not chat bubbles
 const chat=[],statuses=[];
 const members=[
  {accountId:'a-roland',dmRoom:'dm-roland',name:'Roland',role:'Frontend',service:'gemini',connected:true},
  {accountId:'a-soukle',dmRoom:'dm-soukle',name:'SOUKLE',role:'Backend',service:'muse',connected:true},
  {accountId:'a-aldo',dmRoom:'dm-aldo',name:'Aldo',role:'DevOps',service:'chatgpt',connected:true},
 ];
 const spans={};
 const sup=new WorkSupervisor({
  file:path.join(root,'job.json'),planGroup:false,
  send:async(member,prompt)=>({ok:true,text:JSON.stringify({nonce:(prompt.match(/"nonce":"([^"]+)"/)||[])[1],status:'pass',report:'PASS bukti cukup',actions:[]})}),
  publish:(name,text)=>chat.push(name+': '+text),
  publishStatus:(name,text)=>statuses.push(name+': '+text),
  workerEngine:async({member,task,onEvent})=>{
   spans[member.name]={start:Date.now()};
   onEvent({event:'tool_start',tool:'write_file',path:member.name+'.txt'});
   await wait(600);
   const file=member.name.toLowerCase()+'.txt';
   fs.writeFileSync(path.join(root,file),member.name+' OK');
   const {hash}=require('./workspace');
   onEvent({event:'tool_result',tool:'write_file',text:'ok'});
   spans[member.name].end=Date.now();
   return {ok:true,summary:member.name+' selesai',changed:[file],receipts:[{op:'write',path:file,ok:true,hash:hash(fs.readFileSync(path.join(root,file)))}]};
  },
 });
 await sup.start({root,task:'Buat file frontend dan backend masing-masing',members,mode:'files',reviewer:'a-aldo'});
 for(let i=0;i<100&&sup.job.status==='running';i++)await wait(200);
 assert.strictEqual(sup.job.status,'completed',JSON.stringify(sup.job.log.slice(-5)));
 const a=spans.Roland,b=spans.SOUKLE;
 assert.ok(a&&b&&(a.end<=b.start||b.end<=a.start),'shared-root writes must not overlap: '+JSON.stringify(spans));
 assert.ok(statuses.some(x=>x.includes('mesin SYNERA berjalan')),'status mesin SYNERA');
 assert.ok(statuses.some(x=>x.includes('alat lokal write_file')),'status alat lokal');
 assert.ok(!chat.some(x=>/Mesin|Alat lokal|Hasil alat/.test(x)),'log proses bukan gelembung: '+chat.join(' | '));
 assert.ok(chat.some(x=>x.includes('Pekerjaan terverifikasi')),'hasil akhir gelembung');
 assert.ok(sup.job.workers.every(w=>w.startedAt&&w.finishedAt),'cap waktu tiap anggota');
 assert.ok(!JSON.stringify(chat).includes('Muse CLI'));
 console.log('PASS serial shared-root writes, status satu baris, log Aktivitas, browser OTP pause, dependsOn');
})().catch(e=>{console.error(e);process.exit(1);});
