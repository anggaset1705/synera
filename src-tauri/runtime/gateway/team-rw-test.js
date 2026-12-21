'use strict';
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const {WorkSupervisor}=require('./work-supervisor');
(async()=>{const dir=fs.mkdtempSync(path.join(os.tmpdir(),'synera-team-')),root=path.join(dir,'project');fs.mkdirSync(root);
try{
 const roster=[{name:'Soukle',role:'Frontend',service:'muse'},{name:'Roland',role:'Backend',service:'gemini'},{name:'Baskara',role:'APK Developer',service:'claude'},{name:'Aldo',role:'DevOps',service:'chatgpt'}],counts={};
 const engine=new WorkSupervisor({file:path.join(dir,'job.json'),run:async()=>({ok:false,stderr:'not git'}),send:async(m,p)=>{const n=counts[m.name]=(counts[m.name]||0)+1,nonce=p.match(/"nonce":"([^"]+)"/)[1];const r=m.name==='Aldo'?{status:'pass',report:'All three worker files reviewed',actions:[]}:n===1?{status:'continue',report:'Write team file',actions:[{op:'write',path:m.name+'.txt',expectedHash:'NEW',content:m.service}]}:{status:'ready',report:'Verified own file',actions:[]};return {ok:true,text:JSON.stringify({nonce,...r})};}});
 await engine.start({root,task:'Buat file proyek untuk tiga pekerja dan review',members:roster,mode:'files'});for(let i=0;i<400&&engine.running;i++)await new Promise(r=>setTimeout(r,10));assert.equal(engine.job.status,'completed',engine.job.note);assert.equal(engine.job.reviewer,'Aldo');assert.equal(engine.job.checks.length,3);for(const m of roster.slice(0,3))assert.equal(fs.readFileSync(path.join(root,m.name+'.txt'),'utf8'),m.service);console.log('PASS four-provider group job: three workers real local writes, reviewer, 3 hash checks, completed');
}finally{fs.rmSync(dir,{recursive:true,force:true});}})().catch(e=>{console.error(e);process.exitCode=1});
