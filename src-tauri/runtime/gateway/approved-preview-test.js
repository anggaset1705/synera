'use strict';
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict'),net=require('node:net'),http=require('node:http');
const {explicitPreview,approvedSpec,OwnerPreview}=require('./approved-preview'),{WorkspaceTools}=require('./workspace'),{WorkSupervisor}=require('./work-supervisor'),{runAgent,parsePreviewCall}=require('./muse-agent-engine'),{classify}=require('./native-project-intent');
const wait=ms=>new Promise(r=>setTimeout(r,ms)),tool=(name,arguments_)=>({ok:true,text:JSON.stringify({tool_calls:[{name,arguments:arguments_}]})}),done=summary=>({ok:true,text:JSON.stringify({status:'done',summary,actions:[]})});
const listen=server=>new Promise((ok,no)=>{server.once('error',no);server.listen(0,'127.0.0.1',()=>ok(server.address().port))});
const close=server=>new Promise(ok=>server.close(ok));
async function freePort(){const server=net.createServer();const port=await listen(server);await close(server);return port}
const bin=path.join(__dirname,'..','synera-agent-engine.exe');
let tests=0;function pass(s){tests++;console.log('PASS '+s)}
(async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'synera-preview-'));
 try{
  const port=await freePort(),url='http://127.0.0.1:'+port+'/',line='Preview: npm run start at '+url;
  assert.deepEqual(explicitPreview('Build HTML.\n'+line),{script:'start',url});
  for(const t of ['Do not run npm run start.\n'+line,'> '+line,'~~~\n'+line+'\n~~~',line+'\n'+line,'Preview: npm run start at https://example.invalid/','Preview: npm run arbitrary at '+url])assert.equal(explicitPreview(t),null,t);
  const forced=classify('/task Build index.html and test.\n'+line);assert.equal(forced.mode,'visual');assert.equal(forced.preview,'start');assert.equal(forced.url,url);
  assert.equal(classify('/task Build index.html. Do not run npm run start. Review '+url).preview,'');
  assert.equal(approvedSpec({mode:'read-only',url,preview:'start'}),null);assert.equal(approvedSpec({mode:'files',url,preview:'start'}),null);
  assert.equal(parsePreviewCall(tool('start_preview',{script:'start'}).text).name,'start_preview');
  assert(parsePreviewCall(JSON.stringify({tool_calls:[{name:'start_preview',arguments:{script:'start'}},{name:'write_file',arguments:{path:'x'}}]})).mixed);
  pass('owner directive, negation, quoted/duplicate commands, mode and mixed action guards');
  const dir=path.join(root,'project');fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir,'package.json'),JSON.stringify({private:true,scripts:{start:'node server.js',check:'node --check server.js'}}));
  fs.writeFileSync(path.join(dir,'server.js'),"const http=require('node:http'),fs=require('node:fs');http.createServer((q,r)=>{if(q.url!=='/'){r.writeHead(404);r.end();return;}r.writeHead(200,{'Content-Type':'text/html'});r.end(fs.readFileSync('index.html'));}).listen("+port+",'127.0.0.1');");
  const spec=approvedSpec({mode:'visual',url,preview:'start'}),tools=new WorkspaceTools(dir);let allowed=true;
  const controller=new OwnerPreview({spec,tools,allowed:()=>allowed});
  await assert.rejects(controller.ensure('dev'),/differs/);assert.throws(()=>controller.checkUrl('http://127.0.0.1:'+(port+1)+'/'),/differs/);
  allowed=false;await assert.rejects(controller.ensure('start'),/unavailable/);allowed=true;
  const occupied=http.createServer((_q,r)=>r.end('foreign'));const busyPort=await listen(occupied);
  try{const bad=new OwnerPreview({spec:approvedSpec({mode:'visual',url:'http://127.0.0.1:'+busyPort+'/',preview:'start'}),tools,allowed:()=>true});await assert.rejects(bad.ensure('start'),/occupied/);assert.equal(tools.preview,null);}finally{await close(occupied)}
  pass('no unauthorized start, no wrong origin, stop and occupied port guard');
  let calls=0,starts=0,captures=0,browserCalls=0,delivered=[],publish=[],review=0,realTools;
  const member={name:'Fixture',service:'muse',role:'Frontend Developer'};
  const engine=new WorkSupervisor({file:path.join(root,'job.json'),run:async()=>({ok:false,stderr:'not a git repository'}),toolsFactory:r=>{
   realTools=new WorkspaceTools(r,{screenshot:async(u,w,h)=>{assert.equal(u,url);assert.equal(h,w===390?844:900);const response=await fetch(u);assert.equal(response.status,200);assert.match(await response.text(),/PREVIEW QA/);return [{id:'fixture-image-'+(++captures),name:'fixture.png',type:'image/png'}]}});
   const orig=realTools.startPreview.bind(realTools);realTools.startPreview=async script=>{starts++;return orig(script)};return realTools;
  },browserFactory:()=>({active:false,execute:async call=>{browserCalls++;assert.equal(call.name,'browser_open');const r=await fetch(call.arguments.url);assert.equal(r.status,200);assert.match(await r.text(),/PREVIEW QA/);return {ok:true,url:call.arguments.url}}}),publish:(_n,_t,files)=>{if(files?.length)publish.push(...files.map(x=>x.id))},workerEngine:p=>runAgent({...p,bin,timeoutMs:60000,send:async(prompt,ids=[])=>{
    calls++;delivered.push(...ids);
    if(calls===1){assert.match(prompt,/OWNER-APPROVED LOCAL PREVIEW/);return tool('list_files',{path:'.'})}
    if(calls===2)return tool('write_file',{path:'index.html',content:'<!doctype html><h1>PREVIEW QA</h1>'});
    if(calls===3)return tool('start_preview',{script:'dev'});
    if(calls===4){assert.match(prompt,/differs from owner approval/);return tool('browser_open',{url})}
    if(calls===5){assert.equal(starts,1);assert.equal(browserCalls,1);return tool('screenshot',{url,width:390})}
    if(calls===6){assert.deepEqual(ids,['fixture-image-1']);return tool('read_file',{path:'index.html'})}
    return done('Verified local file and browser receipt.');
  }}),send:async(_m,prompt,ids)=>{review++;const nonce=prompt.match(/"nonce":"([^"]+)"/)[1];assert.equal(ids.length,2);return {ok:true,text:JSON.stringify({nonce,status:'pass',report:'QA review passed',actions:[]})}}});
  await engine.start({root:dir,task:'Create index.html then test and preview.\n'+line,mode:'visual',url,preview:'start',solo:true,directed:true,members:[member]});
  for(let i=0;i<800&&engine.running;i++)await wait(50);
  assert.equal(engine.job.status,'completed',JSON.stringify({note:engine.job.note,report:engine.job.workers[0].report,checks:engine.job.checks,log:engine.job.log.slice(-10)}));
  assert.equal(starts,1);assert.equal(browserCalls,1);assert.equal(captures,3);assert.equal(review,1);assert.deepEqual(delivered,['fixture-image-1']);assert.equal(publish.length,3);
  assert(engine.job.evidence.some(x=>x.op==='screenshot'&&x.ok));assert(engine.job.evidence.some(x=>x.op==='browser'&&x.ok));assert(engine.job.evidence.some(x=>x.op==='start_preview'&&!x.ok));assert(engine.job.checks.every(x=>x.ok));
  for(let i=0;i<30;i++){try{await fetch(url,{signal:AbortSignal.timeout(300)})}catch{break}await wait(100)}
  await assert.rejects(fetch(url,{signal:AbortSignal.timeout(600)}));
  pass('real Rust write and readback, real npm preview, browser/capture mock adapters, attachment delivery once, automatic cleanup and completed supervisor');
  const denyRoot=path.join(root,'deny');fs.mkdirSync(denyRoot);let n=0,unexpected=0;
  const denied=await runAgent({bin,root:denyRoot,task:'Create test.txt.',mode:'files',member,previewBridge:{spec,ensure:async()=>{unexpected++},capture:async()=>{unexpected++}},send:async prompt=>{
   n++;if(n===1)return tool('start_preview',{script:'start'});if(n===2){assert.match(prompt,/No owner-approved preview/);return tool('list_files',{path:'.'})}if(n===3)return tool('write_file',{path:'test.txt',content:'ok'});return done('File only.');
  }});
  assert(denied.ok,denied.summary);assert.equal(unexpected,0);pass('actual files mode rejects preview even if callback present');
  const failureDir=path.join(root,'failure');fs.mkdirSync(failureDir);
  fs.writeFileSync(path.join(failureDir,'package.json'),JSON.stringify({private:true,scripts:{check:'node --check check.js'}}));fs.writeFileSync(path.join(failureDir,'check.js'),'void 0;');
  const failedPort=await freePort(),failedUrl='http://127.0.0.1:'+failedPort+'/';
  let startsFailed=0,unexpectedCapture=0;
  const failing=new WorkSupervisor({file:path.join(root,'failure.json'),run:async()=>({ok:false,stderr:'not a git repository'}),toolsFactory:r=>{const t=new WorkspaceTools(r,{screenshot:async()=>{unexpectedCapture++;throw Error('must not capture')}});t.startPreview=async()=>{startsFailed++;return {ok:false}};return t;},workerEngine:p=>runAgent({...p,bin,send:async prompt=>{if(!fs.existsSync(path.join(failureDir,'page.html')))return tool('write_file',{path:'page.html',content:'<h1>Fixture</h1>'});return done('File saved.')}}),send:async()=>{throw Error('Reviewer must not run when preview failed')}});
  await failing.start({root:failureDir,task:'Create page.html and preview.',mode:'visual',url:failedUrl,preview:'start',solo:true,members:[member]});
  for(let i=0;i<400&&failing.running;i++)await wait(25);
  assert.equal(failing.job.status,'blocked',JSON.stringify(failing.job));assert.equal(startsFailed,1);assert.equal(unexpectedCapture,0);
  pass('failed preview prevents screenshots and successful completion');
  const direct=new WorkSupervisor({file:path.join(root,'direct-review.json'),run:async()=>({ok:false}),publish:()=>{}});
  direct.job={id:'direct',directed:true,solo:false,workers:[{status:'ready'},{status:'ready'}],url,preview:'start',members:[],log:[]};
  let directEnsures=0,directCaptures=0;direct.ownerPreview={ensure:async s=>{assert.equal(s,'start');directEnsures++},guard:()=>{}};
  direct.tools={execute:async a=>{assert.equal(a.op,'screenshot');directCaptures++;return {ok:true,files:[{id:'direct-'+a.width}]}}};
  assert.equal((await direct.review(true)).status,'pass');assert.equal(directEnsures,1);assert.equal(directCaptures,2);
  direct.tools.execute=async()=>({ok:true,files:[]});assert.equal((await direct.review(true)).status,'blocked');
  direct.ownerPreview.ensure=async()=>{throw Error('server unavailable')};assert.equal((await direct.review(true)).status,'blocked');
  pass('directed multi-worker review requires real preview and nonempty screenshot receipt without extra reviewer');
  console.log('ALL '+tests+' PREVIEW BRIDGE TEST GROUPS PASSED');
 }finally{fs.rmSync(root,{recursive:true,force:true,maxRetries:5,retryDelay:100})}
})().catch(e=>{console.error(e.stack);process.exitCode=1});