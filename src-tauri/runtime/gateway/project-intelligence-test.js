'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),cp=require('node:child_process'),assert=require('node:assert/strict');
const {runIsolatedProject,approveReview,recordOwnerEvidence,IsolatedProject}=require('./isolated-project'),PI=require('./project-intelligence'),QG=require('./quality-gates');
const git=(r,...a)=>cp.execFileSync('git',['-c','core.autocrlf=false','-c','commit.gpgSign=false',...a],{cwd:r,encoding:'utf8',windowsHide:true,stdio:['ignore','pipe','pipe']}).trim();
const members=[{name:'Asisten',accountId:'master',service:'muse',role:'Master Orchestrator'},{name:'Writer',accountId:'writer',service:'muse',role:'Developer'},{name:'Dependent',accountId:'dependent',service:'muse',role:'Developer'},{name:'Roland',accountId:'reviewer',service:'gemini',role:'QA'}];
(async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'synera-intelligence-')),source=path.join(dir,'source'),other=path.join(dir,'other'),managedRoot=path.join(dir,'managed');
 try{
  const create=async(root,label)=>{await fs.mkdir(root);git(root,'init','-b','main');git(root,'config','user.name','QA');git(root,'config','user.email','qa@example.invalid');await fs.mkdir(path.join(root,'docs'));await fs.writeFile(path.join(root,'README.md'),'Canonical project '+label+'\n');await fs.writeFile(path.join(root,'docs','blueprint.md'),'Use alpha module '+label+'\n');await fs.writeFile(path.join(root,'docs','synera-quality.json'),JSON.stringify({schema:1,requiredReviews:['visual'],assertions:[{op:'contains',path:'alpha.js',value:'ALPHA'},{op:'json-equals',path:'result.json',pointer:'/name',value:label}]}));git(root,'add','.');git(root,'commit','-m','baseline')};
  await create(source,'PROJECT_A');await create(other,'PROJECT_B');const base=git(source,'rev-parse','HEAD'),refs=git(source,'show-ref');
  const verifySource=()=>{assert.equal(git(source,'rev-parse','HEAD'),base);assert.equal(git(source,'branch','--show-current'),'main');assert.equal(git(source,'status','--porcelain'),'');assert.equal(git(source,'show-ref'),refs)};
  function args(root,label,bad=false){
   const turns=new Map();return {root,managedRoot,members,task:'Implement alpha module and result metadata',maxConcurrency:2,projectIntelligence:true,reviewerId:'reviewer',validate:async({head})=>({ok:true,head,reason:'structural fixture'}),send:async(m,p)=>{
    assert.ok(p.includes('PROJECT CONTEXT'));assert.ok(p.includes('Canonical project '+label));assert.ok(!p.includes(label==='PROJECT_A'?'PROJECT_B':'PROJECT_A'));
    const n=(turns.get(m.name)||0)+1;turns.set(m.name,n);const nonce=p.match(/"nonce":"([^"]+)"/)[1],reply=o=>({ok:true,text:JSON.stringify({nonce,...o})});
    if(m.name==='Asisten')return reply({assignments:[{member:'Writer',task:'Write alpha.js',acceptance:'Valid JS',dependsOn:[],mode:'files'},{member:'Dependent',task:'Write result.json',acceptance:'Correct name',dependsOn:['Writer'],mode:'files'}]});
    if(m.name==='Writer'){
     if(n===1)return reply({status:'continue',actions:[{op:'write',path:'README.md',expectedHash:'NEW',content:'NOT ALLOWED'},{op:'write',path:'alpha.js',expectedHash:'NEW',content:bad?'const = ;':'module.exports = "ALPHA";\n'}]});
     assert.ok(p.includes('frozen'));return reply({status:'ready',report:'Alpha done',actions:[]});
    }
    if(m.name==='Dependent'){
     assert.ok(p.includes('"handoffs":[{"taskId"'));assert.ok(p.includes('"name":"Writer"'));assert.ok(p.includes('"path":"alpha.js"'));
     return n===1?reply({status:'continue',actions:[{op:'write',path:'result.json',expectedHash:'NEW',content:JSON.stringify({name:label})}]}):reply({status:'ready',report:'Result done',actions:[]});
    }
    const head=p.match(/Integration revision: ([a-f0-9]+)/)[1];return n===1?reply({head,status:'continue',actions:[{op:'read',path:'alpha.js'},{op:'read',path:'result.json'}]}):reply({head,status:'pass',report:'Both files inspected',actions:[]});
   }};
  }
  const p=await runIsolatedProject(args(source,'PROJECT_A'));assert.equal(p.state.status,'review_ready',p.state.error||p.state.batches.at(-1)?.error);assert.equal(p.state.context.docs.length,3);assert.equal(p.state.handoffs.length,2);assert.equal(p.state.batches.length,2);assert.equal(p.state.batches.at(-1).quality.assertionCount,2);assert.ok(p.state.batches.at(-1).quality.checks.every(x=>x.ok));assert.equal(await fs.readFile(path.join(p.repo,'README.md'),'utf8'),'Canonical project PROJECT_A\n');verifySource();
  assert.ok(p.state.indexEvent.id);const snap=JSON.parse(JSON.stringify(p.state));snap.handoffs[0].contextRevision='bad';assert.throws(()=>PI.dependencyHandoffs(snap,snap.tasks[1]),/stale/);
  console.log('PASS revision-bound documents, frozen canonical docs, dependency handoff, actual file assertions, independent review and original untouched');
  const bad=await runIsolatedProject(args(source,'PROJECT_A',true));assert.equal(bad.state.status,'blocked');assert.equal(bad.state.batches[0].status,'rolled_back');assert.equal(bad.state.integrationHead,base);assert.equal(bad.state.batches[0].quality.ok,false);verifySource();
  console.log('PASS actual invalid JavaScript rejected by Node --check, integration rollback');
  const b=await runIsolatedProject(args(other,'PROJECT_B'));assert.equal(b.state.status,'review_ready');assert.notEqual(p.state.context.projectKey,b.state.context.projectKey);assert.notEqual(p.state.context.revision,b.state.context.revision);
  const idx=path.join(managedRoot,'project-index');assert.deepEqual((await fs.readdir(idx)).sort(),[PI.projectKey(source),PI.projectKey(other)].sort());
  console.log('PASS cross-project context and persistent event index isolated');
  const opts={root:source,managedRoot,dir:p.dir,expectedHead:p.state.integrationHead};
  await assert.rejects(approveReview({...opts,expectedHead:'wrong'}),/matching reviewed/);verifySource();
  await assert.rejects(approveReview(opts),/Required owner quality evidence/);
  await assert.rejects(recordOwnerEvidence({...opts,expectedHead:'stale',category:'visual',status:'pass',evidence:'Fixture review at exact revision'}),/No eligible/);
  let evidence=await recordOwnerEvidence({...opts,category:'visual',status:'fail',evidence:'Fixture only: simulated owner rejection'});assert.equal(evidence.ok,false);await assert.rejects(approveReview(opts),/Required owner quality evidence/);
  evidence=await recordOwnerEvidence({...opts,category:'visual',status:'pass',evidence:'Fixture only: simulated owner acceptance'});assert.equal(evidence.ok,true);verifySource();
  console.log('PASS required owner evidence rejects missing/failed/stale results; explicit fixture attestation stored on exact head');
  await fs.writeFile(path.join(source,'dirty.txt'),'dirty');await assert.rejects(approveReview(opts),/Source checkout changed/);await fs.unlink(path.join(source,'dirty.txt'));verifySource();
  const approval=await approveReview(opts);assert.equal(approval.status,'published');assert.equal(git(source,'rev-parse','refs/heads/'+approval.branch),p.state.integrationHead);assert.equal(git(source,'rev-parse','HEAD'),base);assert.equal(git(source,'branch','--show-current'),'main');assert.equal(git(source,'status','--porcelain'),'');assert.equal(git(source,'show-ref').split('\n').filter(x=>!x.endsWith('refs/heads/'+approval.branch)).join('\n'),refs);
  assert.equal((await IsolatedProject.inspect(p.dir)).approval.status,'published');await assert.rejects(approveReview(opts),/already recorded/);
  console.log('PASS stale and dirty source approval refused; explicit exact reviewed branch published, main untouched, duplicate approval refused');
  const beforeHistory=await PI.readProjectHistory(managedRoot,source,base);assert.ok(beforeHistory.some(e=>e.type==='owner_review_branch'&&!e.eligible));const matching=await PI.readProjectHistory(managedRoot,source,p.state.integrationHead);assert.ok(matching.some(e=>e.type==='owner_review_branch'&&e.eligible));assert.ok(!(await PI.readProjectHistory(managedRoot,other,p.state.integrationHead)).some(e=>e.eligible));
  const ctx=PI.attachHistory({...p.state.context},beforeHistory);assert.ok(PI.contextBlock(ctx).includes('"priorApprovedHistory":[]'));ctx.history[0].head='wrong';assert.throws(()=>PI.verifyContext(ctx,base,source),/invalid or stale/);
  console.log('PASS project history index excludes other project and stale approval from shared context');
  assert.throws(()=>QG.parsePolicy(JSON.stringify({schema:1,assertions:[{op:'shell',path:'x'}]})),/Invalid/);
  await assert.rejects(PI.snapshotContext({base,source,tracked:['README.md'],readBlob:async()=>Buffer.from('-----BEGIN PRIVATE KEY-----')}),/Possible secret/);
  const q=await QG.gate({root:p.repo,head:p.state.integrationHead,changed:['result.json'],manifest:{assertions:[{op:'contains',path:'result.json',value:'NOPE'}]}});assert.equal(q.ok,false);assert.ok(q.notRun.includes('Visual QA'));
  console.log('PASS secret heuristic, forbidden command manifest, failed declarative assertion, untested categories explicit');
 }finally{await fs.rm(dir,{recursive:true,force:true,maxRetries:5,retryDelay:200})}
})().catch(e=>{console.error(e.stack);process.exitCode=1});
