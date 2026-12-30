'use strict';
// Work done once, before the engine opens any of the owner's files:
// keep the logs small, and keep a copy of the app state when the version changes
// so that going back to the previous version has something to go back to.
const fs=require('fs'),path=require('path'),crypto=require('crypto');
const {loadJson,saveJson}=require('./safe-json');
const LOGS=['detect.log','renderer-diagnostics.log'],MAX_LOG=2*1024*1024,KEEP=3;
function rotateLogs(root,max=MAX_LOG){
 for(const name of LOGS){const file=path.join(root,name);try{if(fs.statSync(file).size>max)fs.renameSync(file,file+'.old');}catch{}}
}
// Tokens stay in their one file; everything else in data is plain app state.
const skip=new Set(['credentials.json']);
function snapshot(root,version,now=new Date()){
 const data=path.join(root,'data'),mark=path.join(data,'app-version.json'),home=path.join(root,'data-snapshots');
 const before=loadJson(mark).value?.version||null;if(before===version)return null;
 let made=null;
 if(fs.existsSync(data)&&fs.readdirSync(data).length){
  const name=now.toISOString().slice(0,19).replace(/[:T]/g,'-')+'-before-'+version,tmp=path.join(home,'.'+crypto.randomUUID());
  try{
   fs.mkdirSync(home,{recursive:true});
   fs.cpSync(data,tmp,{recursive:true,filter:p=>!skip.has(path.basename(p))&&!p.endsWith('.tmp')&&!fs.lstatSync(p).isSymbolicLink()});
   made=path.join(home,name);fs.renameSync(tmp,made);
  }catch(e){fs.rmSync(tmp,{recursive:true,force:true});throw e;}
  const old=fs.readdirSync(home).filter(n=>/^\d{4}-.*-before-/.test(n)).sort();
  for(const n of old.slice(0,Math.max(0,old.length-KEEP)))fs.rmSync(path.join(home,n),{recursive:true,force:true});
 }
 saveJson(mark,{version,before,at:now.toISOString()});return made;
}
function startCare(root,version,log=()=>{}){
 rotateLogs(root);
 try{return snapshot(root,version);}catch(e){log('[Mulai] Salinan data sebelum versi baru gagal: '+String(e.message||e));return null;}
}
// Last line of defence. A forgotten promise is reported and work goes on; an
// uncaught exception leaves unknown state, so the engine stops and the desktop
// host starts a fresh one. Interrupted sends stay unconfirmed, never repeated.
function guardProcess(proc,write,leave=code=>proc.exit(code)){
 const line=(kind,e)=>new Date().toISOString()+' '+kind+': '+String(e?.stack||e?.message||e).slice(0,4000)+'\n';
 let last='',same=0;
 proc.on('unhandledRejection',e=>{const t=line('unhandledRejection',e),key=t.slice(25);if(key===last){if(++same>20)return;}else{last=key;same=0;}write(t);});
 proc.on('uncaughtException',e=>{try{write(line('uncaughtException',e));}finally{leave(70);}});
}
module.exports={startCare,snapshot,rotateLogs,guardProcess};
