'use strict';
// Small app-state files (rooms, permissions, conversations, preferences).
// A damaged file must never look like an empty one: the next save would erase
// what is left of the owner's data. So every good version keeps a twin
// (<file>.bak); a damaged file is set aside untouched and the twin takes over.
const fs=require('fs'),path=require('path'),crypto=require('crypto');
const {replaceFile}=require('./atomic-replace');
const notices=[];
const parse=text=>JSON.parse(text.replace(/^\uFEFF/,''));
const usable=(v,ok)=>v!==null&&typeof v==='object'&&(!ok||ok(v));
const wait=ms=>Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,ms);
function readText(file){
 for(let i=1;;i++)try{return fs.readFileSync(file,'utf8');}
 catch(e){if(!['EPERM','EACCES','EBUSY'].includes(e.code)||i>=8)throw e;wait(25*i);}
}
function put(file,text,mode){
 fs.mkdirSync(path.dirname(file),{recursive:true});
 const tmp=file+'.'+crypto.randomUUID()+'.tmp';let fd;
 try{fd=fs.openSync(tmp,'wx',mode);fs.writeFileSync(fd,text);fs.fsyncSync(fd);fs.closeSync(fd);fd=undefined;replaceFile(tmp,file);}
 finally{if(fd!==undefined)fs.closeSync(fd);fs.rmSync(tmp,{force:true});}
}
function twin(file,text,mode){try{put(file+'.bak',text,mode);}catch{/* the main file is already safe */}}
// Returns {value, state}: ok | missing | restored | lost.
function loadJson(file,{check,backup=true,mode=0o666}={}){
 let text=null;
 try{text=readText(file);}catch(e){if(e.code==='ENOENT')return {value:null,state:'missing'};}
 if(text!==null)try{const value=parse(text);if(usable(value,check)){
  // An older app version saves without a twin, so the twin is renewed here.
  if(backup){let old=null;try{old=fs.readFileSync(file+'.bak','utf8');}catch{}if(old!==text)twin(file,text,mode);}
  return {value,state:'ok'};
 }}catch{}
 const kept=file+'.damaged-'+new Date().toISOString().replace(/[:.]/g,'-');let saved=false;
 try{fs.copyFileSync(file,kept,fs.constants.COPYFILE_EXCL);saved=true;}catch{}
 let value=null,state='lost';
 if(backup)try{const t=readText(file+'.bak'),v=parse(t);if(usable(v,check)){value=v;state='restored';put(file,t,mode);}}catch{}
 // Without a copy the damaged original stays where it is, out of the way of saves.
 if(!saved&&state==='lost')try{fs.renameSync(file,kept);}catch{}
 notices.push({at:new Date().toISOString(),file:path.basename(file),state,kept:saved?path.basename(kept):null});
 try{global.__kantorLog?.('[Data] '+path.basename(file)+' rusak: '+(state==='restored'?'dipulihkan dari salinan terakhir':'tidak ada salinan, dimulai kosong')+'; file asli disimpan');}catch{}
 return {value,state};
}
function saveJson(file,value,{backup=true,mode=0o666,indent=2}={}){
 const text=JSON.stringify(value,null,indent);if(text===undefined)throw Error('Nothing to save');
 put(file,text,mode);if(backup)twin(file,text,mode);
}
const takeNotices=()=>notices.splice(0);
// Async derived-data commits. Same atomic replace and fsync protocol as
// synchronous critical state, but sharing violations never block the event loop.
const asyncWriters=new Map(),delay=ms=>new Promise(r=>setTimeout(r,ms));
async function putAsync(file,text,mode){
 await fs.promises.mkdir(path.dirname(file),{recursive:true});
 const tmp=file+'.'+crypto.randomUUID()+'.tmp';let handle;
 try{
  handle=await fs.promises.open(tmp,'wx',mode);await handle.writeFile(text);await handle.sync();await handle.close();handle=null;
  for(let i=1;;i++){try{await fs.promises.rename(tmp,file);break;}catch(e){if(!['EPERM','EACCES','EBUSY'].includes(e.code)||i>=12)throw e;await delay(Math.min(20*i,200));}}
 }finally{if(handle)await handle.close().catch(()=>{});await fs.promises.rm(tmp,{force:true}).catch(()=>{});}
}
function saveJsonAsync(file,value,{backup=true,mode=0o666,indent=0}={}){
 const text=JSON.stringify(value,null,indent);if(text===undefined)return Promise.reject(Error('Nothing to save'));
 const key=path.resolve(file),prior=asyncWriters.get(key)||Promise.resolve();
 const next=prior.catch(()=>{}).then(async()=>{await putAsync(key,text,mode);if(backup)try{await putAsync(key+'.bak',text,mode);}catch(e){try{global.__kantorLog?.('[Data] Async backup unavailable: '+path.basename(key));}catch{}}});
 asyncWriters.set(key,next);return next.finally(()=>{if(asyncWriters.get(key)===next)asyncWriters.delete(key);});
}
module.exports={loadJson,saveJson,saveJsonAsync,takeNotices};
