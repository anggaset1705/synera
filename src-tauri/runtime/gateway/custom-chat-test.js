'use strict';
const assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),os=require('os'),vm=require('vm');
const {localIntent}=require('./custom-chat-project'),{WorkSupervisor}=require('./work-supervisor'),{runAgent}=require('./muse-agent-engine');
const roster=['muse','gemini','chatgpt','claude'].map((service,i)=>({id:'a-'+service,accountId:'a-'+service,dmRoom:'dm-'+service,name:['Soukle','Roland','Aldo','Baskara'][i],role:i===3?'DevOps':'Developer',service,provider:service,connected:true,status:'Standby'}));
const root=path.join(os.tmpdir(),'synera-custom-test');
const pick=(member,text,options={})=>localIntent({text,root,roster:[member],thread:member.dmRoom,group:false,...options});
for(const m of roster){
 const w=pick(m,'Buat file synera-test.txt dengan isi SYNERA BERHASIL');
 assert.equal(w.kind,'work');assert.equal(w.solo,true);assert.equal(w.selected[0].id,m.id);assert.equal(w.intent.mode,'files');
 assert.equal(pick(m,'sekarang anda ada di folder apa ?').kind,'context');
 assert.equal(pick(m,'Apa isi file synera-test.txt?').intent.mode,'read-only');
 assert.equal(pick(m,'Halo apa kabar?'),null);
 assert.equal(pick(m,'Buat gambar poster proyek ini',{media:true}),null);
 assert.throws(()=>pick({...m,connected:false},'Buat file test.txt'),/Login akun/);
 assert.throws(()=>pick(m,'Buat file test.txt',{files:1}),/lampiran/);
 assert.throws(()=>pick(m,'Buat file test.txt di PC saya',{root:null}),/Pilih folder/);
 console.log('PASS custom DM routing '+m.service+' / ordinary chat / project context / read-only / file work / media / offline guards');
}
let group=localIntent({text:'@semuanya buat file test.txt',root,roster,thread:'global',group:true});
assert.equal(group.selected.length,4);assert.equal(group.solo,false);
group=localIntent({text:'@Roland buat file test.txt',root,roster,thread:'global',group:true});
assert.equal(group.selected[0].id,'a-gemini');assert.equal(group.selected.length,1);assert.equal(group.solo,true);assert.equal(group.directed,true);assert.equal(group.reviewerId,null);
group=localIntent({text:'@Roland buat file test.txt lalu minta review',root,roster,thread:'global',group:true});
assert.equal(group.selected.length,2);assert.notEqual(group.reviewerId,'a-gemini');
assert.throws(()=>localIntent({text:'@Unknown buat file test.txt',root,roster,thread:'global',group:true}),/mention/);
console.log('PASS group mention directed-only routing, reviewer only on explicit review request');
const src=fs.readFileSync(path.join(__dirname,'../../../renderer/app.js'),'utf8');
const page=src.slice(src.indexOf('function nativeDmMarkup(cr){'),src.indexOf('let skillState='))+'\nvar taskModes=new Map(),wt=x=>x;'+src.slice(src.indexOf('function taskPickMarkup(){'),src.indexOf("document.addEventListener('change',ev=>{if(ev.target.id!=='task-mode')"))+'\n'+src.slice(src.indexOf('function baseChatPage(){'),src.indexOf('function autoControls('));
for(const m of [null,...roster]){
 const groups=[{id:'global',name:'Grup Kantor',project:'QA',memberIds:roster.map(m=>m.id)}],room=m?.dmRoom||'global';
 const context={uiLang:'id',dmContextStates:new Map(),dmProjectDrafts:new Map(),dmProjectSending:new Set(),dmProjectErrors:new Map(),dmInlineStatus:()=>'',dmContextMarkup:()=>'',room,groups,team:roster,contextOpen:true,projectPath:root,projectName:'QA',projectStatus:'Siap',projectPct:0,settingState:{supervisor:true},messages:new Map([[room,[{text:'Pesan asli pemilik'}]]]),sessionFiles:new Map(),clipboardDraftHtml:()=>"",drafts:new Map(),typingByRoom:new Map(),mentionOpen:false,nativeOpenRoom:null,e:String,icon:()=>'',button:(label,action)=>'<button data-act="'+action+'">'+label+'</button>',ib:(icon,action)=>'<button data-act="'+action+'"></button>',avatar:()=>'',profileAvatar:()=>'',groupAvatar:()=>'',progress:()=>'',badge:()=>'',messageMarkup:m=>m.text,v3VirtualMarkup:list=>list.map(m=>m.text).join(""),mentionMarkup:()=>'',chatRow:()=>'',currentRoom:()=>m||groups[0],roster:()=>m?[m]:roster};
 const html=vm.runInNewContext(page+'\nbaseChatPage()',context);
 if(m){
  assert.equal((html.match(/id="compose-form"/g)||[]).length,1);
  assert.equal((html.match(/id="task-mode"/g)||[]).length,1);
  assert(html.includes('data-act="open-native"'));
  assert(!html.includes('id="native-dm-host"'));
  context.nativeOpenRoom=room;const native=vm.runInNewContext(page+'\nbaseChatPage()',context);
  assert(native.includes('id="native-dm-host"'));assert(native.includes('data-act="close-native"'));
 }else{
  assert.equal((html.match(/id="compose-form"/g)||[]).length,1);
  assert.equal((html.match(/id="task-mode"/g)||[]).length,1);
  assert.equal((html.match(/<textarea id="message"/g)||[]).length,1);
  assert(!/native-dm-host|open-native/.test(html));
  assert(html.includes('Pesan asli pemilik'));assert(html.includes('data-act="mention"'));assert(html.includes('data-act="attach"'));assert(html.includes('data-act="jump-bottom"'));
 }
 console.log('PASS rendered custom chat '+room+' DM custom + native button only in DM, group without native button');
}
(async()=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'synera-custom-rw-'));
 try{
  const tool=(name,args)=>({ok:true,text:JSON.stringify({tool_calls:[{name,arguments:args}]})});
  for(const m of roster){
   const dir=path.join(tmp,m.service);fs.mkdirSync(dir);const choice=pick(m,'Buat file synera-test.txt dengan isi SYNERA BERHASIL',{root:dir});let turns=0;
   const engine=new WorkSupervisor({file:path.join(tmp,m.service+'.job'),run:async()=>({ok:false,stderr:'not git'}),workerEngine:p=>runAgent({...p,send:async()=>{
    turns++;if(turns===1)return tool('list_files',{path:'.'});if(turns===2)return tool('write_file',{path:'synera-test.txt',content:'SYNERA BERHASIL'});if(turns===3)return tool('read_file',{path:'synera-test.txt'});return {ok:true,text:JSON.stringify({status:'done',summary:'File verified.',actions:[]})};
   }}),send:async(_,prompt)=>({ok:true,text:JSON.stringify({nonce:prompt.match(/"nonce":"([^"]+)"/)[1],status:'pass',report:'Review completed',actions:[]})})});
   await engine.start({root:choice.root,task:choice.intent.task,mode:choice.intent.mode,members:choice.selected,solo:choice.solo});
   for(let i=0;i<600&&engine.running;i++)await new Promise(r=>setTimeout(r,25));
   assert.equal(engine.job.status,'completed',JSON.stringify(engine.job));
   assert.equal(fs.readFileSync(path.join(dir,'synera-test.txt'),'utf8'),'SYNERA BERHASIL');
   assert(engine.job.checks.some(c=>c.ok&&c.script==='readback: synera-test.txt'));
   console.log('PASS '+m.service+' custom input -> local route -> actual Rust file create/read -> verified job (simulated provider)');
  }
 }finally{fs.rmSync(tmp,{recursive:true,force:true});}
})().catch(err=>{console.error(err);process.exitCode=1});
