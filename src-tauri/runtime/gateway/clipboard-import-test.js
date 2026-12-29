'use strict';
const assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),os=require('os'),crypto=require('crypto');
const {AttachmentStore,MAX_FILE}=require('./attachments'),{ClipboardImport}=require('./clipboard-import');
const {sendMessage}=require('./chat-transport');
(async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'synera-clipboard-'));
 try{
 const store=new AttachmentStore(root),imp=new ClipboardImport(store);
 const text=Buffer.from('kode asli\r\n  console.log("Halo");\n'.repeat(14000)+'UNICODE \u00e9 \u2603 \ud83d\ude80');
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR42mP4DwABAQEAG7buVgAAAABJRU5ErkJggg==','base64');
 const {id}=await imp.begin({files:[{name:'pasted.txt',size:text.length},{name:'screenshot.png',size:png.length}]});
 await assert.rejects(()=>imp.finish(id),/Incomplete/);
 await assert.rejects(()=>imp.chunk({id,index:0,offset:1,data:'YQ=='}),/Invalid/);
 for(const [index,b] of [text,png].entries())for(let offset=0;offset<b.length;){const chunk=b.subarray(offset,offset+262144);const r=await imp.chunk({id,index,offset,data:chunk.toString('base64')});offset=r.offset;}
 const r=await imp.finish(id);assert.equal(r.files.length,2);assert.equal(r.files[1].kind,'image');assert.deepEqual(fs.readFileSync(store.resolve([r.files[0].id])[0].path),text);assert.deepEqual(fs.readFileSync(store.resolve([r.files[1].id])[0].path),png);
 assert.equal(new AttachmentStore(root).resolve([r.files[0].id])[0].size,text.length);
 const pending=await imp.begin({files:[{name:'../NUL.txt',size:10}]});await imp.abort(pending.id);assert.equal(imp.jobs.size,0);await assert.rejects(()=>imp.begin({files:[{name:'large',size:MAX_FILE+1}]}),/Maximum/);
 for(const provider of ['muse','gemini','chatgpt','claude']){
 let sent=false,uploaded=false;
 const adapter={service:{id:provider},sel:{composer:[],send:[],stop:[]}};
 const session={evaluate:async expr=>{const a=expr.match(/,"(probe|fill|send)",/)?.[1];if(a==='fill'){assert(uploaded);return{ok:true}}if(a==='send'){sent=true;return{ok:true}}return{composer:true,generating:false,composerText:'',userCount:sent?2:1,userText:sent?'read test':'',count:1}},uploadAttachments:async files=>{assert.deepEqual(fs.readFileSync(files[0].path),text);assert.deepEqual(fs.readFileSync(files[1].path),png);uploaded=true}};
 const result=await sendMessage(adapter,session,'read test',{attachments:store.resolve(r.files.map(f=>f.id)),delay:async()=>{}});assert.equal(result.prompt,'read test');assert(sent);
 sent=false;session.uploadAttachments=async()=>{throw Error('UPLOAD_REJECTED')};await assert.rejects(()=>sendMessage(adapter,session,'read test',{attachments:store.resolve([r.files[0].id]),delay:async()=>{}}),/UPLOAD_REJECTED/);assert(!sent);
 console.log('PASS '+provider+' exact attachment bytes, upload before send, rejection prevents send (controlled adapter)');
 }
 const {uploadViaInput}=require('./attachments'),{EventEmitter}=require('events');
 const files=store.resolve(r.files.map(f=>f.id)),dbg=new EventEmitter(),batches=[],observations=[];
 let current=0,detached=false;
 dbg.isAttached=()=>false;dbg.attach=()=>{};dbg.detach=()=>{detached=true};
 dbg.sendCommand=async(method,args)=>{
  if(method==='Runtime.evaluate')return {result:{objectId:'input-'+current}};
  if(method==='DOM.setFileInputFiles'){batches.push(args.files);current++}
  return {};
 };
 await uploadViaInput({debugger:dbg},files,batch=>{assert.equal(batch.length,1);return 'input'},async names=>{if(!names)return {pending:false};observations.push(names.slice());return {confirmed:true,loading:false}},async()=>false,[[files[1]],[files[0]]]);
 assert.deepEqual(batches,[[files[1].path],[files[0].path]]);
 assert.deepEqual(observations,[[files[1].name],[files[1].name],[files[1].name,files[0].name],[files[1].name,files[0].name]]);
 assert(detached);console.log('PASS split media/document inputs; cumulative verification of all files before message');
 await assert.rejects(()=>uploadViaInput({debugger:dbg},files,()=>'',async()=>({pending:false}),async()=>false,[[files[0]],[files[0]]]),/Rencana upload/);
 console.log('PASS staged clipboard import, Unicode and CRLF, image metadata, persistence, limits, abort and incomplete upload');
 }finally{fs.rmSync(root,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exitCode=1});
