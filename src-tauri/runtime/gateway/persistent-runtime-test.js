'use strict';
const fs=require('fs'),path=require('path'),os=require('os'),assert=require('node:assert/strict'),{createRequire}=require('module');
const {hash}=require('./workspace'),{DesignCanvas}=require('./design-canvas'),{compactState}=require('./design-job'),{SendJournal}=require('./send-journal'),{ConversationRegistry}=require('./conversations'),{isGroupRoom,roomKey,taskScope,busyJob}=require('./rooms'),{UnifiedWorkspace}=require('./unified-workspace');
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'synera-persistent-runtime-'));
const source=fs.readFileSync(path.join(__dirname,'../main.js'),'utf8'),begin=source.indexOf('function tryRecoverBoundary('),end=source.indexOf("workHandler('work:status'",begin);
assert(begin>=0&&end>begin);
const member={accountId:'dev',name:'Dev',service:'muse',role:'Frontend Developer',connected:true},qa={accountId:'qa',name:'QA',service:'gemini',role:'QA',connected:true};
function setup(label,opt={}){
 const dir=path.join(temp,label),root=path.join(dir,'project');fs.mkdirSync(root,{recursive:true});
 const realCanvas=new DesignCanvas(path.join(dir,'canvas.json')),savedCanvas=realCanvas.state();
 const original={state:()=>savedCanvas};const state={...savedCanvas},canvas={state:()=>state};
 const compact=compactState(original),room='global',members=[member,qa],key=roomKey(room);
 const j={id:'code-id',root,members,recoveryState:{interrupted:true,designRevision:compact.revision,canvasDigest:require('./persistent-task').canvasDigest(savedCanvas)}};
 const journal=new SendJournal(path.join(dir,'receipts')),registry=new ConversationRegistry(path.join(dir,'registry.json')),manager={registry,transportStates:new Map()};
 let dispatched=0;
 const engine={job:j,running:false,resumeBoundary:(r,check)=>{assert.equal(r,root);if(!check(j))return false;dispatched++;return true;}};
 const unified=new UnifiedWorkspace({dir:path.join(dir,'runs'),canvasFor:()=>canvas,codeStatus:()=>engine.job});
 unified.save({schema:1,id:'unified-id',room,kind:'integrated',phase:'development',root,codeJobId:j.id,designRevision:compact.revision,handoff:{revision:compact.revision,sha256:hash(JSON.stringify(compact)),state:compact},events:[],stopRequested:!!opt.stopped});
 const restored=unified.status(room);assert.equal(restored.phase,'blocked');assert.equal(restored.interruptedPhase,'development');
 const busy=new Set(),sendQueue=new Set(),recoveryLocks=new Set(),starting=new Map(),manualOps=new Map(),terminals=new Map(),works=new Map([[key,engine]]),syneraBrowsers=new Map();
 const receiptKey=member.accountId+'|'+taskScope(room,j.id);
 if(opt.pending)journal.begin(receiptKey,'old-turn');
 if(opt.pendingMapping)registry.set(receiptKey,member.service,'https://muse.ai/thread/owned','saved-mark',{jobId:'old-turn'});
 if(opt.busy)busy.add(member.accountId);if(opt.terminal)terminals.set(key,{});if(opt.draft)manager.transportStates.set(receiptKey,{draftPending:true});
 if(opt.otherWork)works.set('other',{status:()=>({status:'running'}),job:{members:[member]}});
 if(opt.otherHeld||opt.otherSettled){
  const other='grp-'+'a'.repeat(32),foreign=member.accountId+'|task-'+other+'-0ther1d';
  works.set(other,{running:false,status:()=>({status:opt.otherStatus||'paused'}),job:{id:'0ther1d',members:[member]}});
  if(opt.otherHeld==='receipt')journal.begin(foreign,'foreign-turn');
  if(opt.otherHeld==='retry-receipt')journal.begin(foreign+'-worker-2','foreign-turn');
  if(opt.otherHeld==='mapping')registry.set(foreign,member.service,'https://muse.ai/thread/foreign','mark',{jobId:'foreign-turn'});
  if(opt.otherHeld==='uncertain')manager.transportStates.set(foreign,{uncertain:true});
  if(opt.otherHeld==='corrupt')fs.writeFileSync(journal.file(foreign),'{broken');
  if(opt.otherSettled==='other-member')journal.begin('someone-else|task-'+other+'-0ther1d','foreign-turn');
 }
 if(opt.designChanged)state.revision++;
 if(opt.fullStateChanged)state.recoveryFixtureDrift=true;
 if(opt.staleCode)j.id='different-code';
 const dependencies={lastRosters:new Map(),require:createRequire(path.join(__dirname,'../main.js')),path,isGroupRoom,getAutomationPrefs:()=>({enabled:()=>!opt.disabled}),getUnified:()=>unified,roomKey,mustRoot:()=>root,starting,manualOps,terminals,designJobs:{status:()=>null,jobs:new Map()},getDesign:()=>canvas,memberIdOf:m=>m.accountId,serviceIdOf:m=>m.service,assertMemberPermissions:()=>{if(opt.denied)throw Error('permission denied')},busy,sendQueue,recoveryLocks,getBrowserManager:()=>manager,taskScope,getSendJournal:()=>journal,works,busyJob,syneraBrowsers};
 const run=new Function(...Object.keys(dependencies),source.slice(begin,end)+'\nreturn tryRecoverBoundary;')(...Object.values(dependencies));
 const p={recoverBoundary:!opt.background,members:opt.roster||members};
 return {result:run(opt.room||room,p,engine),dispatched};
}
try{
 const ok=setup('ok');assert.equal(ok.result,true);assert.equal(ok.dispatched,1);console.log('PASS exact runtime reopen guard with reloaded UnifiedWorkspace identity and design digest');
 for(const [label,opt] of [['settled-paused-elsewhere',{otherSettled:true}],['settled-blocked-elsewhere',{otherSettled:true,otherStatus:'blocked'}],['other-member-unresolved',{otherSettled:'other-member'}]]){const r=setup(label,opt);assert.equal(r.result,true,label);assert.equal(r.dispatched,1);console.log('PASS '+label+' does not hold this room');}
 for(const [label,opt] of [['background',{background:true}],['disabled',{disabled:true}],['owner-stop',{stopped:true}],['missing-member',{roster:[qa]}],['changed-provider',{roster:[{...member,service:'claude'},qa]}],['denied',{denied:true}],['pending-send',{pending:true}],['pending-mapping',{pendingMapping:true}],['draft',{draft:true}],['busy',{busy:true}],['terminal',{terminal:true}],['other-work',{otherWork:true}],['other-receipt',{otherHeld:'receipt'}],['other-retry-receipt',{otherHeld:'retry-receipt'}],['other-mapping',{otherHeld:'mapping'}],['other-uncertain',{otherHeld:'uncertain'}],['other-corrupt',{otherHeld:'corrupt'}],['design-change',{designChanged:true}],['full-state-change',{fullStateChanged:true}],['stale-code',{staleCode:true}],['dm',{room:'dm:other'}]]){
  const r=setup(label,opt);assert.equal(r.result,false,label);assert.equal(r.dispatched,0);console.log('PASS '+label+' rejects runtime automatic recovery');
 }
 console.log('ALL_PERSISTENT_RUNTIME_TESTS_PASSED');
}finally{fs.rmSync(temp,{recursive:true,force:true});}