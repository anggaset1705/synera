'use strict';
const fs=require('fs'),os=require('os'),path=require('path'),assert=require('node:assert/strict');
const {UnifiedWorkspace}=require('./unified-workspace'),{DesignCanvas}=require('./design-canvas'),{DesignJobs}=require('./design-job'),{WorkSupervisor}=require('./work-supervisor'),{WorkspaceTools,hash}=require('./workspace'),{runAgent}=require('./muse-agent-engine'),T=require('./human-takeover');
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'synera-owner-takeover-')),room='global';
const m=(name,role,service)=>({name,role,service,accountId:name.toLowerCase(),connected:true});
const master=m('Master','Master Orchestrator','muse'),designer=m('Designer','UI/UX Designer','muse'),front=m('Front','Frontend Developer','gemini'),back=m('Back','Backend Developer','claude'),qa=m('QA','QA','muse'),members=[master,front,back,qa];
const answer=o=>({ok:true,text:JSON.stringify(o)}),tool=(name,args)=>answer({tool_calls:[{name,arguments:args}]}),sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function settle(fn){for(let i=0;i<1000;i++){if(fn())return;await sleep(10)}throw Error('wait timeout');}
async function setup(label,opt={}){
 const dir=path.join(temp,label),root=path.join(dir,'project'),canvasFile=path.join(dir,'canvas.json'),file=path.join(dir,'code.json');fs.mkdirSync(root,{recursive:true});
 const canvas=new DesignCanvas(canvasFile),canvasFor=()=>canvas,events=[],calls={front:0,back:0,design:0,qa:0,master:0};let u,w,d,request=false,allowed=true;
 const author=()=>allowed;
 const config={masterEnabled:()=>true,dir:path.join(dir,'runs'),canvasFor,designStart:p=>d.start(p),designStop:r=>d.stop(r),codeStatus:()=>w.status(),codePause:()=>w.pause(),codeStart:async p=>w.start({root:p.root,task:p.task,members:p.members,mode:'development',failoverRevision:p.failoverRevision,failoverCanvas:true,masterIntelligence:p.masterIntelligence,recoveryCanvasDigest:T.canvasProof(canvas.state()).sha256}),preflight:()=>{},notify:(r,event)=>events.push(event)};
 function workConfig(){return {file,planGroup:true,run:async()=>({ok:false,stderr:'not git'}),toolsFactory:r=>new WorkspaceTools(r,{designCanvas:canvas}),authorizeMaster:author,authorizeTakeover:author,canvasState:()=>canvas.state(),
  update:j=>{u?.codeChanged(room,j);if(!request&&j.workers?.some(x=>x.name==='Front'&&x.checkpoint?.writes?.length&&x.status==='pending')){request=true;w.requestTakeover();}},
  publish:(name,text)=>events.push({name,text}),
  workerEngine:async p=>{
   assert.equal(p.member.name,'Front');calls.front++;let i=0;
   return runAgent({...p,designFile:canvasFile,timeoutMs:15000,send:async()=>++i===1?tool('design_get_canvas_state',{summary:false}):i===2?tool('list_files',{path:'.'}):i===3?tool('write_file',{path:'style.css',content:'body{color:blue}'}):i===4?tool('read_file',{path:'style.css'}):answer({status:'done',summary:'Front stylesheet saved',actions:[]})});
  },
  send:async(member,prompt,ids,meta)=>{
   const lines=prompt.split('\n'),nonce=prompt.match(/"nonce":"([^"]+)"/)?.[1];
   if(meta?.masterDecision){calls.master++;const s=JSON.parse(lines.at(-1)),brief=JSON.parse(lines.at(-2));assert.equal(brief.ownerHandoff.canvasAfter.revision,canvas.state().revision);assert.equal(brief.ownerHandoff.files[0].path,'style.css');return answer({nonce:s.nonce,jobId:s.jobId,digest:s.digest,decision:'accept',reason:'Owner changes and QA accepted',tasks:[]});}
   if(prompt.includes('TEAM COMMANDER'))return answer({nonce,assignments:[{member:'Front',task:'Create stylesheet',acceptance:'Saved CSS',mode:'development',dependsOn:[]},{member:'Back',task:'Create HTML with updated heading and stylesheet',acceptance:'HTML uses latest design and CSS',mode:'development',dependsOn:['Front']}]});
   const reply=(status,actions=[])=>answer({nonce,status,report:'Verified fixture',actions});
   if(member.name==='Back'){
    calls.back++;assert(meta.takeoverTaskId);assert(prompt.includes('OWNER HANDOFF'));assert(prompt.includes(w.job.takeover.approved.digest));
    if(opt.badFormat&&calls.back<=opt.badFormat){if(calls.back>1)assert.match(prompt,/FORMAT CORRECTION/);return {ok:true,text:'{"nonce":"'+nonce+'","status":"continue","actions":[{"op":"write","path":"index.html","expectedHash":"NEW","content":"<h1 class="broken">x</h1>"}]}'};}
    const step=calls.back-(opt.badFormat||0);
    if(opt.revoke){allowed=false;return reply('continue',[{op:'list',path:'.'}]);}
    if(opt.earlyWrite)return reply('continue',[{op:'write',path:'index.html',expectedHash:'NEW',content:'unsafe'}]);
    if(opt.noRead&&calls.back===1)return reply('ready');
    if(step===1)return reply('continue',[{op:'design_get_canvas_state',summary:false}]);
    if(step===2){assert.match(prompt,/OWNER UPDATED/);return reply('continue',[{op:'read',path:'style.css'}]);}
    if(step===3){assert.match(prompt,/color:green/);if(opt.overwrite)return reply('continue',[{op:'write',path:'style.css',expectedHash:'NEW',content:'destroy owner change'}]);return reply('continue',[{op:'write',path:'index.html',expectedHash:'NEW',content:'<!doctype html><link rel="stylesheet" href="style.css"><h1>OWNER UPDATED</h1>'}]);}
    return reply('ready');
   }
   assert.equal(member.name,'QA');assert(meta.takeoverReview);calls.qa++;
   if(opt.qaNoRead)return reply('pass');
   if(opt.qaBatch){
    const both=[{op:'design_get_canvas_state',summary:false},{op:'read',path:'style.css'}];
    if(calls.qa===1)return reply('pass');
    if(opt.qaBatch>1||calls.qa===2){if(calls.qa===2)assert.match(prompt,/PASS is not accepted yet/);return reply('continue',both);}
    if(calls.qa===3){assert.match(prompt,/asked for 2 reads at once, so none was executed/);assert(!w.job.evidence.some(e=>e.reviewer));return reply('continue',both.slice(0,1));}
    if(calls.qa===4)return reply('continue',both.slice(1));
    return reply('pass');
   }
   if(opt.qaWrite)return reply('continue',[{op:'write',path:'index.html',expectedHash:'NEW',content:'x'},{op:'read',path:'style.css'}]);
   if(calls.qa===1)return reply('continue',[{op:'design_get_canvas_state',summary:false}]);
   if(calls.qa===2){assert.match(prompt,/OWNER UPDATED/);return reply('continue',[{op:'read',path:'style.css'}]);}
   if(opt.qaReject)return reply('revise');
   return reply('pass');
  }
 }}
 w=new WorkSupervisor(workConfig());
 d=new DesignJobs({canvasFor,onChange:(r,j)=>u.designChanged(r,j),send:async(member,prompt)=>{
  if(member.name==='Master')return answer(prompt.includes('READ-ONLY REVIEW')?{done:true,report:'Design reviewed'}:{assignments:[{name:'Designer',brief:'Create heading artboard'}]});
  calls.design++;
  if(calls.design===1)return tool('design_create_artboard',{id:'owner-board',name:'Owner test',kind:'desktop'});
  if(calls.design===2)return tool('design_create_elements',{elements:[{id:'owner-title',type:'text',artboardId:'owner-board',x:20,y:20,w:500,h:50,text:'BEFORE OWNER',style:{fontSize:32}}]});
  return answer({done:true,report:'Design saved'});
 }});
 u=new UnifiedWorkspace(config);canvas.agentWriteGuard=()=>!u.reserved(room);
 const initial=u.start({room,kind:'integrated',task:'Create a static website with heading and CSS',designMembers:[master,designer],developmentMembers:members,root});
 await settle(()=>!w.running&&u.status(room)?.phase==='blocked');
 assert.equal(w.job.status,'paused',JSON.stringify(w.job.log));assert.equal(calls.front,1);assert.equal(calls.back,0);
 assert.equal(w.job.workers[0].status,'ready',JSON.stringify({workers:w.job.workers,log:w.job.log}));assert.equal(w.job.workers[1].rounds,0);assert(w.status().takeoverView.canBegin);
 w.beginTakeover();assert.equal(w.job.takeover.status,'owner');assert.equal(u.view(room).takeover.status,'owner');assert.throws(()=>w.resume(root),/ordinary resume/);
 async function editFile(content,expected=hash('body{color:blue}')){
  const f=T.beforeFile(w.job,canvas.state(),'style.css',expected,content),tools=new WorkspaceTools(root);
  const result=await tools.execute({op:'write',path:'style.css',expectedHash:expected,content},false);assert(result.ok);
  T.recordFile(w.job,'style.css',f.hash,hash(content));w.save();
 }
 function editCanvas(){
  const before=canvas.state();T.assertOwner(w.job,before);
  canvas.applyOwnerTakeover('update_element',{elementId:'owner-title',text:'OWNER UPDATED',expectedRevision:before.revision});
  const after=canvas.state();assert.equal(after.elements.find(e=>e.id==='owner-title').text,'OWNER UPDATED');T.recordCanvas(w.job,before,after,'update_element');w.save();
 }
 async function approve(p){const approved=w.adoptTakeover(p.digest);u.adoptOwnerHandoff(room,approved);w.launchTakeover();await settle(()=>!w.running);return u.view(room);}
 return {get w(){return w},get u(){return u},root,canvas,file,initial,calls,events,editFile,editCanvas,approve,reopen(){w=new WorkSupervisor(workConfig());u=new UnifiedWorkspace(config);return {w,u};}};
}
(async()=>{
 let f=await setup('success');let beforeId=f.w.job.id,taskIds=f.w.job.workers.map(w=>w.taskId);
 await f.editFile('body{color:green}');f.editCanvas();
 let p=f.w.previewTakeover();assert.equal(p.files.length,1);assert.equal(p.files[0].before,hash('body{color:blue}'));assert.equal(p.files[0].after,hash('body{color:green}'));assert.equal(p.elements.modified,1);assert.equal(p.canvasAfter.revision,p.canvasBefore.revision+1);
 f.reopen();assert.equal(f.w.job.takeover.status,'owner');assert.equal(f.u.view(room).takeover.preview.digest,p.digest);
 const end=await f.approve(p);assert.equal(end.phase,'completed',JSON.stringify(f.w.job.log));assert.equal(f.w.job.id,beforeId);assert.deepEqual(f.w.job.workers.map(w=>w.taskId),taskIds);assert.equal(f.calls.front,1);assert.equal(f.calls.back,4);assert.equal(f.calls.qa,3);assert.equal(f.calls.master,1);assert.equal(f.w.job.takeover.status,'completed');assert.equal(end.takeover.status,'completed');assert.equal(fs.readFileSync(path.join(f.root,'style.css'),'utf8'),'body{color:green}');assert.match(fs.readFileSync(path.join(f.root,'index.html'),'utf8'),/OWNER UPDATED/);assert(f.w.job.evidence.some(e=>e.provenance==='owner-takeover'&&e.hash===hash('body{color:green}')));assert(f.w.job.evidence.some(e=>e.provenance==='return-agent'));assert(f.events.some(e=>e.text?.includes('Owner handoff confirmed')));assert.equal(f.u.status(room).previousHandoff.revision,p.canvasBefore.revision);
 console.log('PASS actual design and Rust worker -> drain wave -> owner file and canvas edits -> durable preview/restart -> same task IDs, untouched worker reads latest changes -> QA + Master -> Completed');
 f=await setup('format-corrected',{badFormat:2});await f.editFile('body{color:green}');f.editCanvas();const fixed=await f.approve(f.w.previewTakeover());assert.equal(fixed.phase,'completed',JSON.stringify(f.w.job.log));assert.equal(f.calls.back,6);assert.equal(f.w.job.workers[1].formatRetries,2);assert.match(fs.readFileSync(path.join(f.root,'index.html'),'utf8'),/OWNER UPDATED/);console.log('PASS two unreadable replies execute nothing, are corrected, then complete');
 f=await setup('format-exhausted',{badFormat:9});await f.editFile('body{color:green}');f.editCanvas();const stuck=await f.approve(f.w.previewTakeover());assert.equal(stuck.phase,'blocked');assert.equal(f.calls.back,3);assert(!fs.existsSync(path.join(f.root,'index.html')));assert.equal(f.calls.master,0);console.log('PASS persistent unreadable replies stop after two corrections with nothing executed');
 f=await setup('qa-batched-reads',{qaBatch:1});await f.editFile('body{color:green}');f.editCanvas();const batched=await f.approve(f.w.previewTakeover());assert.equal(batched.phase,'completed',JSON.stringify(f.w.job.log));assert.equal(f.calls.qa,5);assert.equal(f.calls.master,1);console.log('PASS QA batching allowed reads is corrected, reads one at a time, then completes');
 f=await setup('qa-batch-exhausted',{qaBatch:2});await f.editFile('body{color:green}');f.editCanvas();const batchStop=await f.approve(f.w.previewTakeover());assert.equal(batchStop.phase,'blocked');assert.equal(f.calls.qa,4);assert.equal(f.calls.master,0);assert(!f.w.job.evidence.some(e=>e.reviewer));console.log('PASS persistent QA batching stops after two corrections with nothing executed');
 f=await setup('qa-write',{qaWrite:true});await f.editFile('body{color:green}');f.editCanvas();const qaWrite=await f.approve(f.w.previewTakeover());assert.equal(qaWrite.phase,'blocked');assert.equal(f.calls.qa,1);assert.equal(f.calls.master,0);assert.match(fs.readFileSync(path.join(f.root,'index.html'),'utf8'),/OWNER UPDATED/);console.log('PASS QA write request blocks at once and changes nothing');
 f=await setup('stale-hash');await assert.rejects(f.editFile('body{color:green}','wrong'),/Stale editor/);assert.equal(fs.readFileSync(path.join(f.root,'style.css'),'utf8'),'body{color:blue}');console.log('PASS stale editor hash refused');
 f=await setup('stale-preview');await f.editFile('body{color:green}');p=f.w.previewTakeover();f.editCanvas();assert.throws(()=>f.w.adoptTakeover(p.digest),/Preview changed/);assert.equal(f.calls.back,0);console.log('PASS stale preview after owner edit refused');
 f=await setup('external-drift');fs.writeFileSync(path.join(f.root,'style.css'),'external change');assert.throws(()=>f.w.previewTakeover(),/outside recorded edits/);assert.equal(f.calls.back,0);console.log('PASS unrecorded external file change blocks handback');
 f=await setup('external-canvas');f.canvas.applyOwnerTakeover('update_element',{elementId:'owner-title',text:'UNRECORDED',expectedRevision:f.canvas.state().revision});assert.throws(()=>f.w.previewTakeover(),/outside recorded edits/);console.log('PASS unrecorded canvas change blocks handback');
 for(const [label,opt] of [['early-write',{earlyWrite:true}],['no-read',{noRead:true}],['overwrite',{overwrite:true}],['revoked',{revoke:true}],['qa-no-read',{qaNoRead:true}],['qa-reject',{qaReject:true}]]){
  f=await setup(label,opt);await f.editFile('body{color:green}');f.editCanvas();p=f.w.previewTakeover();const v=await f.approve(p);assert.equal(v.phase,'blocked',label+JSON.stringify(f.w.job.log));assert.equal(f.w.job.status,'blocked');assert.equal(fs.readFileSync(path.join(f.root,'style.css'),'utf8'),'body{color:green}');assert.equal(f.calls.front,1);assert.equal(f.calls.master,opt.qaReject?1:0);assert.throws(()=>f.w.resume(f.root),/ordinary resume/);if(opt.earlyWrite||opt.noRead||opt.overwrite||opt.revoke)assert(!fs.existsSync(path.join(f.root,'index.html')));console.log('PASS '+label+' refuses completion or unsafe operation; owner change retained');
 }
 console.log('ALL_HUMAN_TAKEOVER_TESTS_PASSED');
})().catch(e=>{console.error(e.stack);process.exitCode=1}).finally(()=>fs.rmSync(temp,{recursive:true,force:true,maxRetries:5,retryDelay:100}));