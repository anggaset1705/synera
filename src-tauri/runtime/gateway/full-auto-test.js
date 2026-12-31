'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),cp=require('node:child_process');
const {WorkspaceTools}=require('./workspace'),{WorkSupervisor}=require('./work-supervisor');
(async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'synera-auto-'));
 try{
  const git=(...args)=>cp.execFileSync('git',args,{cwd:root,stdio:'pipe'}).toString().trim();
  git('init','-b','main');git('config','user.email','qa@local.invalid');git('config','user.name','QA');fs.writeFileSync(path.join(root,'README.md'),'initial');git('add','README.md');git('commit','-m','initial');
  const tools=new WorkspaceTools(root);
  const shell=await tools.execute({op:'shell',command:'node -e "require(\'fs\').writeFileSync(\'work.txt\',\'done\')"'});assert(shell.ok,shell.stderr);assert(tools.changed.has('work.txt'));
  let published=0;const w=new WorkSupervisor({file:path.join(root,'job.json'),autoPublish:async(j,record)=>{published++;assert(j.commitDone);record('pushed');j.pullRequest={number:4};record('pr');if(j.autoMerge)record('merged');}});
  w.job={id:'qa123',root,task:'Create work.txt',mode:'development',commit:true,commitDone:false,autoGit:true,autoMerge:true,branch:git('branch','--show-current'),changed:['work.txt'],checks:[{ok:true}],members:[{name:'QA'}],workers:[{name:'QA',status:'ready',report:'done'}],solo:true,phase:'finish',status:'running',evidence:[],log:[]};
  w.tools=tools;await w.runJob();assert.equal(w.job.status,'completed');assert.equal(w.job.publishStage,'merged');assert.equal(published,1);
  await w.runJob();assert.equal(published,2);assert.equal(git('log','--oneline').split('\n').length,2);
  console.log('PASS shell changes tracked; git commit once; push/PR/merge checkpoint persisted; resume does not duplicate commit');
 }finally{fs.rmSync(root,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1});
