'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),cp=require('node:child_process'),assert=require('node:assert/strict');
const {runIsolatedProject,approveReview}=require('./isolated-project');
const git=(r,...a)=>cp.execFileSync('git',['-c','core.autocrlf=false','-c','commit.gpgSign=false',...a],{cwd:r,encoding:'utf8',windowsHide:true,stdio:['ignore','pipe','pipe']}).trim();
(async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'synera-owner-tests-')),root=path.join(dir,'source'),managedRoot=path.join(dir,'managed');
 try{
  await fs.mkdir(path.join(root,'tests'),{recursive:true});git(root,'init','-b','main');git(root,'config','user.name','QA');git(root,'config','user.email','qa@example.invalid');
  await fs.writeFile(path.join(root,'README.md'),'Quality fixture only.\n');await fs.writeFile(path.join(root,'synera-quality.json'),JSON.stringify({schema:1,assertions:[],nodeTests:['tests/math.test.cjs']}));
  const test="const test=require('node:test');const assert=require('node:assert/strict');test('addition',()=>{assert.equal(require('../math.cjs').add(2,3),5);assert.equal(process.env.SYNERA_DATA,undefined)});test('no child process',()=>assert.throws(()=>require('node:child_process').execFileSync(process.execPath,['--version']),/permission|access denied/i));\n";
  await fs.writeFile(path.join(root,'tests','math.test.cjs'),test);git(root,'add','.');git(root,'commit','-m','baseline');const base=git(root,'rev-parse','HEAD'),refs=git(root,'show-ref');
  const verify=()=>{assert.equal(git(root,'rev-parse','HEAD'),base);assert.equal(git(root,'status','--porcelain'),'');assert.equal(git(root,'show-ref'),refs)};
  const members=[{name:'Asisten',accountId:'master',service:'muse',role:'Master Orchestrator'},{name:'Worker',accountId:'worker',service:'muse',role:'Developer'},{name:'Roland',accountId:'reviewer',service:'gemini',role:'QA'}];
  const make=(consent,bad=false)=>{let worker=0,review=0,calls=0;return {get calls(){return calls},root,managedRoot,members,task:'Implement addition',projectIntelligence:true,trustedNodeTests:consent,maxConcurrency:1,reviewerId:'reviewer',validate:async({head})=>({ok:true,head}),send:async(m,p)=>{
   calls++;const nonce=p.match(/"nonce":"([^"]+)"/)[1],r=o=>({ok:true,text:JSON.stringify({nonce,...o})});
   if(m.name==='Asisten')return r({assignments:[{member:'Worker',task:'Implement math.cjs',acceptance:'Addition passes owner tests',dependsOn:[],mode:'files'}]});
   if(m.name==='Worker')return ++worker===1?r({status:'continue',actions:[{op:'write',path:'tests/math.test.cjs',expectedHash:'NEW',content:'test tamper'},{op:'write',path:'math.cjs',expectedHash:'NEW',content:'exports.add = (a,b) => a'+(bad?'-':'+')+'b;\n'}]}):r({status:'ready',report:'Done',actions:[]});
   const head=p.match(/Integration revision: ([a-f0-9]+)/)[1];return ++review===1?r({head,status:'continue',actions:[{op:'read',path:'math.cjs'}]}):r({head,status:'pass',report:'Reviewed',actions:[]});
  }}};
  const off=make(false),blocked=await runIsolatedProject(off);assert.equal(blocked.state.status,'blocked');assert.match(blocked.state.error,/explicitly enable/);assert.equal(off.calls,0);verify();
  const p=await runIsolatedProject(make(true));assert.equal(p.state.status,'review_ready',p.state.error||p.state.batches.at(-1)?.error);assert.equal(p.state.batches.at(-1).quality.ownerNodeTests,1);assert.match(p.state.batches.at(-1).quality.checks.find(c=>c.name.startsWith('Owner Node test:')).detail,/2\/2/);assert.equal(await fs.readFile(path.join(p.repo,'tests','math.test.cjs'),'utf8'),test);verify();
  const failed=await runIsolatedProject(make(true,true));assert.equal(failed.state.status,'blocked');assert.equal(failed.state.batches[0].status,'rolled_back');assert.equal(failed.state.batches[0].quality.ok,false);assert.equal(failed.state.integrationHead,base);verify();
  const a=await approveReview({root,managedRoot,dir:p.dir,expectedHead:p.state.integrationHead});assert.equal(a.status,'published');assert.equal(a.quality.ownerNodeTests,1);assert.equal(git(root,'rev-parse','HEAD'),base);assert.equal(git(root,'status','--porcelain'),'');
  console.log('PASS explicit consent required before any provider turn, immutable owner test, real Node functional tests in separate permission-restricted copy, child-process access denied, failing behavior rollback, exact-head evidence retained at approval');
 }finally{await fs.rm(dir,{recursive:true,force:true,maxRetries:5,retryDelay:200})}
})().catch(e=>{console.error(e.stack);process.exitCode=1});
