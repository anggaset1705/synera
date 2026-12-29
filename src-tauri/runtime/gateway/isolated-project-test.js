'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),cp=require('node:child_process'),assert=require('node:assert/strict');
const {IsolatedProject,runIsolatedProject,strictReply,makeIsolatedPlan}=require('./isolated-project');
const git=(r,...a)=>cp.execFileSync('git',['-c','core.autocrlf=false','-c','commit.gpgSign=false',...a],{cwd:r,encoding:'utf8',windowsHide:true,stdio:['ignore','pipe','pipe']}).trim();
const wait=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
const dir=await fs.mkdtemp(path.join(os.tmpdir(),'synera-isolation-'));const managed=path.join(dir,'managed'),root=path.join(dir,'source');await fs.mkdir(root);
try{
 git(root,'init','-b','main');git(root,'config','user.name','QA');git(root,'config','user.email','qa@example.invalid');
 await fs.writeFile(path.join(root,'same.txt'),'BASE\n');git(root,'add','.');git(root,'commit','-m','baseline');
 const head=git(root,'rev-parse','HEAD'),refs=git(root,'show-ref');
 const protectedSource=async()=>{assert.equal(git(root,'rev-parse','HEAD'),head);assert.equal(git(root,'show-ref'),refs);assert.equal(git(root,'status','--porcelain'),'');assert.equal(await fs.readFile(path.join(root,'same.txt'),'utf8'),'BASE\n')};
 const gate=async({root,head})=>{cp.execFileSync(process.execPath,['-e','const fs=require("fs");if(!fs.existsSync("same.txt"))process.exit(1)'],{cwd:root,windowsHide:true,stdio:'pipe'});return {ok:true,head,reason:'trusted fixture Node process passed'}};
 const p=await IsolatedProject.create({root,managedRoot:managed,maxConcurrency:2});
 const a=await p.addTask({name:'A'}),b=await p.addTask({name:'B'}),c=await p.addTask({name:'C',dependsOn:['A','B']});
 await assert.rejects(p.startTask(c.id),/Dependency/);
 await Promise.all([p.startTask(a.id),p.startTask(b.id)]);
 assert.notEqual(p.root(a),p.root(b));
 await Promise.all([p.action(a.id,{op:'write',path:'a.txt',expectedHash:'NEW',content:'A'}),p.action(b.id,{op:'write',path:'b.txt',expectedHash:'NEW',content:'B'})]);
 await assert.rejects(fs.access(path.join(p.root(a),'b.txt')));await assert.rejects(fs.access(path.join(p.root(b),'a.txt')));
 await assert.rejects(p.action(a.id,{op:'write',path:'../escaped',expectedHash:'NEW',content:'BAD'}));
 await assert.rejects(p.action(a.id,{op:'shell',command:'echo BAD'}));await assert.rejects(p.action(a.id,{op:'read',path:'.git'}));
 await Promise.all([p.seal(a.id,'A'),p.seal(b.id,'B')]);assert.equal((await p.integrate([a.id,b.id],{validate:gate})).status,'integrated');
 await p.startTask(c.id);assert.equal((await p.action(c.id,{op:'read',path:'a.txt'})).content,'A');assert.equal((await p.action(c.id,{op:'read',path:'b.txt'})).content,'B');
 await p.action(c.id,{op:'write',path:'c.txt',expectedHash:'NEW',content:'C'});await p.seal(c.id,'C');assert.equal((await p.integrate([c.id],{validate:gate})).status,'integrated');
 assert.equal((await p.finalize()).status,'review_ready');await protectedSource();console.log('PASS independent worktrees, real parallel file writes, dependency handoff, forbidden tools/path and protected main');
 const conflict=await IsolatedProject.create({root,managedRoot:managed});const x=await conflict.addTask({name:'X'}),y=await conflict.addTask({name:'Y'});
 await Promise.all([conflict.startTask(x.id),conflict.startTask(y.id)]);
 const h1=(await conflict.action(x.id,{op:'read',path:'same.txt'})).hash,h2=(await conflict.action(y.id,{op:'read',path:'same.txt'})).hash;
 await Promise.all([conflict.action(x.id,{op:'write',path:'same.txt',expectedHash:h1,content:'X\n'}),conflict.action(y.id,{op:'write',path:'same.txt',expectedHash:h2,content:'Y\n'})]);
 await Promise.all([conflict.seal(x.id,'X'),conflict.seal(y.id,'Y')]);const rejected=await conflict.integrate([x.id,y.id],{validate:gate});
 assert.equal(rejected.status,'rolled_back',JSON.stringify(rejected));assert.equal(conflict.state.status,'blocked');assert.equal(await fs.readFile(path.join(conflict.repo,'same.txt'),'utf8'),'BASE\n');assert.equal(git(conflict.repo,'rev-parse','HEAD'),head);assert.equal(git(conflict.repo,'status','--porcelain'),'');await protectedSource();console.log('PASS real Git conflict and whole-batch rollback');
 const fail=await IsolatedProject.create({root,managedRoot:managed});const f=await fail.addTask({name:'Fail'}),g=await fail.addTask({name:'Good'});
 await Promise.all([fail.startTask(f.id),fail.startTask(g.id)]);await fail.action(f.id,{op:'write',path:'failed.txt',expectedHash:'NEW',content:'FAIL'});await fail.fail(f.id,Error('fixture failure'));await fail.action(g.id,{op:'write',path:'good.txt',expectedHash:'NEW',content:'GOOD'});await fail.seal(g.id,'Good');
 await assert.rejects(fail.integrate([f.id,g.id],{validate:gate}),/sealed/);await assert.rejects(fail.finalize(),/Not all/);await protectedSource();console.log('PASS failure isolation, no false completion');
 const reject=await IsolatedProject.create({root,managedRoot:managed});const t=await reject.addTask({name:'Rejected'});
 await reject.startTask(t.id);await reject.action(t.id,{op:'write',path:'reject.txt',expectedHash:'NEW',content:'REJECT'});await reject.seal(t.id,'rejected');assert.equal((await reject.integrate([t.id],{validate:async({root,head})=>{try{cp.execFileSync(process.execPath,['-e','if(require("fs").existsSync("reject.txt"))process.exit(42)'],{cwd:root,windowsHide:true,stdio:'pipe'});return {ok:true,head}}catch(e){assert.equal(e.status,42);return {ok:false,head,reason:'trusted fixture process exited 42'}}}})).status,'rolled_back');await assert.rejects(fs.access(path.join(reject.repo,'reject.txt')));await protectedSource();assert.equal((await IsolatedProject.inspect(reject.dir)).recovery,'manual-verification-required');console.log('PASS actual failing Node validation process, rollback, persisted journal recovery inspection');
 const readonly=await IsolatedProject.create({root,managedRoot:managed});const ro=await readonly.addTask({name:'RO',mode:'read-only'});await readonly.startTask(ro.id);await assert.rejects(readonly.action(ro.id,{op:'write',path:'illegal.txt',expectedHash:'NEW',content:'BAD'}),/forbidden/);await readonly.action(ro.id,{op:'read',path:'same.txt'});await readonly.seal(ro.id,'read verified');assert.equal((await readonly.integrate([ro.id],{validate:gate})).status,'integrated');await readonly.finalize();await protectedSource();console.log('PASS read-only scope enforcement');
 const roster=[{name:'Asisten',role:'Master Orchestrator',service:'muse'},{name:'Roland',role:'QA',service:'gemini'},...Array.from({length:20},(_,i)=>({name:'W'+i,role:'Developer',service:i%2?'gemini':'muse'}))];
 const cap=Number(process.env.SYNERA_TEST_CONCURRENCY||5);assert.ok([5,10,20].includes(cap));const turns=new Map(),plans=[];let active=0,peak=0,reviewRound=0;
 const result=await runIsolatedProject({root,managedRoot:managed,members:roster,task:'Create twenty independent fixture files.',maxConcurrency:cap,validate:gate,send:async(m,p,meta)=>{
  const nonce=p.match(/"nonce":"([^"]+)"/)[1];
  const reply=obj=>({ok:true,text:JSON.stringify({nonce,...obj})});
  if(meta.phase==='plan'){assert.equal(m.name,'Asisten');plans.push(m.name);return reply({assignments:roster.slice(2).map(x=>({member:x.name,task:'Create '+x.name+'.txt',acceptance:'Fixture file exists',dependsOn:[],mode:'files'}))})}
  if(meta.phase==='review'){assert.equal(m.name,'Roland');if(!reviewRound)plans.push(m.name);const head=p.match(/Integration revision: ([a-f0-9]+)/)[1];if(reviewRound<4){const batch=roster.slice(2+reviewRound*5,7+reviewRound*5);reviewRound++;return reply({head,status:'continue',actions:batch.map(x=>({op:'read',path:x.name+'.txt'}))})}return reply({head,status:'pass',report:'fixture review',actions:[]})}
  active++;peak=Math.max(peak,active);try{await wait(140);const n=(turns.get(meta.taskId)||0)+1;turns.set(meta.taskId,n);return n===1?reply({status:'continue',actions:[{op:'write',path:m.name+'.txt',expectedHash:'NEW',content:m.name}]}):reply({status:'ready',report:'fixture verified',actions:[]})}finally{active--}
 }});
 assert.equal(result.state.status,'review_ready',JSON.stringify(result.state));assert.equal(result.state.tasks.length,20);assert.equal(peak,cap);assert.deepEqual(plans,['Asisten','Roland']);assert.equal(result.state.review.receipts.length,20);assert.equal(result.state.batches.length,Math.ceil(20/cap));for(const w of roster.slice(2))assert.equal(await fs.readFile(path.join(result.repo,w.name+'.txt'),'utf8'),w.name);await protectedSource();
 assert.throws(()=>strictReply({ok:true,text:'{"nonce":"old","status":"ready","actions":[]}'},'new'),/stale/);
 console.log('PASS 20 workers / '+cap+' active provider calls, '+Math.ceil(20/cap)+' integration batches, Muse planner and separate Gemini reviewer (programmed provider fixtures)');
 const planJob={root:'C:\\Private\\Project',task:'Create A.txt',mode:'files',members:roster,workers:[{name:'W0'}],orchestrator:'Asisten',reviewer:'Roland'};
 let attempts=0;
 const corrected=await makeIsolatedPlan(planJob,async(m,p)=>{assert.ok(!p.includes(planJob.root));attempts++;const nonce=p.match(/"nonce":"([^"]+)"/)[1];if(attempts===1)return {ok:true,text:'invalid JSON'};return {ok:true,text:JSON.stringify({nonce,assignments:[{member:'W0',task:'Create A.txt',acceptance:'File exists',dependsOn:[],mode:'files'}]})}});
 assert.equal(attempts,2);assert.equal(corrected.assignments[0].name,'W0');attempts=0;
 await assert.rejects(makeIsolatedPlan(planJob,async()=>{attempts++;return {ok:false,code:'SEND_UNCONFIRMED'}}),/transport not verified/);assert.equal(attempts,1);
 console.log('PASS bounded verified planner format correction, private absolute path omitted, no ambiguous retry');
 console.log('ALL_ISOLATION_TESTS_PASSED');
}finally{await fs.rm(dir,{recursive:true,force:true,maxRetries:4,retryDelay:200})}
})().catch(e=>{console.error(e.stack);process.exitCode=1});
