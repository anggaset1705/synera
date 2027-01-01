'use strict';
const fs=require('fs'),fsp=fs.promises,path=require('path'),os=require('os'),assert=require('node:assert/strict');
const {UnifiedWorkspace,classifyUnified,selectTeam}=require('./unified-workspace'),{DesignJobs}=require('./design-job'),{DesignCanvas}=require('./design-canvas'),{applyAgentDesign}=require('./design-documents'),{WorkSupervisor}=require('./work-supervisor'),{WorkspaceTools}=require('./workspace');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const wait=async(fn)=>{for(let i=0;i<500;i++){if(fn())return;await sleep(10)}throw Error('timeout')};
const M=(name,role,service='gemini')=>({name,accountId:name.toLowerCase(),role,service,connected:true});
const roster=[M('Coordinator','Master Orchestrator','muse'),M('Designer','UI/UX Designer'),M('Dev','Frontend Developer'),M('QA','QA Visual')];
const group='global',dm='dm:one';
const call=(n,args)=>({name:'design_'+n,arguments:args});
let tests=0;
function pass(s){tests++;console.log('PASS '+s)}
(async()=>{
 const dir=await fsp.mkdtemp(path.join(os.tmpdir(),'synera-unified-'));
 try{
 assert.equal(classifyUnified('Buat UI/UX dan frontend website').kind,'integrated');
 for(const prompt of [
  '@Dimas Build a website in Design Studio, then implement matching HTML/CSS/JS.',
  'Create a real artboard in Design Studio, then create index.html and styles.css.',
  'Create a Design Studio artboard, then implement matching CSS.',
  'Buat artboard di Design Studio, lalu tulis HTML dan CSS.',
  'Design Studio: create an artboard and implementiere HTML und CSS.'
 ])assert.equal(classifyUnified(prompt)?.kind,'integrated',prompt);
 for(const prompt of [
  'Create an artboard in Design Studio only.',
  'Create an artboard in Design Studio; implement changes on the canvas.',
  'Create an artboard in Design Studio, no code.',
  'Create an artboard in Design Studio, do not implement HTML/CSS/JS.',
  'Create an artboard in Design Studio, without HTML or CSS.',
  'How do I build a website in Design Studio then implement HTML?'
 ])assert.equal(classifyUnified(prompt)?.kind,prompt.startsWith('How')?undefined:'design',prompt);
 assert.equal(classifyUnified('/desain Buat dashboard').kind,'design');
 assert.equal(classifyUnified('Bagaimana cara buat UI/UX dan frontend?'),null);
 assert.equal(classifyUnified('Buat frontend tanpa desain UI/UX'),null);
 assert.equal(classifyUnified('Buat poster gambar'),null);
 assert.equal(classifyUnified('/unified-status'),null);pass('explicit and natural intent, question and media exclusion');
 const team=selectTeam({room:group,roster,kind:'integrated'});
 assert.deepEqual(team.design.map(m=>m.name),['Coordinator','Designer']);
 assert.deepEqual(team.development.map(m=>m.name),['Coordinator','Dev','QA']);
 const caseRoster=roster.map(m=>({...m,service:m.service==='muse'?'Muse':m.service}));const caseTeam=selectTeam({room:group,roster:caseRoster,kind:'integrated'});assert.deepEqual(caseTeam.design.map(m=>m.name),['Coordinator','Designer']);assert.deepEqual(caseTeam.development.map(m=>m.name),['Coordinator','Dev','QA']);
 const legacy=selectTeam({room:group,roster:[roster[0],roster[1],M('Frontend','Fronted'),M('Backend','Backned')],kind:'integrated'});assert.deepEqual(legacy.development.map(m=>m.name),['Coordinator','Frontend','Backend']);
 assert.deepEqual(selectTeam({room:dm,roster:[roster[1]],kind:'design'}).design,[roster[1]]);
 assert.deepEqual(selectTeam({room:group,roster,mentions:[roster[1]],kind:'design'}).design,[roster[1]]);
 for(const t of ['@Raka @Roland desain dua layar mobile. Raka membuat artboard "Menu", Roland "Keranjang". Desain saja, tanpa kode.','Buat UI/UX dashboard, jangan coding','desain layar keranjang tanpa kode atau frontend','@Raka design a login screen, no code'])assert.equal(classifyUnified(t)?.kind,'design',t);
 for(const t of ['Buat poster tanpa kode','Buat frontend tanpa desain','Desain halaman login','jangan desain, tanpa kode','Buat desain dan frontend, jangan backend'])assert.equal(classifyUnified(t),null,t);
 const names=(mentions,r=roster)=>selectTeam({room:group,roster:r,mentions,kind:'design'}).design.map(m=>m.name);
 assert.deepEqual(names([roster[1],roster[2]]),['Coordinator','Designer','Dev']);assert.deepEqual(names([roster[0],roster[2]]),['Coordinator','Dev']);assert.deepEqual(names([roster[0],roster[1],roster[3]]),['Coordinator','Designer']);
 assert.deepEqual(names([roster[1],roster[2]],roster.slice(1)),['Designer']);pass('design-only wording and every named designer is used');
 assert.throws(()=>selectTeam({room:group,roster,mentions:[roster[1]],kind:'integrated'}));pass('role-driven routing, mention and DM isolation');
 async function fixture(name,opts={}){
  const root=path.join(dir,name);await fsp.mkdir(root);
  const canvases=new Map(),events=[],rounds={},project=path.join(root,'project');await fsp.mkdir(project);
  const canvasFor=r=>{if(!canvases.has(r)){const c=new DesignCanvas(path.join(root,r.replace(/[^a-z0-9]/gi,'-')+'.json'));c.agentWriteGuard=()=>u.view(r)?.phase!=='development';canvases.set(r,c)}return canvases.get(r)};
  if(opts.previewApproval){const port=Number(new URL(opts.previewApproval.url).port);await fsp.writeFile(path.join(project,'package.json'),JSON.stringify({private:true,scripts:{start:'node server.js',check:'node --check server.js'}}));await fsp.writeFile(path.join(project,'server.js'),"require('node:http').createServer((q,r)=>r.end(require('node:fs').readFileSync('index.html'))).listen("+port+",'127.0.0.1');");}
  let u,d,w,codeStarts=0,codePauses=0,recovered=false,recoverAttempts=0;
  const engineOpts={file:path.join(root,'work.json'),run:async()=>({ok:false,stderr:'not git'}),toolsFactory:r=>new WorkspaceTools(r,{designCanvas:canvasFor(group),...(opts.previewApproval?{screenshot:async(url,width)=>{assert.equal(url,opts.previewApproval.url);assert.match(await (await fetch(url)).text(),/QA TITLE/);return [{id:'fixture-image-'+width,name:'fixture.png',type:'image/png'}]}}:{})}),update:j=>u?.codeChanged(group,j),send:async(m,p)=>{
   const nonce=p.match(/"nonce":"([^"]+)"/)[1];let reply;
   if(m.name==='QA')reply={status:'pass',report:'Checked actual source',actions:[]};
   else{
    rounds.code=(rounds.code||0)+1;if(opts.codeGate&&rounds.code===1)await opts.codeGate;
    if(opts.codeQuota&&rounds.code===1)return {ok:false,error:'quota exceeded'};if(opts.uncertain&&rounds.code>=3&&!recovered)return {ok:false,error:'Pengiriman sebelumnya belum terverifikasi. Tidak dikirim ulang. Periksa chat asli atau pulihkan sesi.'};
    if(rounds.code===1||opts.codeQuota&&rounds.code===2)reply={status:'continue',report:'Read actual canvas',actions:[{op:'design_get_canvas_state',summary:false}]};
    else if(rounds.code===2||opts.codeQuota&&rounds.code===3){assert.match(p,/QA TITLE/);reply={status:'continue',report:'Implement saved canvas',actions:[{op:'write',path:'index.html',expectedHash:'NEW',content:'<!doctype html><h1>QA TITLE</h1>'}]};}
    else reply={status:'ready',report:'Written and checked',actions:[]};
   }
   return {ok:true,text:JSON.stringify({nonce,...reply})};
  }};
  w=new WorkSupervisor(engineOpts);
  d=new DesignJobs({canvasFor,onChange:(r,j)=>u.designChanged(r,j),send:async(m,p,r)=>{
    const key=r+':'+m.name;const n=rounds[key]=(rounds[key]||0)+1;
        if(m.name==='Coordinator'){
     if(n>1&&opts.reviewInvalid&&n<=4)return {ok:true,text:'{"tool_calls":[{"name":"design_create_artboard","arguments":{"name":"Must not execute"}}]}'};
     if(n>1&&opts.reviewDefects)return {ok:true,text:'{"done":false,"report":"Missing required contrast"}'};
     if(n>1&&opts.reviewCorrection&&n===2)return {ok:true,text:'{"done":"true","report":"Wrong Boolean"}'};
     if(opts.reviewCorrection&&n===3)assert.match(p,/FORMAT CORRECTION/);
     return {ok:true,text:JSON.stringify(n===1?{assignments:[{name:'Designer',brief:'Create editable dashboard'}]}:{done:true,report:'Reviewed'})};
    }
    if(opts.delay&&n===1)await opts.delay;
    if(opts.quota&&n===2)return {ok:false,error:'quota exceeded'};if(opts.fakeFormat&&n===2)return {ok:false,error:'Provider returned invalid design JSON: fake transport message'};if(opts.designMalformed&&n>=2&&(n<=4||opts.alwaysMalformed))return {ok:true,text:'{broken JSON'};if(opts.designMalformed&&n===5){assert.match(p,/RESUME SAVED WORK/);assert.match(p,/qa-board/);return {ok:true,text:JSON.stringify({tool_calls:[call('create_element',{element:{id:'qa-title',type:'text',artboardId:'qa-board',x:20,y:20,w:400,h:50,text:'QA TITLE',style:{fontSize:32}}})]})};}
    const value=n===1?{tool_calls:[call('create_artboard',{id:'qa-board',name:'QA',kind:'desktop'})]}:n===2?{tool_calls:[call('create_elements',{elements:[{id:'qa-title',type:'text',artboardId:'qa-board',x:20,y:20,w:400,h:50,text:'QA TITLE',style:{fontSize:32}}]})]}:{done:true,report:'Saved title'};
    return {ok:true,text:JSON.stringify(value)};
  }});
  const config={autoRecoveryEnabled:()=>opts.auto===true,dir:path.join(root,'runs'),canvasFor,designStart:p=>d.start(p),designResume:(j,r)=>d.start({room:j.room,task:j.task,members:j.designMembers,artboardId:r.artboardId,resume:r}),designStop:r=>d.stop(r),codeStart:async({task,members,previewApproval})=>{codeStarts++;assert.deepEqual(previewApproval,opts.previewApproval||null);assert.match(task,/design_get_canvas_state/);if(opts.failHandoff)throw Error('folder revoked');return w.start({root:project,task,members,mode:previewApproval?'visual':'development',url:previewApproval?.url,preview:previewApproval?.script,solo:members.length===1})},codeStatus:()=>w.status(),codePause:()=>{codePauses++;return w.pause()},codeResume:()=>{w.save();return w.resume(project)},codeRecover:async(j,worker)=>{recoverAttempts++;assert.equal(j.codeJobId,w.job.id);assert.equal(worker.name,'Dev');assert.equal(await fsp.readFile(path.join(project,'index.html'),'utf8'),'<!doctype html><h1>QA TITLE</h1>');if(recoverAttempts===1)throw Error('Provider is still active');recovered=true;},preflight:()=>{},notify:(room,event)=>events.push({room,...event})};
  u=new UnifiedWorkspace(config);
  const start=(room=group,kind='integrated',source='chat')=>u.start({room,kind,task:'Create a dashboard UI/UX and frontend with QA TITLE'+(opts.previewApproval?'\nPreview: npm run '+opts.previewApproval.script+' at '+opts.previewApproval.url:''),designMembers:room===group?[roster[0],roster[1]]:[roster[1]],developmentMembers:[roster[2],roster[3]],root:project,source});
  return {u,d,w,canvasFor,events,root,project,start,config,get codeStarts(){return codeStarts},get codePauses(){return codePauses},get recoverAttempts(){return recoverAttempts}};
 }
 let f=await fixture('full');const first=f.start();
 assert.throws(()=>f.start(),/existing unified/);
 await wait(()=>['completed','blocked'].includes(f.u.view(group)?.phase)&&!f.w.running);
 assert.equal(f.u.view(group).phase,'completed',JSON.stringify(f.u.view(group)));
 assert.equal(f.codeStarts,1);assert.equal(await fsp.readFile(path.join(f.project,'index.html'),'utf8'),'<!doctype html><h1>QA TITLE</h1>');
 const saved=f.u.status(group);assert.equal(saved.id,first.run.id);assert.equal(saved.handoff.state.elements[0].text,'QA TITLE');assert.equal(saved.handoff.revision,f.canvasFor(group).state().revision);
 assert.ok(f.w.job.evidence.some(e=>e.op==='design_get_canvas_state'&&e.ok));assert.ok(f.w.job.evidence.some(e=>e.op==='write'&&e.hash));
 assert.equal(new Set(f.events.map(e=>e.id)).size,f.events.length);assert(f.events.every(e=>e.room===group));assert(f.events.some(e=>e.name==='Designer'&&e.text.includes('done')));
 pass('real DesignJobs + WorkSupervisor + WorkspaceTools, editable artboard to actual source, verified handoff and group events');
 f.start(dm,'design','studio');await wait(()=>f.u.view(dm)?.phase==='completed');assert.equal(f.canvasFor(dm).state().elements.length,1);assert.equal(f.canvasFor(group).state().elements.length,1);assert.equal(f.codeStarts,1);pass('standalone studio and DM use same lifecycle, room canvas isolated');
 f=await fixture('quota',{quota:true});f.start();await wait(()=>f.u.view(group)?.phase==='blocked');assert.equal(f.codeStarts,0);assert.equal(f.canvasFor(group).state().artboards.length,1);assert.ok(f.u.status(group).designJob.workers.some(w=>w.detail.includes('quota')));assert.throws(()=>f.start());f.u.cancel(group);assert.equal(f.u.view(group).phase,'cancelled');assert.equal(f.canvasFor(group).state().artboards.length,1);pass('quota blocks dependent code, retains artboard and checkpoint; explicit cancel preserves work');
 f=await fixture('handoff',{failHandoff:true});f.start();await wait(()=>f.u.view(group)?.phase==='blocked');assert.equal(f.canvasFor(group).state().elements.length,1);assert.match(f.u.view(group).reason,/folder revoked/);pass('failed handoff is visible and preserves design');
 let release;f=await fixture('restart',{delay:new Promise(r=>release=r)});f.start(dm,'design');await wait(()=>f.d.status(dm)?.running);const restored=new UnifiedWorkspace(f.config);assert.equal(restored.view(dm).phase,'blocked');assert.equal(restored.view(dm).designJob.running,false);assert.equal(f.codeStarts,0);f.d.stop(dm);release();await wait(()=>!f.d.status(dm).running);assert.equal(f.canvasFor(dm).state().artboards.length,0);pass('restart marks unresolved stage blocked without replay; stop before mutation');
 let releaseCode;f=await fixture('guard',{codeGate:new Promise(r=>releaseCode=r)});f.start();await wait(()=>f.u.view(group)?.phase==='development');assert.throws(()=>applyAgentDesign(f.canvasFor(group),'Dev','create_artboard',{name:'Forbidden'}),/reserved/);const read=applyAgentDesign(f.canvasFor(group),'Dev','get_canvas_state',{});assert.equal(read.state.elements.length,1);releaseCode();await wait(()=>!f.w.running&&f.u.view(group)?.phase!=='development');pass('handoff revision write lock permits read-only design tools');
 f=await fixture('code-quota',{codeQuota:true});f.start();await wait(()=>f.u.view(group)?.phase==='blocked'&&!f.w.running);const id=f.u.view(group).codeJobId;assert(id);assert.equal(f.codeStarts,1);await f.u.resume(group);await wait(()=>f.u.view(group)?.phase!=='development'&&!f.w.running);assert.equal(f.u.view(group).phase,'completed',JSON.stringify(f.u.view(group)));assert.equal(f.u.view(group).codeJobId,id);assert.equal(f.codeStarts,1);pass('resume existing code job after quota, without rerunning design');
 f=await fixture('uncertain',{uncertain:true});f.start();await wait(()=>f.u.view(group)?.phase==='blocked'&&!f.w.running);const uncertainId=f.u.view(group).codeJobId;
 assert.equal(f.u.view(group).canResume,false);assert.equal(f.u.view(group).canRecover,true);assert.equal(f.u.view(group).recoverMember,'Dev');
 await assert.rejects(f.u.resume(group),/uncertain sends/);assert.equal(f.recoverAttempts,0);
 await assert.rejects(f.u.recover(group),/still active/);assert.equal(f.u.view(group).canRecover,true);assert.equal(f.u.view(group).canResume,false);
 await f.u.recover(group);assert.equal(f.u.view(group).canResume,true);assert.equal(f.u.view(group).canRecover,false);
 assert.equal(f.u.view(group).codeJobId,uncertainId);assert.equal(f.u.status(group).recovered.length,1);assert.equal(f.codeStarts,1);
 await f.u.resume(group);await wait(()=>f.u.view(group)?.phase!=='development'&&!f.w.running);
 assert.equal(f.u.view(group).phase,'completed',JSON.stringify(f.u.view(group)));assert.equal(f.u.view(group).codeJobId,uncertainId);assert.equal(f.codeStarts,1);pass('uncertain send blocks resume; explicit verified session recovery retains existing file and same code job, stale blocked update cannot override resume');
 const prior=f.u.status(group);const stale={...prior,phase:'blocked',reason:'Stale checkpoint after resume'};const savedRun=f.u.file(group);fs.writeFileSync(savedRun,JSON.stringify(stale));
 const reconcile=new UnifiedWorkspace(f.config);assert.equal(reconcile.view(group).phase,'completed');assert.equal(reconcile.view(group).codeJobId,uncertainId);assert.equal(f.codeStarts,1);pass('reconcile exact completed code checkpoint after restart without provider replay');
 f=await fixture('design-resume',{designMalformed:true});const original=f.start();await wait(()=>f.u.view(group)?.phase==='blocked');
 const beforeDesign=f.u.status(group),board=f.canvasFor(group).state().artboards[0];
 assert.equal(beforeDesign.designRevision,1);assert.equal(f.u.view(group).resumeDesign,true);assert.equal(f.codeStarts,0);
 const afterRestart=new UnifiedWorkspace(f.config);assert.equal(afterRestart.view(group).resumeDesign,true);
 await f.u.resume(group);await wait(()=>['completed','blocked'].includes(f.u.view(group)?.phase)&&!f.w.running);
 assert.equal(f.u.view(group).phase,'completed',JSON.stringify(f.u.view(group)));assert.equal(f.u.status(group).id,original.run.id);assert.equal(f.u.status(group).designJob.id,beforeDesign.designJob.id);assert.equal(f.canvasFor(group).state().artboards.length,1);assert.equal(f.canvasFor(group).state().artboards[0].id,board.id);assert.equal(f.canvasFor(group).state().elements.length,1);assert.equal(f.codeStarts,1);
 pass('verified malformed design checkpoint resumes same job/artboard, master review and code handoff');
 f=await fixture('design-resume-owner-change',{designMalformed:true});f.start();await wait(()=>f.u.view(group)?.phase==='blocked');
 f.canvasFor(group).apply('user','create_element',{element:{type:'text',artboardId:'qa-board',text:'Owner edit'}});
 assert.equal(f.u.view(group).resumeDesign,false);await assert.rejects(f.u.resume(group),/manual inspection/);assert.equal(f.codeStarts,0);
 pass('owner design change blocks automatic checkpoint resume');
 f=await fixture('review-schema',{reviewCorrection:true});f.start();await wait(()=>f.u.view(group)?.phase==='completed');assert.equal(f.canvasFor(group).state().revision,2);pass('verified wrong review schema corrected without executing any tool');
 f=await fixture('review-resume',{reviewInvalid:true});const reviewRun=f.start();await wait(()=>f.u.view(group)?.phase==='blocked');
 const reviewCheckpoint=f.u.status(group);assert.equal(f.u.view(group).resumeReview,true);assert.equal(f.codeStarts,0);assert.equal(f.canvasFor(group).state().revision,2);
 await f.u.resume(group);await wait(()=>['completed','blocked'].includes(f.u.view(group)?.phase)&&!f.w.running);
 assert.equal(f.u.view(group).phase,'completed',JSON.stringify(f.u.view(group)));assert.equal(f.u.status(group).id,reviewRun.run.id);assert.equal(f.u.status(group).designJob.id,reviewCheckpoint.designJob.id);assert.equal(f.canvasFor(group).state().revision,2);assert.equal(f.u.status(group).designJob.workers.find(w=>w.name==='Designer').operations,2);assert.equal(f.codeStarts,1);pass('resume only Master review on unchanged design; same IDs, no designer rerun');
 f=await fixture('review-defect',{reviewDefects:true});f.start();await wait(()=>f.u.view(group)?.phase==='blocked');assert.match(f.u.view(group).reason,/Missing required contrast/);assert.equal(f.codeStarts,0);assert.equal(f.u.view(group).canResume,false);pass('explicit negative review blocks handoff rather than treating rejection as format error');
 f=await fixture('auto-design',{auto:true,designMalformed:true});const autoRun=f.start();
 await wait(()=>f.u.view(group)?.phase==='completed'&&!f.w.running);
 const autoSaved=f.u.status(group);assert.equal(autoSaved.id,autoRun.run.id);assert.equal(autoSaved.designJob.id,autoRun.job.id);assert.equal(autoSaved.autoRecovery.attempts,1);assert.equal(autoSaved.autoRecovery.status,'dispatched');assert.equal(f.canvasFor(group).state().artboards.length,1);assert.equal(f.canvasFor(group).state().elements.length,1);assert.equal(f.codeStarts,1);assert.equal(JSON.parse(fs.readFileSync(f.u.file(group),'utf8')).autoRecovery.attempts,1);pass('opt-in autonomous design continuation retains exact job, board, persisted attempt and completes code handoff');
 f=await fixture('auto-review',{auto:true,reviewInvalid:true});const autoReview=f.start();await wait(()=>f.u.view(group)?.phase==='completed'&&!f.w.running);
 assert.equal(f.u.status(group).designJob.id,autoReview.job.id);assert.equal(f.u.status(group).autoRecovery.attempts,1);assert.equal(f.canvasFor(group).state().revision,2);assert.equal(f.codeStarts,1);pass('opt-in automatic review continuation without repeating design mutations');
 f=await fixture('auto-limit',{auto:true,designMalformed:true,alwaysMalformed:true});f.start();await wait(()=>f.u.view(group)?.phase==='blocked'&&f.u.status(group).autoRecovery?.attempts===1&&!f.d.status(group).running);await sleep(30);assert.equal(f.u.view(group).phase,'blocked');assert.equal(f.u.status(group).autoRecovery.attempts,1);assert.equal(f.codeStarts,0);const limitRestore=new UnifiedWorkspace(f.config);assert.equal(limitRestore.view(group).phase,'blocked');assert.equal(limitRestore.status(group).autoRecovery.attempts,1);assert.equal(f.codeStarts,0);pass('persistent one-attempt budget prevents repeated autonomous recovery, including checkpoint reload');
 f=await fixture('auto-quota',{auto:true,quota:true});f.start();await wait(()=>f.u.view(group)?.phase==='blocked');await sleep(30);assert.equal(f.u.status(group).autoRecovery.attempts,0);assert.equal(f.u.view(group).recoveryReason,'quota');assert.equal(f.codeStarts,0);pass('quota does not trigger autonomous design retry');
 f=await fixture('auto-negative',{auto:true,reviewDefects:true});f.start();await wait(()=>f.u.view(group)?.phase==='blocked');await sleep(30);assert.equal(f.u.status(group).autoRecovery.attempts,0);assert.equal(f.codeStarts,0);pass('legitimate negative review remains blocked even with recovery enabled');
 f=await fixture('auto-fake-format',{auto:true,fakeFormat:true});f.start();await wait(()=>f.u.view(group)?.phase==='blocked');await sleep(30);assert.equal(f.u.status(group).autoRecovery.attempts,0);assert.equal(f.codeStarts,0);pass('transport error imitating JSON validation is not proof for autonomous dispatch');
 const net=require('node:net'),probe=net.createServer();await new Promise((ok,no)=>{probe.once('error',no);probe.listen(0,'127.0.0.1',ok)});const previewUrl='http://127.0.0.1:'+probe.address().port+'/';await new Promise(ok=>probe.close(ok));
 f=await fixture('preview-handoff',{previewApproval:{script:'start',url:previewUrl}});f.start();await wait(()=>['completed','blocked'].includes(f.u.view(group)?.phase)&&!f.w.running);assert.equal(f.u.view(group).phase,'completed',JSON.stringify({run:f.u.status(group),work:f.w.status()}));assert.deepEqual(f.u.status(group).previewApproval,{script:'start',url:previewUrl});assert.equal(f.codeStarts,1);assert.equal(f.w.job.mode,'visual');assert(f.w.job.checks.some(c=>c.script==='check'&&c.ok));assert(f.w.job.checks.every(c=>c.ok));pass('original owner preview approval persists through design and exact code handoff');
 console.log('ALL_UNIFIED_TESTS_PASSED '+tests);
 }finally{await fsp.rm(dir,{recursive:true,force:true,maxRetries:5,retryDelay:200})}
})().catch(e=>{console.error(e.stack);process.exitCode=1});
