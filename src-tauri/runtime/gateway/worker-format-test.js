'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),cp=require('node:child_process'),assert=require('node:assert/strict');
const {IsolatedProject,runWorker,strictReply}=require('./isolated-project');
const git=(r,...a)=>cp.execFileSync('git',['-c','core.autocrlf=false','-c','commit.gpgSign=false',...a],{cwd:r,encoding:'utf8',windowsHide:true,stdio:['ignore','pipe','pipe']}).trim();
(async()=>{const dir=await fs.mkdtemp(path.join(os.tmpdir(),'synera-format-')),root=path.join(dir,'source'),managedRoot=path.join(dir,'managed');
 const n='01234567-89ab-cdef-0123-456789abcdef',raw='SYNERA-WRITE '+n+' NEW out.html\n  <a href="test">link</a>\n\nSYNERA-END '+n;
 assert.equal(strictReply({ok:true,text:raw},n).actions[0].content,'  <a href="test">link</a>\n');
 assert.equal(strictReply({ok:true,text:'\x60\x60\x60text\n'+raw+'\n\x60\x60\x60'},n).actions[0].content,'  <a href="test">link</a>\n');
 for(const t of [raw.replace(n,'11111111-1111-1111-1111-111111111111'),raw.replace('SYNERA-END','WRONG'),raw.replace('  <a','SYNERA-END '+n+'\n  <a'),raw+'\nextra'])assert.throws(()=>strictReply({ok:true,text:t},n));
 console.log('PASS exact raw HTML content, quotes/newline preservation, fenced form, stale/missing/duplicate marker rejection');
 try{await fs.mkdir(root);git(root,'init','-b','main');git(root,'config','user.name','QA');git(root,'config','user.email','qa@example.invalid');await fs.writeFile(path.join(root,'base.txt'),'BASE');git(root,'add','.');git(root,'commit','-m','base');const base=git(root,'rev-parse','HEAD'),refs=git(root,'show-ref');
 for(const kind of ['corrected','repeated','stale','unconfirmed']){
  const p=await IsolatedProject.create({root,managedRoot,maxConcurrency:1}),t=await p.addTask({name:'Worker',memberId:'w',assignment:'Write HTML',acceptance:'Exact content'});let calls=0,first;
  await runWorker(p,t,{name:'Worker'},async(m,prompt)=>{
   calls++;const nonce=prompt.match(/"nonce":"([^"]+)"/)[1];if(calls===1)first=nonce;
   if(kind==='unconfirmed')return {ok:false,code:'SEND_UNCONFIRMED'};
   if(kind==='stale')return {ok:true,text:JSON.stringify({nonce:'old',status:'continue',actions:[{op:'write',path:'out.html',expectedHash:'NEW',content:'BAD'}]})};
   if(calls===1||kind==='repeated')return {ok:true,text:'{"nonce":"'+nonce+'","status":"continue","actions":[{"op":"write","path":"out.html","expectedHash":"NEW","content":"<div class="bad">X</div>"}]}'};
   if(calls===2){assert.notEqual(nonce,first);assert.match(prompt,/FORMAT CORRECTION/);assert.equal(t.receipts.length,0);return {ok:true,text:'SYNERA-WRITE '+nonce+' NEW out.html\n<div class="good">X</div>\nSYNERA-END '+nonce}}
   assert.ok(!prompt.includes('FORMAT CORRECTION'));return {ok:true,text:JSON.stringify({nonce,status:'ready',report:'Done',actions:[]})};
  });
  if(kind==='corrected'){assert.equal(t.status,'sealed');assert.equal(calls,3);assert.equal(t.receipts.length,1);assert.equal(t.formatCorrections.length,1);assert.equal(await fs.readFile(path.join(p.root(t),'out.html'),'utf8'),'<div class="good">X</div>')}
  else{assert.equal(t.status,'failed');assert.equal(calls,kind==='repeated'?2:1);assert.equal(t.receipts.length,0);assert.equal(t.formatCorrections?.length||0,kind==='repeated'?1:0);await assert.rejects(fs.readFile(path.join(p.root(t),'out.html')),e=>e.code==='ENOENT')}
  assert.equal(git(root,'rev-parse','HEAD'),base);assert.equal(git(root,'show-ref'),refs);assert.equal(git(root,'status','--porcelain'),'');
  console.log('PASS '+kind+'; bounded new nonce correction, no action from rejected reply, source unchanged');
 }
 }finally{await fs.rm(dir,{recursive:true,force:true,maxRetries:5,retryDelay:200})}
})().catch(e=>{console.error(e.stack);process.exitCode=1});
