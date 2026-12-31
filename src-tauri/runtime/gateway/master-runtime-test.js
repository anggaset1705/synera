'use strict';
const fs=require('fs'),path=require('path'),os=require('os'),assert=require('node:assert/strict'),{createRequire}=require('module');
const {hash}=require('./workspace'),{DesignCanvas}=require('./design-canvas'),{compactState}=require('./design-job'),{SendJournal}=require('./send-journal'),{ConversationRegistry}=require('./conversations'),{isGroupRoom,roomKey,taskScope,busyJob}=require('./rooms');
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'synera-master-runtime-'));
const source=fs.readFileSync(path.join(__dirname,'../main.js'),'utf8'),begin=source.indexOf('  authorizeMaster:({job,member,stage})=>'),end=source.indexOf('  verifyFailover:',begin);
assert(begin>=0&&end>begin);
const master={accountId:'master',name:'Master',service:'muse',role:'Master Orchestrator',connected:true},dev={accountId:'dev',name:'Dev',service:'gemini',role:'Frontend Developer',connected:true},qa={accountId:'qa',name:'QA',service:'claude',role:'QA',connected:true};
function setup(label,opt={}){
 const dir=path.join(temp,label),root=path.join(dir,'project');fs.mkdirSync(root,{recursive:true});
 const realCanvas=new DesignCanvas(path.join(dir,'canvas.json')),saved=realCanvas.state(),state={...saved},canvas={state:()=>state},compact=compactState({state:()=>saved}),room=opt.room||'global',members=[master,dev,qa],key=roomKey(room);
 const j={id:'code-id',root,phase:'verify',status:'running',members,reviewer:qa.name,orchestrator:master.name,masterState:{enabled:true},recoveryState:{canvasDigest:require('./persistent-task').canvasDigest(saved)}};
 const engine={job:j,running:true,pauseRequested:!!opt.paused},u={id:'unified-id',room,kind:'integrated',phase:'development',masterIntelligence:true,codeJobId:j.id,handoff:{revision:compact.revision,sha256:hash(JSON.stringify(compact))}};
 const journal=new SendJournal(path.join(dir,'receipts')),registry=new ConversationRegistry(path.join(dir,'registry.json')),manager={registry,transportStates:new Map()};
 const busy=new Set(),queued=new Map(),sendQueue={has:id=>queued.has(id),size:id=>queued.get(id)||0},recoveryLocks=new Set(),manualOps=new Map(),terminals=new Map(),works=new Map([[key,engine]]),syneraBrowsers=new Map(),activeProviderScopes=new Map();
 const lane=(id,r)=>id+'|'+r,verdictScope=taskScope(room,j.id+'-master-verdict'),receiptKey=master.accountId+'|'+taskScope(room,j.id),verdictKey=master.accountId+'|'+verdictScope,stage=opt.stage||'admit';
 if(stage==='queued')queued.set(master.accountId,1);
 if(stage==='sending'){busy.add(master.accountId);queued.set(master.accountId,1);activeProviderScopes.set(lane(master.accountId,room),verdictScope);}
 if(opt.pending)journal.begin(receiptKey,'old-turn');
 if(opt.verdictPending)journal.begin(verdictKey,'old-verdict');
 if(opt.pendingMapping)registry.set(receiptKey,master.service,'https://muse.ai/thread/owned','saved-mark',{jobId:'old-turn'});
 if(opt.busy)busy.add(dev.accountId);if(opt.terminal)terminals.set(key,{});
 if(opt.draft)manager.transportStates.set(receiptKey,{draftPending:true});
 if(opt.verdictDraft)manager.transportStates.set(verdictKey,{draftPending:true});
 if(opt.otherWork)works.set('other',{status:()=>({status:'running'}),job:{members:[master]}});
 if(opt.otherHeld||opt.otherSettled){
  const other='grp-'+'a'.repeat(32),foreign=master.accountId+'|task-'+other+'-0ther1d';
  works.set(other,{running:false,status:()=>({status:opt.otherStatus||'paused'}),job:{id:'0ther1d',members:[master]}});
  if(opt.otherHeld==='receipt')journal.begin(foreign,'foreign-turn');
  if(opt.otherHeld==='retry-receipt')journal.begin(foreign+'-worker-2','foreign-turn');
  if(opt.otherHeld==='mapping')registry.set(foreign,master.service,'https://muse.ai/thread/foreign','mark',{jobId:'foreign-turn'});
  if(opt.otherHeld==='uncertain')manager.transportStates.set(foreign,{uncertain:true});
  if(opt.otherHeld==='corrupt')fs.writeFileSync(journal.file(foreign),'{broken');
  if(opt.otherSettled==='other-member')journal.begin('someone-else|task-'+other+'-0ther1d','foreign-turn');
 }
 if(opt.takeover)syneraBrowsers.set('x',{memberName:master.name,takenOver:true});
 if(opt.otherScope)activeProviderScopes.set(lane(master.accountId,room),'other-scope');
 if(opt.doubleQueue)queued.set(master.accountId,2);
 if(opt.designChanged)state.revision++;
 if(opt.fullStateChanged)state.fixtureDrift=true;
 if(opt.stopped)u.stopRequested=true;if(opt.staleCode)u.codeJobId='different-code';if(opt.wrongPhase)j.phase='work';
 const dependencies={require:createRequire(path.join(__dirname,'../main.js')),path,isGroupRoom,getAutomationPrefs:()=>({enabled:()=>!opt.disabled}),getUnified:()=>({status:()=>u}),room,key,engine,manualOps,terminals,designJobs:{status:()=>null,jobs:new Map()},mustRoot:()=>root,getDesign:()=>canvas,lastRosters:new Map([[room,opt.roster||members]]),memberIdOf:m=>m.accountId,serviceIdOf:m=>m.service,assertMemberPermissions:()=>{if(opt.denied)throw Error('permission denied')},busy,sendQueue,recoveryLocks,getBrowserManager:()=>manager,taskScope,getSendJournal:()=>journal,works,busyJob,syneraBrowsers,lane,activeProviderScopes};
 const guard=new Function(...Object.keys(dependencies),'return ({'+source.slice(begin,end)+'}).authorizeMaster;')(...Object.values(dependencies));
 return guard({job:j,member:opt.wrongMember?qa:master,stage});
}
try{
 for(const [label,opt] of [['admit',{}],['queued',{stage:'queued'}],['sending',{stage:'sending',verdictDraft:true}],['finish',{stage:'finish'}],['settled-paused-elsewhere',{otherSettled:true}],['settled-blocked-elsewhere',{otherSettled:true,otherStatus:'blocked'}],['other-member-unresolved',{otherSettled:'other-member'}]]){assert.equal(setup(label,opt),true,label);console.log('PASS '+label+' exact runtime authorization');}
 for(const [label,opt] of [['disabled',{disabled:true}],['paused',{paused:true}],['owner-stop',{stopped:true}],['missing-member',{roster:[master,qa]}],['changed-provider',{roster:[{...master,service:'claude'},dev,qa]}],['denied',{denied:true}],['pending-send',{pending:true}],['verdict-pending',{verdictPending:true}],['pending-mapping',{pendingMapping:true}],['draft',{draft:true}],['verdict-draft',{verdictDraft:true}],['busy',{busy:true}],['terminal',{terminal:true}],['other-work',{otherWork:true}],['other-receipt',{otherHeld:'receipt'}],['other-retry-receipt',{otherHeld:'retry-receipt'}],['other-mapping',{otherHeld:'mapping'}],['other-uncertain',{otherHeld:'uncertain'}],['other-corrupt',{otherHeld:'corrupt'}],['takeover',{takeover:true}],['foreign-active-scope',{stage:'sending',otherScope:true}],['double-queue',{stage:'queued',doubleQueue:true}],['design-change',{designChanged:true}],['full-state-change',{fullStateChanged:true}],['stale-code',{staleCode:true}],['wrong-phase',{wrongPhase:true}],['wrong-member',{wrongMember:true}],['dm',{room:'dm:other'}]]){
  assert.equal(setup(label,opt),false,label);console.log('PASS '+label+' denies runtime Master dispatch');
 }
 console.log('ALL_MASTER_RUNTIME_TESTS_PASSED');
}finally{fs.rmSync(temp,{recursive:true,force:true});}