'use strict';
const fs=require('fs'),path=require('path'),os=require('os'),assert=require('node:assert/strict');
const {DesignJobs,designDigest}=require('./design-job'),{UnifiedWorkspace}=require('./unified-workspace'),{DesignCanvas}=require('./design-canvas');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const wait=async(fn)=>{for(let i=0;i<1000;i++){if(fn())return;await sleep(10)}throw Error('timeout')};
const room='global',master={name:'Master',role:'Master Orchestrator',service:'muse',accountId:'master'},worker={name:'Designer',role:'UI/UX Designer',service:'muse',accountId:'designer'},dev={name:'Developer',role:'Frontend Developer',service:'muse',accountId:'dev'};
const call=(n,args)=>({name:'design_'+n,arguments:args}),reply=o=>({ok:true,text:JSON.stringify(o)});
const root=fs.mkdtempSync(path.join(os.tmpdir(),'synera-turn-recovery-'));let passed=0;
function pass(t){passed++;console.log('PASS '+t)}
async function fixture(name,{negative=false,exhaustAgain=false,transport=false,external=false}={}){
 const dir=path.join(root,name);fs.mkdirSync(dir);const canvas=new DesignCanvas(path.join(dir,'canvas.json'));const project=path.join(dir,'project');fs.mkdirSync(project);
 let u,d,reviewCount=0,workerCount=0,revisionCalls=0,resumed=false,codeStarts=0,code=null,masterCount=0,mutations=0;
 const correction='Fix the existing title contrast and preserve the original board.';
 const config={dir:path.join(dir,'runs'),canvasFor:()=>canvas,autoRecoveryEnabled:()=>true,preflight:()=>{},designStart:p=>d.start(p),designResume:(j,r)=>{assert(r.turnLimit);assert.match(r.revisionBrief,/Fix the existing title contrast/);resumed=true;return d.start({room:j.room,task:j.task,members:j.designMembers,artboardId:r.artboardId,resume:r})},designStop:r=>d.stop(r),codeStatus:()=>code,codeStart:async p=>{codeStarts++;assert.match(p.task,/design_get_canvas_state/);assert.match(p.task,/Revision /);assert.equal(canvas.state().artboards.length,1);code={id:'code-fixture',status:'running',running:true};return code},codePause:()=>{}};
 u=new UnifiedWorkspace(config);
 d=new DesignJobs({canvasFor:()=>canvas,onChange:(r,j)=>u.designChanged(r,j),send:async(m,p)=>{
  if(m===master||m.name===master.name){masterCount++;if(masterCount===1)return reply({assignments:[{name:worker.name,brief:'Create one editable board with title'}]});reviewCount++;if(reviewCount===1)return reply({done:false,report:correction,fixes:[{name:worker.name,brief:correction}]});return negative?reply({done:false,report:'Unresolved contrast'}):reply({done:true,report:'Final review passed'});}
  workerCount++;
  if(!resumed&&reviewCount===0){
   if(workerCount===1)return reply({tool_calls:[call('create_artboard',{id:'board',name:'Harbor',kind:'desktop',w:1440,h:1180})]});
   if(workerCount===2)return reply({tool_calls:[call('create_element',{element:{id:'title',artboardId:'board',type:'text',x:30,y:30,w:500,h:60,text:'Harbor',style:{fontSize:32}}})]});
   if(workerCount<=5)return reply({tool_calls:Array.from({length:5},()=>call('update_element',{id:'title',patch:{text:'Harbor '+(++mutations)}}))});
   return reply({done:true,report:'Draft saved'});
  }
  if(resumed&&!exhaustAgain){assert.match(p,/Master review|MASTER REVISION|REVISION/);return reply({done:true,report:'Correction complete'});}
  revisionCalls++;
  if(transport&&revisionCalls===2)return {ok:false,error:'Send unconfirmed'};
  if(external&&revisionCalls===2)canvas.apply('user','create_element',{element:{id:'owner-note',artboardId:'board',type:'text',x:10,y:110,w:200,h:40,text:'Owner change'}});
  return reply({tool_calls:Array.from({length:5},()=>call('update_element',{id:'title',patch:{text:'Harbor revised '+(++mutations)}}))});
 }});
 const first=u.start({room,kind:'integrated',task:'Create Harbor UI and frontend',designMembers:[master,worker],developmentMembers:[dev],root:project});
 await wait(()=>u.view(room).phase==='blocked'&&!d.status(room).running);
 return {u,d,canvas,first,config,dir,get codeStarts(){return codeStarts},get masterCount(){return masterCount},get revisionCalls(){return revisionCalls}};
}
(async()=>{try{
 let f=await fixture('long'),j=f.u.status(room),s=f.canvas.state(),cp=j.designJob.turnCheckpoint;
 assert(s.revision>50);assert.equal(s.history.length,50);assert.equal(cp.digest,designDigest(s));assert.equal(cp.revision,s.revision);assert.equal(j.autoRecovery.attempts,0);assert.equal(f.u.view(room).canResume,true);assert.equal(f.codeStarts,0);
 assert.equal(f.revisionCalls,9);pass('adaptive revision budget, >50 verified mutations and exact digest, manual recovery only');
 const restored=new UnifiedWorkspace(f.config);assert.equal(restored.view(room).canResume,true);
 await f.u.resume(room);await wait(()=>f.u.view(room).phase==='development');
 j=f.u.status(room);assert.equal(j.id,f.first.run.id);assert.equal(j.designJob.id,f.first.job.id);assert.equal(j.designJob.revisions,1);assert.equal(j.designJob.turnResumeUsed,true);assert.equal(f.masterCount,3);assert.equal(f.codeStarts,1);assert.equal(f.canvas.state().revision,s.revision);assert.equal(j.handoff.revision,s.revision);pass('same job/board, saved correction, fresh Master review and exactly one handoff');
 f=await fixture('negative',{negative:true});await f.u.resume(room);await wait(()=>f.u.view(room).phase==='blocked'&&!f.d.status(room).running);assert.match(f.u.view(room).reason,/Unresolved contrast/);assert.equal(f.u.view(room).canResume,false);assert.equal(f.codeStarts,0);pass('negative Master review cannot hand off');
 f=await fixture('budget',{exhaustAgain:true});await f.u.resume(room);await wait(()=>f.u.view(room).phase==='blocked'&&!f.d.status(room).running);assert.equal(f.u.view(room).canResume,false);assert.equal(f.u.status(room).designJob.turnResumeUsed,true);assert.equal(f.codeStarts,0);pass('one manual continuation maximum');
 f=await fixture('owner-edit');f.canvas.apply('user','create_element',{element:{id:'owner-note',artboardId:'board',type:'text',x:10,y:110,w:200,h:40,text:'Owner change'}});assert.equal(f.u.view(room).canResume,false);await assert.rejects(f.u.resume(room),/manual inspection/);pass('owner edit invalidates checkpoint');
 f=await fixture('external',{external:true});assert.equal(f.u.view(room).canResume,false);assert(!f.u.status(room).designJob.turnCheckpoint);pass('external mutation during work invalidates trace');
 f=await fixture('transport',{transport:true});assert.equal(f.u.view(room).canResume,false);assert(!f.u.status(room).designJob.turnCheckpoint);pass('uncertain transport cannot gain turn-limit recovery');
 f=await fixture('legacy');const file=f.u.file(room);j=JSON.parse(fs.readFileSync(file,'utf8'));delete j.designJob.turnCheckpoint;fs.writeFileSync(file,JSON.stringify(j));const legacy=new UnifiedWorkspace(f.config);assert.equal(legacy.view(room).canResume,false);pass('legacy checkpoint without proof fails closed');
 console.log('ALL '+passed+' DESIGN TURN RECOVERY GROUPS PASSED');
}finally{fs.rmSync(root,{recursive:true,force:true,maxRetries:5,retryDelay:100})}})().catch(e=>{console.error(e.stack);process.exitCode=1});