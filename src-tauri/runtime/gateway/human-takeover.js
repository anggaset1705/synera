'use strict';
// Bounded, explicit owner handoff. No replay of a started worker. Only
// granular owner edits in SYNERA are adopted; unrecorded drift fails closed.
const fs=require('fs'),path=require('path'),{randomUUID}=require('crypto');
const {relative,hash}=require('./workspace'),{fileProof,canvasDigest,stableCanvasState}=require('./persistent-task');
const copy=x=>JSON.parse(JSON.stringify(x)),digest=x=>hash(JSON.stringify(x));
function scan(root){
 if(path.relative(root,fs.realpathSync(root))!=='')throw Error('Project root changed');
 const rows=[];let bytes=0;
 function walk(dir,prefix){
  for(const e of fs.readdirSync(dir,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name,'en'))){
   const rel=prefix?prefix+'/'+e.name:e.name;relative(rel);
   if(rows.length>=150||e.isSymbolicLink())throw Error('Project outside takeover safety budget');
   const full=path.join(dir,e.name);
   if(e.isDirectory()){rows.push({path:rel,kind:'directory'});walk(full,rel);}
   else if(e.isFile()){
    const size=fs.statSync(full).size;if(size>180000||bytes+size>16*1024*1024)throw Error('Project outside takeover file budget');const b=fs.readFileSync(full);bytes+=b.length;
    if(bytes>16*1024*1024||b.length>180000)throw Error('Project outside takeover file budget');
    rows.push({path:rel,kind:'file',hash:hash(b),bytes:b.length});
   }else throw Error('Unknown filesystem object');
  }
 }
 walk(root,'');return rows;
}
const filesEqual=(a,b)=>digest(a)===digest(b);
const canvasProof=s=>({revision:s.revision,sha256:canvasDigest(s)});
const pureOps=new Set(['read','list','git_status','write','design_get_canvas_state','design_inspect_element']);
const safeEvidence=e=>pureOps.has(e.op)||e.op==='design'&&['design_get_canvas_state','design_inspect_element'].includes(e.path);
const untouched=w=>w.status==='pending'&&!w.startedAt&&!w.checkpoint&&w.rounds===0&&!w.replacement;
const safeReady=w=>w.status==='ready'&&w.checkpoint?.stage==='settled'&&!w.interruptedExecution&&!w.replacement;
function eligible(j){
 return !!(j&&j.safetyPolicy==='shared-root-serial-write'&&j.phase==='work'&&j.plan&&!j.takeover&&j.workers?.some(untouched)&&j.workers.every(w=>untouched(w)||safeReady(w))&&j.failover?.requireCanvas&&!j.failover.history?.length&&!j.branch&&!j.commit&&!j.autoGit&&!j.freeTerminal&&!j.preview&&!j.url&&!j.solo&&!j.directed&&!j.masterState?.attempted&&['development','files'].includes(j.mode)&&(j.evidence||[]).every(safeEvidence)&&!/\b(?:build|compile|kompilasi|test|lint|typecheck|uji|testing|jalankan|run|apk)\b/i.test(j.task));
}
function requestEligible(j){
 return !!(j&&j.safetyPolicy==='shared-root-serial-write'&&j.phase==='work'&&j.plan&&!j.takeover&&j.workers?.some(untouched)&&j.failover?.requireCanvas&&!j.failover.history?.length&&!j.branch&&!j.commit&&!j.autoGit&&!j.freeTerminal&&!j.preview&&!j.url&&!j.solo&&!j.directed&&!j.masterState?.attempted&&['development','files'].includes(j.mode)&&(j.evidence||[]).every(safeEvidence)&&!/\b(?:build|compile|kompilasi|test|lint|typecheck|uji|testing|jalankan|run|apk)\b/i.test(j.task));
}
function begin(j,canvas){
 if(j.status!=='paused'||!eligible(j))throw Error('Takeover requires settled ready workers and at least one never-started worker');
 const rows=scan(j.root),cp=canvasProof(canvas);
 if(cp.revision!==j.recoveryState?.designRevision||cp.sha256!==j.recoveryState?.canvasDigest)throw Error('Design changed before takeover');
 for(const p of j.changed||[]){
  const receipt=[...j.evidence].reverse().find(e=>e.op==='write'&&e.path===p&&e.ok&&e.hash);
  if(!receipt||fileProof(j.root,p).hash!==receipt.hash)throw Error('Previously saved file changed: '+p);
 }
 return {schema:1,id:randomUUID(),status:'owner',at:new Date().toISOString(),baseFiles:rows,currentFiles:copy(rows),baseCanvas:cp,currentCanvas:copy(cp),baseElements:stableCanvasState(canvas).elements.map(e=>({id:e.id,hash:digest(e)})),changes:[],designOps:[],pending:j.workers.filter(untouched).map(w=>w.taskId),ready:j.workers.filter(safeReady).map(w=>w.taskId),preview:null};
}
function assertOwner(j,canvas){
 const t=j.takeover;
 if(!t||t.status!=='owner'||j.status!=='paused'||!filesEqual(scan(j.root),t.currentFiles)||!filesEqual(canvasProof(canvas),t.currentCanvas))throw Error('Owner checkpoint changed outside recorded edits; inspect before return');
 return t;
}
function beforeFile(j,canvas,rel,expectedHash,content){
 const t=assertOwner(j,canvas);relative(rel);
 const row=t.currentFiles.find(f=>f.path===rel&&f.kind==='file');
 if(!row||row.hash!==expectedHash||typeof content!=='string'||Buffer.byteLength(content)>16000||content.includes('\0'))throw Error('Stale editor hash, missing file or owner edit too large');
 const old=fs.readFileSync(path.join(j.root,...relative(rel)));if(old.includes(0)||!Buffer.from(old.toString('utf8'),'utf8').equals(old))throw Error('Owner takeover supports UTF-8 text files only');if(t.changes.length>=12)throw Error('Owner edit history budget reached');
 const distinct=new Set([...t.changes.map(c=>c.path),rel]);if(distinct.size>3)throw Error('At most three edited files per takeover');
 const existing=t.currentFiles.filter(f=>distinct.has(f.path)&&f.path!==rel).reduce((n,f)=>n+f.bytes,0);
 if(existing+Buffer.byteLength(content)>30000)throw Error('Owner handoff text budget reached');
 return row;
}
function recordFile(j,rel,before,after){
 const t=j.takeover,rows=scan(j.root),expected=copy(t.currentFiles);
 const i=expected.findIndex(f=>f.path===rel);
 expected[i]={path:rel,kind:'file',hash:after,bytes:rows.find(f=>f.path===rel)?.bytes};
 if(!filesEqual(rows,expected))throw Error('Unexpected project change during owner save');
 if(before!==after)t.changes.push({path:rel,before,after,at:new Date().toISOString()});
 t.currentFiles=rows;t.preview=null;
}
function recordCanvas(j,before,after,op){
 const t=j.takeover;if(t.designOps.length>=50||t.status!=='owner'||!filesEqual(canvasProof(before),t.currentCanvas)||!filesEqual(scan(j.root),t.currentFiles)||after.revision!==before.revision+1)throw Error('Unexpected canvas change during owner edit');
 t.currentCanvas=canvasProof(after);t.designOps.push({op,from:before.revision,to:after.revision,at:new Date().toISOString()});t.preview=null;
}
function preview(j,canvas){
 const t=assertOwner(j,canvas);
 const changed=t.currentFiles.filter(f=>f.kind==='file'&&t.baseFiles.find(b=>b.path===f.path)?.hash!==f.hash).map(f=>({path:f.path,before:t.baseFiles.find(b=>b.path===f.path)?.hash,after:f.hash,bytes:f.bytes}));
 const old=new Map(t.baseElements.map(e=>[e.id,e.hash])),now=new Map(stableCanvasState(canvas).elements.map(e=>[e.id,digest(e)]));
 const elements={added:[...now.keys()].filter(k=>!old.has(k)).length,removed:[...old.keys()].filter(k=>!now.has(k)).length,modified:[...now.keys()].filter(k=>old.has(k)&&old.get(k)!==now.get(k)).length};
 const data={takeoverId:t.id,jobId:j.id,files:changed,canvasBefore:t.baseCanvas,canvasAfter:t.currentCanvas,elements,designOperations:t.designOps.map(x=>({op:x.op,from:x.from,to:x.to})),pending:t.pending,ready:t.ready};
 return {...data,digest:digest(data)};
}
function adopt(j,canvas,approved){
 const t=assertOwner(j,canvas),p=preview(j,canvas);if(!canvas.artboards.length||!canvas.elements.length)throw Error('Owner design must retain a saved artboard and element');
 if(!approved||t.preview?.digest!==approved||p.digest!==approved)throw Error('Preview changed; review owner diff again');
 if(!j.workers.every(w=>t.pending.includes(w.taskId)?untouched(w):t.ready.includes(w.taskId)&&safeReady(w)))throw Error('Worker checkpoint changed');
 for(const f of p.files){
  j.changed=[...new Set([...j.changed,f.path])];
  j.evidence.push({name:'Owner',reviewer:false,op:'write',path:f.path,ok:true,hash:f.after,provenance:'owner-takeover',takeoverId:t.id});
 }
 j.recoveryState.allowed=false;j.recoveryState.boundary=null;j.recoveryState.ownerPaused=false;j.recoveryState.shutdownRequested=false;j.recoveryState.interrupted=false;
 j.recoveryState.designRevision=p.canvasAfter.revision;j.recoveryState.canvasDigest=p.canvasAfter.sha256;
 j.failover.allowed=false;j.failover.designRevision=p.canvasAfter.revision;
 t.status='returning';t.approved=p;t.returnedAt=new Date().toISOString();
 return p;
}
function protectedFiles(j,canvas){
 const t=j.takeover;if(!t||!['returning','returned'].includes(t.status)||!filesEqual(canvasProof(canvas),t.currentCanvas))throw Error('Owner canvas checkpoint changed');
 const rows=scan(j.root),map=new Map(rows.map(f=>[f.path,f]));
 for(const f of t.currentFiles)if(!filesEqual(f,map.get(f.path)))throw Error('Protected owner or existing project file changed: '+f.path);
 for(const receipt of j.evidence.filter(e=>e.provenance==='return-agent'&&e.takeoverId===t.id&&e.op==='write'&&e.ok)){if(map.get(receipt.path)?.hash!==receipt.hash)throw Error('Returned agent file changed or missing: '+receipt.path);}
 for(const f of rows){
  if(t.currentFiles.some(x=>x.path===f.path))continue;
  if(f.kind==='directory'){if(!rows.some(x=>x.kind==='file'&&x.path.startsWith(f.path+'/')))throw Error('Unexpected directory');continue;}
  const r=[...j.evidence].reverse().find(e=>e.op==='write'&&e.ok&&e.path===f.path&&e.hash===f.hash&&e.takeoverId===t.id&&e.provenance==='return-agent');
  if(!r)throw Error('Unexpected file after return: '+f.path);
 }
 return true;
}
function rejectUnsettledRequest(j){
 if(!j?.takeoverRequested||j.takeover||!['paused','blocked'].includes(j.status)||eligible(j))return false;
 j.takeoverRequested=false;
 j.takeoverRequestFailure={at:new Date().toISOString(),reason:'Owner takeover could not reach a safe worker boundary. Inspect the retained checkpoint; no task was replayed.',workers:(j.workers||[]).filter(w=>!untouched(w)&&!safeReady(w)).map(w=>({taskId:w.taskId,name:w.name,status:w.status,providerCode:w.providerCode||null}))};
 if(j.recoveryState){j.recoveryState.ownerPaused=true;j.recoveryState.boundary=null;}
 return true;
}
function view(j){
 const t=j?.takeover;if(!t)return {failure:j?.takeoverRequestFailure||null,requested:!!j?.takeoverRequested,canRequest:!j?.takeoverRequested&&j?.status==='running'&&requestEligible(j),canBegin:j?.status==='paused'&&eligible(j)};
 return {id:t.id,status:t.status,changes:t.changes.length,designEdits:t.designOps.length,preview:t.preview||null,approved:t.approved||null};
}
module.exports={rejectUnsettledRequest,scan,canvasProof,eligible,requestEligible,begin,assertOwner,beforeFile,recordFile,recordCanvas,preview,adopt,protectedFiles,view,untouched};