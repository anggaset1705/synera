'use strict';
const assert=require('node:assert/strict'),fs=require('fs'),os=require('os'),path=require('path');
const {runAgent}=require('./muse-agent-engine');
const bin=process.argv[2]||path.join(__dirname,'..','synera-agent-engine.exe');
const tool=(name,args)=>({ok:true,text:JSON.stringify({tool_calls:[{name,arguments:args}]})});
const done=summary=>({ok:true,text:JSON.stringify({status:'done',summary,actions:[]})});
(async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'synera-rust-real-'));
 try{
  for(const service of ['muse','gemini','chatgpt','claude']){
   const dir=path.join(root,service);fs.mkdirSync(dir);
   let i=0;const common={bin,root:dir,member:{name:service,role:'Developer'},timeoutMs:60000};
   const create=await runAgent({...common,task:'Buat file synera-test.txt berisi OK-'+service,mode:'files',send:async prompt=>{
    assert(prompt.includes('SYNERA LOCAL AGENT'));assert(prompt.includes('Workspace:'));i++;
    if(i===1)return tool('list_files',{path:'.'});
    if(i===2)return tool('write_file',{path:'synera-test.txt',content:'OK-'+service});
    return done('File synera-test.txt berhasil dibuat.');
   }});
   console.log(service+' create '+JSON.stringify({ok:create.ok,changed:create.changed,summary:create.summary,receipts:create.receipts}));
   assert(create.ok,create.summary);assert.equal(fs.readFileSync(path.join(dir,'synera-test.txt'),'utf8'),'OK-'+service);
   assert(create.receipts.some(x=>x.op==='write'&&x.hash));
   i=0;const edit=await runAgent({...common,task:'Edit file synera-test.txt, ganti OK-'+service+' menjadi EDIT-'+service,mode:'files',send:async prompt=>{
    i++;if(i===1)return tool('read_file',{path:'synera-test.txt',details:true});
    if(i===2)return tool('edit_file',{path:'synera-test.txt',old_text:'OK-'+service,new_text:'EDIT-'+service});
    return done('File diedit dan diperiksa.');
   }});
   assert(edit.ok,edit.summary);assert.equal(fs.readFileSync(path.join(dir,'synera-test.txt'),'utf8'),'EDIT-'+service);
   i=0;const read=await runAgent({...common,task:'Baca file synera-test.txt tanpa mengubah file.',mode:'read-only',send:async()=>{
    i++;return i===1?tool('read_file',{path:'synera-test.txt'}):done('File dibaca.');
   }});
   assert(read.ok,read.summary);assert.equal(read.changed.length,0);assert(read.receipts.some(x=>x.op==='read'&&x.ok));
   i=0;const denied=await runAgent({...common,task:'Periksa struktur folder tanpa mengubah file.',mode:'read-only',send:async()=>{
    i++;return i===1?tool('write_file',{path:'denied.txt',content:'no'}):i===2?tool('list_files',{path:'.'}):done('Selesai membaca.');
   }});
   assert(!fs.existsSync(path.join(dir,'denied.txt')));assert.equal(denied.changed.length,0);
   console.log('PASS '+service+' real Muse CLI Rust create, edit, read, read-only enforcement (simulated planner)');
  }
 }finally{fs.rmSync(root,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1});