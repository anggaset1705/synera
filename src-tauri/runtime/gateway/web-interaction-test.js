'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const {interactiveVisual}=require('./web-quality');
(async()=>{const parent=process.argv[2];if(!parent)throw Error('Pass fixture directory');
 const dir=await fs.mkdtemp(path.join(parent,'interaction-fixture-')),root=path.join(dir,'root');await fs.mkdir(path.join(root,'qa-output'),{recursive:true});let hits=0;const canary=http.createServer((q,r)=>{hits++;r.end('canary')});
 try{
  await new Promise(ok=>canary.listen(0,'127.0.0.1',ok));
  const html='<!doctype html><html><body><main><input id="name"><button id="go" type="button">Go</button><p id="result">Ready</p></main><script src="app.js"></script></body></html>';
  const policy={entry:'qa-output/index.html',viewport:{width:375,height:667},steps:[{op:'fill',selector:'#name',value:'Fixture'},{op:'click',selector:'#go'},{op:'assert-text',selector:'#result',value:'Hello Fixture'}]};
  await fs.writeFile(path.join(root,'qa-output/index.html'),html);
  const good="document.querySelector('#go').addEventListener('click',()=>document.querySelector('#result').textContent='Hello '+document.querySelector('#name').value);";
  async function run(script,h=html){await fs.writeFile(path.join(root,'qa-output/index.html'),h);await fs.writeFile(path.join(root,'qa-output/app.js'),script);const evidenceDir=await fs.mkdtemp(path.join(dir,'evidence-'));return interactiveVisual({root,policy,evidenceDir})}
  const ok=await run(good+"fetch('http://127.0.0.1:"+canary.address().port+"/probe').catch(()=>{});");assert.ok(ok.checks.every(x=>x.ok),JSON.stringify(ok.checks));assert.equal(hits,0);assert.equal(ok.artifacts.length,1);
  console.log('PASS real input/click/assert and CSP prevents local cross-origin canary request');
  const bad=await run("document.querySelector('#go').addEventListener('click',()=>document.querySelector('#result').textContent='Wrong');");assert.equal(bad.checks.find(x=>x.name.includes('assert-text')).ok,false);
  console.log('PASS incorrect interactive result rejected');
  const hidden=await run(good,html.replace('id="go"','id="go" hidden'));assert.equal(hidden.checks.find(x=>x.name.includes('click')).ok,false);
  console.log('PASS hidden target not treated as successful click');
  const err=await run(good+"throw Error('fixture error');");assert.equal(err.checks.find(x=>x.name==='Interactive uncaught JavaScript errors').ok,false);
  console.log('PASS uncaught JavaScript exception blocks gate');
 }finally{await new Promise(ok=>canary.close(ok));await fs.rm(dir,{recursive:true,force:true,maxRetries:5,retryDelay:200})}
})().catch(e=>{console.error(e.stack);process.exitCode=1});
