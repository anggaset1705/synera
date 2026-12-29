'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),cp=require('node:child_process'),assert=require('node:assert/strict');
const {runIsolatedProject,approveReview,deliverReviewed,IsolatedProject}=require('./isolated-project');
const AQ=require('./advanced-quality');
const git=(r,...a)=>cp.execFileSync('git',['-c','core.autocrlf=false','-c','commit.gpgSign=false',...a],{cwd:r,encoding:'utf8',windowsHide:true,stdio:['ignore','pipe','pipe']}).trim();
(async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'synera-advanced-')),root=path.join(dir,'source'),managedRoot=path.join(dir,'managed');
 try{
  await fs.mkdir(path.join(root,'tools'),{recursive:true});git(root,'init','-b','main');git(root,'config','user.name','QA');git(root,'config','user.email','qa@example.invalid');
  const policy={schema:1,assertions:[{op:'exists',path:'index.html'}],nodeBuild:{script:'tools/build.cjs',outputs:['qa-output/index.html']},webPreview:{entry:'qa-output/index.html',viewports:[{width:375,height:667},{width:1280,height:800}],selectors:['main','h1'],maxLoadMs:10000,maxAssetBytes:100000},securityScan:true};
  await fs.writeFile(path.join(root,'README.md'),'Static website QA fixture only.\n');
  await fs.writeFile(path.join(root,'synera-quality.json'),JSON.stringify(policy));
  const build="const fs=require('node:fs');fs.mkdirSync('qa-output');fs.copyFileSync('index.html','qa-output/index.html');\n";
  await fs.writeFile(path.join(root,'tools','build.cjs'),build);git(root,'add','.');git(root,'commit','-m','baseline');const base=git(root,'rev-parse','HEAD'),refs=git(root,'show-ref');
  const verify=()=>{assert.equal(git(root,'rev-parse','HEAD'),base);assert.equal(git(root,'status','--porcelain'),'');assert.equal(git(root,'show-ref'),refs)};
  const members=[{name:'Asisten',accountId:'master',service:'muse',role:'Master Orchestrator'},{name:'Worker',accountId:'worker',service:'muse',role:'Developer'},{name:'Roland',accountId:'reviewer',service:'gemini',role:'QA'}];
  const html=bad=>'<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>body{margin:0;font:18px sans-serif}main{'+(bad?'width:1600px;':'max-width:720px;margin:auto;')+'padding:16px;box-sizing:border-box;background:#eef4ee}</style></head><body><main><h1>Fixture</h1><p>Visible content</p></main></body></html>';
  const make=(consent,bad=false)=>{let worker=0,review=0,calls=0;return {get calls(){return calls},root,managedRoot,members,task:'Implement static fixture',projectIntelligence:true,trustedNodeTests:consent,maxConcurrency:1,reviewerId:'reviewer',validate:async({head})=>({ok:true,head}),send:async(m,p)=>{
   calls++;const nonce=p.match(/"nonce":"([^"]+)"/)[1],r=o=>({ok:true,text:JSON.stringify({nonce,...o})});
   if(m.name==='Asisten')return r({assignments:[{member:'Worker',task:'Write index.html',acceptance:'Responsive static HTML',dependsOn:[],mode:'files'}]});
   if(m.name==='Worker')return ++worker===1?r({status:'continue',actions:[{op:'write',path:'tools/build.cjs',expectedHash:'NEW',content:'tamper'},{op:'write',path:'index.html',expectedHash:'NEW',content:html(bad)}]}):r({status:'ready',report:'Done',actions:[]});
   const head=p.match(/Integration revision: ([a-f0-9]+)/)[1];return ++review===1?r({head,status:'continue',actions:[{op:'read',path:'index.html'}]}):r({head,status:'pass',report:'Reviewed',actions:[]});
  }}};
  const off=make(false),blocked=await runIsolatedProject(off);assert.equal(blocked.state.status,'blocked');assert.match(blocked.state.error,/consent required/);assert.equal(off.calls,0);verify();
  const p=await runIsolatedProject(make(true));assert.equal(p.state.status,'review_ready',JSON.stringify(p.state.batches.at(-1)||p.state.error));const q=p.state.batches.at(-1).quality,a=q.advanced;
  assert.ok(q.ok);assert.ok(a.coverage.includes('owner-node-build'));assert.ok(a.coverage.includes('static-chromium-layout'));assert.ok(a.coverage.includes('local-navigation-time'));assert.ok(a.coverage.includes('tracked-secret-scan'));
  assert.equal(a.artifacts.filter(x=>x.type==='screenshot').length,2);assert.equal(await fs.readFile(path.join(p.repo,'tools','build.cjs'),'utf8'),build);verify();
  console.log('PASS explicit consent, real Node build output, actual Chromium responsive screenshots, static asset/time thresholds and tracked secret scan');
  console.log(JSON.stringify(a.checks));
  const bad=await runIsolatedProject(make(true,true));assert.equal(bad.state.status,'blocked');assert.equal(bad.state.batches[0].status,'rolled_back');assert.equal(bad.state.integrationHead,base);assert.ok(bad.state.batches[0].quality.advanced.checks.some(x=>!x.ok&&x.name.startsWith('Visual layout')));verify();
  console.log('PASS actual browser detects overflow and rejects integration');
  const opts={root,managedRoot,dir:p.dir,expectedHead:p.state.integrationHead};
  const shot=a.artifacts.find(x=>x.type==='screenshot'),png=await fs.readFile(shot.path);await fs.writeFile(shot.path,'tampered');
  await assert.rejects(approveReview(opts),/Screenshot evidence changed/);verify();await fs.writeFile(shot.path,png);
  const built=a.artifacts.find(x=>x.type==='build-output'),savedBuild=await fs.readFile(built.evidencePath);await fs.writeFile(built.evidencePath,'tampered');await assert.rejects(approveReview(opts),/Build evidence changed/);verify();await fs.writeFile(built.evidencePath,savedBuild);
  const approved=await approveReview(opts);assert.equal(approved.status,'published');assert.equal(git(root,'rev-parse','HEAD'),base);
  await fs.writeFile(path.join(root,'dirty.txt'),'uncommitted');await assert.rejects(deliverReviewed({...opts,operation:'apply'}),/Source checkout changed/);await fs.unlink(path.join(root,'dirty.txt'));
  const applied=await deliverReviewed({...opts,operation:'apply'});assert.equal(applied.status,'applied');assert.equal(git(root,'rev-parse','HEAD'),p.state.integrationHead);assert.equal(await fs.readFile(path.join(root,'index.html'),'utf8'),html(false));assert.equal(git(root,'status','--porcelain'),'');
  await fs.writeFile(path.join(root,'dirty.txt'),'uncommitted');await assert.rejects(deliverReviewed({...opts,operation:'rollback'}),/Source checkout changed/);await fs.unlink(path.join(root,'dirty.txt'));
  const rolled=await deliverReviewed({...opts,operation:'rollback'});assert.equal(rolled.status,'rolled_back');assert.equal(git(root,'rev-parse','HEAD^{tree}'),git(root,'rev-parse',base+'^{tree}'));assert.equal(git(root,'rev-parse','HEAD^'),p.state.integrationHead);assert.equal(git(root,'status','--porcelain'),'');await assert.rejects(deliverReviewed({...opts,operation:'rollback'}),/not eligible/);
  assert.equal((await IsolatedProject.inspect(p.dir)).delivery.status,'rolled_back');
  console.log('PASS tampered screenshot blocked, owner-only fast-forward apply, dirty checkout blocked, history-preserving rollback and duplicate rollback refused');
  const other=path.join(dir,'qa-direct');await fs.mkdir(other);await fs.writeFile(path.join(other,'config.txt'),'api_key = SYNTHETIC_FAKE_VALUE_1234567890');const secret=await AQ.runAdvanced({root:other,managedDir:dir,head:base,tracked:['config.txt'],manifest:{securityScan:true},frozen:[],consent:false});assert.equal(secret.checks[0].ok,false);
  console.log('PASS synthetic secret detection blocks quality gate');
  await fs.writeFile(path.join(other,'config.txt'),'Safe fixture text');
  await fs.mkdir(path.join(other,'tools'));await fs.writeFile(path.join(other,'tools','build.cjs'),"require('node:fs').mkdirSync('qa-output');\n");
  const buildOnly={nodeBuild:{script:'tools/build.cjs',outputs:['qa-output/missing.html']}},tracked=['config.txt','tools/build.cjs'];
  const frozen=await AQ.freezeAdvanced({root:other,manifest:buildOnly,tracked,consent:true});
  const missing=await AQ.runAdvanced({root:other,managedDir:dir,head:base,tracked,manifest:buildOnly,frozen,consent:true});
  assert.equal(missing.checks[0].ok,false);assert.match(missing.checks[0].detail,/0\/1/);
  await fs.writeFile(path.join(other,'tools','build.cjs'),"const fs=require('node:fs');fs.mkdirSync('qa-output');fs.writeFileSync('qa-output/missing.html','<h1>Test</h1>');fs.writeFileSync('config.txt','Changed');\n");const mutated=await AQ.freezeAdvanced({root:other,manifest:buildOnly,tracked,consent:true});await assert.rejects(AQ.runAdvanced({root:other,managedDir:dir,head:base,tracked,manifest:buildOnly,frozen:mutated,consent:true}),/Build modified tracked input/);
  await fs.writeFile(path.join(other,'index.html'),html(false)+'<!--'+('x'.repeat(2048))+'-->');
  const budget=await AQ.runAdvanced({root:other,managedDir:dir,head:base,tracked:['index.html'],manifest:{webPreview:{entry:'index.html',viewports:[{width:375,height:667}],selectors:['h1'],maxAssetBytes:1024}},frozen:[],consent:true});
  assert.equal(budget.checks.find(c=>c.name==='Static asset budget').ok,false);
  console.log('PASS missing build output and excessive static asset budget rejected despite successful execution');

 }finally{await fs.rm(dir,{recursive:true,force:true,maxRetries:5,retryDelay:200})}
})().catch(e=>{console.error(e.stack);process.exitCode=1});
