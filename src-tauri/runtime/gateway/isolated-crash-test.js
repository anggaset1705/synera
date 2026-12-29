'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),cp=require('node:child_process'),assert=require('node:assert/strict');
const {IsolatedProject,resumeIsolatedProject}=require('./isolated-project');
const git=(r,...a)=>cp.execFileSync('git',['-c','commit.gpgSign=false',...a],{cwd:r,encoding:'utf8',windowsHide:true}).trim();
const members=[{name:'Asisten',accountId:'master',service:'muse',role:'Master Orchestrator'},{name:'Worker',accountId:'worker',service:'muse',role:'Developer'},{name:'Reviewer',accountId:'reviewer',service:'gemini',role:'QA'}];
(async()=>{
 if(process.argv[2]==='child'){
  const [, , ,root,managedRoot,kind]=process.argv;
  const p=await IsolatedProject.create({root,managedRoot,maxConcurrency:1});
  const t=await p.addTask({name:'Worker',memberId:'worker',assignment:'Create result.txt',acceptance:'Correct result'});
  if(kind!=='partial-plan'){p.state.planComplete=true;await p.persist();await p.startTask(t.id);if(kind==='uncertain'){t.dispatchStarted=true;await p.persist()}}
  // Abrupt termination without shutdown handlers or supervisor cleanup.
  process.exit(17);
 }
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'synera-crash-')),root=path.join(dir,'source');
 try{
  await fs.mkdir(root);git(root,'init','-b','main');git(root,'config','user.name','QA');git(root,'config','user.email','qa@example.invalid');await fs.writeFile(path.join(root,'base.txt'),'BASE');git(root,'add','.');git(root,'commit','-m','baseline');const base=git(root,'rev-parse','HEAD'),refs=git(root,'show-ref');
  for(const kind of ['safe','uncertain','partial-plan']){
   const managedRoot=path.join(dir,kind);const r=cp.spawnSync(process.execPath,[__filename,'child',root,managedRoot,kind],{encoding:'utf8',windowsHide:true,timeout:45000});assert.equal(r.status,17,r.stderr);
   const dirs=await fs.readdir(managedRoot);assert.equal(dirs.length,1);const runDir=path.join(managedRoot,dirs[0]);let worker=0,review=0,total=0;
   const args={root,managedRoot,dir:runDir,members,task:'Create result.txt',reviewerId:'reviewer',validate:async({head})=>({ok:true,head,reason:'fixture structural gate'}),send:async(m,p)=>{
    total++;const nonce=p.match(/"nonce":"([^"]+)"/)[1];const result=v=>({ok:true,text:JSON.stringify({nonce,...v})});
    if(m.name==='Worker')return ++worker===1?result({status:'continue',actions:[{op:'write',path:'result.txt',expectedHash:'NEW',content:'RESULT'}]}):result({status:'ready',report:'done',actions:[]});
    assert.equal(m.name,'Reviewer');const head=p.match(/Integration revision: ([a-f0-9]+)/)[1];return ++review===1?result({head,status:'continue',actions:[{op:'read',path:'result.txt'}]}):result({head,status:'pass',report:'verified',actions:[]});
   }};
   if(kind==='safe'){const p=await resumeIsolatedProject(args);assert.equal(p.state.status,'review_ready');assert.equal(worker,2);assert.equal(review,2);assert.equal(await fs.readFile(path.join(p.repo,'result.txt'),'utf8'),'RESULT');assert.equal(p.state.tasks[0].attempt,2)}
   else{await assert.rejects(resumeIsolatedProject(args),kind==='uncertain'?/possible provider dispatch/:/not proven complete/);assert.equal(total,0)}
   assert.equal(git(root,'rev-parse','HEAD'),base);assert.equal(git(root,'show-ref'),refs);assert.equal(git(root,'status','--porcelain'),'');
   console.log('PASS abrupt child exit '+kind+'; '+(kind==='safe'?'safe checkpoint resumed':'no provider requests')+'; original repository unchanged');
  }
 }finally{await fs.rm(dir,{recursive:true,force:true,maxRetries:5,retryDelay:200})}
})().catch(e=>{console.error(e.stack);process.exitCode=1});
