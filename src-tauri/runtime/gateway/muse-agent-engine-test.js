'use strict';
const assert=require('node:assert/strict'),fs=require('fs'),os=require('os'),path=require('path');
const {runAgent,onePlan,canvasOnlyTask,canvasReport}=require('./muse-agent-engine');
const bin=process.argv[2]||path.join(__dirname,'..','synera-agent-engine.exe');
const tool=(name,args)=>({ok:true,text:JSON.stringify({tool_calls:[{name,arguments:args}]})});
const done=summary=>({ok:true,text:JSON.stringify({status:'done',summary,actions:[]})});
(async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'synera-rust-real-'));
 try{
  for(const t of ['Buat dua artboard di Design Studio','Desain layar menu, tanpa kode','Desain saja, jangan membuat file atau html\nCatatan alat: buat file itu'])assert(canvasOnlyTask(t),t);
  for(const t of ['Desain layar lalu tulis menu.html','Desain dan frontend','Buat desain dan simpan file'])assert(!canvasOnlyTask(t),t);
  assert.equal(canvasReport('{"status":"done","summary":"Selesai.","actions":[]}'),'Selesai.');assert.equal(canvasReport('Artboard selesai.'),'Artboard selesai.');for(const t of ['{"tool_calls":[{"name":"read_file"}]}','{"status":"needs_input","summary":"x"}','Warna apa yang bos mau?',''])assert.equal(canvasReport(t),'',t);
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
   // Work that lives only on the canvas ends when the agent reports, with no extra turn.
   i=0;const drawn=await runAgent({...common,task:'Desain layar menu di Design Studio, tanpa kode.',mode:'development',send:async()=>{i++;return i===1?tool('design_create_artboard',{name:'Menu '+service,kind:'mobile'}):done('Artboard Menu selesai.');}});
   assert.equal(drawn.ok,true,drawn.summary);assert.equal(i,2);assert.equal(drawn.summary,'Artboard Menu selesai.');assert.deepEqual(drawn.changed,[]);
   i=0;const both=await runAgent({...common,task:'Desain layar menu lalu buat file menu.html.',mode:'files',send:async()=>{i++;return i===1?tool('design_create_artboard',{name:'Layar '+service,kind:'mobile'}):done('Selesai.');}});
   assert.equal(both.ok,false,'a missing file is never reported as finished');assert(!/\bMuse\b/.test(both.summary)||service==='muse',both.summary);
   // The design handoff mentions images; the page must still be written, and once.
   const plan=JSON.stringify({tool_calls:[{name:'write_file',arguments:{path:'halaman.html',content:'<h1 class="a">Kopi</h1>'}}]}),twice='JSON\n\n{\n\ntool_calls: [\n\n0: {\n\narguments: { … }2 keys\n\n```\n'+plan+'\n```\n\n\n```json\n'+plan+'\n```';
   assert.equal(onePlan(twice),'```json\n'+plan+'\n```');assert.equal(onePlan('Selesai.'),'Selesai.');
   const handoff=await new (require('./design-sync').DesignSync)({}).handoff('x',{});assert(/images/.test(handoff));let writes=0;
   i=0;const page=await runAgent({...common,task:'Create only halaman.html from the canvas. Implement the shared canvas in the project.\n'+handoff,mode:'development',onEvent:e=>{if(e.event==='tool_result'&&e.tool==='write_file')writes++;},send:async()=>{i++;return i===1?{ok:true,text:twice}:done('Halaman selesai.');}});
   assert(page.ok,page.summary);assert.equal(writes,1);assert.deepEqual(page.changed,['halaman.html']);
   i=0;const fromCanvas=await runAgent({...common,task:'Read canvas revision 1 and inspect it. Create only layar.html from it. Do not change any other file.\n'+handoff,mode:'development',send:async()=>{i++;return i===1?tool('design_get_canvas_state',{summary:false}):i===2?tool('write_file',{path:'layar.html',content:'<p>Kopi</p>'}):done('Layar selesai.');}});
   assert(fromCanvas.ok,fromCanvas.summary);assert.equal(i,3,'no extra message to the provider');assert.equal(fromCanvas.summary,'Layar selesai.');assert(fromCanvas.receipts.some(r=>r.op==='read'&&r.ok));
   i=0;const look=await runAgent({...common,task:'Periksa file gambar di proyek ini tanpa mengubah file.',mode:'read-only',send:async()=>{i++;return i===1?tool('list_files',{path:'.'}):done('Tidak ada gambar.');}});
   assert(look.ok,look.summary);assert.deepEqual(look.changed,[]);
   console.log('PASS '+service+' real Muse CLI Rust create, edit, read, read-only enforcement (simulated planner)');
  }
 }finally{fs.rmSync(root,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1});