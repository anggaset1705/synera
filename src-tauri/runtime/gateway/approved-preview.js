'use strict';
// Owner-approved, job-scoped preview. A provider can select neither a new
// npm script nor a new origin. No shell fallback or implicit script approval.
const net=require('node:net'),{loopback}=require('./workspace');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
function explicitPreview(task){
 // A deliberately narrow owner instruction, not a quoted example or a
 // generated handoff. Ordinary design requests do not authorize execution.
 const lines=String(task||'').split(/\r?\n/);let fenced=false;
 const own=lines.filter(l=>{if(/^\s*(?:```|~~~)/.test(l)){fenced=!fenced;return false}return !fenced;});
 const hits=own.map(l=>/^\s*Preview:\s*npm run (dev|start|preview)\s+at\s+(https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\]):\d{2,5}(?:\/[^\s]*)?)\s*$/i.exec(l)).filter(Boolean);
 if(hits.length!==1||own.some(l=>/\b(?:do not|don't|never|jangan|tanpa|without|no)\s+(?:run|start|launch|execute|jalankan|menjalankan|preview|npm)\b/i.test(l)))return null;
 try{return {script:hits[0][1].toLowerCase(),url:loopback(hits[0][2])}}catch{return null}
}
function approvedSpec({mode,url,preview}={}){
 if(!['development','visual'].includes(mode)||!url||!['dev','start','preview'].includes(preview))return null;
 const u=new URL(loopback(url));return Object.freeze({script:preview,url:u.href,origin:u.origin});
}
function listening(url){
 const u=new URL(url),host=u.hostname.replace(/^\[|\]$/g,''),port=Number(u.port)||(u.protocol==='https:'?443:80);
 return new Promise(resolve=>{const c=net.createConnection({host,port});let done=false;const end=ok=>{if(done)return;done=true;c.destroy();resolve(ok)};c.setTimeout(500);c.once('connect',()=>end(true));c.once('timeout',()=>end(false));c.once('error',()=>end(false));});
}
async function responds(url){try{const r=await fetch(url,{redirect:'manual',signal:AbortSignal.timeout(800)});await r.body?.cancel();return r.ok;}catch{return false}}
class OwnerPreview{
 constructor({spec,tools,allowed=()=>false,timeoutMs=12000}){this.spec=spec;this.tools=tools;this.allowed=allowed;this.timeoutMs=timeoutMs;this.started=false;this.attempted=false;this.tail=Promise.resolve();}
 guard(){if(!this.spec||!this.allowed())throw Error('Owner-approved preview unavailable or job stopped.');}
 checkUrl(value){this.guard();const url=loopback(value);if(new URL(url).origin!==this.spec.origin)throw Error('Preview origin differs from owner approval.');return url;}
 ensure(script){
  const op=this.tail.catch(()=>{}).then(async()=>{
   this.guard();if(script!==this.spec.script)throw Error('Preview script differs from owner approval.');
   if(this.started){if(!this.tools.preview?.pid||this.tools.preview.exitCode!==null||!await responds(this.spec.url))throw Error('Approved preview no longer ready.');this.guard();return {ok:true,url:this.spec.url,script,reused:true};}
   if(this.attempted)throw Error('Preview start already attempted; inspect before retry.');
   if(await listening(this.spec.url))throw Error('Approved preview port already occupied. Choose a free port.');
   this.guard();this.attempted=true;
   const r=await this.tools.queue(()=>{this.guard();return this.tools.startPreview(script)});
   if(!r?.ok)throw Error('Approved preview process failed to start.');
   const end=Date.now()+this.timeoutMs;
   while(Date.now()<end){this.guard();if(!this.tools.preview?.pid||this.tools.preview.exitCode!==null)throw Error('Approved preview process exited.');
    if(await responds(this.spec.url)){this.guard();this.started=true;return {ok:true,url:this.spec.url,script,reused:false};}await wait(250);}
   throw Error('Approved preview did not return HTTP success before timeout.');
  });this.tail=op.catch(()=>{});return op;
 }
}
module.exports={explicitPreview,approvedSpec,OwnerPreview};