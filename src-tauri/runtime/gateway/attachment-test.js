'use strict';

const assert=require('node:assert/strict');

const fs=require('node:fs');

const os=require('node:os');

const path=require('node:path');

const {EventEmitter}=require('node:events');

const {AttachmentStore,MAX_FILE,safeName,allowedMediaURL,uploadViaInput,downloadAttachment}=require('./attachments');

const {planRelayWave}=require('./routing');

const {sendMessage,isNewReply}=require('./chat-transport');

async function main(){

  const temp=await fs.promises.mkdtemp(path.join(os.tmpdir(),'kantor-media-'));

  try{

    const src=path.join(temp,'test.txt');await fs.promises.writeFile(src,'hello');

    const store=new AttachmentStore(path.join(temp,'store'));

    const [file]=await store.import([src]);

    assert.equal(file.name,'test.txt');assert.equal(file.size,5);assert.equal(file.preview,null);

    assert.equal(await fs.promises.readFile(store.resolve([file.id])[0].path,'utf8'),'hello');

    assert.throws(()=>store.resolve(['unknown']),/tidak ditemukan/);

    assert.throws(()=>store.resolve([file.id,file.id]),/Maksimal/);

    await assert.rejects(()=>store.import([src,src,src,src,src,src]),/1–5/);

    const big=path.join(temp,'large.dat');await fs.promises.writeFile(big,'x');await fs.promises.truncate(big,MAX_FILE+1);

    await assert.rejects(()=>store.import([big]),/50 MB/);

    assert.equal(safeName('../a:b.pdf'),'a_b.pdf');assert.equal(safeName('NUL.txt'),'_NUL.txt');

    const png=path.join(temp,'test.png');await fs.promises.writeFile(png,Buffer.from('89504e470d0a1a0a','hex'));

    const [image]=await store.import([png]);assert.equal(image.kind,'image');assert.match(image.preview,/^file:/);

    const captured=await store.capture({downloadAttachment:async(_m,p)=>fs.promises.writeFile(p,'video')},[{name:'hasil.mp4',kind:'video',url:'https://chatgpt.com/media.mp4'}]);

    assert.equal(captured.files[0].kind,'video');assert.equal(captured.warnings.length,0);

    const failed=await store.capture({downloadAttachment:async()=>{throw Error('failed');}},[{name:'bad.zip',kind:'file',url:'https://chatgpt.com/bad.zip'}]);

    assert.equal(failed.files.length,0);assert.equal(failed.warnings.length,1);

    assert(allowedMediaURL('chatgpt','https://files.oaiusercontent.com/a','https://chatgpt.com/c/a'));

    assert(allowedMediaURL('chatgpt','blob:https://chatgpt.com/id','https://chatgpt.com/c/a'));

    assert(!allowedMediaURL('chatgpt','https://evil.example/a','https://chatgpt.com/c/a'));

    assert(!allowedMediaURL('chatgpt','file:///C:/secret','https://chatgpt.com/c/a'));

    assert(!allowedMediaURL('chatgpt','https://chatgpt.com.evil.example/a','https://chatgpt.com/c/a'));

    assert(!allowedMediaURL('chatgpt','https://chatgpt.com/a','https://evil.example/c'));

    const roster=[{id:'aldo',name:'Aldo'},{id:'roland',name:'Roland'},{id:'soukle',name:'Soukle'}];

    const jobs=planRelayWave([{ok:true,name:'Soukle',text:'@Aldo cek ini',files:[file]}],roster,new Set());

    assert.equal(jobs.length,1);assert.equal(jobs[0].dest.id,'aldo');assert.deepEqual(jobs[0].messages[0].files,[file]);

    assert(isNewReply({text:'',media:[{url:'https://chatgpt.com/vid'}],count:2},{text:'',media:[],count:1},'buat video'));

    const dbg=new EventEmitter();let uploadCalls=0,detached=false;

    dbg.isAttached=()=>false;dbg.attach=()=>{};dbg.detach=()=>{detached=true;};

    dbg.sendCommand=async(method,args)=>{if(method==='Runtime.evaluate')return {result:{objectId:'obj'}};if(method==='DOM.setFileInputFiles'){uploadCalls++;assert.equal(args.files.length,1);}return {};};

    await uploadViaInput({debugger:dbg},store.resolve([file.id]),()=> 'document.querySelector("input")',async(names)=>names?{confirmed:true,loading:false}:{pending:false},async()=>false);

    assert.equal(uploadCalls,1);assert(detached);

    await assert.rejects(()=>uploadViaInput({debugger:dbg},store.resolve([file.id]),()=>'',async()=>({pending:true}),async()=>{}),/lampiran\/draf/);

    let uploaded=false,actions=[];

    const adapter={service:{id:'chatgpt'},sel:{composer:[],send:[],stop:[]}};

    const session={evaluate:async expr=>{const m=expr.match(/,"(probe|fill|send)",/);const action=m?.[1];actions.push(action);if(action==='fill'){assert(uploaded);return {ok:true};}if(action==='send')return {ok:true};return {composer:true,generating:false,composerText:'',userCount:actions.includes('send')?2:1,userText:actions.includes('send')?'lihat':'',count:1};},uploadAttachments:async files=>{assert.equal(files.length,1);uploaded=true;}};

    const sent=await sendMessage(adapter,session,'lihat',{attachments:store.resolve([file.id]),delay:async()=>{}});

    assert.equal(sent.prompt,'lihat');assert(uploaded);

    const wc={session:new EventEmitter(),getURL:()=> 'https://chatgpt.com/c/1'};

    wc.downloadURL=(url)=>{const d=new EventEmitter();d.getURLChain=()=>[url];d.getFilename=()=> 'image.png';d.getTotalBytes=()=>10;d.getReceivedBytes=()=>10;d.setSavePath=p=>assert.equal(p,src);d.cancel=()=>{};wc.session.emit('will-download',{},d,wc);d.emit('done',{},'completed');};

    await downloadAttachment(wc,'chatgpt',{url:'https://chatgpt.com/image.png',name:'image.png',kind:'image'},src);

    await assert.rejects(()=>downloadAttachment(wc,'chatgpt',{url:'https://evil.example/image.png'},src),/tidak didukung/);

    console.log('PASS attachment import, limit, preview, relay, verified upload, download, URL safety and media-only reply');

  }finally{await fs.promises.rm(temp,{recursive:true,force:true});}

}

main().catch(e=>{console.error(e);process.exitCode=1;});
