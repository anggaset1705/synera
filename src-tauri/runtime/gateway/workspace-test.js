'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {WorkspaceTools,parseReply,loopback,hash}=require('./workspace');
const {WorkSupervisor}=require('./work-supervisor');
async function until(fn){for(let n=0;n<300;n++){if(fn())return;await new Promise(r=>setTimeout(r,10));}throw Error('Timed out');}
(async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'kantor-work-test-')),root=path.join(dir,'project');await fs.mkdir(root);
 try{
  const t=new WorkspaceTools(root,{screenshot:async(url,w,h)=>[{id:'img',url,w,h}]});
  await t.execute({op:'write',path:'src/index.html',expectedHash:'NEW',content:'<button>Save</button>'});
  const read=await t.execute({op:'read',path:'src/index.html'});assert.equal(read.content,'<button>Save</button>');
  await assert.rejects(t.execute({op:'write',path:'src/index.html',expectedHash:'NEW',content:'overwrite'}),/Konflik/);
  await assert.rejects(t.execute({op:'write',path:'src/index.html',expectedHash:read.hash,content:'review edit'},true),/Peninjau/);
  await assert.rejects(t.execute({op:'read',path:'../outside.txt'}));
  await assert.rejects(t.execute({op:'read',path:'.env'}));await assert.rejects(t.execute({op:'read',path:'foo:bar'}));
  await assert.rejects(t.execute({op:'read',path:'src\\index.html'}));
  assert.throws(()=>loopback('https://example.com'));assert.throws(()=>loopback('http://localhost@example.com'));
  assert.equal(loopback('http://127.0.0.1:5173'),'http://127.0.0.1:5173/');
  const shot=await t.execute({op:'screenshot',url:'http://localhost:5173',width:390},true);assert.equal(shot.files[0].w,390);
  assert.throws(()=>parseReply('{"nonce":"bad","status":"ready","report":"fake","actions":[]}','nonce'));
  assert.throws(()=>parseReply('{"nonce":"n","status":"continue","report":"bad","actions":[{"op":"shell"}]}','n'));
  const logs=[],file=path.join(dir,'state.json');let calls=0,reviewCalls=0,checks=0,shots=0;
  const engine=new WorkSupervisor({file,publish:(n,s)=>logs.push(s),run:async()=>({ok:false,stderr:'not git'}),screenshot:async()=>{shots++;return [{id:'img'+shots}];},
   toolsFactory:r=>{const tools=new WorkspaceTools(r,{screenshot:async()=>{shots++;return [{id:'img'+shots}];}});tools.scripts=async()=>['test','build'];tools.check=async()=>{checks++;return {ok:true,stdout:'passed',stderr:''};};return tools;},
   send:async(m,p,ids)=>{const nonce=p.match(/"nonce":"([^"]+)"/)[1];let response;
    if(m.name==='QA'){reviewCalls++;assert.equal(ids.length,2);response={status:'pass',report:'Reviewed desktop and mobile',actions:[]};}
    else{calls++;response=calls===1?{status:'continue',report:'Writing fixture',actions:[{op:'write',path:'src/app.js',expectedHash:'NEW',content:'console.log("ok")'}]}:{status:'ready',report:'Done',actions:[]};}
    return {ok:true,text:JSON.stringify({nonce,...response})};
   }
  });
  await engine.start({root,task:'Build and review a local project',members:[{name:'Dev',role:'Frontend'},{name:'QA',role:'DevOps'}],url:'http://localhost:5173'});
  await until(()=>!engine.running);assert.equal(engine.job.status,'completed',engine.job.note);assert.equal(checks,2);assert.equal(reviewCalls,1);assert.equal(shots,2);assert.equal(await fs.readFile(path.join(root,'src/app.js'),'utf8'),'console.log("ok")');
  const e2=new WorkSupervisor({file:path.join(dir,'state2.json'),run:async()=>({ok:false}),toolsFactory:r=>{const q=new WorkspaceTools(r);q.scripts=async()=>[];return q;},send:async()=>({ok:false,error:'login required'})});
  await e2.start({root,task:'Do not mark failed tasks complete',members:[{name:'Dev',role:'Frontend'},{name:'QA',role:'DevOps'}]});await until(()=>!e2.running);assert.equal(e2.job.status,'blocked');
  const e3=new WorkSupervisor({file,send:async()=>({ok:false})});assert.equal(e3.job.status,'completed');
  console.log('PASS: local write/read/hash, traversal protection, URL guard, response nonce, independent screenshot review, test/build evidence, failed transport, persistence');
 }finally{await fs.rm(dir,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
