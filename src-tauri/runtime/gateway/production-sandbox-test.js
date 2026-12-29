'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const PS=require('./production-sandbox'),QG=require('./quality-gates');
(async()=>{
 const image=process.argv[2];if(!/^sha256:[a-f0-9]{64}$/.test(image||''))throw Error('Pass exact locally available trusted image ID');
 const production={schema:1,engine:'docker-node',image},policy={schema:1,assertions:[{op:'exists',path:'index.html'}],nodeTests:['tests/site.test.cjs'],nodeBuild:{script:'tools/build.cjs',outputs:['qa-output/index.html']},webPreview:{entry:'qa-output/index.html',viewports:[{width:375,height:667},{width:1280,height:800}],selectors:['h1'],maxLoadMs:10000,maxAssetBytes:100000},webInteraction:{entry:'qa-output/index.html',viewport:{width:375,height:667},steps:[{op:'click',selector:'#go'},{op:'assert-text',selector:'#result',value:'Done'}]},securityScan:true,requiredReviews:['functional','build','visual','performance','security'],production};
 assert.deepEqual(QG.parsePolicy(JSON.stringify(policy)).production,production);
 for(const p of [{...policy,production:{...production,image:'node:latest'}},{...policy,requiredReviews:[]},{...policy,nodeTests:[]},{...policy,webPreview:{...policy.webPreview,viewports:[{width:1280,height:800}]}}])assert.throws(()=>QG.parsePolicy(JSON.stringify(p)));
 await assert.rejects(PS.preflight(production,{exec:async()=>({ok:false,output:''})}),/No host fallback/);
 console.log('PASS strict production policy and fail-closed unavailable preflight');
 assert.equal((await PS.preflight(production)).image,image);console.log('PASS actual local Linux Docker image preflight');
 const root=await fs.mkdtemp(path.join(process.argv[3]||os.tmpdir(),'synera-prod-sandbox-'));
 try{
  await fs.mkdir(path.join(root,'tests'));await fs.mkdir(path.join(root,'tools'));
  await fs.writeFile(path.join(root,'index.html'),'<h1>Fixture</h1>');
  await fs.writeFile(path.join(root,'tests','site.test.cjs'),"const t=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os');t('read fixture',()=>a.equal(fs.readFileSync('index.html','utf8'),'<h1>Fixture</h1>'));t('no external interfaces',()=>a.ok(Object.values(os.networkInterfaces()).flat().every(x=>x.internal)));t('outside read denied',()=>a.throws(()=>fs.readFileSync('/etc/passwd')));t('child process denied',()=>a.throws(()=>require('node:child_process').execFileSync('node',['--version'])));t('nonroot',()=>a.equal(process.getuid(),10001));");
  const test=await PS.execute({production,copy:root,mode:'test',script:'tests/site.test.cjs'});assert.ok(test.ok,JSON.stringify(test));assert.match(test.output,/# pass 5/);assert.equal(test.runner,'docker-node');console.log('PASS actual container nonroot, no external interface, outside read and child process denied, TAP 5/5');
  await fs.writeFile(path.join(root,'tools','build.cjs'),"const fs=require('node:fs');fs.mkdirSync('qa-output');fs.copyFileSync('index.html','qa-output/index.html');");
  const build=await PS.execute({production,copy:root,mode:'build',script:'tools/build.cjs',outputs:['qa-output/index.html']});assert.ok(build.ok,JSON.stringify(build));assert.equal(await fs.readFile(path.join(root,'qa-output','index.html'),'utf8'),'<h1>Fixture</h1>');await fs.rm(path.join(root,'qa-output'),{recursive:true});
  console.log('PASS actual isolated build returns exact declared file');
  await fs.writeFile(path.join(root,'tools','build.cjs'),"const fs=require('node:fs');fs.writeFileSync('index.html','changed');fs.mkdirSync('qa-output');fs.writeFileSync('qa-output/index.html','wrong');");
  const bad=await PS.execute({production,copy:root,mode:'build',script:'tools/build.cjs',outputs:['qa-output/index.html']});assert.equal(bad.ok,false);assert.equal(await fs.readFile(path.join(root,'index.html'),'utf8'),'<h1>Fixture</h1>');await assert.rejects(fs.stat(path.join(root,'qa-output')),e=>e.code==='ENOENT');
  console.log('PASS actual container rejects mutated input and leaves host copy unchanged');
  const args=PS.runArgs(production,root,'synera-qa-01234567-89ab-cdef-0123-456789abcdef','test','tests/site.test.cjs',[]);
  assert.ok(args.includes('--read-only')&&args.includes('--cap-drop')&&args.includes('ALL')&&args.includes('--network')&&args.includes('none')&&args.includes('never')&&args.includes('512m')&&args.includes('64'));
  await assert.rejects(PS.execute({production,copy:root,mode:'build',script:'tools/build.cjs',outputs:['qa-output/ok.txt']},{exec:async()=>({ok:true,output:JSON.stringify({ok:true,files:[{path:'../wrong',base64:'eA=='}]})})}),/Invalid sandbox output set/);
  console.log('PASS restricted launch flags and forged output path refused');
 }finally{await fs.rm(root,{recursive:true,force:true,maxRetries:3,retryDelay:100})}
})().catch(e=>{console.error(e.stack);process.exitCode=1});
