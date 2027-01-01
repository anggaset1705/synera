'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto'),{execFileSync}=require('node:child_process');
const {runAgent,flatten,compactReadOnly}=require('./muse-agent-engine'),{localIntent}=require('./custom-chat-project'),{WorkSupervisor}=require('./work-supervisor');
const task='Read docs/plan.md and count the tasks. Change nothing.';
const member={name:'Gemini QA',role:'DevOps',service:'gemini',id:'g',accountId:'g',dmRoom:'dm-g',connected:true};
const makeTool=(name,args)=>({ok:true,text:JSON.stringify({tool_calls:[{name,arguments:args}]})});
const git=(root,...args)=>execFileSync('git',args,{cwd:root,stdio:'pipe'}).toString();
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'synera-gemini-101-'));
(async()=>{
 const root=path.join(temp,'repo');fs.mkdirSync(path.join(root,'docs'),{recursive:true});
 const target=path.join(root,'docs','plan.md'),content='- [ ] Fix navigation\n- [x] Test transport\n- [ ] Check languages\n';
 fs.writeFileSync(target,content);
 git(root,'init','-q');git(root,'config','user.email','qa@example.invalid');git(root,'config','user.name','QA');git(root,'add','.');git(root,'commit','-qm','fixture');
 const baseline=crypto.createHash('sha256').update(fs.readFileSync(target)).digest('hex'),head=git(root,'rev-parse','HEAD');
 const directed=localIntent({text:'@Gemini QA '+task,root,roster:[member],thread:'group:fixture',group:true});
 assert.equal(directed.kind,'work');assert.equal(directed.intent.mode,'read-only');assert(directed.solo&&directed.directed);
 let payloads=[],rounds=0;
 const run=async(cmd,args,o)=>{try{return {ok:true,stdout:execFileSync(cmd,args,{cwd:o.cwd,stdio:'pipe'}).toString(),stderr:''};}catch(e){return {ok:false,stdout:'',stderr:String(e.stderr||e.message)}}};
 const supervisor=new WorkSupervisor({file:path.join(temp,'task.json'),run,publish:()=>{},send:async(member,prompt)=>{
  payloads.push(prompt);assert(prompt.includes('read-only self-review'));assert(prompt.includes(task));assert(prompt.includes('There are 3 tasks'));
  const nonce=prompt.match(/"nonce":"([^"]+)"/)?.[1];assert(nonce);
  return {ok:true,text:JSON.stringify({nonce,status:'pass',report:'Verified read-only result.',covered:[],actions:[]})};
 },workerEngine:p=>runAgent({...p,timeoutMs:40000,send:async prompt=>{
  payloads.push(prompt);rounds++;
  assert(prompt.includes('READ-ONLY LOCAL FILE TASK'),prompt.slice(0,100));
  assert(prompt.includes(task));assert(!prompt.includes('MUSE STUDIO —'));assert(!prompt.includes('BROWSER SYNERA TOOLS'));assert(!prompt.includes('DESIGN STUDIO SYNERA TOOLS'));
  if(rounds===1)return makeTool('read_file',{path:'docs/plan.md',details:true});
  assert(prompt.includes('Fix navigation')&&prompt.includes('Check languages'),'real executor receipt retained');
  return {ok:true,text:JSON.stringify({status:'done',summary:'There are 3 tasks: 2 open and 1 complete.',actions:[]})};
 }})});
 await supervisor.start({root,task,members:[member],solo:true,directed:true,mode:'read-only'});
 for(let i=0;i<1000&&supervisor.running;i++)await new Promise(r=>setTimeout(r,25));
 assert(!supervisor.running,'fixture timed out');assert.equal(supervisor.job.status,'completed',supervisor.job.note);
 assert.equal(rounds,2);assert.equal(payloads.length,3);assert(payloads[2].length<7000);assert(supervisor.job.evidence.some(r=>r.op==='read'&&r.ok&&r.path==='docs/plan.md'));
 assert.deepEqual(supervisor.job.changed,[]);
 assert.equal(git(root,'status','--porcelain'),'');assert.equal(git(root,'rev-parse','HEAD'),head);assert.equal(crypto.createHash('sha256').update(fs.readFileSync(target)).digest('hex'),baseline);
 assert(payloads[0].length<7000,'read-only fixture should be much smaller than legacy payload');
 console.log('PASS exact @mention single Gemini group, real Rust read_file, clean Git before/after, verified report');
 console.log('COMPACT_PAYLOAD_LENGTHS '+payloads.map(p=>p.length).join(','));
 const fake=[{role:'system',content:'ORIGINAL SYSTEM POLICY'},{role:'user',content:task},{role:'user',content:'LOCAL EXECUTOR: verified file receipt'}];
 for(const [t,mode,provider] of [[task,'files','gemini'],['Read docs/plan.md and inspect the canvas','read-only','gemini'],[task,'read-only','unknown'],['Read docs/plan.md '+('x'.repeat(1200)),'read-only','gemini']]){
  const who={...member,service:provider};assert(!compactReadOnly(t,mode,who));const full=flatten(fake,who,'',{task:t,mode});assert(full.includes('ORIGINAL SYSTEM POLICY'));assert(full.includes('DESIGN STUDIO SYNERA TOOLS'));
 }
 for(const service of ['gemini','muse','chatgpt','claude']){
  const who={...member,service},receipt='LOCAL EXECUTOR: '+('read evidence  \n'.repeat(9000))+'EXACT END';
  const input=[...fake,{role:'user',content:receipt}],ctx='context '.repeat(2000)+'CONTEXT END';
  assert(compactReadOnly(task,'read-only',who));const result=flatten(input,who,ctx,{task,mode:'read-only'});
  assert(result.includes(task)&&result.includes(receipt)&&result.includes(ctx));assert(!result.includes('DESIGN STUDIO SYNERA TOOLS'));
 }
 console.log('PASS four provider compact read-only profiles; complete supplied receipts/context preserved; complex fallback unchanged');
 const denied=await runAgent({root,task,mode:'read-only',member,timeoutMs:30000,send:async prompt=>prompt.includes('LOCAL EXECUTOR')&&prompt.includes('rejected')?{ok:true,text:JSON.stringify({status:'done',summary:'No changes made.',actions:[]})}:makeTool('write_file',{path:'denied.txt',content:'no'})}).catch(e=>({ok:false,summary:e.message}));
 assert(!fs.existsSync(path.join(root,'denied.txt')));assert.equal(git(root,'status','--porcelain'),'');assert(!denied.ok||!denied.changed?.length);
 console.log('PASS compact prompt does not weaken real Rust read-only guard');
})().catch(e=>{console.error(e.stack||e);process.exitCode=1}).finally(()=>fs.rmSync(temp,{recursive:true,force:true}));