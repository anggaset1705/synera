'use strict';
const fs=require('fs'),os=require('os'),path=require('path'),assert=require('node:assert/strict');
const {UnifiedWorkspace,selectTeam}=require('./unified-workspace'),{DesignJobs}=require('./design-job'),{DesignCanvas}=require('./design-canvas'),{WorkSupervisor}=require('./work-supervisor'),{WorkspaceTools}=require('./workspace'),{runAgent}=require('./muse-agent-engine'),F=require('./agent-failover');
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'synera-unified-master-'));
const m=(name,role,service)=>({name,role,service,accountId:name.toLowerCase(),connected:true});
const master=m('Master','Master Orchestrator','muse'),designer=m('Designer','UI/UX Designer','muse'),dev=m('Dev','Fronted','muse'),backup=m('Backup','Frontend Developer','gemini'),qa=m('QA','QA','claude');
const roster=[master,designer,dev,backup,qa],room='global';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const tool=(name,args)=>({ok:true,text:JSON.stringify({tool_calls:[{name,arguments:args}]})});
const answer=o=>({ok:true,text:JSON.stringify(o)});
async function run(label,skipCanvas=false){
 const dir=path.join(temp,label),root=path.join(dir,'project');fs.mkdirSync(root,{recursive:true});const canvasFile=path.join(dir,'canvas.json'),canvas=new DesignCanvas(canvasFile),canvasFor=()=>canvas;
 let u,w,d,starts=0,original=0,backupCalls=0,designCalls=0,reviewCalls=0,verdictCalls=0,originalTaskId;
 const selected=selectTeam({room,roster,kind:'integrated'}),parts=F.partitionDevelopment(selected.development,{enabled:true});
 assert.deepEqual(parts.active.map(m=>m.name),['Master','Dev','QA']);assert.deepEqual(parts.standby.map(m=>m.name),['Backup']);
 const notify=[];
 w=new WorkSupervisor({file:path.join(dir,'code.json'),planGroup:true,run:async()=>({ok:false,stderr:'not git'}),toolsFactory:r=>new WorkspaceTools(r,{designCanvas:canvas}),verifyFailover:async()=>true,authorizeMaster:()=>true,
  authorizeFailover:a=>F.authorizeRoomReplacement({...a,room,roster,enabled:true,root,revision:canvas.state().revision,permits:()=>true,accountBusy:()=>false,scopeClear:()=>true}),
  update:j=>u?.codeChanged(room,j),publish:(name,text)=>notify.push({name,text}),
  workerEngine:async p=>{
   assert.equal(p.member.name,'Dev');original++;originalTaskId=w.job.workers[0].taskId;let i=0;
   return runAgent({...p,designFile:canvasFile,timeoutMs:15000,send:async()=>++i===1?tool('design_get_canvas_state',{summary:false}):i===2?tool('write_file',{path:'style.css',content:'body{color:#123456}'}):{ok:false,code:'QUOTA_LIMIT',error:'fixture quota'}});
  },
  send:async(member,prompt,ids,meta)=>{
   const nonce=prompt.match(/"nonce":"([^"]+)"/)[1];
   if(prompt.includes('TEAM COMMANDER'))return answer({nonce,assignments:[{member:'Dev',task:'Build index.html and style.css from canvas',acceptance:'Exact heading from canvas and stylesheet',mode:'development',dependsOn:[]}]});
   if(meta?.masterDecision){
    verdictCalls++;assert.equal(member.name,'Master');
    const lines=prompt.split('\n'),schema=JSON.parse(lines.at(-1)),brief=JSON.parse(lines.at(-2));
    assert.equal(brief.designRevision,canvas.state().revision);assert.equal(brief.qa.status,'pass');assert.equal(brief.failover[0].taskId,originalTaskId);assert.equal(brief.failover[0].to,'Backup');assert.equal(brief.files.length,2);assert.equal(brief.workers[0].taskId,originalTaskId);
    return answer({nonce:schema.nonce,jobId:schema.jobId,digest:schema.digest,decision:'accept',reason:'QA and saved evidence accepted',tasks:[]});
   }
   if(member.name==='Backup'){
    assert.equal(meta.failoverTaskId,originalTaskId);backupCalls++;
    const reply=(status,actions=[])=>answer({nonce,status,report:'fixture',actions});
    if(backupCalls===1)return reply('continue',[{op:skipCanvas?'list':'design_get_canvas_state',...(skipCanvas?{path:'.'}:{summary:false})}]);
    if(backupCalls===2){if(!skipCanvas)assert.match(prompt,/FAILOVER QA/);return reply('continue',[{op:'read',path:'style.css'}]);}
    if(backupCalls===3)return reply('continue',[{op:'write',path:'index.html',expectedHash:'NEW',content:'<!doctype html><link rel="stylesheet" href="style.css"><h1>FAILOVER QA</h1>'}]);
    return reply('ready');
   }
   assert.equal(member.name,'QA');reviewCalls++;return answer({nonce,status:'pass',report:'Actual files and design checked',actions:[]});
  }});
 d=new DesignJobs({canvasFor,onChange:(r,j)=>u.designChanged(r,j),send:async(member,prompt)=>{
  if(member.name==='Master')return answer(prompt.includes('READ-ONLY REVIEW')?{done:true,report:'Design reviewed'}:{assignments:[{name:'Designer',brief:'Create heading artboard'}]});
  designCalls++;
  if(designCalls===1)return tool('design_create_artboard',{id:'qa-failover-board',name:'QA',kind:'desktop'});
  if(designCalls===2)return tool('design_create_elements',{elements:[{id:'qa-title',type:'text',artboardId:'qa-failover-board',x:20,y:20,w:500,h:50,text:'FAILOVER QA',style:{fontSize:32}}]});
  return answer({done:true,report:'Saved design'});
 }});
 const config={masterEnabled:()=>true,dir:path.join(dir,'runs'),canvasFor,designStart:p=>d.start(p),designStop:r=>d.stop(r),codeStatus:()=>w.status(),codePause:()=>w.pause(),codeStart:async p=>{starts++;assert.equal(p.failoverRevision,canvas.state().revision);assert.equal(p.standby[0].name,'Backup');return w.start({root:p.root,task:p.task,members:p.members,standby:p.standby,failoverRevision:p.failoverRevision,failoverCanvas:true,masterIntelligence:p.masterIntelligence,mode:'development'})},preflight:()=>{},notify:(room,event)=>notify.push(event)};
 u=new UnifiedWorkspace(config);canvas.agentWriteGuard=()=>!u.reserved(room);
 const initial=u.start({room,kind:'integrated',task:'Create a website from shared UI/UX with FAILOVER QA heading and stylesheet',designMembers:selected.design,developmentMembers:parts.active,standby:parts.standby,root});
 for(let i=0;i<1000;i++){if(['blocked','completed'].includes(u.view(room)?.phase)&&!w.running)break;await sleep(20)}
 const final=u.status(room),v=u.view(room);
 assert.equal(final.id,initial.run.id);assert.equal(final.designJob.id,initial.job.id);assert.equal(final.codeJobId,w.job.id);assert.equal(starts,1);assert.equal(original,1);assert.equal(designCalls,3);assert.equal(canvas.state().revision,2);
 assert.equal(w.job.failover.history[0].taskId,originalTaskId);assert.equal(v.failover.history[0].to.name,'Backup');assert.deepEqual(v.standby,[]);assert.equal(JSON.parse(fs.readFileSync(u.file(room),'utf8')).failoverState.history[0].taskId,originalTaskId);
 assert.equal(fs.readFileSync(path.join(root,'style.css'),'utf8'),'body{color:#123456}');
 assert(notify.some(e=>e.text?.includes('Dev (muse) -> Backup (gemini)')));
 if(skipCanvas){
  assert.equal(final.phase,'blocked');assert(!fs.existsSync(path.join(root,'index.html')));assert.equal(reviewCalls,0);assert.equal(verdictCalls,0);assert(v.masterProjection.workers.some(w=>w.state==='blocked'));console.log('PASS missing canvas read blocks completion, no QA or Master acceptance');
 }else{
  assert.equal(final.phase,'completed',JSON.stringify(final));assert.equal(reviewCalls,1);assert.equal(verdictCalls,1);assert.equal(backupCalls,4);assert.equal(v.masterProjection.gate,'accepted');assert.match(fs.readFileSync(path.join(root,'index.html'),'utf8'),/FAILOVER QA/);
  assert(w.job.evidence.some(e=>e.name==='Backup'&&e.op==='design_get_canvas_state'&&e.ok));assert(w.job.checks.every(c=>c.ok));
  const progress=notify.filter(e=>String(e.id||'').includes(':master-progress:'));
  assert(progress.length>=3&&progress.length<=32);
  assert.equal(new Set(progress.map(e=>e.id)).size,progress.length);
  assert(progress.every(e=>e.name==='SYNERA Sistem'));
  assert(progress.some(e=>e.text.includes('Backup')&&e.text.includes('selesai')));
  assert(notify.some(e=>e.name==='SYNERA Sistem'&&e.text.includes('Keputusan Master Master: ACCEPT')));
  const beforeCount=notify.length;
  const restored=new UnifiedWorkspace(config);assert.equal(restored.view(room).phase,'completed');assert.equal(restored.view(room).failover.history[0].taskId,originalTaskId);assert.equal(restored.view(room).masterProjection.gate,'accepted');assert.equal(notify.length,beforeCount);assert.equal(JSON.parse(fs.readFileSync(u.file(room),'utf8')).masterProjection.decision.decision,'accept');
  // Simulate a restart at the persisted in-flight Master boundary.
  const inFlight=JSON.parse(fs.readFileSync(path.join(dir,'code.json'),'utf8'));
  inFlight.phase='verify';inFlight.status='running';inFlight.masterState.gate='awaiting';inFlight.masterState.decision=null;
  require('./persistent-task').atomicSave(path.join(dir,'code.json'),inFlight);
  const oldUnified=JSON.parse(fs.readFileSync(u.file(room),'utf8'));
  oldUnified.phase='development';oldUnified.masterProjection.gate='awaiting';oldUnified.masterProjection.decision=null;
  require('./persistent-task').atomicSave(u.file(room),oldUnified);
  const resumedWork=new WorkSupervisor({file:path.join(dir,'code.json')});
  const reopened=new UnifiedWorkspace({...config,codeStatus:()=>resumedWork.status()});
  const after=reopened.view(room);
  assert.equal(after.phase,'blocked');assert.equal(after.masterProjection.gate,'blocked');assert.match(after.masterProjection.gateReason,/no replay/);
  assert.equal(after.canResume,false);const count=notify.length;reopened.view(room);assert.equal(notify.length,count);assert.equal(verdictCalls,1);
  console.log('PASS DesignJobs -> Rust -> quota failover -> independent QA -> Master digest decision -> Completed; unique Chat Group milestones and persisted decision');
 }
}
(async()=>{await run('full');await run('missing-canvas',true);console.log('ALL_UNIFIED_MASTER_TESTS_PASSED 2')})().catch(e=>{console.error(e.stack);process.exitCode=1}).finally(()=>fs.rmSync(temp,{recursive:true,force:true,maxRetries:5,retryDelay:100}));