'use strict';
const fs=require('fs'),os=require('os'),path=require('path'),assert=require('node:assert/strict');
const {AutomationPrefs}=require('./automation-prefs'),{Supervisor}=require('./supervisor');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'synera-prefs-test-'));
try{
 const file=path.join(dir,'prefs.json'),p=new AutomationPrefs(file);
 assert.deepEqual(p.get(),{supervisor:true,sleep:true,rotate:true,turbo:false,recovery:false,failover:false,master:false,designShots:true,designVision:true});
 for(const k of Object.keys(p.get()))p.set(k,false);
 assert.deepEqual(new AutomationPrefs(file).get(),{supervisor:false,sleep:false,rotate:false,turbo:false,recovery:false,failover:false,master:false,designShots:false,designVision:false});
 assert.throws(()=>p.set('always',true),/Unsupported/);p.set('turbo',true);assert.equal(new AutomationPrefs(file).enabled('turbo'),true);p.set('turbo',false);assert.equal(new AutomationPrefs(file).enabled('turbo'),false);assert.throws(()=>p.set('sleep','false'),/Unsupported/);
 assert.throws(()=>p.set('__proto__',true),/Unsupported/);p.set('failover',true);assert.equal(new AutomationPrefs(file).enabled('failover'),true);p.set('failover',false);assert.equal(new AutomationPrefs(file).enabled('failover'),false);p.set('master',true);assert.equal(new AutomationPrefs(file).enabled('master'),true);p.set('master',false);assert.equal(new AutomationPrefs(file).enabled('master'),false);
 let now=0,nudges=0;
 const s=new Supervisor({file:path.join(dir,'watch.json'),now:()=>now,enabled:()=>p.enabled('supervisor'),onNudge:()=>nudges++});
 s.noteTaskSent('qa','kerjakan tugas audit',false);now=700000;
 assert.deepEqual(s.check(),[]);assert.equal(nudges,0);assert.equal(s.tasks.size,1);
 p.set('supervisor',true);assert.deepEqual(s.check(),['qa']);assert.equal(nudges,1);
 p.set('supervisor',false);now+=700000;assert.deepEqual(s.check(),[]);assert.equal(nudges,1);
 assert.equal(new AutomationPrefs(file).enabled('supervisor'),false);
 console.log('PASS persisted preferences, invalid keys/values rejected, supervisor off/on/off prevents or permits actual reminder dispatch');
}finally{fs.rmSync(dir,{recursive:true,force:true})}
