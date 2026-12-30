'use strict';
const assert=require('node:assert/strict'), fs=require('fs'), os=require('os'), path=require('path');
const {designFileForRoom,openDesignDocument,applyAgentDesign}=require('./design-documents');
const {DesignJobs,authorize}=require('./design-job');
const {DesignCanvas}=require('./design-canvas');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'synera-design-v2-'));
const file=r=>designFileForRoom(root,r), canvas=r=>openDesignDocument(file(r));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const wait=async(j,r)=>{for(let i=0;i<300;i++){let s=j.status(r);if(s&&!s.running)return s;await sleep(10)}throw Error('Test job timeout')};
const call=(name,args)=>({name:'design_'+name,arguments:args});
(async()=>{
 const a=canvas('dm:a'),b=canvas('dm:b'),g=canvas('global');
 assert.equal(file('global'),path.join(root,'data','design.json'));assert.notEqual(file('dm:a'),file('dm:b'));assert.equal(a,canvas('dm:a'));
 const ab=a.apply('user','create_artboard',{id:'a',kind:'desktop',name:'Alpha'}).artboard;
 assert.equal(b.state().artboards.length,0);assert.equal(g.state().artboards.length,0);
 const x=a.apply('user','create_element',{element:{id:'x',type:'ellipse',artboardId:ab.id,x:10,y:20,w:90,h:60,rotation:30,style:{fill:'#ff0000',gradient:{from:'#ff0000',to:'#0000ff',angle:45}}}}).element;
 assert.equal(x.shape,'ellipse');assert.equal(x.rotation,30);assert.equal(x.style.gradient.angle,45);
 const rev=a.state().revision;assert.throws(()=>a.apply('user','update_element',{id:x.id,x:70,expectedRevision:rev-1}),/revision/i);
 const before=JSON.stringify(a.state());assert.throws(()=>a.apply('user','update_elements',{updates:[{id:x.id,patch:{x:50}},{id:'nonexistent',patch:{x:2}}]}));assert.equal(JSON.stringify(a.state()),before);
 a.apply('user','update_element',{id:x.id,x:99,expectedRevision:rev});assert.equal(a.state().elements[0].x,99);
 a.apply('user','undo',{});assert.equal(a.state().elements[0].x,10);a.apply('user','redo',{});assert.equal(a.state().elements[0].x,99);
 assert.equal(new DesignCanvas(file('dm:a')).state().elements[0].rotation,30);
 assert.match(a.apply('user','capture_artboard',{artboardId:ab.id}).svg,/<ellipse/);
 const out=path.join(root,'export');a.apply('user','export_design',{format:'project',outDir:out});assert.equal(JSON.parse(fs.readFileSync(path.join(out,'design.synera.json'),'utf8')).document.elements[0].rotation,30);
 a.apply('user','set_paused',{member:'Worker',paused:true});assert.throws(()=>applyAgentDesign(a,'Worker','create_artboard',{name:'Blocked'}),/paused/);
 a.apply('user','set_paused',{member:'Worker',paused:false});assert.throws(()=>applyAgentDesign(a,'Worker','replace_state',{}),/Owner/);
 console.log('PASS room isolation, revision conflict, transactional rollback, editable shapes, undo/redo, durable JSON, pause and owner controls');
 const c=canvas('group:team');
 const roster=[{name:'Muse Master',role:'Master Orchestrator',service:'muse'},{name:'Worker A',service:'gemini'},{name:'Worker B',service:'muse'}];const rounds={};let crossDenied=false;
 const job=new DesignJobs({canvasFor:()=>c,send:async(m,p)=>{
  rounds[m.name]=(rounds[m.name]||0)+1;let n=rounds[m.name],v;
  if(m.name==='Muse Master')v=n===1?{assignments:[{name:'Worker A',brief:'Desktop design'},{name:'Worker B',brief:'Mobile design'}]}:{done:true,report:'Reviewed saved elements'};
  else {let id=m.name==='Worker A'?'desktop':'mobile',other=id==='desktop'?'mobile':'desktop';
   if(n===1)v={tool_calls:[call('create_artboard',{id,name:id,kind:id})]};
   else if(n===2)v={tool_calls:[call('create_elements',{elements:[{id:id+'-title',type:'text',name:'Title',text:m.name,artboardId:id,x:10,y:10,w:250,h:30},{id:id+'-card',type:'shape',shape:'rectangle',artboardId:id,x:10,y:60,w:100,h:80,style:{fill:'#1550aa'}}]}),call('update_artboard',{id:other,patch:{name:'Forbidden'}})]};
   else {assert.match(p,/Artboard is not assigned/);crossDenied=true;v={done:true,report:'Saved title and card'};}
  }
  return {ok:true,text:JSON.stringify(v)}
 }});
 job.start({room:'group:team',task:'Create desktop and mobile artboards',members:roster});const done=await wait(job,'group:team');
 assert.equal(done.status,'done');assert.equal(c.state().artboards.length,2);assert.equal(c.state().elements.length,4);assert.ok(crossDenied);assert.equal(done.workers.filter(w=>w.operations===2).length,2);
 const scope={boards:new Set(['desktop']),existingOnly:true};
 assert.throws(()=>authorize(c,scope,'update_elements',{updates:[{id:'desktop-title',patch:{id:'mobile-title',text:'BAD'}}]}),/identifier/);
 assert.throws(()=>authorize(c,scope,'create_component',{elementId:'desktop-title',component:{elementId:'mobile-title'}}),/explicit/);
 let resolve;const stopCanvas=canvas('dm:stop');const stop=new DesignJobs({canvasFor:()=>stopCanvas,send:()=>new Promise(r=>{resolve=r})});
 stop.start({room:'dm:stop',task:'Create one design',members:[{name:'Solo',service:'muse'}]});while(!resolve)await sleep(5);stop.stop('dm:stop');resolve({ok:true,text:JSON.stringify({tool_calls:[call('create_artboard',{id:'must-not-exist',name:'Stopped'})]})});
 const stopped=await wait(stop,'dm:stop');assert.equal(stopped.status,'stopped');assert.equal(stopCanvas.state().artboards.length,0);
 const repairCanvas=canvas('dm:repair');let repairN=0;
 const repair=new DesignJobs({canvasFor:()=>repairCanvas,send:async(m,p)=>{
  repairN++;
  if(repairN===1)return {ok:true,text:JSON.stringify({tool_calls:[call('create_artboard',{id:'repair-board',kind:'desktop',name:'Saved first'})]})};
  if(repairN===2||repairN===3){if(repairN===3)assert.match(p,/FORMAT CORRECTION 1\/2/);assert.equal(repairCanvas.state().revision,1);return {ok:true,text:'{"tool_calls":[{"name":"design_create_element","arguments":{"id":"invalid"}}'};}
  if(repairN===4){assert.match(p,/FORMAT CORRECTION 2\/2/);assert.match(p,/NONE of its tool calls were executed/);assert.match(p,/repair-board/);return {ok:true,text:JSON.stringify({tool_calls:[call('create_element',{element:{id:'repair-title',artboardId:'repair-board',type:'text',text:'Verified',x:10,y:10,w:200,h:30}})]})};}
  return {ok:true,text:'{"done":true,"report":"Saved verified title"}'};
 }});
 repair.start({room:'dm:repair',task:'Create editable title on a new board',members:[{name:'Solo',service:'muse'}]});
 const recovered=await wait(repair,'dm:repair');assert.equal(recovered.status,'done');assert.equal(repairCanvas.state().artboards.length,1);assert.equal(repairCanvas.state().elements.length,1);assert.equal(repairCanvas.state().revision,2);assert.equal(repairN,5);
 const failCanvas=canvas('dm:repair-unconfirmed');let failedSends=0;
 const noRetry=new DesignJobs({canvasFor:()=>failCanvas,send:async()=>{failedSends++;return {ok:false,code:'SEND_UNCONFIRMED',error:'Unconfirmed send'}}});
 noRetry.start({room:'dm:repair-unconfirmed',task:'Create editable title',members:[{name:'Solo',service:'muse'}]});assert.equal((await wait(noRetry,'dm:repair-unconfirmed')).status,'blocked');assert.equal(failedSends,1);assert.equal(failCanvas.state().revision,0);
 console.log('PASS bounded format correction after two malformed replies; no invalid mutation, no repeat after unconfirmed transport');
 console.log('PASS fixture transport: real persisted tool execution, master assignment, two workers, cross-artboard denial, stop before mutation');
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>fs.rmSync(root,{recursive:true,force:true}));
