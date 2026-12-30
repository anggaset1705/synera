'use strict';
const assert=require('node:assert/strict'),fs=require('fs'),os=require('os'),path=require('path');
const {runAgent}=require('./muse-agent-engine'),{classifyFailure,mayRetryWorker}=require('./task-recovery');
const {AutomationPrefs}=require('./automation-prefs');
(async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'synera-016-typed-'));
 try{
  for(const code of ['SEND_UNCONFIRMED','REPLY_TIMEOUT','QUOTA_LIMIT','LOGIN_REQUIRED','PROVIDER_ACTION_REQUIRED']){
   let calls=0;
   const result=await runAgent({root,task:'Inspect this fixture only',mode:'read-only',member:{name:'fixture',role:'Developer'},timeoutMs:15000,send:async()=>{calls++;return {ok:false,code,error:'Generic provider failure'}}});
   assert.equal(result.ok,false);assert.equal(result.providerCode,code);assert.equal(calls,1);assert.equal(mayRetryWorker({report:'validation failed',providerCode:result.providerCode}),false);
   console.log('PASS typed '+code+' preserved through actual Rust bridge; no second provider call');
  }
  const file=path.join(root,'prefs.json');const prefs=new AutomationPrefs(file);assert.equal(prefs.enabled('recovery'),false);prefs.set('recovery',true);assert.equal(new AutomationPrefs(file).enabled('recovery'),true);prefs.set('recovery',false);assert.equal(new AutomationPrefs(file).enabled('recovery'),false);console.log('PASS recovery preference default OFF, explicit enable/disable persists');
 }finally{fs.rmSync(root,{recursive:true,force:true});}
})().catch(e=>{console.error(e.stack);process.exitCode=1});