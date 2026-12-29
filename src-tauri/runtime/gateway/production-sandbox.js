'use strict';
// Explicit opt-in offline sandbox. No automatic image pulls or remote Docker.
const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),cp=require('node:child_process'),{randomUUID}=require('node:crypto');
const {safePath}=require('./workspace');
const runner=require('node:fs').readFileSync(path.join(__dirname,'sandbox-runner.js'),'utf8');
const imageRE=/^sha256:[a-f0-9]{64}$/;
function parseProduction(v){
 const p=v.production;if(p===undefined||p===null)return null;
 if(!p||Array.isArray(p)||typeof p!=='object'||Object.keys(p).some(k=>!['schema','engine','image'].includes(k))||p.schema!==1||p.engine!=='docker-node'||!imageRE.test(p.image||''))throw Error('Production policy requires schema 1, docker-node, and an exact local sha256 image ID.');
 if(!v.assertions?.length||!v.nodeTests?.length||!v.nodeBuild||!v.securityScan||!v.webPreview||v.webPreview.maxLoadMs===undefined||v.webPreview.maxAssetBytes===undefined||!v.webPreview.viewports?.some(x=>x.width<=480)||!v.webPreview.viewports?.some(x=>x.width>=1024))throw Error('Production policy requires assertions, owner Node tests/build, secret scan, mobile/desktop static previews and both performance budgets.');
 if(!v.webInteraction||!v.webInteraction.steps.some((x,i)=>x.op.startsWith('assert-')&&v.webInteraction.steps.slice(0,i).some(y=>['click','fill'].includes(y.op))))throw Error('Production policy requires a generated-page interaction with a subsequent assertion.');
 if(!['functional','build','visual','performance','security'].every(x=>v.requiredReviews?.includes(x)))throw Error('Production policy requires all five independent owner review categories.');
 return {...p};
}
function cliPath(){return process.platform==='win32'?path.join(process.env.ProgramFiles||'C:\\Program Files','Docker','Docker','resources','bin','docker.exe'):'/usr/bin/docker'}
function localHost(){return process.platform==='win32'?'npipe:////./pipe/docker_engine':'unix:///var/run/docker.sock'}
function envFor(config){const env={};for(const k of ['SystemRoot','WINDIR','ComSpec','PATHEXT','PATH','LANG','LC_ALL','TEMP','TMP'])if(process.env[k])env[k]=process.env[k];return {...env,DOCKER_CONFIG:config,HOME:config,USERPROFILE:config}}
function invoke(args,{config,timeout=10000,maxBuffer=1024*1024}){
 return new Promise(resolve=>cp.execFile(cliPath(),['--config',config,'--host',localHost(),...args],{env:envFor(config),windowsHide:true,timeout,maxBuffer,encoding:'utf8'},(e,stdout,stderr)=>resolve({ok:!e,output:String(stdout||''),error:e?String(e.code||e.signal||'Docker operation failed'):null,diagnostic:String(stderr||'').slice(0,1000)})));
}
async function withConfig(fn){const config=await fs.mkdtemp(path.join(os.tmpdir(),'synera-docker-'));try{return await fn(config)}finally{await fs.rm(config,{recursive:true,force:true,maxRetries:3,retryDelay:100})}}
async function preflight(p,{exec=invoke}={}){
 if(!p||!imageRE.test(p.image||''))throw Error('Pinned local container image required.');
 return withConfig(async config=>{
  const r=await exec(['image','inspect','--format','{{.Id}} {{.Os}}',p.image],{config,timeout:8000});
  if(!r.ok||r.output.trim()!==p.image+' linux')throw Error('Production sandbox unavailable: local Linux Docker engine or exact image not available. No host fallback or automatic image pull.');
  const cfg=await exec(['image','inspect','--format','{{json .Config}}',p.image],{config,timeout:8000});let v;try{v=JSON.parse(cfg.output)}catch{}if(!cfg.ok||!v||Object.keys(v.Volumes||{}).length)throw Error('Production image configuration unavailable or declares writable volumes.');
  return {engine:p.engine,image:p.image};
 });
}
function runArgs(p,copy,name,mode,script,outputs){
 if(!imageRE.test(p.image)||!/^synera-qa-[a-f0-9-]{36}$/.test(name)||!['test','build'].includes(mode)||typeof copy!=='string'||!path.isAbsolute(copy)||/[\x00-\x1f,]/.test(copy))throw Error('Invalid sandbox input.');
 return ['run','--rm','--pull','never','--name',name,'--label','org.synera.qa=1','--network','none','--read-only','--no-healthcheck','--cap-drop','ALL','--security-opt','no-new-privileges','--user','10001:10001','--pids-limit','64','--memory','512m','--memory-swap','512m','--cpus','1','--tmpfs','/work:rw,noexec,nosuid,nodev,size=128m,uid=10001,gid=10001,mode=0700','--mount','type=bind,source='+copy+',target=/input,readonly','--workdir','/work','--entrypoint','node',p.image,'-e',runner,mode,script,JSON.stringify(outputs)];
}
async function execute({production,copy,mode,script,outputs=[]},{exec=invoke}={}){
 if(!production||!imageRE.test(production.image||''))throw Error('Invalid sandbox policy.');
 await safePath(copy,script);
 for(const p of outputs){if(!/^qa-output\/[A-Za-z0-9_./-]+$/.test(p)||p.split('/').some(x=>!x||x==='.'||x==='..'))throw Error('Invalid sandbox output path.')}
 return withConfig(async config=>{
  const name='synera-qa-'+randomUUID();let r;
  try{r=await exec(runArgs(production,copy,name,mode,script,outputs),{config,timeout:mode==='test'?45000:75000,maxBuffer:12*1024*1024})}
  finally{
   if(!r?.ok)await exec(['rm','-f',name],{config,timeout:8000}).catch(()=>{});
  }
  if(!r?.ok)return {ok:false,output:'',runner:'docker-node',image:production.image,error:r?.error||'container failed',diagnostic:r?.diagnostic||''};
  let value;try{value=JSON.parse(r.output)}catch{throw Error('Invalid sandbox result.')}
  if(value?.ok!==true)return {ok:false,output:'',runner:'docker-node',image:production.image};
  if(mode==='test'){if(typeof value.tap!=='string'||value.tap.length>262144)throw Error('Invalid sandbox TAP.');return {ok:true,output:value.tap,runner:'docker-node',image:production.image}}
  if(!Array.isArray(value.files)||value.files.length!==outputs.length||new Set(value.files.map(x=>x.path)).size!==outputs.length||outputs.some(p=>!value.files.some(x=>x.path===p)))throw Error('Invalid sandbox output set.');
  let total=0;for(const x of value.files){if(typeof x.base64!=='string'||x.base64.length>6*1024*1024||!/^[A-Za-z0-9+/]*={0,2}$/.test(x.base64))throw Error('Invalid sandbox output encoding.');const data=Buffer.from(x.base64,'base64');if(!data.length||data.toString('base64')!==x.base64||data.length>4*1024*1024||(total+=data.length)>8*1024*1024)throw Error('Invalid sandbox output size.');const f=await safePath(copy,x.path,true);await fs.writeFile(f,data,{flag:'wx'});}
  return {ok:true,output:'',runner:'docker-node',image:production.image};
 });
}
module.exports={parseProduction,preflight,execute,runArgs};
