
'use strict';
const assert=require('node:assert/strict'),fs=require('fs'),os=require('os'),path=require('path');
const {WorkSupervisor}=require('./work-supervisor'),{parsePlan}=require('./team-plan'),{runAgent}=require('./muse-agent-engine'),{busyJob}=require('./rooms');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const d=fs.mkdtempSync(path.join(os.tmpdir(),'synera-core094-'));
const member=(name,role='Developer',service='muse')=>({name,role,service,id:name,accountId:name,connected:true});
const master=member('Asisten','Master Orchestrator'),qa=member('Roland','DevOps','gemini'),a=member('Aldo'),b=member('Dimas');
const tool=(name,args)=>({ok:true,text:JSON.stringify({tool_calls:[{name,arguments:args}]})}),done=()=>({ok:true,text:JSON.stringify({status:'done',summary:'fixture finished',actions:[]})});
function fixture(name){const r=path.join(d,name);fs.mkdirSync(r);return r}
async function settle(s){for(let i=0;i<1000&&s.running;i++)await wait(20);assert(!s.running,'job timed out')}
function sendPlan(m,p,assignments,review='pass'){const nonce=p.match(/"nonce":"([^"]+)"/)[1];if(p.includes('TEAM COMMANDER')){assert.equal(m.name,'Asisten');return {ok:true,text:JSON.stringify({nonce,assignments})}}assert.equal(m.name,'Roland');return {ok:true,text:JSON.stringify({nonce,status:review,report:'fixture review',actions:[]})}}
const assign=(n,mode='files',dependsOn=[])=>({member:n,task:mode==='read-only'?'Read project':'Write '+n+'.txt',acceptance:'Verified fixture',mode,dependsOn});
(async()=>{
 const r=fixture('writes'),members=[master,qa,a,b];let active=0,peak=0,plans=0,reviews=0,events=[];
 let s=new WorkSupervisor({file:path.join(d,'write.json'),planGroup:true,run:async()=>({ok:false,stderr:'not git'}),update:j=>events.push(j),workerEngine:async p=>{active++;peak=Math.max(active,peak);let i=0;try{return await runAgent({...p,timeoutMs:15000,send:async()=>{await wait(40);return ++i===1?tool('list_files',{path:'.'}):i===2?tool('write_file',{path:p.member.name+'.txt',content:p.member.name}):done()}})}finally{active--}},send:async(m,p)=>{if(p.includes('TEAM COMMANDER'))plans++;else reviews++;return sendPlan(m,p,[assign('Aldo'),assign('Dimas','files',['Aldo'])])}});
 const start=await s.start({root:r,task:'Write two fixture files',members,mode:'files'});
 assert(start.id&&busyJob(start));assert.equal(s.status().orchestrator,'Asisten');assert.equal(s.status().reviewer,'Roland');assert.equal(s.status().workers.length,2);assert.equal(new Set(s.status().workers.map(x=>x.taskId)).size,2);
 await settle(s);assert.equal(s.job.status,'completed',JSON.stringify(s.job.log));assert.equal(peak,1);assert.equal(plans,1);assert.equal(reviews,1);assert.equal(fs.readFileSync(path.join(r,'Aldo.txt'),'utf8'),'Aldo');assert.equal(fs.readFileSync(path.join(r,'Dimas.txt'),'utf8'),'Dimas');assert(events.every(x=>x?.id));assert(!busyJob(s.status()));
 console.log('PASS real Rust writes, Muse planner, independent Gemini reviewer, task IDs, status accessor, serial write and dependency');
 const ro=fixture('read'),names=Array.from({length:6},(_,i)=>'Read'+i);fs.writeFileSync(path.join(ro,'source.txt'),'fixture');active=0;peak=0;
 s=new WorkSupervisor({file:path.join(d,'read.json'),planGroup:true,workerEngine:async p=>{active++;peak=Math.max(active,peak);let i=0;try{return await runAgent({...p,timeoutMs:15000,send:async()=>{await wait(100);return ++i===1?tool('list_files',{path:'.'}):i===2?tool('read_file',{path:'source.txt'}):done()}})}finally{active--}},send:async(m,p)=>sendPlan(m,p,names.map(n=>assign(n,'read-only')))});
 await s.start({root:ro,task:'Read fixture source without changes',members:[master,qa,...names.map(n=>member(n))],mode:'read-only'});await settle(s);
 assert.equal(s.job.status,'completed',JSON.stringify(s.job.log));assert.equal(peak,5);assert.equal(fs.readFileSync(path.join(ro,'source.txt'),'utf8'),'fixture');console.log('PASS real Rust six read-only workers, peak five, source unchanged');
 const fail=fixture('failure');let called=0;
 s=new WorkSupervisor({file:path.join(d,'fail.json'),planGroup:true,run:async()=>({ok:false}),workerEngine:async p=>{if(p.member.name==='Aldo')return {ok:false,summary:'permanent fixture failure',changed:[],receipts:[]};let i=0;return runAgent({...p,timeoutMs:15000,send:async()=>++i===1?tool('list_files',{path:'.'}):i===2?tool('write_file',{path:'good.txt',content:'GOOD'}):done()})},send:async(m,p)=>{if(!p.includes('TEAM COMMANDER'))called++;return sendPlan(m,p,[assign('Aldo'),assign('Dimas')])}});
 await s.start({root:fail,task:'Both fixture workers must finish',members,mode:'files'});await settle(s);assert.equal(s.job.status,'blocked');assert.equal(called,0);assert.equal(s.job.workers.find(x=>x.name==='Aldo').status,'blocked');assert.equal(s.job.workers.find(x=>x.name==='Dimas').status,'ready');assert(fs.existsSync(path.join(fail,'good.txt')));console.log('PASS failed worker blocks completion, successful worker unaffected, reviewer cannot cover missing work');
 const plan=fixture('plan');let workerCalls=0;
 s=new WorkSupervisor({file:path.join(d,'plan.json'),planGroup:true,run:async()=>({ok:false}),workerEngine:async()=>{workerCalls++;return {ok:true}},send:async()=>({ok:false,error:'fixture timeout'})});
 await s.start({root:plan,task:'Master must approve fixture plan',members,mode:'files'});await settle(s);assert.equal(s.job.status,'blocked');assert.equal(workerCalls,0);console.log('PASS unavailable Master Orchestrator blocks execution instead of silently delegating');
 const job={workers:[{name:'Aldo'},{name:'Dimas'}],mode:'files'};
 assert.throws(()=>parsePlan(JSON.stringify({nonce:'n',assignments:[assign('Aldo','files',['Dimas']),assign('Dimas','files',['Aldo'])]}),job,'n'),/melingkar/);
 assert.throws(()=>parsePlan(JSON.stringify({nonce:'n',assignments:[assign('Aldo','files',['Unknown']),assign('Dimas')]}),job,'n'),/Dependensi/);
 console.log('PASS cyclic and unknown dependencies rejected');
})().catch(e=>{console.error(e.stack);process.exitCode=1}).finally(()=>fs.rmSync(d,{recursive:true,force:true}));
