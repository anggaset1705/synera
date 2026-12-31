'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{execFileSync}=require('node:child_process');
const {runAgent}=require('./muse-agent-engine'),{localIntent}=require('./custom-chat-project'),{WorkSupervisor}=require('./work-supervisor');
const member={name:'Roland',service:'gemini',role:'DevOps',id:'g',accountId:'g',connected:true};
const task='@Roland Create only qa-result.txt with the exact text SYNERA QA 101 PASS. Read it back to verify. Do not modify any existing file, run scripts, use the terminal, or commit.';
const git=(root,...a)=>execFileSync('git',a,{cwd:root,stdio:'pipe'}).toString();
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'synera-101-file-edit-'));
(async()=>{
 const root=path.join(temp,'repo');fs.mkdirSync(root);fs.writeFileSync(path.join(root,'existing.txt'),'keep');
 git(root,'init','-q');git(root,'config','user.name','QA');git(root,'config','user.email','qa@example.invalid');git(root,'add','.');git(root,'commit','-qm','fixture');
 const head=git(root,'rev-parse','HEAD');const intent=localIntent({text:task,root,roster:[member],thread:'group:fixture',group:true,taskMode:'files'});
 assert.equal(intent.intent.mode,'files');assert(intent.solo&&intent.directed);assert(!intent.intent.url);
 let i=0;const commands=[];
 const run=async(cmd,args,o)=>{commands.push([cmd,...args]);try{return {ok:true,stdout:execFileSync(cmd,args,{cwd:o.cwd,stdio:'pipe'}).toString(),stderr:''};}catch(e){return {ok:false,stdout:'',stderr:String(e.stderr||e.message)}}};
 const tool=(name,args)=>({ok:true,text:JSON.stringify({tool_calls:[{name,arguments:args}]})});
 const supervisor=new WorkSupervisor({file:path.join(temp,'job.json'),run,publish:()=>{},send:async(m,prompt)=>{
  const nonce=prompt.match(/"nonce":"([^"]+)"/)?.[1];assert(nonce);return {ok:true,text:JSON.stringify({nonce,status:'pass',report:'Verified new file content and hash.',covered:[],actions:[]})};
 },workerEngine:p=>{assert.equal(p.mode,'files');return runAgent({...p,timeoutMs:40000,send:async prompt=>{
  i++;
  if(i===1)return tool('write_file',{path:'qa-result.txt',content:'SYNERA QA 101 PASS'});
  if(i===2)return tool('read_file',{path:'qa-result.txt',details:true});
  return {ok:true,text:JSON.stringify({status:'done',summary:'Created and verified only qa-result.txt.',actions:[]})};
 }})}});
 await supervisor.start({root,task:intent.intent.task,members:intent.selected,solo:intent.solo,directed:intent.directed,mode:intent.intent.mode});
 for(let n=0;n<1000&&supervisor.running;n++)await new Promise(r=>setTimeout(r,25));
 assert(!supervisor.running);console.log(JSON.stringify({status:supervisor.job.status,workers:supervisor.job.workers.map(w=>({name:w.name,status:w.status,report:w.report})),evidence:supervisor.job.evidence,checks:supervisor.job.checks,rounds:i}));assert.equal(supervisor.job.status,'completed',supervisor.job.note);
 assert.equal(supervisor.job.mode,'files');assert.deepEqual(supervisor.job.changed,['qa-result.txt']);assert(supervisor.job.checks.some(x=>x.script==='readback: qa-result.txt'&&x.ok));
 assert.equal(fs.readFileSync(path.join(root,'existing.txt'),'utf8'),'keep');assert.equal(fs.readFileSync(path.join(root,'qa-result.txt'),'utf8'),'SYNERA QA 101 PASS');assert.equal(git(root,'rev-parse','HEAD'),head);assert.equal(git(root,'status','--porcelain').trim(),'?? qa-result.txt');
 assert(!commands.some(x=>/^(npm|node|npx|powershell|cmd)(\.exe|\.cmd)?$/i.test(x[0])));
 console.log('PASS explicit file mode, real Rust write+read, hash verification, reviewer, existing file unchanged, no commit or project scripts');
})().catch(e=>{console.error(e.stack||e);process.exitCode=1}).finally(()=>fs.rmSync(temp,{recursive:true,force:true}));