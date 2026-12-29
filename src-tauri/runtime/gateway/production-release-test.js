'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),cp=require('node:child_process'),assert=require('node:assert/strict');
const {runIsolatedProject,approveReview,recordOwnerEvidence,deliverReviewed}=require('./isolated-project');
const git=(r,...a)=>cp.execFileSync('git',['-c','core.autocrlf=false','-c','commit.gpgSign=false',...a],{cwd:r,encoding:'utf8',windowsHide:true,stdio:['ignore','pipe','pipe']}).trim();
(async()=>{
 const image=process.argv[2],parent=process.argv[3];if(!/^sha256:[a-f0-9]{64}$/.test(image||'')||!parent)throw Error('Pass pinned image and test directory');
 const dir=await fs.mkdtemp(path.join(parent,'production-fixture-')),root=path.join(dir,'source'),managedRoot=path.join(dir,'managed');
 try{
  await fs.mkdir(path.join(root,'tools'),{recursive:true});await fs.mkdir(path.join(root,'tests'));
  git(root,'init','-b','main');git(root,'config','user.name','QA');git(root,'config','user.email','qa@example.invalid');
  const policy={schema:1,assertions:[{op:'exists',path:'index.html'}],nodeTests:['tests/site.test.cjs'],nodeBuild:{script:'tools/build.cjs',outputs:['qa-output/index.html','qa-output/app.js']},webPreview:{entry:'qa-output/index.html',viewports:[{width:375,height:667},{width:1280,height:800}],selectors:['main','h1'],maxLoadMs:10000,maxAssetBytes:100000},webInteraction:{entry:'qa-output/index.html',viewport:{width:375,height:667},steps:[{op:'fill',selector:'#name',value:'SYNERA'},{op:'assert-value',selector:'#name',value:'SYNERA'},{op:'click',selector:'#go'},{op:'assert-text',selector:'#result',value:'Hello SYNERA'}]},securityScan:true,requiredReviews:['functional','build','visual','performance','security'],production:{schema:1,engine:'docker-node',image}};
  await fs.writeFile(path.join(root,'README.md'),'Synthetic production QA only.');
  await fs.writeFile(path.join(root,'synera-quality.json'),JSON.stringify(policy));
  await fs.writeFile(path.join(root,'tools','build.cjs'),"const fs=require('node:fs');fs.mkdirSync('qa-output');for(const f of ['index.html','app.js'])fs.copyFileSync(f,'qa-output/'+f);");
  await fs.writeFile(path.join(root,'app.js'),"document.querySelector('#go').addEventListener('click',()=>{document.querySelector('#result').textContent='Hello '+document.querySelector('#name').value});");
  await fs.writeFile(path.join(root,'tests','site.test.cjs'),"const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os');test('fixture',()=>a.match(fs.readFileSync('index.html','utf8'),/Fixture/));test('sandbox',()=>{a.equal(process.getuid(),10001);a.ok(Object.values(os.networkInterfaces()).flat().every(x=>x.internal))});");
  git(root,'add','.');git(root,'commit','-m','baseline');const base=git(root,'rev-parse','HEAD'),refs=git(root,'show-ref'),tree=git(root,'rev-parse','HEAD^{tree}');
  const verify=()=>{assert.equal(git(root,'rev-parse','HEAD'),base);assert.equal(git(root,'status','--porcelain'),'');assert.equal(git(root,'show-ref'),refs)};
  const members=[{name:'Asisten',accountId:'master',service:'muse',role:'Master Orchestrator'},{name:'Worker',accountId:'worker',service:'muse',role:'Developer'},{name:'Roland',accountId:'reviewer',service:'gemini',role:'QA'}];
  const html='<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>body{margin:0}main{max-width:720px;margin:auto;padding:16px;box-sizing:border-box}</style></head><body><main><h1>Fixture</h1><input id="name" type="text"><button id="go" type="button">Go</button><p id="result">Ready</p></main><script src="app.js"></script></body></html>';
  const make=(consent=true,intelligence=true)=>{let worker=0,review=0,calls=0;return {get calls(){return calls},root,managedRoot,members,task:'Implement fixture',projectIntelligence:intelligence,trustedNodeTests:consent,maxConcurrency:1,reviewerId:'reviewer',validate:async({head})=>({ok:true,head}),send:async(m,p)=>{
   calls++;const nonce=p.match(/"nonce":"([^"]+)"/)[1],r=o=>({ok:true,text:JSON.stringify({nonce,...o})});
   if(m.name==='Asisten')return r({assignments:[{member:'Worker',task:'Write index.html',acceptance:'Responsive static HTML',dependsOn:[],mode:'files'}]});
   if(m.name==='Worker')return ++worker===1?r({status:'continue',actions:[{op:'write',path:'index.html',expectedHash:'NEW',content:html}]}):r({status:'ready',report:'Done',actions:[]});
   const head=p.match(/Integration revision: ([a-f0-9]+)/)[1];return ++review===1?r({head,status:'continue',actions:[{op:'read',path:'index.html'}]}):r({head,status:'pass',report:'Reviewed',actions:[]});
  }}};
  for(const cfg of [make(false,true),make(true,false)]){const blocked=await runIsolatedProject(cfg);assert.equal(blocked.state.status,'blocked');assert.equal(cfg.calls,0);verify()}
  console.log('PASS production manifest cannot bypass project intelligence or explicit trusted consent');
  const p=await runIsolatedProject(make());assert.equal(p.state.status,'review_ready',JSON.stringify(p.state.batches.at(-1)||p.state.error));const q=p.state.batches.at(-1).quality;
  assert.ok(q.production);assert.ok(q.advanced.coverage.includes('interactive-chromium'));assert.equal(q.advanced.artifacts.filter(x=>x.type==='interaction-screenshot').length,1);assert.equal(q.checks.filter(x=>x.name.startsWith('Interactive browser step')&&x.ok).length,4);assert.equal(q.production.image,image);assert.ok(q.checks.some(x=>x.name==='Owner Node test: tests/site.test.cjs'&&x.runner==='docker-node'&&x.ok));assert.ok(q.checks.some(x=>x.name==='Owner Node build'&&x.runner==='docker-node'&&x.ok));verify();
  console.log('PASS actual isolated Docker Node tests/build, static Chromium QA, actual fill/click/assert, secret/budget checks and independent simulated-provider review');console.log(JSON.stringify(q.checks));
  const opts={root,managedRoot,dir:p.dir,expectedHead:p.state.integrationHead};await assert.rejects(approveReview(opts),/Required owner quality evidence missing/);verify();
  for(const category of policy.requiredReviews)await recordOwnerEvidence({...opts,category,status:'pass',evidence:'Synthetic acceptance fixture only; category '+category});
  await recordOwnerEvidence({...opts,category:'security',status:'fail',evidence:'Synthetic failed external check'});
  await assert.rejects(approveReview(opts),/Required owner quality evidence missing/);verify();
  await recordOwnerEvidence({...opts,category:'security',status:'pass',evidence:'Synthetic owner attestation after fixture correction'});
  const approval=await approveReview(opts);assert.equal(approval.status,'published');assert.ok(approval.releasePacket);assert.equal(git(root,'rev-parse','HEAD'),base);
  const saved=await fs.readFile(approval.releasePacket.path),packet=JSON.parse(saved);assert.equal(packet.head,opts.expectedHead);assert.equal(packet.ownerAttestations.length,5);assert.ok(packet.ownerAttestations.every(x=>x.origin==='owner-attestation-not-automatically-verified'&&x.evidenceSha256));assert.equal(packet.deployment,'not-performed');
  await fs.writeFile(approval.releasePacket.path,'{}');await assert.rejects(deliverReviewed({...opts,operation:'apply'}),/Production release packet changed/);assert.equal(git(root,'rev-parse','HEAD'),base);await fs.writeFile(approval.releasePacket.path,saved);
  const applied=await deliverReviewed({...opts,operation:'apply'});assert.equal(applied.status,'applied');assert.equal(git(root,'rev-parse','HEAD'),opts.expectedHead);
  const rolled=await deliverReviewed({...opts,operation:'rollback'});assert.equal(rolled.status,'rolled_back');assert.equal(git(root,'rev-parse','HEAD^{tree}'),tree);assert.equal(git(root,'rev-parse','HEAD^'),opts.expectedHead);assert.equal(git(root,'status','--porcelain'),'');
  console.log('PASS missing/failed external review blocks publish, SHA-256 packet tamper blocks apply, exact-head local apply and history-preserving rollback');
  const result={ok:true,head:opts.expectedHead,checks:q.checks.length,proof:q.production,packet:approval.releasePacket,rollback:rolled.status,scope:'synthetic repository with simulated provider responses, actual Docker, Chromium and Git'};
  await fs.writeFile(path.join(parent,'production-fixture-result.json'),JSON.stringify(result,null,2));
  // Preserve evidence and journals for inspection, no production source modified.
 }catch(e){throw e}
})().catch(e=>{console.error(e.stack);process.exitCode=1});
