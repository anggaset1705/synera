'use strict';
const fs=require('fs'),fsp=fs.promises,path=require('path'),os=require('os'),cp=require('child_process'),assert=require('node:assert/strict');
const {WorkSupervisor}=require('./work-supervisor'),{attachIsolation}=require('./isolated-controller'),{AutomationPrefs}=require('./automation-prefs'),{IsolatedProject}=require('./isolated-project');
const git=(r,...a)=>cp.execFileSync('git',['-c','core.autocrlf=false','-c','commit.gpgSign=false',...a],{cwd:r,encoding:'utf8',windowsHide:true,stdio:['ignore','pipe','pipe']}).trim();
const members=[{name:'Master',accountId:'master',role:'Master Orchestrator',service:'muse'},{name:'Worker',accountId:'worker',role:'Developer',service:'muse'},{name:'Reviewer',accountId:'reviewer',role:'QA',service:'gemini'}];
(async()=>{
 const dir=await fsp.mkdtemp(path.join(os.tmpdir(),'synera-turbo-')),managedRoot=path.join(dir,'managed'),prefs=new AutomationPrefs(path.join(dir,'prefs.json'));
 try{
  async function test(name,{on=false,manualRequired=false,revoke=false,denied=false,lateEnable=false}={}){
   prefs.set('turbo',on);
   const root=path.join(dir,name);await fsp.mkdir(root);git(root,'init','-b','main');git(root,'config','user.name','QA');git(root,'config','user.email','qa@example.invalid');
   await fsp.mkdir(path.join(root,'docs'));await fsp.writeFile(path.join(root,'README.md'),'Synthetic repository; no external access.\n');
   await fsp.writeFile(path.join(root,'docs','synera-quality.json'),JSON.stringify({schema:1,assertions:[{op:'contains',path:'qa.txt',value:'TURBO QA'}],requiredReviews:manualRequired?['visual']:[]}));
   git(root,'add','.');git(root,'commit','-m','fixture');const base=git(root,'rev-parse','HEAD'),refs=git(root,'show-ref');
   let workerTurns=0,reviewTurns=0,permit=true;
   const send=async(m,p)=>{
    const nonce=p.match(/"nonce":"([^"]+)"/)[1],reply=o=>({ok:true,text:JSON.stringify({nonce,...o})});
    if(m.name==='Master')return reply({assignments:[{member:'Worker',task:'Write qa.txt',acceptance:'Contains TURBO QA',dependsOn:[],mode:'files'}]});
    if(m.name==='Worker')return ++workerTurns===1?reply({status:'continue',actions:[{op:'write',path:'qa.txt',expectedHash:'NEW',content:'TURBO QA'}]}):reply({status:'ready',report:'Written and verified',actions:[]});
    const head=p.match(/Integration revision: ([a-f0-9]+)/)[1];
    if(++reviewTurns===1)return reply({head,status:'continue',actions:[{op:'read',path:'qa.txt'}]});
    if(revoke)prefs.set('turbo',false);if(lateEnable)prefs.set('turbo',true);if(denied)permit=false;
    return reply({head,status:'pass',report:'Verified exact file',actions:[]});
   };
   const engine=attachIsolation(new WorkSupervisor({file:path.join(dir,name+'.json'),send,update:()=>{},publishStatus:()=>{}}),{managedRoot,turboAllowed:()=>prefs.enabled('turbo')&&permit});
   await engine.start({root,members,task:'Write a synthetic QA file and review it',mode:'isolated-files',projectIntelligence:true,maxConcurrency:1});
   await engine.isolationPromise;
   assert.equal(engine.job.status,'review_ready',engine.job.note);
   assert.equal(git(root,'rev-parse','HEAD'),base);assert.equal(git(root,'branch','--show-current'),'main');assert.equal(git(root,'status','--porcelain'),'');assert(!fs.existsSync(path.join(root,'qa.txt')));
   const expected=on&&!manualRequired&&!revoke&&!denied;
   const state=await IsolatedProject.inspect(engine.job.isolationDir);
   if(expected){assert.equal(engine.job.approval?.status,'published');assert.equal(state.approval.mode,'turbo');assert.equal(state.approval.event.approvalMode,'turbo');assert.equal(git(root,'rev-parse','refs/heads/'+state.approval.branch),engine.job.integrationHead);}
   else{assert.equal(git(root,'show-ref'),refs);assert(!engine.job.approval);assert(!state.approval);}
   console.log('PASS '+name+' — '+(expected?'actual local review branch published, source untouched':'no branch published'));
  }
  await test('off');await test('on',{on:true});await test('manual-evidence',{on:true,manualRequired:true});await test('revoked',{on:true,revoke:true});await test('permission-revoked',{on:true,denied:true});await test('late-enable',{lateEnable:true});
  console.log('ALL_TURBO_TESTS_PASSED');
 }finally{await fsp.rm(dir,{recursive:true,force:true,maxRetries:4,retryDelay:200})}
})().catch(e=>{console.error(e.stack);process.exitCode=1});
