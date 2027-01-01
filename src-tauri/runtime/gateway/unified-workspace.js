'use strict';
// A single room-scoped task identity, persisted before dispatch. The design
// and development engines execute serially; a failed/uncertain stage never
// advances or silently restarts. Checkpoint data is not provider history.
const fs=require('fs'),path=require('path'),{randomUUID,createHash}=require('crypto');
const {roomName,roomKey,isGroupRoom}=require('./rooms');
const {compactState,designDigest}=require('./design-job');const {explicitPreview}=require('./approved-preview');const {classifyFailure}=require('./task-recovery');const {explicitArtboard}=require('./design-followup');
const copy=v=>JSON.parse(JSON.stringify(v));
const active=new Set(['design','handoff','development']);
const errText=e=>String(e?.message||e).slice(0,600);
const roleDesign=m=>!/\b(?:qa|review|tester|quality)\b/i.test(m.role||'')&&/\b(?:ui|ux|designer|design|desain|figma)\b/i.test(m.role||'');
const roleMaster=m=>String(m.service||'').trim().toLowerCase()==='muse'&&/\bmaster\s+orchestrator\b/i.test(m.role||'');
const roleDev=m=>/\b(?:front[- ]?end|fronted|back[- ]?end|backned|backed|developer|programmer|engineer|full[- ]?stack|coding|devops)\b/i.test(m.role||'');
function classifyUnified(text){
 const raw=String(text||'').trim();
 const cmd=/^\/(?:design|desain|unified|terpadu)\s+/i.exec(raw);
 if(cmd)return {kind:/unified|terpadu/i.test(cmd[0])?'integrated':'design',task:raw.slice(cmd[0].length).trim(),explicit:true};
 if(/^(?:apa(?:kah)?|bagaimana|gimana|kenapa|how|what|can|could)\b/i.test(raw)||/\b(?:jangan|tanpa|without|do not|don't|no)\s+(?:desain|design|ui|ux)\b/i.test(raw))return null;
 // "Tanpa kode" asks for the design alone; it is not a reason to skip it.
 const CODE='(?:(?:implement(?:ieren|iere|ing)?|write|create|buat(?:kan)?|tulis)\\s+(?:matching\\s+)?(?:html|css|javascript|typescript|js|jsx|tsx|index\\.html|styles\\.css|app\\.js)|front[- ]?end|back[- ]?end|coding|kode|source code|code|html|css|javascript|typescript|js|jsx|tsx)',NO_CODE=new RegExp("\\b(?:jangan|tanpa|without|do not|don't|no)\\s+"+CODE+"(?:\\s*(?:,|/|dan|atau|and|or)\\s*"+CODE+")*\\b",'gi');
 const wanted=raw.replace(NO_CODE,' '),noCode=wanted!==raw||/\b(?:(?:desain|design)\s+(?:saja|aja|only)|(?:hanya|only)\s+(?:desain|design))\b/i.test(raw);
 if(!/^(?:@\S+[\s,:]+)*(?:(?:tolong|coba|please)\s+)?desain(?:kan)?\b/i.test(raw)&&!/\b(?:buat(?:kan)?|bikin(?:kan)?|kerjakan|garap|rancang|revisi|perbaiki|create|build|design|implement)\b/i.test(raw))return null;
 const design=/\b(?:ui\s*\/\s*ux|ui|ux|design studio|desain (?:website|web|app|aplikasi|ui|tampilan)|wireframe|artboard|prototype|prototipe)\b/i.test(raw);
 const code=/\b(?:front[- ]?end|back[- ]?end|source code|coding|implementasi|implementation|implementasikan)\b/i.test(wanted)||/\b(?:implement|implements|implementing|implementieren|implementiere|umsetzen|erstelle|write|create|buat(?:kan)?|tulis)\b[^.!?\r\n]{0,100}\b(?:html|css|javascript|typescript|js|jsx|tsx|index\.html|styles\.css|app\.js|source code|kode)\b/i.test(wanted);
 if(noCode)return !code&&(design||/\b(?:desain(?:kan)?|design)\b/i.test(raw))?{kind:'design',task:raw,explicit:false}:null;
 if(design&&code)return {kind:'integrated',task:raw,explicit:false};
 // Natural design-only routing requires explicit canvas or artboard language.
 if(design&&/\b(?:design studio|artboard|wireframe|prototipe|prototype)\b/i.test(raw)&&!code)return {kind:'design',task:raw,explicit:false};
 return null;
}
function selectTeam({room,roster,mentions=[],kind}){
 const connected=roster.filter(m=>m.connected===true);
 const selected=mentions.length?connected.filter(m=>mentions.some(n=>(n.accountId||n.id||n.name)===(m.accountId||m.id||m.name))):connected;
 if(!selected.length)throw Error('No connected agent in this room');
 if(!isGroupRoom(room)){
  if(selected.length!==1)throw Error('DM must use its own connected agent');
  return {design:selected,development:selected};
 }
 const masters=selected.filter(roleMaster),designers=selected.filter(m=>roleDesign(m)&&!roleMaster(m));
 const others=mentions.length>1?selected.filter(m=>!roleMaster(m)):[],named=others.some(roleDesign)||!others.some(m=>/\b(?:qa|review|tester|quality)\b/i.test(m.role||''))?others.filter(m=>!/\b(?:qa|review|tester|quality)\b/i.test(m.role||'')):others,planner=masters.length?masters:connected.filter(roleMaster);
 let design;
 if(mentions.length===1||selected.length===1)design=selected;
 // The owner named several agents for a design: each of them designs, and the
 // room's one Master plans and reviews them.
 else if(kind==='design'&&named.length>1&&planner.length===1)design=[planner[0],...named];
 else if(kind==='design'&&named.length===1&&masters.length===1)design=[masters[0],...named];
 else if(designers.length===1)design=masters.length===1?[masters[0],designers[0]]:designers;
 else if(designers.length>1&&masters.length===1)design=[masters[0],...designers];
 else throw Error('Select a UI/UX agent and one Muse Master for a multi-agent design');
 if(design.length>8)throw Error('Select at most eight design agents');
 if(kind==='integrated'&&!selected.some(roleDev))throw Error('Select a connected frontend/development agent');
 const reviewers=selected.filter(m=>!roleMaster(m)&&/\b(?:qa|review|tester|quality)\b/i.test(m.role||''));
 const development=kind==='integrated'?selected.filter(m=>roleDev(m)||roleMaster(m)||reviewers.includes(m)):selected;
 if(kind==='integrated'&&development.length>1&&!development.some(m=>roleDev(m)&&!reviewers.includes(m)&&!roleMaster(m)))throw Error('A separate implementer is required.');
 return {design,development};
}
class UnifiedWorkspace{
 constructor({dir,canvasFor,designStart,designResume,designStop,codeStart,codePause,codeResume,codeRecover,codeStatus,preflight,autoRecoveryEnabled=()=>false,masterEnabled=()=>false,codeNote=()=>'',notify=()=>{},onError=()=>{}}){
  Object.assign(this,{dir,canvasFor,designStart,designResume,designStop,codeStart,codePause,codeResume,codeRecover,codeStatus,preflight,autoRecoveryEnabled,masterEnabled,codeNote,notify,onError});this.runs=new Map();this.inflight=new Set();this.resumeTransitions=new Set();
 }
 file(room){return path.join(this.dir,roomKey(room)+'.json')}
 save(j){
  const file=this.file(j.room);
  require('./persistent-task').atomicSave(file,j);return j;
 }
 load(room){
  room=roomName(room);if(this.runs.has(room))return this.runs.get(room);
  let j;try{j=JSON.parse(fs.readFileSync(this.file(room),'utf8'));if(j.room!==room||j.schema!==1||!j.id)throw Error('Invalid unified checkpoint');}catch(e){if(e.code==='ENOENT')return null;throw e;}
  if(active.has(j.phase)){j.interruptedPhase=j.phase;j.phase='blocked';if(j.designJob)j.designJob.running=false;j.reason='Application restarted. Check the saved design and project state; no provider turn is replayed automatically.';this.save(j);}
  this.runs.set(room,j);return j;
 }
 status(room){const j=this.load(room);return j?copy(j):null}
 recoveryWorker(j,code){
  if(code?.takeover||code?.takeoverRequested||!j?.codeJobId||code?.id!==j.codeJobId||code.running||!['paused','blocked'].includes(code.status))return null;
  return (code.workers||[]).find(w=>w.status==='blocked'&&!w.interruptedExecution&&(['SEND_UNCONFIRMED','REPLY_TIMEOUT'].includes(w.providerCode)||/belum terverifikasi|unconfirmed|uncertain|pulihkan sesi/i.test(w.report||''))&&!(j.recovered||[]).some(x=>x.name===w.name&&x.report===w.report&&x.codeJobId===code.id))||null;
 }
 // Conservative legacy recovery: a single designer on a document which
 // started empty, with a complete mutation history, only verified JSON
 // formatting failures and no changed owner state. Other cases fail closed.
 designRecovery(j){
  if(!j||j.phase!=='blocked'||j.codeJobId||j.handoff||j.baseRevision!==0||j.designJob?.running||j.designJob?.status!=='blocked'||typeof this.designResume!=='function')return null;
  const job=j.designJob,master=j.designMembers.filter(roleMaster),workers=j.designMembers.filter(m=>!roleMaster(m));
  if(master.length!==1||workers.length!==1||job.master!==master[0].name)return null;
  const w=job.workers.find(x=>x.name===workers[0].name),m=job.workers.find(x=>x.name===master[0].name);
  const cp=job.turnCheckpoint;
  if(cp&&!job.turnResumeUsed&&!j.stopRequested&&!j.interruptedPhase&&w?.status==='blocked'&&w.detail==='Design turn limit reached; saved operations remain editable'&&!w.providerCode&&m?.status==='planned'){
   const s=this.canvasFor(j.room).state(),a=s.artboards[0];
   if(cp.schema===1&&cp.jobId===job.id&&cp.room===j.room&&cp.worker===w.name&&cp.revisions===job.revisions&&[1,2].includes(cp.revisions)&&cp.revision===j.designRevision&&cp.revision===s.revision&&cp.revision===w.operations&&cp.artboardId===a?.id&&s.artboards.length===1&&a.owner===w.name&&s.elements.length&&s.elements.every(e=>e.owner===w.name&&e.artboardId===a.id)&&!j.designMembers.some(x=>s.paused?.[x.name])&&typeof cp.brief==='string'&&cp.brief.length<=3000&&typeof cp.revisionBrief==='string'&&cp.revisionBrief.length<=12000&&cp.digest===designDigest(s))return {artboardId:a.id,brief:cp.brief,revisionBrief:cp.revisionBrief,turnLimit:true,job:copy(job),reviewOnly:false};
   return null;
  }
  const reviewOnly=w?.status==='done'&&m?.status==='blocked'&&(/Master review response invalid/.test(m.detail||'')||/^Provider returned invalid design JSON:/.test(m.detail||''));
  if(!reviewOnly&&(w?.status!=='blocked'||!/^Provider returned invalid design JSON:/.test(w.detail||'')||m?.status!=='planned'||!m.detail?.startsWith(w.name+': ')||m.detail.length>=1000))return null;
  const s=this.canvasFor(j.room).state(),a=s.artboards[0];
  if(s.revision!==j.designRevision||s.revision!==w.operations||s.revision<1||s.artboards.length!==1||a.owner!==w.name||s.history.length!==s.revision||s.history.some(h=>h.member!==w.name)||s.elements.some(e=>e.owner!==w.name||e.artboardId!==a.id))return null;
  if(reviewOnly&&!s.elements.length)return null;return {artboardId:a.id,brief:reviewOnly?j.task:m.detail.slice(w.name.length+2),job:copy(job),reviewOnly};
 }
 recoveryReason(j,code){
  const source=(j.codeJobId&&code?.id===j.codeJobId?code.workers:j.designJob?.workers)||[];
  const w=source.find(w=>w.status==='blocked'&&w.providerCode)||source.find(w=>w.status==='blocked'&&w.recoveryCode);
  return classifyFailure({code:w?.providerCode||w?.recoveryCode,message:j.reason});
 }
 view(room){const j=this.load(room);if(!j)return null;const code=['blocked','development'].includes(j.phase)&&j.codeJobId?this.codeStatus(room):null;if(j.phase==='blocked'&&code?.id===j.codeJobId&&(code.running||code.status==='completed'||code.masterProjection))this.codeChanged(room,code);const takeover=code?.id===j.codeJobId?code?.takeoverView:null;const interrupted=!!code?.workers?.some(w=>w.interruptedExecution),w=this.recoveryWorker(j,code),idle=j.phase==='blocked'&&code?.id===j.codeJobId&&!!j.codeJobId&&!code.running&&['paused','blocked'].includes(code.status)&&!this.inflight.has(room);return {id:j.id,kind:j.kind,source:j.source,phase:j.phase,reason:j.reason,recoveryReason:j.phase==='blocked'?this.recoveryReason(j,code):null,autoRecovery:j.autoRecovery||null,standby:(j.standby||[]).filter(m=>!(j.failoverState?.history||[]).some(h=>h.to.accountId===m.accountId||h.to.name===m.name)).map(m=>({name:m.name,service:m.service})),failover:j.failoverState||null,masterProjection:j.masterProjection||null,takeover:takeover||j.takeoverView||null,task:j.task,designRevision:j.designRevision,codeJobId:j.codeJobId,designJob:j.designJob,persistentRecovery:code?.recoveryState?{interrupted:code.recoveryState.interrupted,attempts:code.recoveryState.attempts,boundary:!!code.recoveryState.boundary,workers:(code.workers||[]).filter(w=>w.interruptedExecution).map(w=>({name:w.name,stage:w.checkpoint?.stage,writes:w.checkpoint?.writes||[]}))}:j.persistentRecovery||null,canResume:!!idle&&!w&&!interrupted&&!code?.takeover&&!code?.takeoverRequested&&!(code?.masterState?.enabled&&(code.masterState.attempted||(code.masterState.gate==='blocked'&&!code.masterState.recoverable)))||!this.inflight.has(room)&&!!this.designRecovery(j),resumeMaster:!!idle&&!!code?.masterState?.recoverable&&!code?.masterState?.decision,resumeDesign:!!this.designRecovery(j),resumeReview:!!this.designRecovery(j)?.reviewOnly,canRecover:!!idle&&!!w&&typeof this.codeRecover==='function',recoverMember:w?.name||null,recovering:this.inflight.has(room)&&j.phase==='blocked'};}
 async recover(room){
  const j=this.load(room),code=this.codeStatus(room),w=this.recoveryWorker(j,code);
  if(!j||j.phase!=='blocked'||this.inflight.has(room)||!w||typeof this.codeRecover!=='function')throw Error('No eligible settled task session to recover.');
  this.inflight.add(room);
  try{
   await this.codeRecover(j,w);
   j.recovered=[...(j.recovered||[]),{name:w.name,report:w.report,codeJobId:code.id,at:new Date().toISOString()}];
   this.save(j);this.announce(j,'SYNERA Sistem','Task session safely archived for '+w.name+'. Saved code and design retained; resume explicitly.','recover:'+code.id+':'+w.name+':'+j.recovered.length);
   return this.status(room);
  }finally{this.inflight.delete(room);}
 }
 reserved(room){const j=this.load(room);if(!j)return false;if(j.phase==='development')return true;if(j.phase!=='blocked'||!j.codeJobId)return false;const c=this.codeStatus(room);return c?.id===j.codeJobId&&!!c.running;}
 busy(room){return active.has(this.load(room)?.phase)||this.inflight.has(room)||this.reserved(room)}
 pending(room){const j=this.load(room);return !!j&&(active.has(j.phase)||j.phase==='blocked'||this.inflight.has(room))}
 checkpoint(j,phase,reason=''){j.phase=phase;j.reason=reason;j.updated=new Date().toISOString();j.designRevision=this.canvasFor(j.room).state().revision;this.save(j);}
 // progress = temporary status, done = thin line, attention = owner must look.
 // The renderer never shows these as chat bubbles; all stay in Activity.
 static eventLevel(key){const k=String(key);if(k.startsWith('design:'))return 'progress';return /blocked|empty-result/.test(k)?'attention':/^(?:design-completed|development:completed)$/.test(k)?'done':'progress';}
 announce(j,name,text,key){
  // Stable IDs allow normal chat replay/dedupe. Checkpoint remains the durable
  // source even if the in-process chat journal was not read before shutdown.
  const event={id:j.id+':'+key,name,text:String(text).slice(0,1200),at:new Date().toISOString(),level:this.constructor.eventLevel(key)};
  if(j.events.some(e=>e.id===event.id))return;j.events.push(event);this.save(j);try{this.notify(j.room,event,j)}catch(e){this.onError(e)}
 }
 start({room,task,kind,designMembers,developmentMembers=[],standby=[],artboardId=null,source='chat',root=null,boards=null,context=''}){
  room=roomName(room);if(!['design','integrated'].includes(kind)||typeof task!=='string'||task.trim().length<5||task.length>6000)throw Error('Enter a design brief of 5–6000 characters');
  if(this.pending(room))throw Error('Finish, recover or cancel the existing unified task first');
  // Explicit existing-artboard instruction binds before anything starts:
  // a named saved artboard is corrected in place, never replaced silently.
  const explicit=explicitArtboard(task,this.canvasFor(room).state());
  if(explicit?.error)throw Error(explicit.error);
  if(explicit?.id){
   if(boards)throw Error('Task already names existing artboard '+explicit.id+'; start it without a separate artboard assignment.');
   if(artboardId&&artboardId!==explicit.id)throw Error('Selected artboard '+artboardId+' does not match the artboard named in the task ('+explicit.id+'); task not started.');
   artboardId=explicit.id;
  }
  if(kind==='integrated'&&isGroupRoom(room)&&this.masterEnabled()===true){
   const masters=developmentMembers.filter(roleMaster);
   const reviews=developmentMembers.filter(m=>!roleMaster(m)&&/devops|qa|review|tester|quality/i.test(m.role||''));
   if(masters.length!==1||!reviews.length||!developmentMembers.some(m=>!roleMaster(m)&&m!==reviews[0]&&roleDev(m)))throw Error('Master supervision requires one Master, a separate QA/DevOps reviewer and an implementer in this group.');
  }
  this.preflight({room,kind,designMembers,developmentMembers,root});
  const old=this.load(room);if(old)fs.copyFileSync(this.file(room),this.file(room)+'.history-'+old.id);
  const j={schema:1,id:randomUUID(),room,kind,task:task.trim(),source,root,previewApproval:kind==='integrated'?explicitPreview(task):null,phase:'design',reason:'',autoRecovery:{allowed:this.autoRecoveryEnabled()===true,attempts:0},designMembers:copy(designMembers),developmentMembers:copy(developmentMembers),masterIntelligence:kind==='integrated'&&isGroupRoom(room)&&this.masterEnabled()===true,masterProjection:null,standby:kind==='integrated'&&isGroupRoom(room)?copy(standby):[],failoverState:null,artboardId,designJob:null,codeJobId:null,baseRevision:this.canvasFor(room).state().revision,designRevision:this.canvasFor(room).state().revision,created:new Date().toISOString(),events:[]};
  this.runs.set(room,j);this.save(j);
  this.announce(j,'SYNERA Sistem','Design Studio: task started. '+(kind==='integrated'?'Development will start only after the saved design handoff.':'Open the same room in Design Studio to follow the work.'),'start');
  try{const job=this.designStart({room,task:j.task,members:designMembers,artboardId,...(boards?{boards:copy(boards)}:{}),...(context?{context}:{})});j.designJob=job;this.save(j);return {run:this.status(room),job};}
  catch(e){this.checkpoint(j,'blocked',errText(e));this.announce(j,'SYNERA Sistem','Design start blocked: '+j.reason,'start-blocked');throw e;}
 }
 designChanged(room,job){
  const j=this.load(room);if(!j||j.phase!=='design'||(j.designJob?.id&&j.designJob.id!==job.id))return;
  const prior=j.designJob;if(prior&&JSON.stringify(prior)===JSON.stringify(job)&&j.designRevision===this.canvasFor(room).state().revision)return;j.designJob=copy(job);this.checkpoint(j,'design');
  if((job.revisions||0)>(prior?.revisions||0))this.announce(j,'SYNERA Sistem','Design revision round '+job.revisions+' requested by the Master.','design:'+job.id+':revision:'+job.revisions);
  for(const w of job.workers||[]){
   const prev=prior?.workers?.find(x=>x.name===w.name);
   if(['planned','done','blocked','stopped'].includes(w.status)&&prev?.status!==w.status){
    this.announce(j,w.name,'Design Studio — '+w.status+': '+(w.detail||'Saved operations: '+w.operations),'design:'+job.id+':'+w.name+':'+w.status);
   }
  }
  if(job.running)return;
  if(job.status!=='done'){this.checkpoint(j,'blocked',job.error||'Design incomplete; saved artboards and receipts retained.');this.announce(j,'SYNERA Sistem','Design stopped or blocked. Development has not started. '+j.reason,'design-blocked');this.scheduleRecovery(j);return;}
  if(j.designRevision<=j.baseRevision||!this.canvasFor(room).state().elements.length){this.checkpoint(j,'blocked','No saved editable design result.');this.announce(j,'SYNERA Sistem',j.reason,'empty-result');return;}if(j.kind==='design'){this.checkpoint(j,'completed');this.announce(j,'SYNERA Sistem','Design completed at saved revision '+j.designRevision+'.','design-completed');return;}
  this.checkpoint(j,'handoff');void this.advance(j).catch(e=>this.onError(e));
 }
 async advance(j){
  if(j.phase!=='handoff'||this.inflight.has(j.room))return;
  this.inflight.add(j.room);
  try{
   this.preflight({room:j.room,kind:j.kind,designMembers:[],developmentMembers:j.developmentMembers,root:j.root,handoff:true});
   let state=require('./persistent-task').handoffState(this.canvasFor(j.room));
   // A bound existing-artboard task hands off that artboard only, so an
   // unrelated/extra board in the room cannot leak into development.
   if(j.artboardId){state={...state,artboards:state.artboards.filter(a=>a.id===j.artboardId),elements:state.elements.filter(e=>e.artboardId===j.artboardId)};if(state.artboards.length!==1)throw Error('Bound artboard '+j.artboardId+' is missing at handoff; development not started.');}
   if(state.revision!==j.designRevision||!state.artboards.length||!state.elements.length)throw Error('Design revision changed or handoff is empty. Review the design before starting development.');
   const snapshot=JSON.stringify(state);const hash=createHash('sha256').update(snapshot).digest('hex');
   const base=j.task+'\n\nSYNERA verified design handoff. Revision '+state.revision+', digest '+hash+'. Implement the shared canvas in the project. First call design_get_canvas_state {summary:false}; inspect individual elements as needed using design_inspect_element. Read the actual artboards, text, dimensions and style, not just names. Do not recreate or mutate the canvas. Record successful canvas read, file writes and validation. Review actual code/preview as supported.',note=this.codeNote(j.room,state),extra=note?'\n\n'+note:'',task=base.length+extra.length<=8000?base+extra:base;
   if(task.length>8000)throw Error('Design handoff exceeds this version context budget; split the design into a smaller task.');
   j.handoff={revision:state.revision,sha256:hash,state};this.save(j);
   this.announce(j,'SYNERA Sistem','Design revision '+state.revision+' saved; handing off '+state.artboards.length+' artboard(s) to development.','handoff');
   if(j.phase!=='handoff')return;
   this.checkpoint(j,'development');
   const code=await this.codeStart({room:j.room,root:j.root,task,members:j.developmentMembers,previewApproval:j.previewApproval||null,standby:j.standby||[],failoverRevision:j.handoff.revision,persistentRecovery:j.autoRecovery?.allowed===true,masterIntelligence:j.masterIntelligence===true});
   if(!code?.id)throw Error('No verified development job ID');
   j.codeJobId=code.id;this.save(j);if(j.stopRequested)this.codePause(j.room);this.codeChanged(j.room,this.codeStatus(j.room)||code);
  }catch(e){this.checkpoint(j,'blocked',errText(e));this.announce(j,'SYNERA Sistem','Handoff blocked. Design retained. '+j.reason,'handoff-blocked');}
  finally{this.inflight.delete(j.room);}
 }
 codeChanged(room,job){
  const j=this.load(room);if(!j||!['development','blocked'].includes(j.phase)||!job||!j.codeJobId||job.id!==j.codeJobId||!j.handoff||this.resumeTransitions.has(room))return;
  if(job.takeoverView&&JSON.stringify(j.takeoverView)!==JSON.stringify(job.takeoverView)){j.takeoverView=copy(job.takeoverView);this.save(j);}if(job.masterProjection&&j.masterIntelligence){
   const state=copy(job.masterProjection),old=j.masterProjection;
   const signature=p=>JSON.stringify(p?{phase:p.phase,gate:p.gate,workers:p.workers.map(w=>[w.taskId,w.name,w.state,w.reason,w.next,w.waiting])}:null);
   if(JSON.stringify(old)!==JSON.stringify(state)){j.masterProjection=state;this.save(j);}
   if(signature(old)!==signature(state)&&state.workers.length&&(j.masterMilestones||0)<32){
    j.masterMilestones=(j.masterMilestones||0)+1;
    this.announce(j,'SYNERA Sistem',require('./master-orchestrator').milestone(job,state),'master-progress:'+j.masterMilestones);
   }
  }if(job.recoveryState){const state={interrupted:job.recoveryState.interrupted,attempts:job.recoveryState.attempts,boundary:!!job.recoveryState.boundary,workers:(job.workers||[]).filter(w=>w.interruptedExecution).map(w=>({name:w.name,stage:w.checkpoint?.stage,writes:w.checkpoint?.writes||[]}))};if(JSON.stringify(j.persistentRecovery)!==JSON.stringify(state)){j.persistentRecovery=copy(state);this.save(j);}if(job.recoveryState.shutdownRequested&&job.status==='paused'&&!j.stopRequested){j.interruptedPhase='development';this.save(j);}}if(job.failover){const state={history:copy(job.failover.history||[]),lastBlock:job.failover.lastBlock||null};if(JSON.stringify(j.failoverState)!==JSON.stringify(state)){j.failoverState=state;this.save(j);}}if(job.running){if(j.phase==='blocked'&&job.status==='running')this.checkpoint(j,'development');return;}
  if(j.phase==='blocked'&&job.status!=='completed')return;
  if(job.status==='completed'){
   if(this.canvasFor(room).state().revision!==j.handoff?.revision){this.checkpoint(j,'blocked','Design changed after handoff. Review the current revision before claiming completion.');}
   else if(!Array.isArray(job.changed)||!job.changed.length||!Array.isArray(job.checks)||!job.checks.length||!job.checks.every(c=>c.ok)||!job.evidence?.some(e=>e.ok&&!e.reviewer&&e.op==='write'&&e.hash))this.checkpoint(j,'blocked','Development has no verified file-change and validation evidence.');
   else if(!job.evidence?.some(e=>e.ok&&(e.op==='design_get_canvas_state'||e.op==='design'&&e.path==='design_get_canvas_state')))this.checkpoint(j,'blocked','Development did not record a successful read of the shared canvas.');
   else this.checkpoint(j,'completed');
  }else if(['blocked','paused','cancelled'].includes(job.status))this.checkpoint(j,'blocked',job.note||'Development incomplete');
  else return;
  this.announce(j,'SYNERA Sistem',j.phase==='completed'?'Unified task completed: design and development have verified completion records.':'Unified task blocked; both checkpoints retained. '+j.reason,'development:'+j.phase);
 }
 stop(room){const j=this.load(room);if(!j||!active.has(j.phase))throw Error('No active unified task');
  if(j.phase==='design'){j.stopRequested=true;this.save(j);this.designStop(room);}else if(j.phase==='development'){j.stopRequested=true;this.save(j);this.codePause(room);}else this.checkpoint(j,'blocked','Owner paused before development');
  return this.status(room);
 }
 // One bounded, persisted automatic continuation of an already verified
 // format failure. Never archives a session or replays an uncertain send.
 autoDesignRecovery(j){
  const candidate=this.designRecovery(j);
  if(!candidate||j.designJob.status!=='blocked')return null;
  const blocked=j.designJob.workers.filter(w=>w.status==='blocked');
  if(blocked.length!==1||blocked[0].recoveryCode!=='VERIFIED_DESIGN_FORMAT')return null;
  const paused=this.canvasFor(j.room).state().paused||{};
  if(j.designMembers.some(m=>paused[m.name]))return null;
  return candidate;
 }
 scheduleRecovery(j){
  if(!j.autoRecovery?.allowed||j.autoRecovery.attempts!==0||!this.autoRecoveryEnabled()||j.stopRequested||!this.autoDesignRecovery(j))return;
  const id=j.id,revision=j.designRevision;
  queueMicrotask(async()=>{
   const current=this.load(j.room);
   if(current!==j||j.id!==id||j.phase!=='blocked'||j.stopRequested||j.autoRecovery.attempts!==0||!this.autoRecoveryEnabled()||this.inflight.has(j.room)||this.canvasFor(j.room).state().revision!==revision||!this.autoDesignRecovery(j))return;
   j.autoRecovery={...j.autoRecovery,attempts:1,at:new Date().toISOString(),status:'attempting'};this.save(j);this.announce(j,'SYNERA Sistem','Automatic recovery: continuing the verified design checkpoint once.','auto-recovery:1');
   try{
    await this.resume(j.room);
    j.autoRecovery.status='dispatched';this.save(j);
   }catch(e){j.autoRecovery.status='blocked';j.autoRecovery.reason=errText(e);this.save(j);this.announce(j,'SYNERA Sistem','Automatic recovery blocked; checkpoint retained. '+errText(e),'auto-recovery:blocked');this.onError(e);}
  });
 }
 adoptOwnerHandoff(room,approved){
  const j=this.load(room),code=this.codeStatus(room);
  if(!j||j.phase!=='blocked'||!j.handoff||code?.id!==j.codeJobId||code.running||code.takeover?.status!=='returning'||code.takeover.approved?.digest!==approved.digest)throw Error('Owner handoff checkpoint mismatch.');
  const state=require('./persistent-task').handoffState(this.canvasFor(room)),digest=createHash('sha256').update(JSON.stringify(state)).digest('hex');
  if(state.revision!==approved.canvasAfter.revision||!state.elements.length||!state.artboards.length)throw Error('Owner design has no verified saved handoff.');
  j.previousHandoff=j.handoff;j.handoff={revision:state.revision,sha256:digest,state,ownerTakeoverId:approved.takeoverId};j.ownerHandoff=copy(approved);j.stopRequested=false;
  this.checkpoint(j,'development');this.announce(j,'SYNERA Sistem','Owner handoff confirmed. Design revision '+approved.canvasBefore.revision+' → '+approved.canvasAfter.revision+'; '+approved.files.length+' edited file(s). Only never-started assignments resume.','owner-return:'+approved.takeoverId);
  return this.status(room);
 }
 async resume(room){
  const j=this.load(room);if(!j||j.phase!=='blocked'||this.inflight.has(room))throw Error('No settled blocked unified task.');
  const code=this.codeStatus(room);
  if(j.codeJobId&&code?.id===j.codeJobId&&['paused','blocked'].includes(code.status)&&!code.running){if(code.takeover||code.takeoverRequested)throw Error('Use the exact owner handback or cancel; ordinary resume is disabled.');if(code.masterState?.enabled&&(code.masterState.attempted||(code.masterState.gate==='blocked'&&!code.masterState.recoverable)))throw Error('Master decision checkpoint requires inspection; no automatic replay.');if(code.workers?.some(w=>w.interruptedExecution))throw Error('Interrupted local execution needs inspection; no blind replay. Cancel before a new explicit assignment.');if(this.recoveryWorker(j,code))throw Error('Inspect and restore the blocked task session before resuming; uncertain sends must not be replayed.');
   if(this.canvasFor(room).state().revision!==j.handoff?.revision)throw Error('The design changed after handoff. Cancel the old run and review before a new implementation.');
   this.inflight.add(room);this.resumeTransitions.add(room);
   try{j.stopRequested=false;j.recovered=[];this.checkpoint(j,'development');const result=await this.codeResume(j);this.resumeTransitions.delete(room);if(j.stopRequested)this.codePause(room);this.codeChanged(room,this.codeStatus(room)||result);return this.status(room);}
   catch(e){this.resumeTransitions.delete(room);const current=this.codeStatus(room);if(current?.id===j.codeJobId&&current.running){this.checkpoint(j,'development',errText(e));this.codePause(room);}else this.checkpoint(j,'blocked',errText(e));throw e;}finally{this.resumeTransitions.delete(room);this.inflight.delete(room);}
  }
  const recovery=this.designRecovery(j);
  if(recovery){
   this.preflight({room,kind:j.kind,designMembers:j.designMembers,developmentMembers:j.developmentMembers,root:j.root});
   this.checkpoint(j,'design');
   try{const job=await this.designResume(j,recovery);if(j.phase==='design'){j.designJob=job;this.save(j);}return this.status(room);}
   catch(e){this.checkpoint(j,'blocked',errText(e));throw e;}
  }
  throw Error('Design checkpoint requires manual inspection before resuming; no provider turn was replayed.');
 }
 cancel(room){const j=this.load(room);if(!j||j.phase!=='blocked'||this.inflight.has(room)||this.codeStatus(room)?.running)throw Error('Wait for active turns to settle first');this.checkpoint(j,'cancelled','Owner cancelled; design and files retained');return this.status(room);}
}
module.exports={UnifiedWorkspace,classifyUnified,selectTeam};
