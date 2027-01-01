'use strict';
// Crash-safe checkpoint projection. Do not store provider text, commands,
// credentials or tool payloads here. A native child can die between its
// tool events; an in-flight checkpoint is evidence, never replay authority.
const fs=require('fs'),path=require('path'),crypto=require('crypto');
const {relative,hash}=require('./workspace');
const {safeCode}=require('./task-recovery');
const clone=x=>JSON.parse(JSON.stringify(x));
function atomicSave(file,value){
 fs.mkdirSync(path.dirname(file),{recursive:true});const tmp=file+'.'+crypto.randomUUID()+'.tmp';let fd;
 try{fd=fs.openSync(tmp,'wx',0o600);fs.writeFileSync(fd,JSON.stringify(value,null,2));fs.fsyncSync(fd);fs.closeSync(fd);fd=undefined;require('./atomic-replace').replaceFile(tmp,file);}
 finally{if(fd!==undefined)fs.closeSync(fd);try{fs.unlinkSync(tmp)}catch(e){if(e.code!=='ENOENT')throw e}}
}
function fileProof(root,rel){
 const parts=relative(rel);let p=root;
 if(path.relative(root,fs.realpathSync(root))!=='')throw Error('Root changed');
 for(const part of parts){p=path.join(p,part);if(fs.lstatSync(p).isSymbolicLink())throw Error('Linked checkpoint path');if(path.relative(root,fs.realpathSync(p)).startsWith('..'+path.sep)||path.relative(root,fs.realpathSync(p))==='..')throw Error('Path changed');}
 const s=fs.statSync(p);if(!s.isFile()||s.size>180000)throw Error('Checkpoint file unavailable or too large');
 return {path:rel,hash:hash(fs.readFileSync(p)),bytes:s.size};
}
const fileOps=new Set(['write_file','edit_file']);
const safeTool=t=>typeof t==='string'&&/^[a-z_]{1,60}$/.test(t)?t:'unknown';
function begin(worker){if(worker.checkpoint)worker.checkpointHistory=[...(worker.checkpointHistory||[]),clone(worker.checkpoint)].slice(-4);worker.checkpoint={schema:1,attempt:crypto.randomUUID(),stage:'starting',seq:0,events:[],writes:[],pending:null,at:new Date().toISOString()};return worker.checkpoint}
function record(worker,root,event){
 const c=worker.checkpoint;if(!c||c.schema!==1)throw Error('Worker checkpoint missing');
 const type=event.kind,tool=safeTool(event.tool),rel=String(event.path||'').replace(/\\/g,'/');let item={seq:++c.seq,kind:type,at:new Date().toISOString()};
 if(type==='provider_start'){c.stage='provider_wait';}
 else if(type==='provider_result'){c.stage=event.ok?'provider_reply':'provider_failed';item.ok=event.ok===true;item.code=safeCode(event.code);}
 else if(type==='native_dispatch'){c.stage='native_inflight';}
 else if(type==='tool_start'){c.stage='tool_inflight';c.pending={tool,seq:item.seq};if(fileOps.has(tool)){try{relative(rel);c.pending.path=rel;}catch{}}item.tool=tool;}
 else if(type==='tool_result'){
  c.stage='tool_observed';item.tool=tool;item.ok=event.ok===true;
  if(fileOps.has(tool)&&item.ok){try{const p=fileProof(root,rel||(c.pending?.tool===tool?c.pending.path:''));item.file=p;c.writes=c.writes.filter(x=>x.path!==p.path);c.writes.push({...p,seq:item.seq});}catch{item.unverifiedFile=true;c.unverifiedFile=true}}
  c.pending=null;
 }else if(type==='settled'){c.stage='settled';c.pending=null;item.ok=event.ok===true;}
 else throw Error('Unknown checkpoint event');
 c.events.push(item);if(c.events.length>200)c.events.shift();c.at=item.at;return item;
}
function recoverInterrupted(job){
 if(job?.safetyPolicy!=='shared-root-serial-write'||!job.recoveryState)return false;
 if(!['running','paused'].includes(job.status))return false;
 const state=job.recoveryState;
 if(job.status==='running'||state.shutdownRequested){
  state.interrupted=true;state.interruptedAt=new Date().toISOString();
  for(const w of job.workers||[]){
   if(w.status==='running'||w.status==='pending'&&(w.startedAt||w.rounds>0||w.checkpoint)){
    w.status='blocked';w.providerCode='INTERRUPTED_EXECUTION';w.report='Execution interrupted inside a worker. Saved observations retained; inspect actual files and original provider before starting another task.';w.interruptedExecution=true;
   }
  }
  return true;
 }
 return false;
}
// Only a small bounded non-Git workspace is eligible for unattended restart.
// Manifest hashes are never sent to a provider except existing file receipts.
function manifest(root){
 const entries=[];let bytes=0;
 if(path.relative(root,fs.realpathSync(root))!=='')throw Error('Root changed');
 function scan(dir,prefix){
  for(const e of fs.readdirSync(dir,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name,'en'))){
   if(entries.length>=300)throw Error('Recovery manifest too large');
   const rel=prefix?prefix+'/'+e.name:e.name;relative(rel);
   const full=path.join(dir,e.name);if(e.isSymbolicLink())throw Error('Linked recovery path');
   if(e.isDirectory()){entries.push([rel,'directory']);scan(full,rel);}
   else if(e.isFile()){const s=fs.statSync(full);bytes+=s.size;if(bytes>16*1024*1024||s.size>2*1024*1024)throw Error('Recovery manifest too large');entries.push([rel,hash(fs.readFileSync(full))]);}
   else throw Error('Unknown filesystem object');
  }
 }
 scan(root,'');return hash(JSON.stringify(entries));
}
function boundaryCandidate(j){
 return !!(j?.recoveryState?.allowed&&j.safetyPolicy==='shared-root-serial-write'&&j.phase==='work'&&j.plan&&j.workers?.some(w=>w.status==='pending')&&j.workers.every(w=>w.status==='ready'&&w.checkpoint?.stage==='settled'||w.status==='pending'&&!w.startedAt&&w.rounds===0&&!w.checkpoint&&!w.replacement)&&['files','development','read-only'].includes(j.mode)&&(j.evidence||[]).every(e=>['read','list','git_status','write','design_get_canvas_state','design_inspect_element'].includes(e.op)||e.op==='design'&&['design_get_canvas_state','design_inspect_element'].includes(e.path))&&!j.branch&&!j.commit&&!j.autoGit&&!j.freeTerminal&&!j.url&&!j.preview&&!j.solo&&!j.directed&&!j.failover?.history?.length&&!j.recoveryState.ownerPaused);
}
function specHash(j){
 return hash(JSON.stringify({id:j.id,root:j.root,task:j.task,mode:j.mode,members:j.members,plan:j.plan,reviewer:j.reviewer,orchestrator:j.orchestrator,designRevision:j.recoveryState?.designRevision,canvasDigest:j.recoveryState?.canvasDigest,workers:j.workers.map(w=>({taskId:w.taskId,name:w.name,assignment:w.assignment,acceptance:w.acceptance,assignedMode:w.assignedMode,dependsOn:w.dependsOn}))}));
}
function rememberBoundary(j){
 if(!boundaryCandidate(j)){if(j.recoveryState)j.recoveryState.boundary=null;return false;}
 try{j.recoveryState.boundary={manifest:manifest(j.root),spec:specHash(j),ready:j.workers.filter(w=>w.status==='ready').map(w=>w.taskId),pending:j.workers.filter(w=>w.status==='pending').map(w=>w.taskId),at:new Date().toISOString()};return true;}
 catch{j.recoveryState.boundary=null;return false;}
}
function canContinue(j){
 const s=j?.recoveryState,b=s?.boundary;
 if(!s?.interrupted||s.attempts!==0||!b||!boundaryCandidate(j)||j.status!=='paused')return false;
 if(JSON.stringify(b.ready)!==JSON.stringify(j.workers.filter(w=>w.status==='ready').map(w=>w.taskId))||JSON.stringify(b.pending)!==JSON.stringify(j.workers.filter(w=>w.status==='pending').map(w=>w.taskId)))return false;
 try{return specHash(j)===b.spec&&manifest(j.root)===b.manifest&&(j.changed||[]).every(rel=>{const p=[...j.evidence].reverse().find(x=>x.op==='write'&&x.path===rel&&x.ok&&x.hash);return !!p&&fileProof(j.root,rel).hash===p.hash;});}catch{return false;}
}
 // Design reads update presence, activity and lock expiry without changing
 // editable content. The semantic proof covers all actual design fields,
 // including full text/assets/history; only ephemeral presence and the comments about the design are excluded.
function stableCanvasState(state){
 const s=clone(state);delete s.activity;delete s.cursors;delete s.redoCount;delete s.comments;
 for(const el of s.elements||[]){delete el.lockedBy;delete el.lockExpiresAt;}
 return s;
}
function canvasDigest(state){return hash(JSON.stringify(stableCanvasState(state)))}
function handoffState(canvas){return require('./design-job').compactState({state:()=>stableCanvasState(canvas.state())})}
module.exports={stableCanvasState,canvasDigest,handoffState,atomicSave,begin,record,fileProof,recoverInterrupted,manifest,boundaryCandidate,rememberBoundary,canContinue};