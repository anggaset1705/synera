'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),cp=require('node:child_process'),{TextDecoder}=require('node:util');
const {safePath,hash}=require('./workspace'),{suspectedSecret}=require('./project-intelligence'),{staticVisual,interactiveVisual}=require('./web-quality'),PS=require('./production-sandbox');
const maxTotal=100*1024*1024;
const int=(x,min,max)=>Number.isInteger(x)&&x>=min&&x<=max;
const obj=(x,keys)=>!!x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).every(k=>keys.includes(k));
const rel=x=>typeof x==='string'&&x.length<=200&&/^[A-Za-z0-9_-][A-Za-z0-9_./-]*$/.test(x)&&x.split('/').every(y=>y&&y!=='.'&&y!=='..'&&!/[. ]$/.test(y)&&!/^\.|^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(y));
function parseAdvanced(v){
 const build=v.nodeBuild??null,web=v.webPreview??null,interaction=v.webInteraction??null,security=v.securityScan??false;
 if(typeof security!=='boolean')throw Error('securityScan must be boolean.');
 if(build&&(!obj(build,['script','outputs'])||!rel(build.script)||!/^tools\/.+\.(cjs|mjs|js)$/.test(build.script)||!Array.isArray(build.outputs)||!build.outputs.length||build.outputs.length>20||new Set(build.outputs.map(x=>String(x).toLowerCase())).size!==build.outputs.length||build.outputs.some(x=>!rel(x)||!x.startsWith('qa-output/'))))throw Error('Invalid nodeBuild. Use committed tools/*.js and qa-output/ files.');
 if(web&&(!obj(web,['entry','viewports','selectors','maxLoadMs','maxAssetBytes'])||!rel(web.entry)||!web.entry.endsWith('.html')||!Array.isArray(web.viewports)||!web.viewports.length||web.viewports.length>4||web.viewports.some(x=>!obj(x,['width','height'])||!int(x.width,320,1920)||!int(x.height,480,1200))||new Set(web.viewports.map(x=>x.width+'x'+x.height)).size!==web.viewports.length||!Array.isArray(web.selectors)||!web.selectors.length||web.selectors.length>15||web.selectors.some(x=>typeof x!=='string'||!x.trim()||x.length>150)||web.maxLoadMs!==undefined&&!int(web.maxLoadMs,100,30000)||web.maxAssetBytes!==undefined&&!int(web.maxAssetBytes,1024,maxTotal)))throw Error('Invalid static webPreview policy.');
 if(interaction&&(!obj(interaction,['entry','viewport','steps'])||!rel(interaction.entry)||!interaction.entry.endsWith('.html')||!build?.outputs?.includes(interaction.entry)||!obj(interaction.viewport,['width','height'])||!int(interaction.viewport.width,320,1920)||!int(interaction.viewport.height,480,1200)||!Array.isArray(interaction.steps)||interaction.steps.length<2||interaction.steps.length>20||interaction.steps.some(x=>!obj(x,['op','selector','value'])||!['click','fill','assert-text','assert-value','assert-visible'].includes(x.op)||typeof x.selector!=='string'||!x.selector.trim()||x.selector.length>150||(['fill','assert-text','assert-value'].includes(x.op)?typeof x.value!=='string'||x.value.length>2000:Object.hasOwn(x,'value')))))throw Error('Invalid webInteraction policy; use declared generated HTML and bounded owner DOM steps.');
 return {nodeBuild:build,webPreview:web,webInteraction:interaction,securityScan:security};
}
async function freezeAdvanced({root,manifest,tracked,consent}){
 const p=parseAdvanced(manifest||{});if((p.nodeBuild||p.webPreview)&&!consent)throw Error('Explicit trusted test/build and static preview consent required.');
 if(!p.nodeBuild)return [];
 const f=p.nodeBuild.script;if(!tracked.includes(f))throw Error('Owner build script must be committed.');
 if(tracked.some(t=>t.toLowerCase().startsWith('qa-output/')))throw Error('qa-output/ must not exist in committed baseline.');
 const file=await safePath(root,f),st=await fs.lstat(file);if(!st.isFile()||st.size>512*1024)throw Error('Invalid owner build file.');
 return [{path:f,hash:hash(await fs.readFile(file))}];
}
async function copyTracked(root,copy,tracked){
 if(tracked.length>2000)throw Error('Advanced QA file limit exceeded.');
 let bytes=0;for(const f of tracked){
  const src=await safePath(root,f),st=await fs.lstat(src);if(!st.isFile()||st.isSymbolicLink()||(bytes+=st.size)>maxTotal)throw Error('Advanced QA requires bounded regular files.');
  const dest=path.join(copy,...f.split('/'));await fs.mkdir(path.dirname(dest),{recursive:true});await fs.copyFile(src,dest);
 }
 return bytes;
}
function minimalEnv(copy){const env={};for(const k of ['SystemRoot','WINDIR','ComSpec','PATHEXT','LANG','LC_ALL'])if(process.env[k])env[k]=process.env[k];return Object.assign(env,{HOME:copy,USERPROFILE:copy,TEMP:copy,TMP:copy,TMPDIR:copy,NO_COLOR:'1'});}
async function runBuild(copy,policy,frozen,production=null){
 const f=await safePath(copy,policy.script);if(frozen.length!==1||frozen[0].path!==policy.script||hash(await fs.readFile(f))!==frozen[0].hash)throw Error('Build script hash mismatch.');
 try{await fs.lstat(path.join(copy,'qa-output'));throw Error('Build output directory already exists.')}catch(e){if(e.code!=='ENOENT')throw e}
 const started=Date.now(),result=production?(await PS.execute({production,copy,mode:'build',script:policy.script,outputs:policy.outputs})).ok:await new Promise(resolve=>cp.execFile(process.execPath,['--permission','--allow-fs-read='+copy,'--allow-fs-write='+copy,'--no-addons',f],{cwd:copy,env:minimalEnv(copy),windowsHide:true,timeout:60000,maxBuffer:256*1024},e=>resolve(!e)));
 const outputs=[];if(result)for(const name of policy.outputs){try{const file=await safePath(copy,name),st=await fs.lstat(file);if(!st.isFile()||!st.size||st.size>10*1024*1024)throw Error('Invalid output');outputs.push({path:name,bytes:st.size,sha256:hash(await fs.readFile(file))})}catch{}}
 return {check:{name:'Owner Node build',ok:result&&outputs.length===policy.outputs.length,...(production?{runner:'docker-node',image:production.image}:{}),detail:'Exit '+(result?'0':'nonzero/timeout')+'; '+outputs.length+'/'+policy.outputs.length+' expected outputs verified; '+(Date.now()-started)+' ms'},outputs};
}
async function verifyBuildTree(source,copy,tracked,outputs,evidenceDir){
 const expected=new Set([...tracked,...outputs.map(x=>x.path)]),actual=new Set();
 let bytes=0;async function walk(dir,prefix='',depth=0){if(depth>24)throw Error('Build tree too deep.');for(const e of await fs.readdir(dir,{withFileTypes:true})){
  const name=prefix+e.name,f=path.join(dir,e.name),st=await fs.lstat(f);
  if(st.isSymbolicLink())throw Error('Build produced a link.');
  if(st.isDirectory())await walk(f,name+'/',depth+1);else if(st.isFile()){if(++bytes>4000||!expected.has(name))throw Error('Undeclared build file: '+name);actual.add(name)}else throw Error('Nonregular build output.');
 }}
 await walk(copy);if(actual.size!==expected.size)throw Error('Build removed expected input or output.');
 for(const f of tracked){const a=await safePath(source,f),b=await safePath(copy,f);if((await fs.lstat(b)).size!==(await fs.lstat(a)).size||hash(await fs.readFile(a))!==hash(await fs.readFile(b)))throw Error('Build modified tracked input: '+f)}
 const retained=[];let total=0;for(const x of outputs){const f=await safePath(copy,x.path);if((total+=x.bytes)>maxTotal||hash(await fs.readFile(f))!==x.sha256)throw Error('Build output evidence changed.');
  const name='build-output/'+x.path,dest=await safePath(evidenceDir,name,true);await fs.copyFile(f,dest,require('node:fs').constants.COPYFILE_EXCL);
  retained.push({...x,type:'build-output',file:name,evidencePath:dest});
 }
 return retained;
}
async function scan(root,tracked){
 let count=0,bytes=0;const issues=[];
 for(const name of tracked){
  try{
   const file=await safePath(root,name),st=await fs.lstat(file);if(!st.isFile()||st.isSymbolicLink()||(bytes+=st.size)>maxTotal)throw Error('limit');
   if(st.size>2*1024*1024){issues.push({path:name,rule:'unscanned large file'});continue}
   const buf=await fs.readFile(file);if(buf.includes(0)){issues.push({path:name,rule:'unscanned binary file'});continue}
   let text;try{text=new TextDecoder('utf-8',{fatal:true}).decode(buf)}catch{issues.push({path:name,rule:'unscanned non-UTF8 file'});continue}
   count++;if(suspectedSecret(text))issues.push({path:name,rule:'possible credential'});
  }catch{issues.push({path:name,rule:'protected or unreadable path'})}
 }
 return {name:'Full tracked-file secret scan',ok:issues.length===0,detail:count+'/'+tracked.length+' text files scanned; '+issues.length+' findings or coverage gaps; no CVE/dynamic security audit',issues:issues.slice(0,50)};
}
async function assetBudget(root,limit){
 let bytes=0,count=0;async function walk(dir,depth=0){if(depth>24)throw Error('Asset tree too deep.');for(const e of await fs.readdir(dir,{withFileTypes:true})){if(++count>4000)throw Error('Asset tree too large.');const f=path.join(dir,e.name),st=await fs.lstat(f);if(st.isSymbolicLink())throw Error('Asset link forbidden.');if(st.isDirectory())await walk(f,depth+1);else if(st.isFile()&&/\.(html|css|js|mjs|png|jpg|jpeg|webp|gif|woff2?|svg)$/i.test(e.name))bytes+=st.size;}}
 await walk(root);return {name:'Static asset budget',ok:bytes<=limit,detail:bytes+' / '+limit+' bytes; entire preview copy, not transfer size'};
}
async function runAdvanced({root,managedDir,head,tracked,manifest,frozen,consent}){
 const p=parseAdvanced(manifest||{}),checks=[],artifacts=[],coverage=[];
 if(!p.nodeBuild&&!p.webPreview&&!p.securityScan)return {checks,artifacts,coverage};
 if((p.nodeBuild||p.webPreview)&&!consent)throw Error('Advanced QA consent missing.');
 if(p.securityScan){checks.push(await scan(root,tracked));coverage.push('tracked-secret-scan')}
 if(!checks.every(c=>c.ok)||!p.nodeBuild&&!p.webPreview)return {checks,artifacts,coverage};
 const evidenceDir=await fs.mkdtemp(path.join(managedDir,'quality-evidence-')),copy=await fs.mkdtemp(path.join(managedDir,'advanced-copy-'));
 try{
  await copyTracked(root,copy,tracked);
  if(p.nodeBuild){const r=await runBuild(copy,p.nodeBuild,frozen,manifest?.production||null);checks.push(r.check);coverage.push('owner-node-build');if(r.check.ok){artifacts.push(...await verifyBuildTree(root,copy,tracked,r.outputs,evidenceDir));if(p.securityScan){const out=await scan(copy,r.outputs.map(x=>x.path));checks.push({...out,name:'Generated output secret scan'});coverage.push('generated-output-secret-scan')}}}
  if(checks.every(c=>c.ok)&&p.webPreview){
   if(p.webPreview.maxAssetBytes!==undefined){checks.push(await assetBudget(copy,p.webPreview.maxAssetBytes));coverage.push('static-asset-budget')}
   const r=await staticVisual({root:copy,policy:p.webPreview,evidenceDir});checks.push(...r.checks);coverage.push('static-chromium-layout');if(p.webPreview.maxLoadMs!==undefined)coverage.push('local-navigation-time');
   artifacts.push(...r.artifacts.map(x=>({...x,type:'screenshot',path:path.join(evidenceDir,x.file)})));
  }
  if(checks.every(c=>c.ok)&&p.webInteraction){const r=await interactiveVisual({root:copy,policy:p.webInteraction,evidenceDir});checks.push(...r.checks);coverage.push('interactive-chromium');artifacts.push(...r.artifacts.map(x=>({...x,type:'interaction-screenshot',path:path.join(evidenceDir,x.file)})));}
 }finally{await fs.rm(copy,{recursive:true,force:true,maxRetries:5,retryDelay:200})}
 const evidence={schema:1,head,checks,coverage,artifacts};await fs.writeFile(path.join(evidenceDir,'evidence.json'),JSON.stringify(evidence,null,2),{flag:'wx'});
 return {...evidence,evidenceDir};
}
async function verifyAdvanced({manifest,quality,head,managedDir}){
 const p=parseAdvanced(manifest||{}),a=quality?.advanced;
 if(!p.nodeBuild&&!p.webPreview&&!p.securityScan)return;
 if(!a||a.head!==head||!Array.isArray(a.checks)||!a.checks.length||a.checks.some(c=>!c.ok))throw Error('Advanced quality evidence missing for exact head.');
 const expected=[...(p.nodeBuild?['owner-node-build']:[]),...(p.webPreview?['static-chromium-layout']:[]),...(p.webInteraction?['interactive-chromium']:[]),...(p.securityScan?['tracked-secret-scan',...(p.nodeBuild?['generated-output-secret-scan']:[])]:[]),...(p.webPreview?.maxLoadMs!==undefined?['local-navigation-time']:[]),...(p.webPreview?.maxAssetBytes!==undefined?['static-asset-budget']:[])];
 if(expected.some(k=>!a.coverage?.includes(k)))throw Error('Advanced quality coverage incomplete.');
 if(p.nodeBuild||p.webPreview){const dir=await fs.realpath(a.evidenceDir),parent=await fs.realpath(managedDir);if(path.relative(parent,path.dirname(dir))!==''||!path.basename(dir).startsWith('quality-evidence-'))throw Error('Invalid QA evidence location.');
  const saved=JSON.parse(await fs.readFile(path.join(dir,'evidence.json'),'utf8'));for(const k of ['head','checks','coverage','artifacts'])if(JSON.stringify(saved[k])!==JSON.stringify(a[k]))throw Error('QA evidence mismatch.');
  if(p.nodeBuild){const outputs=a.artifacts.filter(x=>x.type==='build-output');if(outputs.length!==p.nodeBuild.outputs.length||p.nodeBuild.outputs.some(f=>!outputs.some(x=>x.path===f)))throw Error('Missing build evidence.');for(const x of outputs){if(x.file!=='build-output/'+x.path||path.resolve(x.evidencePath)!==path.join(dir,...x.file.split('/'))||hash(await fs.readFile(await safePath(dir,x.file)))!==x.sha256)throw Error('Build evidence changed.');}}
  const screenshots=a.artifacts.filter(x=>x.type==='screenshot');if(p.webPreview&&screenshots.length!==p.webPreview.viewports.length)throw Error('Missing screenshots.');
  const interactions=a.artifacts.filter(x=>x.type==='interaction-screenshot');if(p.webInteraction&&(interactions.length!==1||interactions[0].width!==p.webInteraction.viewport.width||interactions[0].height!==p.webInteraction.viewport.height))throw Error('Missing interaction screenshot.');for(const x of interactions){if(!/^interaction-\d+x\d+\.png$/.test(x.file)||path.resolve(x.path)!==path.join(dir,x.file)||hash(await fs.readFile(await safePath(dir,x.file)))!==x.sha256)throw Error('Interaction evidence changed.');}
  for(const x of screenshots){if(!/^preview-\d+x\d+\.png$/.test(x.file)||path.resolve(x.path)!==path.join(dir,x.file)||hash(await fs.readFile(await safePath(dir,x.file)))!==x.sha256)throw Error('Screenshot evidence changed.')}
 }
}
module.exports={parseAdvanced,freezeAdvanced,runAdvanced,verifyAdvanced};
