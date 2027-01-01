'use strict';
const fs=require('fs'),path=require('path'),os=require('os'),assert=require('node:assert/strict'),{createRequire}=require('module');
const {DesignCanvas}=require('./design-canvas'),{SendJournal}=require('./send-journal'),{ConversationRegistry}=require('./conversations'),{isGroupRoom,roomKey,taskScope}=require('./rooms'),T=require('./human-takeover');
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'synera-takeover-runtime-'));
const source=fs.readFileSync(path.join(__dirname,'../main.js'),'utf8'),begin=source.indexOf('  authorizeTakeover:({'),end=source.indexOf('  authorizeMaster:',begin);
assert(begin>=0&&end>begin);
const master={accountId:'master',name:'Master',service:'muse',role:'Master Orchestrator',connected:true},dev={accountId:'dev',name:'Dev',service:'gemini',role:'Frontend Developer',connected:true},qa={accountId:'qa',name:'QA',service:'claude',role:'QA',connected:true};
function setup(label,opt={}){
 const dir=path.join(temp,label),root=path.join(dir,'project');fs.mkdirSync(root,{recursive:true});const canvas=new DesignCanvas(path.join(dir,'canvas.json')),state=canvas.state(),room=opt.room||'global',members=[master,dev,qa],key=roomKey(room),stage=opt.stage||'begin';
 const ownerStages=['begin','edit','preview','return'],running=!ownerStages.includes(stage)&&stage!=='launch',returned=!ownerStages.includes(stage)&&stage!=='request';
 const worker={taskId:'dev-task',name:'Dev',status:'pending'},t={id:'takeover-id',status:stage==='launch'?'returning':returned?'returned':'owner',currentCanvas:T.canvasProof(state),currentFiles:[],pending:[worker.taskId],approved:{digest:'approved-digest'}};
 const j={id:'code-id',root,phase:'work',status:running?'running':'paused',members,workers:[worker],reviewer:qa.name,orchestrator:master.name,masterState:{enabled:true},evidence:[],takeover:['begin','request'].includes(stage)?null:t};
 const engine={job:j,running,pauseRequested:!!opt.paused},u={id:'unified-id',room,kind:'integrated',phase:ownerStages.includes(stage)?'blocked':'development',codeJobId:j.id,handoff:{ownerTakeoverId:t.id},ownerHandoff:{digest:t.approved.digest}};
 const journal=new SendJournal(path.join(dir,'receipts')),registry=new ConversationRegistry(path.join(dir,'registry.json')),manager={registry,transportStates:new Map()};
 const busy=new Set(),queued=new Map(),sendQueue={has:id=>queued.has(id),size:id=>queued.get(id)||0},recoveryLocks=new Set(),manualOps=new Set(),terminals=new Map(),starting=new Map(),works=new Map([[key,engine]]),syneraBrowsers=new Map(),activeProviderScopes=new Map();
 const lane=(id,r)=>id+'|'+r,returnScope=taskScope(room,j.id+'-owner-return'),receiptKey=dev.accountId+'|'+taskScope(room,j.id),returnKey=dev.accountId+'|'+returnScope;
 if(stage==='queued')queued.set(dev.accountId,1);
 if(stage==='sending'||stage==='click'){busy.add(dev.accountId);queued.set(dev.accountId,1);activeProviderScopes.set(lane(dev.accountId,room),returnScope);}
 if(opt.pending)journal.begin(receiptKey,'old-turn');if(opt.returnPending)journal.begin(returnKey,'return-turn');
 if(opt.pendingMapping)registry.set(receiptKey,dev.service,'https://gemini.google.com/app/owned','saved-mark',{jobId:'old-turn'});
 if(opt.busy)busy.add(master.accountId);if(opt.terminal)terminals.set(key,{});if(opt.manual)manualOps.add(key);
 if(opt.draft)manager.transportStates.set(receiptKey,{draftPending:true});if(opt.returnDraft)manager.transportStates.set(returnKey,{draftPending:true});
 if(opt.otherWork)works.set('other',{running:true,job:{members:[master]}});if(opt.takeover)syneraBrowsers.set('x',{memberName:dev.name,takenOver:true});
 if(opt.otherScope)activeProviderScopes.set(lane(dev.accountId,room),'other-scope');if(opt.doubleQueue)queued.set(dev.accountId,2);
 if(opt.changedFile)fs.writeFileSync(path.join(root,'unrecorded.txt'),'drift');
 if(opt.changedCanvas)canvas.apply('user','create_artboard',{name:'Changed',kind:'desktop'});
 if(opt.stopped)u.stopRequested=true;if(opt.staleCode)u.codeJobId='different-code';if(opt.badDigest)u.ownerHandoff.digest='different';
 const dependencies={require:createRequire(path.join(__dirname,'../main.js')),path,isGroupRoom,getAutomationPrefs:()=>({enabled:()=>!opt.disabled}),getUnified:()=>({status:()=>u}),room,key,engine,manualOps,terminals,starting,designJobs:{status:()=>null,jobs:new Map()},mustRoot:()=>root,getDesign:()=>canvas,lastRosters:new Map([[room,opt.roster||members]]),memberIdOf:m=>m.accountId,serviceIdOf:m=>m.service,assertMemberPermissions:()=>{if(opt.denied)throw Error('permission denied')},busy,sendQueue,recoveryLocks,getBrowserManager:()=>manager,taskScope,getSendJournal:()=>journal,works,syneraBrowsers,lane,activeProviderScopes};
 const guard=new Function(...Object.keys(dependencies),'return ({'+source.slice(begin,end)+'}).authorizeTakeover;')(...Object.values(dependencies));
 const isWorker=['continue','admit','queued','sending','click'].includes(stage),member=isWorker?(opt.fakeMember?{...dev,accountId:'foreign'}:dev):stage==='review'?qa:undefined;
 return guard({job:j,worker:isWorker?(opt.fakeTask?{...worker}:worker):undefined,member,stage,review:stage==='review',receiptJobId:opt.receiptJobId});
}
try{
 for(const stage of ['request','begin','edit','preview','return','launch','continue','admit','queued','sending','review','finish']){assert.equal(setup('ok-'+stage,{stage,returnDraft:stage==='sending'}),true,stage);console.log('PASS '+stage+' authorization');}
 for(const [label,opt] of [['missing-member',{roster:[master,qa]}],['changed-provider',{roster:[master,{...dev,service:'claude'},qa]}],['denied',{denied:true}],['pending-send',{pending:true}],['return-pending',{returnPending:true}],['pending-mapping',{pendingMapping:true}],['draft',{draft:true}],['return-draft',{returnDraft:true}],['busy',{busy:true}],['terminal',{terminal:true}],['manual-operation',{manual:true}],['other-work',{otherWork:true}],['browser-takeover',{takeover:true}],['foreign-scope',{stage:'sending',otherScope:true}],['double-queue',{stage:'queued',doubleQueue:true}],['changed-file',{stage:'continue',changedFile:true}],['changed-canvas',{stage:'continue',changedCanvas:true}],['stale-code',{staleCode:true}],['bad-approved-digest',{stage:'launch',badDigest:true}],['wrong-member',{stage:'continue',fakeMember:true}],['wrong-task',{stage:'continue',fakeTask:true}],['revoked-master-setting',{disabled:true}],['owner-stop',{stage:'continue',stopped:true}],['paused',{stage:'continue',paused:true}],['dm',{room:'dm:other'}]]){
  assert.equal(setup(label,opt),false,label);console.log('PASS '+label+' denies owner handback');
 }
 // Reads/cursors must not break the content digest, while full text/style/asset drift does.
 const c=new DesignCanvas(path.join(temp,'presence.json'));c.apply('user','create_artboard',{id:'a',name:'A',kind:'desktop'});c.apply('user','create_text',{id:'t',artboardId:'a',text:'Original',x:10,y:10});
 const prior=c.state(),digest=T.canvasProof(prior).sha256;
 c.apply('Dev','get_canvas_state',{summary:false});assert.equal(T.canvasProof(c.state()).sha256,digest);
 c.apply('Dev','inspect_element',{elementId:'t'});assert.equal(T.canvasProof(c.state()).sha256,digest);
 const drift=JSON.parse(JSON.stringify(c.state()));drift.elements[0].text='Changed';assert.notEqual(T.canvasProof(drift).sha256,digest);
 console.log('PASS content digest ignores presence reads but detects same-revision text drift');
 assert.equal(setup('click-own-receipt',{stage:'click',returnPending:true,returnDraft:true,receiptJobId:'return-turn'}),true,'click own receipt');console.log('PASS click authorization accepts only its own return receipt');
 assert.equal(setup('click-wrong-receipt',{stage:'click',returnPending:true,receiptJobId:'other'}),false,'click wrong receipt');console.log('PASS click wrong receipt job denies owner handback');
 assert.equal(setup('click-missing-receipt',{stage:'click',receiptJobId:'return-turn'}),false,'click missing receipt');console.log('PASS click missing receipt denies owner handback');
 console.log('ALL_TAKEOVER_RUNTIME_TESTS_PASSED');
}finally{fs.rmSync(temp,{recursive:true,force:true});}