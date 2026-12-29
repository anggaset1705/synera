'use strict';
// Explicit opt-in controlled file execution. Existing supervisor stays
// authoritative for legacy modes; isolated jobs never promote to source.
const fs=require('fs'),path=require('path'),os=require('os'),{randomUUID}=require('crypto');
const {runIsolatedProject,resumeIsolatedProject,approveReview,recordOwnerEvidence,deliverReviewed}=require('./isolated-project');
const {createSessionGate}=require('./isolated-session');
const {policy,resourceAdmission,createGovernor}=require('./isolated-resources');
const {redact}=require('./workspace');
let owner=null;
function attachIsolation(engine,{managedRoot,canStart=()=>{},run=runIsolatedProject,resumeRun=resumeIsolatedProject,bootstrap=false,canRestartTask=async()=>false,resourceCheck=resourceAdmission,turboAllowed=()=>false}){
 const original={start:engine.start.bind(engine),pause:engine.pause.bind(engine),resume:engine.resume.bind(engine),abandon:engine.abandon.bind(engine),stop:engine.stop.bind(engine)};
 const isolated=()=>engine.job?.safetyPolicy==='isolated-files-v1';
 const addLog=(text,who='SYNERA Sistem')=>{engine.job.log.push({at:new Date().toISOString(),who,text:String(redact(text)).slice(0,6000)});engine.job.log=engine.job.log.slice(-300)};
 // No blind replay after restart. The detailed journal stays on disk.
 if(isolated()&&['running','paused'].includes(engine.job.status)){
  engine.job.status='paused';engine.job.note='Isolated run interrupted; resume only from a verified checkpoint. Uncertain turns will not be replayed.';engine.save();
 }
 // The detailed journal is authoritative if a prior process exited between
 // local Git mutation and supervisor UI persistence. Never replay delivery.
 if(isolated()&&engine.job.isolationDir&&engine.job.status==='review_ready'){
  try{const dir=fs.realpathSync(engine.job.isolationDir),parent=fs.realpathSync(managedRoot);if(path.relative(parent,path.dirname(dir))!==''||!path.basename(dir).startsWith('synera-run-'))throw Error('Invalid saved review path.');
   const st=JSON.parse(fs.readFileSync(path.join(dir,'state.json'),'utf8'));if(st.integrationHead!==engine.job.integrationHead||path.relative(fs.realpathSync(st.source),fs.realpathSync(engine.job.root))!=='')throw Error('Review journal identity mismatch.');
   engine.job.approval=st.approval||null;engine.job.delivery=st.delivery||null;
   if(['applying','rolling_back','inspection_required'].includes(st.delivery?.status))engine.job.note='Delivery interrupted or uncertain. Inspect Git state and journal; no automatic replay.';
   engine.save();
  }catch(e){engine.job.note='Review journal unavailable; no safe delivery until inspected.';engine.job.approval=null;engine.job.delivery={status:'inspection_required'};engine.save();}
 }
 engine.start=async opts=>{
  if(owner)throw Error('An isolated project is active; wait for its safe boundary.');
  if(opts.mode!=='isolated-files')return original.start(opts);
  if(engine.running||engine.job?.status==='paused'||engine.job?.status==='blocked')throw Error('Finish or cancel previous project before starting an isolated run.');
  if(opts.solo||opts.directed||opts.url||opts.preview||opts.commit||opts.autoGit||opts.autoMerge||opts.freeTerminal)throw Error('Controlled isolation requires group mode, no preview, shell, commit/publish or auto merge options.');
  const {root,members,task}=opts,concurrency=Number(opts.maxConcurrency??5);
  if(!Number.isInteger(concurrency)||concurrency<1||concurrency>20)throw Error('Concurrency must be 1–20.');
  if(typeof task!=='string'||task.trim().length<5||task.length>8000||!Array.isArray(members)||members.length<3||members.length>32)throw Error('Isolated mode requires a task, one Muse master, a separate reviewer and at least one worker.');
  const real=fs.realpathSync(root),home=os.homedir();
  if([path.parse(real).root,home,path.join(home,'Desktop'),path.join(home,'Documents'),path.join(home,'Downloads')].some(x=>path.relative(real,x)===''))throw Error('Choose a specific Git repository.');
  const master=members.filter(m=>m.service==='muse'&&/\bmaster\s+orchestrator\b/i.test(m.role||''));
  const reviewer=opts.reviewer?members.find(m=>m!==master[0]&&(m.accountId===opts.reviewer||m.id===opts.reviewer)):members.find(m=>m!==master[0]&&/qa|review|tester|devops/i.test(m.role||''));
  if(master.length!==1||!reviewer||new Set(members.map(m=>String(m.name).toLowerCase())).size!==members.length)throw Error('Exactly one Muse master, a separate reviewer, and unique member names are required.');
  const resourcePolicy=policy(opts.resourcePolicy);canStart(engine,opts);resourceCheck(concurrency,resourcePolicy);
  if(engine.job&&fs.existsSync(engine.file))fs.copyFileSync(engine.file,engine.file+'.history-'+randomUUID());
  const token=Symbol('isolated'),id=randomUUID();owner=token;engine.running=true;engine.pauseRequested=false;
  engine.job={schemaVersion:3,id,root:real,task:task.trim(),mode:'isolated-files',safetyPolicy:'isolated-files-v1',members,orchestrator:master[0].name,reviewer:reviewer.name,maxConcurrency:concurrency,projectIntelligence:opts.projectIntelligence===true,turboOptIn:opts.projectIntelligence===true&&turboAllowed(engine,{root:real,members,starting:true})===true,trustedNodeTests:opts.projectIntelligence===true&&opts.trustedNodeTests===true,resourcePolicy,resourceState:{used:0,providers:{}},workers:[],checks:[],changed:[],log:[],evidence:[],status:'running',phase:'plan',note:'Preparing isolated Git snapshot; source checkout will not be changed.',created:new Date().toISOString(),url:''};
  const j=engine.job;
  try{engine.save()}catch(e){engine.running=false;owner=null;throw e}
  return launch(j,real,members,reviewer,concurrency,token,run);
 };
 function launch(j,real,members,reviewer,concurrency,token,runner){
  let governor;try{j.resourcePolicy=policy(j.resourcePolicy);if(!j.resourceState)j.resourceState={used:0,providers:{},legacyUncounted:true};governor=createGovernor({state:j.resourceState,settings:j.resourcePolicy,save:()=>engine.save(),shouldStop:()=>engine.pauseRequested});}catch(e){engine.running=false;if(owner===token)owner=null;j.status='blocked';j.note=redact(e.message);engine.save();return engine.status();}
  let last='',lastTasks=new Map(),lastBatches=new Map();
  const onChange=(s,dir)=>{
   j.contextSummary=s.context?{revision:s.context.revision,base:s.context.base,documents:s.context.docs.map(({path,kind,hash,bytes})=>({path,kind,hash,bytes})),handoffCount:s.handoffs?.length||0,history:s.context.history||[],indexEvent:s.indexEvent?.id||null}:null;j.quality=s.batches.at(-1)?.quality||null;j.production=s.production||null;j.delivery=s.delivery||null;j.manualReview=s.manualReview||null;j.reviewAttempt=s.reviewAttempt||null;j.isolationDir=dir;j.integrationPath=path.join(dir,'integration');j.integrationHead=s.integrationHead;j.isolationStatus=s.status;j.phase=s.status==='review_ready'?'review-ready':s.status==='integrating'?'integrate':s.reviewStarted?'review':s.tasks.length?'work':'plan';
   j.workers=s.tasks.map(t=>({taskId:t.id,name:t.name,status:({pending:'pending',running:'running',sealed:'ready',integrated:'integrated',failed:'blocked'})[t.status]||t.status,report:t.report||t.error||t.assignment,startedAt:t.startedAt,finishedAt:t.finishedAt,dependsOn:t.dependsOn,base:t.base,commit:t.commit,errorCode:t.errorCode,attemptScope:t.attemptScope}));
   for(const t of s.tasks){if(lastTasks.get(t.id)!==t.status){lastTasks.set(t.id,t.status);addLog(t.name+': '+t.status,t.name);engine.emitStatus(t.name,t.status==='running'?'Menyiapkan pekerjaan terisolasi…':null);}}
   for(const x of s.batches){if(lastBatches.get(x.id)!==x.status){lastBatches.set(x.id,x.status);addLog('Integration batch '+x.id+': '+x.status+(x.error?' — '+x.error:''));}}
   j.checks=s.batches.filter(b=>b.status!=='integrating').map(b=>({name:'Isolated batch '+b.id.slice(0,8),ok:b.status==='integrated',detail:b.gate||b.error||b.status}));
   if(s.review)j.checks.push({name:'Independent review',ok:s.review.ok===true,detail:s.review.report});
   j.changed=[...new Set(s.tasks.filter(t=>t.status==='integrated').flatMap(t=>t.changed||[]))];
   if(last!==s.status){addLog('Isolated run: '+s.status);last=s.status}
   engine.save();
  };
  // Structural gate is separate from product tests. The prototype checks
  // content receipts, exact revision, clean state and overlap before calling it.
  // Never execute a model-selected npm/script/command.
  engine.isolationPromise=Promise.resolve().then(()=>runner({root:real,managedRoot,dir:j.isolationDir,members,task:j.task,maxConcurrency:concurrency,projectIntelligence:j.projectIntelligence===true,trustedNodeTests:j.trustedNodeTests===true,reviewerId:reviewer.accountId||reviewer.id,onChange,shouldStop:()=>engine.pauseRequested,resourceCheck:count=>resourceCheck(count,j.resourcePolicy),canRestartTask:(m,t)=>canRestartTask(m,t,j),
    send:createSessionGate(async(member,prompt,meta)=>{if(engine.pauseRequested)throw Object.assign(Error('Stopped before provider request'),{code:'STOPPED_SAFE'});engine.emitStatus(member.name,meta.phase==='bootstrap'?'Mengaktifkan sesi…':meta.phase==='plan'?'Menyiapkan pembagian tugas tim…':meta.phase==='review'?'Memeriksa hasil tim…':'Mengerjakan tugas terisolasi…');try{await governor.acquire(member);const result=await engine.send(member,prompt,[],meta);governor.observe(member,result);return result}finally{engine.clearStatus(member.name)}},{enabled:bootstrap,shouldStop:()=>engine.pauseRequested}),
    validate:async({head})=>({ok:true,head,reason:'Structural integrity only: Git revision and write receipts verified; no product tests executed'})
  })).then(p=>{
   if(p.state.status==='review_ready'){j.status='review_ready';j.note=j.contextSummary?'Quality checks and independent review passed. Source unchanged. '+(j.quality?.production?'Offline container and configured quality gates passed. All five external owner review categories must pass before local release.':j.quality?.advanced?'Configured advanced gates: '+j.quality.advanced.coverage.join(', ')+'. Unconfigured tests not run.':j.quality?.ownerNodeTests?'Configured owner Node tests passed. Build/visual not run.':'Runtime/build/visual tests not run.')+' Owner may publish a separate local review branch.':'Isolated result ready for owner review. Source unchanged. Functional/build tests and promotion are not performed.'}
   else{j.status=engine.pauseRequested?'paused':'blocked';j.note=String(p.state.error||p.state.review?.report||p.state.batches.at(-1)?.error||'Isolated run did not finish. Inspect journal; no automatic replay.')}
  }).catch(e=>{j.status=engine.pauseRequested?'paused':'blocked';j.note=redact(e.message||e)}).finally(async()=>{
   engine.running=false;engine.clearAllStatus();if(owner===token)owner=null;addLog(j.note);engine.save();
   // Do not replay old/restarted approvals. Only the newly completed run with opt-in
   // can use Turbo, and only while the live owner preference still permits it.
   if(runner===run&&j.status==='review_ready'&&j.turboOptIn===true&&!j.approval&&!engine.pauseRequested){
    try{
     if(turboAllowed(engine,{root:real,members})!==true)return;
     await engine.approve(real,j.integrationHead,{turbo:true,jobId:j.id});
    }catch(e){addLog('Turbo review not approved: '+redact(e.message||e));engine.save();}
   }
  });
  return engine.status();
 }
 engine.approve=async(root,head,options={})=>{
  if(owner||engine.running||!isolated()||engine.job.status!=='review_ready'||!engine.job.projectIntelligence||engine.job.approval)throw Error('No eligible isolated result to approve.');
  const j=engine.job,real=fs.realpathSync(root);if(path.relative(real,fs.realpathSync(j.root))!=='')throw Error('Select the same source repository.');
  if(head!==j.integrationHead)throw Error('Stale review revision.');
  const automatic=options.turbo===true;
  const allowed=()=>!automatic||(options.jobId===j.id&&engine.job===j&&j.turboOptIn===true&&!engine.pauseRequested&&turboAllowed(engine,{root:real,members:j.members})===true);
  if(!allowed())throw Error('Turbo approval not authorized for this run.');
  canStart(engine,{root:real,members:j.members,mode:'isolated-files'});
  const token=Symbol('owner-approval');owner=token;engine.running=true;
  try{j.approval=await approveReview({root:real,managedRoot,dir:j.isolationDir,expectedHead:head,approvalMode:automatic?'turbo':'manual',authorize:allowed});j.note=(automatic?'Turbo approved local review branch ':'Owner approved local review branch ')+j.approval.branch+'. Original checkout unchanged; not merged or pushed.';addLog(j.note)}catch(e){const st=JSON.parse(fs.readFileSync(path.join(j.isolationDir,'state.json'),'utf8'));j.approval=st.approval||null;throw e}
  finally{engine.running=false;if(owner===token)owner=null;engine.save()}
  return engine.status();
 };
 engine.recordEvidence=async(root,head,category,status,evidence)=>{
  if(owner||engine.running||!isolated()||engine.job.status!=='review_ready'||!engine.job.projectIntelligence||engine.job.approval)throw Error('No eligible reviewed result.');
  const j=engine.job,real=fs.realpathSync(root);if(path.relative(real,fs.realpathSync(j.root))!==''||head!==j.integrationHead)throw Error('Stale project or review revision.');
  canStart(engine,{root:real,members:j.members,mode:'isolated-files'});const token=Symbol('owner-evidence');owner=token;engine.running=true;
  try{j.manualReview=await recordOwnerEvidence({root:real,managedRoot,dir:j.isolationDir,expectedHead:head,category,status,evidence});addLog('Owner attestation '+category+': '+status)}
  finally{engine.running=false;if(owner===token)owner=null;engine.save()}
  return engine.status();
 };
 engine.deliver=async(root,head,operation)=>{
  if(owner||engine.running||!isolated()||engine.job.status!=='review_ready'||engine.job.approval?.status!=='published')throw Error('No eligible published result.');
  const j=engine.job,real=fs.realpathSync(root);if(path.relative(real,fs.realpathSync(j.root))!==''||head!==j.integrationHead)throw Error('Stale project or review revision.');
  canStart(engine,{root:real,members:j.members,mode:'isolated-files'});const token=Symbol('owner-delivery');owner=token;engine.running=true;
  try{j.delivery=await deliverReviewed({root:real,managedRoot,dir:j.isolationDir,expectedHead:head,operation});j.note=j.delivery.status==='applied'?'Owner applied reviewed revision locally; not pushed.':'Owner rolled back using a new commit; history preserved.';addLog(j.note)}
  catch(e){const s=JSON.parse(fs.readFileSync(path.join(j.isolationDir,'state.json'),'utf8'));j.delivery=s.delivery||null;throw e}
  finally{engine.running=false;if(owner===token)owner=null;engine.save()}
  return engine.status();
 };
 engine.pause=()=>{if(!isolated())return original.pause();if(engine.running){engine.pauseRequested=true;engine.job.note='Stopping at a safe turn boundary; no further tools or provider turns.';engine.save()}return engine.status()};
 engine.resume=root=>{
  if(!isolated())return original.resume(root);
  if(owner||engine.running)throw Error('An isolated project is active.');
  const j=engine.job;
  if(!['paused','blocked'].includes(j.status)||!j.isolationDir)throw Error('No verified checkpoint to resume.');
  const real=fs.realpathSync(root);if(path.relative(real,fs.realpathSync(j.root))!=='')throw Error('Select the same source repository.');
  const reviewer=j.members.find(m=>m.name===j.reviewer);if(!reviewer)throw Error('Reviewer missing.');
  canStart(engine,{root:real,members:j.members,mode:'isolated-files'});resourceCheck(j.maxConcurrency,policy(j.resourcePolicy));
  // Reserve the controller before asynchronous checkpoint verification.
  const token=Symbol('isolated-resume');owner=token;engine.running=true;engine.pauseRequested=false;j.status='running';j.note='Verifying saved checkpoint before any provider turn.';
  try{engine.save()}catch(e){engine.running=false;owner=null;throw e}
  return launch(j,real,j.members,reviewer,j.maxConcurrency,token,resumeRun);
 };
 engine.abandon=()=>{if(!isolated())return original.abandon();if(engine.running)throw Error('Pause and wait for active turns to finish.');if(['paused','blocked'].includes(engine.job.status)){engine.job.status='cancelled';engine.job.note='Cancelled. Managed worktrees and journal retained; source unchanged.';engine.save()}return engine.status()};
 engine.stop=()=>{if(!isolated())return original.stop();engine.pauseRequested=true;if(engine.running){engine.job.status='paused';engine.job.note='Interrupted; manual journal inspection required.';engine.save()}};
 return engine;
}
module.exports={attachIsolation};
