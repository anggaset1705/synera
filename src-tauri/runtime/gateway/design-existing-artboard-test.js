'use strict';
// Existing-artboard binding: an explicit instruction to correct a saved
// artboard must bind that artboard to the one non-Master designer with
// existingOnly scope and Master review. Creating/duplicating/deleting a
// replacement, touching another board, or naming a missing/ambiguous board
// must fail closed. Mocked provider sends; real DesignJobs/Unified/canvas.
const fs=require('fs'),path=require('path'),os=require('os'),assert=require('node:assert/strict');
const {DesignJobs}=require('./design-job'),{UnifiedWorkspace}=require('./unified-workspace'),{DesignCanvas}=require('./design-canvas'),{explicitArtboard}=require('./design-followup');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const wait=async(fn)=>{for(let i=0;i<1000;i++){if(fn())return;await sleep(10)}throw Error('timeout')};
const master={name:'Master',role:'Master Orchestrator',service:'muse',accountId:'master'};
const worker={name:'Designer',role:'UI/UX Designer',service:'muse',accountId:'designer'};
const worker2={name:'Designer2',role:'UI/UX Designer',service:'muse',accountId:'designer2'};
const dev={name:'Developer',role:'Frontend Developer',service:'muse',accountId:'dev'};
const call=(n,args)=>({name:'design_'+n,arguments:args}),reply=o=>({ok:true,text:JSON.stringify(o)});
const root=fs.mkdtempSync(path.join(os.tmpdir(),'synera-existing-artboard-'));let passed=0;
function pass(t){passed++;console.log('PASS '+t)}
function seed(dir){
 fs.mkdirSync(dir,{recursive:true});
 const canvas=new DesignCanvas(path.join(dir,'canvas.json'));
 canvas.apply('Designer','create_artboard',{id:'ab-original1',name:'Harbor Studio',kind:'desktop',w:1440,h:1180,bg:'#ffffff'});
 canvas.apply('Designer','create_element',{element:{id:'title',artboardId:'ab-original1',type:'text',x:30,y:30,w:500,h:60,text:'Harbor',style:{fontSize:32,color:'#111111'}}});
 canvas.apply('Designer','create_artboard',{id:'ab-extra999',name:'Extra Copy',kind:'desktop',w:1440,h:1280,bg:'#ffffff'});
 canvas.apply('Designer','create_element',{element:{id:'extra-title',artboardId:'ab-extra999',type:'text',x:30,y:30,w:500,h:60,text:'Extra',style:{fontSize:32,color:'#111111'}}});
 return canvas;
}
(async()=>{try{
 // Parser: binding language + one existing id only.
 const state={artboards:[{id:'ab-original1'},{id:'ab-extra999'}]};
 assert.deepEqual(explicitArtboard('Use the existing artboard ab-original1; do not create a replacement artboard.',state),{id:'ab-original1'});
 assert.deepEqual(explicitArtboard('Perbaiki artboard ab-original1 yang ada, jangan buat artboard baru.',state),{id:'ab-original1'});
 assert.equal(explicitArtboard('Make a new design inspired by ab-original1 please.',state),null);
 assert.match(explicitArtboard('Use the existing artboard ab-missing1; do not create a replacement.',state).error,/not found/);
 assert.match(explicitArtboard('Correct the existing artboard ab-original1 and ab-extra999, do not create a replacement.',state).error,/more than one/);
 pass('explicit parser binds one existing id, ignores reference-only, fails closed on missing/ambiguous');

 // DesignJobs: Master + one designer bound to the existing artboard.
 {
  const canvas=seed(path.join(root,'bound'));let masterCalls=0,workerCalls=0;const prompts=[];
  const d=new DesignJobs({canvasFor:()=>canvas,send:async(m,p)=>{
   prompts.push(m.name+': '+p);
   if(m.name===master.name){masterCalls++;return masterCalls===1?reply({assignments:[{name:worker.name,brief:'Correct the form on the existing artboard'}]}):reply({done:true,report:'Master review passed on the bound artboard'});}
   workerCalls++;
   if(workerCalls===1)return reply({tool_calls:[call('create_artboard',{name:'Replacement',kind:'desktop',w:1440,h:1180})]});
   if(workerCalls===2){assert.match(p,/cannot create other artboards/);return reply({tool_calls:[call('duplicate_artboard',{id:'ab-original1',kind:'desktop'}),call('delete_artboard',{id:'ab-original1'}),call('create_element',{element:{id:'stray',artboardId:'ab-extra999',type:'text',x:1,y:1,w:100,h:30,text:'Stray'}}),call('create_page',{name:'Nope'})]});}
   if(workerCalls===3){assert.match(p,/Cannot delete owner-selected artboard/);assert.match(p,/not assigned to this worker/);return reply({tool_calls:[call('update_element',{id:'title',patch:{text:'Harbor corrected'}})]});}
   return reply({done:true,report:'Corrected in place'});
  }});
  const job=d.start({room:'global',task:'Correct the existing artboard ab-original1; do not create a replacement artboard.',members:[master,worker],artboardId:'ab-original1'});
  assert.equal(job.artboardId,'ab-original1');assert.equal(job.master,master.name);
  await wait(()=>!d.status('global').running);
  const done=d.status('global'),s=canvas.state();
  assert.equal(done.status,'done',JSON.stringify(done));
  assert.equal(masterCalls,2); // plan + review
  assert.deepEqual(s.artboards.map(a=>a.id),['ab-original1','ab-extra999']);
  assert.equal(s.elements.find(e=>e.id==='title').text,'Harbor corrected');
  assert.equal(s.elements.find(e=>e.id==='extra-title').text,'Extra');
  assert(!s.elements.some(e=>e.id==='stray'));
  assert(prompts.some(p=>p.startsWith('Master:')&&/EXISTING artboard ab-original1/.test(p)));
  assert(prompts.some(p=>p.startsWith('Designer:')&&/Edit THIS artboard in place only/.test(p)));
  pass('Master+designer bound existingOnly: replacement/duplicate/delete/other-board blocked, in-place edit + Master review done');
 }

 // Ambiguous teams and assignments fail before any provider turn.
 {
  const canvas=seed(path.join(root,'reject'));
  const d=new DesignJobs({canvasFor:()=>canvas,send:async()=>{throw Error('must not send')}});
  assert.throws(()=>d.start({room:'global',task:'Correct the existing artboard ab-original1 now',members:[master,worker,worker2],artboardId:'ab-original1'}),/exactly one designer/);
  assert.throws(()=>d.start({room:'global',task:'Correct the existing artboard ab-original1 now',members:[master],artboardId:'ab-original1'}),/exactly one designer|Select 1/);
  assert.throws(()=>d.start({room:'global',task:'Revise the saved design boards please',members:[master,worker],boards:{Designer:[]}}),/every designer needs a saved artboard/);
  assert.throws(()=>d.start({room:'global',task:'Revise the saved design boards please',members:[master,worker],boards:{Master:['ab-original1'],Designer:['ab-original1']}}),/Invalid artboard assignment/);
  assert.equal(canvas.state().artboards.length,2);
  pass('two designers / master-only / empty or master board assignment rejected pre-send');
 }

 // Boards follow-up is existingOnly too (no replacement via revise path).
 {
  const canvas=seed(path.join(root,'boards'));let calls=0;
  const d=new DesignJobs({canvasFor:()=>canvas,send:async(m,p)=>{
   calls++;
   if(calls===1)return reply({tool_calls:[call('create_artboard',{name:'Replacement',kind:'desktop'})]});
   if(calls===2){assert.match(p,/cannot create other artboards/);return reply({tool_calls:[call('update_element',{id:'title',patch:{text:'Harbor revised'}})]});}
   return reply({done:true,report:'Revised in place'});
  }});
  d.start({room:'global',task:'Revise the saved Harbor design please',members:[worker],boards:{Designer:['ab-original1']}});
  await wait(()=>!d.status('global').running);
  assert.equal(d.status('global').status,'done');
  assert.deepEqual(canvas.state().artboards.map(a=>a.id),['ab-original1','ab-extra999']);
  pass('boards follow-up existingOnly blocks replacement artboard');
 }

 // Unified integrated: explicit task auto-binds, handoff scopes to bound board.
 {
  const dir=path.join(root,'unified'),canvas=seed(dir),project=path.join(dir,'project');fs.mkdirSync(project);
  let masterCalls=0,workerCalls=0,codeStarts=0,u;
  const d=new DesignJobs({canvasFor:()=>canvas,onChange:(r,j)=>u.designChanged(r,j),send:async(m)=>{
   if(m.name===master.name){masterCalls++;return masterCalls===1?reply({assignments:[{name:worker.name,brief:'Correct the existing form'}]}):reply({done:true,report:'Final design PASS'});}
   workerCalls++;
   return workerCalls===1?reply({tool_calls:[call('update_element',{id:'title',patch:{text:'Harbor final'}})]}):reply({done:true,report:'Corrected'});
  }});
  u=new UnifiedWorkspace({dir:path.join(dir,'runs'),canvasFor:()=>canvas,preflight:()=>{},designStart:p=>d.start(p),designStop:r=>d.stop(r),codeStatus:()=>null,codeStart:async()=>{codeStarts++;return {id:'code-1',status:'running',running:true}},codePause:()=>{}});
  const task='Continue the existing Harbor work. Use the existing Design Studio artboard ab-original1; do not create a replacement artboard. Designer corrects it, Master reviews, then implement HTML/CSS/JS.';
  const started=u.start({room:'global',kind:'integrated',task,designMembers:[master,worker],developmentMembers:[dev],root:project});
  assert.equal(started.run.artboardId,'ab-original1');
  assert.equal(started.job.artboardId,'ab-original1');
  await wait(()=>u.view('global').phase==='development');
  const j=u.status('global');
  assert.equal(codeStarts,1);assert.equal(masterCalls,2);
  assert.deepEqual(j.handoff.state.artboards.map(a=>a.id),['ab-original1']);
  assert(j.handoff.state.elements.every(e=>e.artboardId==='ab-original1'));
  assert.equal(canvas.state().artboards.length,2);
  pass('integrated explicit task binds designer, Master reviews, handoff contains bound artboard only');
 }

 // Unified fail-closed: missing / mismatched / boards-conflict never start design.
 {
  const dir=path.join(root,'unified-reject'),canvas=seed(dir);let starts=0;
  const u=new UnifiedWorkspace({dir:path.join(dir,'runs'),canvasFor:()=>canvas,preflight:()=>{},designStart:()=>{starts++;throw Error('must not start')},codeStatus:()=>null});
  assert.throws(()=>u.start({room:'global',kind:'integrated',task:'Use the existing artboard ab-missing1; do not create a replacement. Implement HTML.',designMembers:[master,worker],developmentMembers:[dev],root:dir}),/not found/);
  assert.throws(()=>u.start({room:'global',kind:'design',task:'Use the existing artboard ab-original1; do not create a replacement.',designMembers:[master,worker],artboardId:'ab-extra999'}),/does not match/);
  assert.throws(()=>u.start({room:'global',kind:'design',task:'Use the existing artboard ab-original1; do not create a replacement.',designMembers:[master,worker],boards:{Designer:['ab-original1']}}),/without a separate artboard assignment/);
  assert.equal(starts,0);assert.equal(u.status('global'),null);
  assert.equal(canvas.state().artboards.length,2);
  pass('unified missing/mismatched/conflicting binding fails closed with no design start');
 }

 // Studio + chat wiring (static): selected-artboard allows Master review and
 // a brief naming an artboard cannot silently start unbound.
 {
  const studio=fs.readFileSync(path.join(__dirname,'..','..','..','renderer','design-studio.js'),'utf8');
  assert.match(studio,/1 designer \+ Master review/);
  assert.match(studio,/named\[0\]!==String\(S\.selArt/);
  assert.match(studio,/members\.filter\(function\(m\)\{return !isMaster\(m\);\}\)\.length!==1/);
  const main=fs.readFileSync(path.join(__dirname,'..','main.js'),'utf8');
  assert.match(main,/bound\?\.id\?\{artboardId:bound\.id\}/);
  pass('studio selected-artboard + chat explicit binding wiring present');
 }
 console.log('ALL '+passed+' EXISTING-ARTBOARD GROUPS PASSED');
}finally{fs.rmSync(root,{recursive:true,force:true,maxRetries:5,retryDelay:100})}})().catch(e=>{console.error(e.stack);process.exitCode=1});
