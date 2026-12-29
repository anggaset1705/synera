'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),cp=require('node:child_process'),os=require('node:os'),{TextDecoder}=require('node:util');
const {safePath,hash}=require('./workspace'),{suspectedSecret}=require('./project-intelligence');
const AQ=require('./advanced-quality'),PS=require('./production-sandbox');
const manifestNames=['synera-quality.json','docs/synera-quality.json'];
const reviewKinds=['functional','build','visual','performance','security'];
const maxFile=512*1024;
function parsePolicy(text){
 const v=JSON.parse(text);
 if(!v||v.schema!==1||!Array.isArray(v.assertions)||v.assertions.length>50||Object.keys(v).some(k=>!['schema','assertions','nodeTests','requiredReviews','nodeBuild','webPreview','webInteraction','securityScan','production'].includes(k)))throw Error('Invalid quality manifest. Expected schema 1 and up to 50 declarative assertions.');
 for(const t of v.assertions){
  if(!t||!['exists','contains','sha256','json-equals'].includes(t.op)||typeof t.path!=='string'||!t.path||t.path.length>350||Object.keys(t).some(k=>!['op','path','value','pointer'].includes(k)))throw Error('Invalid quality assertion.');
  if(t.path.split(/[\\/]/).some(x=>!x||x==='.'||x==='..'||/^\.(git|synera)/i.test(x))||path.isAbsolute(t.path)||t.path.includes(':')||t.path.includes('\\'))throw Error('Invalid assertion path.');
  if(t.op==='contains'&&(typeof t.value!=='string'||!t.value||t.value.length>4096)||t.op==='sha256'&&!/^[a-f0-9]{64}$/.test(t.value||'')||t.op==='json-equals'&&(typeof t.pointer!=='string'||!t.pointer.startsWith('/')||t.pointer.length>300||!Object.hasOwn(t,'value')))throw Error('Invalid assertion value.');
 }
 const tests=v.nodeTests??[];
 if(!Array.isArray(tests)||tests.length>10||new Set(tests.map(x=>String(x).toLowerCase())).size!==tests.length||tests.some(x=>typeof x!=='string'||x.length>200||!/^tests?\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_.-]+\.test\.(?:js|mjs|cjs)$/.test(x)||x.split('/').some(y=>y==='..'||y==='.'||/[. ]$/.test(y))))throw Error('Invalid owner Node test list.');
 const requiredReviews=v.requiredReviews??[];if(!Array.isArray(requiredReviews)||new Set(requiredReviews).size!==requiredReviews.length||requiredReviews.some(x=>!reviewKinds.includes(x)))throw Error('Invalid required owner review categories.');
 const normalized={...v,nodeTests:tests,requiredReviews,...AQ.parseAdvanced(v)};return {...normalized,production:PS.parseProduction(normalized)};
}
const cleanEnv=()=>Object.fromEntries(Object.entries(process.env).filter(([k])=>!/^NODE_|^ELECTRON_|^GIT_/i.test(k)));
async function checkJS(file){return new Promise(resolve=>cp.execFile(process.execPath,['--check',file],{windowsHide:true,env:cleanEnv(),timeout:10000,maxBuffer:128*1024},e=>resolve(!e)))}
async function readText(root,rel){
 const file=await safePath(root,rel),st=await fs.lstat(file);
 if(!st.isFile()||st.isSymbolicLink()||st.size>maxFile)throw Error('Not a bounded regular file: '+rel);
 const bytes=await fs.readFile(file);return {file,bytes,text:new TextDecoder('utf-8',{fatal:true}).decode(bytes)};
}
function pointer(v,p){for(const raw of p.slice(1).split('/')){const k=raw.replace(/~1/g,'/').replace(/~0/g,'~');if(v===null||typeof v!=='object'||!Object.hasOwn(v,k))throw Error('JSON pointer missing');v=v[k]}return v}
function canonical(v){return JSON.stringify(v,(_,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x)}
async function gate({root,head,changed,manifest,checkSyntax=checkJS}){
 const checks=[],add=(name,ok,detail)=>checks.push({name,ok,detail});
 const unique=[...new Set(changed)];if(unique.length>200)throw Error('Quality gate file limit exceeded.');
 for(const rel of unique){
  let v;try{v=await readText(root,rel)}catch(e){add('Bounded text: '+rel,false,'Missing, binary, oversized, or invalid UTF-8 file');continue}
  add('Conflict markers: '+rel,!/^(?:<{7}(?: |$)|={7}$|>{7}(?: |$)|\|{7}(?: |$))/m.test(v.text),'Static conflict-marker scan');
  add('Secret heuristic: '+rel,!suspectedSecret(v.text),'Heuristic only; not a security audit');
  if(/\.json$/i.test(rel)){let ok=true;try{JSON.parse(v.text)}catch{ok=false}add('JSON syntax: '+rel,ok,'Strict JSON parse')}
  if(/\.(?:js|mjs|cjs)$/i.test(rel))add('JavaScript syntax: '+rel,await checkSyntax(v.file),'Node --check; project code not executed');
 }
 const assertions=manifest?.assertions||[];
 for(let i=0;i<assertions.length;i++){
  const t=assertions[i];let ok=false;try{
   if(t.op==='exists'){const f=await safePath(root,t.path);ok=(await fs.lstat(f)).isFile()}
   else{const r=await readText(root,t.path);if(t.op==='contains')ok=r.text.includes(t.value);else if(t.op==='sha256')ok=hash(r.bytes)===t.value;else ok=canonical(pointer(JSON.parse(r.text),t.pointer))===canonical(t.value)}
  }catch{}
  add('Owner assertion '+(i+1)+': '+t.path,ok,t.op);
 }
 const ok=checks.every(c=>c.ok),failed=checks.filter(c=>!c.ok);
 return {head,ok,checks,assertionCount:assertions.length,notRun:['Runtime functional/build tests','Visual QA','Performance','Full security audit'],reason:ok?'Static checks and '+assertions.length+' declarative assertions passed; runtime/build/visual/performance not run.':'Quality gate failed: '+failed.map(x=>x.name).join('; ').slice(0,700)};
}
async function freezeTests({root,manifest,tracked,consent}){
 const names=manifest?.nodeTests||[];
 if(names.length&&!consent)throw Error('Quality manifest requires owner Node tests; explicitly enable the trusted test option.');
 const out=[];for(const f of names){if(!tracked.includes(f))throw Error('Owner test must exist in the committed baseline: '+f);const v=await readText(root,f);out.push({path:f,hash:hash(v.bytes)});}
 return out;
}
async function executeOwnerTests({root,managedDir,head,tracked,frozen,consent,production=null}){
 if(!frozen?.length)return [];
 if(!consent)throw Error('Trusted test consent missing.');
 if(Number(process.versions.node.split('.')[0])<22)throw Error('Node 22+ permission support required.');
 const checks=[];
 if(tracked.length>2000)throw Error('Test copy exceeds file limit (2000).');
 for(const t of frozen){
  const copy=await fs.mkdtemp(path.join(managedDir,'quality-copy-'));
  try{
   let bytes=0;
   for(const f of tracked){
    const src=await safePath(root,f),st=await fs.lstat(src);if(!st.isFile()||st.isSymbolicLink()||(bytes+=st.size)>100*1024*1024)throw Error('Test copy requires bounded regular files (100 MiB total).');
    const dest=path.join(copy,...f.split('/'));await fs.mkdir(path.dirname(dest),{recursive:true});await fs.copyFile(src,dest);
   }
   const env={};for(const k of ['SystemRoot','WINDIR','ComSpec','PATHEXT','LANG','LC_ALL'])if(process.env[k])env[k]=process.env[k];
   Object.assign(env,{HOME:copy,USERPROFILE:copy,TEMP:copy,TMP:copy,TMPDIR:copy,NO_COLOR:'1',NODE_DISABLE_COLORS:'1'});
   const f=await safePath(copy,t.path);if(hash(await fs.readFile(f))!==t.hash)throw Error('Owner test changed after baseline: '+t.path);
   const result=production?await PS.execute({production,copy,mode:'test',script:t.path}):await new Promise(resolve=>cp.execFile(process.execPath,['--permission','--allow-fs-read='+copy,'--allow-fs-write='+copy,'--no-addons','--test-reporter=tap',f],{cwd:copy,env,windowsHide:true,timeout:30000,maxBuffer:256*1024,encoding:'utf8'},(e,out)=>resolve({ok:!e,output:String(out||'')})));
   const metric=name=>Number(result.output.match(new RegExp('^# '+name+' (\\d+)\\s*$','m'))?.[1]??-1);
   const count=metric('tests'),pass=metric('pass'),fail=metric('fail'),skip=metric('skipped'),cancel=metric('cancelled'),todo=metric('todo');
   checks.push({name:'Owner Node test: '+t.path,ok:result.ok&&count>0&&pass===count&&fail===0&&skip===0&&cancel===0&&todo===0,...(production?{runner:result.runner,image:result.image}:{}),detail:(production?'Offline Docker Node TAP runner, ':'Node TAP runner, ')+Math.max(pass,0)+'/'+Math.max(count,0)+' tests passed; '+(result.ok?'exit 0':'nonzero exit/timeout')});
  }finally{await fs.rm(copy,{recursive:true,force:true,maxRetries:3,retryDelay:200})}
 }
 return checks;
}
function manualReviewState(manifest,head,evidence=[]){
 const required=manifest?.requiredReviews||[];
 const latest=required.map(category=>{const item=[...evidence].reverse().find(x=>x.category===category&&x.head===head);return {category,status:item?.status||'missing',evidence:item?.evidence||'',at:item?.at||null}});
 return {required:latest,ok:latest.every(x=>x.status==='pass')};
}
function createOwnerEvidence({manifest,head,category,status,evidence}){
 if(!(manifest?.requiredReviews||[]).includes(category)||!['pass','fail'].includes(status)||typeof evidence!=='string'||evidence.trim().length<12||evidence.length>2000||suspectedSecret(evidence))throw Error('Provide an eligible category, PASS/FAIL, and a non-sensitive evidence description (12–2000 characters).');
 return {category,status,evidence:evidence.trim(),head,origin:'owner-attestation-not-automatically-verified',at:new Date().toISOString()};
}
module.exports={manifestNames,parsePolicy,gate,freezeTests,executeOwnerTests,manualReviewState,createOwnerEvidence};
