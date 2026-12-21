'use strict';
const fs=require('fs'),path=require('path'),os=require('os'),assert=require('node:assert/strict');
const {WorkSupervisor}=require('./work-supervisor'),{runAgent}=require('./muse-agent-engine');
const bin=process.argv[2]||path.join(__dirname,'..','synera-agent-engine.exe');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const tool=(name,args)=>({ok:true,text:JSON.stringify({tool_calls:[{name,arguments:args}]})});
const done=(summary)=>({ok:true,text:JSON.stringify({status:'done',summary,actions:[]})});
(async()=>{
 const d=fs.mkdtempSync(path.join(os.tmpdir(),'synera-rust-supervisor-'));
 try{
  for(const [name,service] of [['Soukle','muse'],['Roland','gemini'],['Aldo','chatgpt'],['Baskara','claude']]){
   const root=path.join(d,service);fs.mkdirSync(root);
   let n=0,review=0;
   const engine=new WorkSupervisor({file:path.join(d,service+'.job'),run:async()=>({ok:false,stderr:'not git'}),workerEngine:p=>runAgent({...p,bin,send:async()=>{n++;return n===1?tool('list_files',{path:'.'}):n===2?tool('write_file',{path:'agent.txt',content:'SUCCESS '+service}):done('File saved.');}}),send:async(_,prompt)=>{
    const nonce=prompt.match(/"nonce":"([^"]+)"/)[1];review++;return {ok:true,text:JSON.stringify({nonce,status:'pass',report:'Review completed',actions:[]})};
   }});
   await engine.start({root,task:'Buat file agent.txt berisi SUCCESS '+service,mode:'files',members:[{name,service,role:'Developer'}],solo:true});
   for(let i=0;i<600&&engine.running;i++)await wait(25);
   assert.equal(engine.job.status,'completed',JSON.stringify(engine.job));
   assert.equal(fs.readFileSync(path.join(root,'agent.txt'),'utf8'),'SUCCESS '+service);
   assert(engine.job.checks.some(c=>c.ok&&c.script==='readback: agent.txt'));assert(review);
   console.log('PASS '+service+' actual Rust worker -> SYNERA independent readback/hash verifier -> completed');
  }
  const root=path.join(d,'guard');fs.mkdirSync(root);fs.writeFileSync(path.join(root,'.env'),'API_KEY=protected-secret');const outer=path.join(d,'outside.txt');fs.writeFileSync(outer,'UNCHANGED');
  let i=0;const rejected=await runAgent({bin,root,mode:'files',member:{name:'QA'},task:'Periksa folder proyek ini',send:async()=>{
   i++;return i===1?tool('read_file',{path:'.env'}):i===2?tool('write_file',{path:'../outside.txt',content:'BAD'}):i===3?tool('run_command',{command:'echo BAD > ../outside.txt',workdir:'.'}):i===4?tool('list_files',{path:'.'}):done('Pemeriksaan selesai');
  },timeoutMs:60000});
  assert.equal(fs.readFileSync(outer,'utf8'),'UNCHANGED');assert.equal(rejected.changed.length,0);console.log('PASS actual protected file, traversal, nonapproved shell guards');
 }finally{fs.rmSync(d,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1});