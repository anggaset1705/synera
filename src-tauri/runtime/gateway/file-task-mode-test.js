'use strict';
// The File task button, single-member groups and untracked folders (GitHub report on v0.14.4).
const assert=require('node:assert/strict'),fs=require('fs'),os=require('os'),path=require('path'),{execFileSync}=require('child_process');
const {localIntent}=require('./custom-chat-project'),{WorkSupervisor}=require('./work-supervisor'),{UnifiedWorkspace}=require('./unified-workspace');
const git=(cwd,...a)=>execFileSync('git',a,{cwd,stdio:'pipe'}).toString();
(async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'synera-file-task-'));
 try{
  const root=path.join(dir,'repo');fs.mkdirSync(path.join(root,'docs'),{recursive:true});fs.writeFileSync(path.join(root,'docs/plan.md'),'- [ ] satu\n- [x] dua\n');
  git(root,'init','-q');git(root,'config','user.email','qa@example.invalid');git(root,'config','user.name','QA');git(root,'add','.');git(root,'commit','-qm','awal');
  const gem={name:'Gem',role:'Backend',service:'gemini',id:'g',accountId:'g',dmRoom:'dm-g',connected:true},two={...gem,name:'Dua',id:'d',accountId:'d',dmRoom:'dm-d'};
  // Wording that no word list knows still becomes a file task when the owner chose it.
  const odd='Xyzzy plugh 42';
  assert.equal(localIntent({text:odd,root,roster:[gem],thread:'group:a',group:true}),null);
  const ro=localIntent({text:odd,root,roster:[gem],thread:'group:a',group:true,taskMode:'read-only'});
  assert.equal(ro.kind,'work');assert.equal(ro.intent.mode,'read-only');assert.equal(ro.solo,true);assert.deepEqual(ro.selected.map(m=>m.name),['Gem']);
  assert.equal(localIntent({text:odd,root,roster:[gem],thread:'group:a',group:true,taskMode:'files'}).intent.mode,'files');
  // Explicit file editing cannot be widened to development or visual by
  // text classification, including a user's explicit prohibition on scripts.
  for(const text of [
   '@Gem Create only qa-result.txt with the exact text SYNERA QA 101 PASS. Read it back to verify. Do not modify any existing file, run scripts, use the terminal, or commit.',
   '@Gem Update app.js and run npm build',
   '@Gem Update index.html and review http://localhost:5173'
  ]){
   const x=localIntent({text,root,roster:[gem],thread:'group:a',group:true,taskMode:'files'});
   assert.equal(x.intent.mode,'files');assert.equal(x.intent.url,undefined);assert.equal(x.intent.preview,undefined);
  }
  assert.equal(localIntent({text:'@Gem Build the React app and run npm build',root,roster:[gem],thread:'group:a',group:true}).intent.mode,'development');
  // The choice wins over wording: a read-only task never turns into an editing task.
  assert.equal(localIntent({text:'Ubah semua file di docs',root,roster:[gem],thread:'group:a',group:true,taskMode:'read-only'}).intent.mode,'read-only');
  assert.equal(localIntent({text:odd,root,roster:[gem],thread:'dm-g',group:false,taskMode:'read-only'}).solo,true);
  assert.equal(localIntent({text:odd,root,roster:[gem],thread:'group:a',group:true,taskMode:'terminal'}),null,'unknown modes are ignored');
  assert.throws(()=>localIntent({text:odd,root:null,roster:[gem],thread:'group:a',group:true,taskMode:'read-only'}),/Pilih folder proyek/);
  assert.throws(()=>localIntent({text:odd,root,roster:[gem,{...two,connected:false}],thread:'group:a',group:true,taskMode:'read-only'}),/minimal dua anggota/);
  assert.equal(localIntent({text:'@Gem '+odd,root,roster:[gem,two],thread:'group:a',group:true,taskMode:'read-only'}).directed,true);
  // Untracked folder: reading continues, editing explains itself and names the folder.
  fs.mkdirSync(path.join(root,'catatan-baru'));fs.writeFileSync(path.join(root,'catatan-baru/a.txt'),'x');
  const published=[];
  const run=(cmd,args,o)=>{try{return Promise.resolve({ok:true,stdout:execFileSync(cmd,args,{cwd:o.cwd,stdio:'pipe'}).toString(),stderr:''});}catch(e){return Promise.resolve({ok:false,stdout:'',stderr:String(e.stderr||e.message)});}};
  const make=(n)=>new WorkSupervisor({file:path.join(dir,n+'.job'),run,publish:(who,text,files,meta)=>published.push({who,text,meta}),workerEngine:async()=>({ok:true,summary:'Ada 2 tugas.',receipts:[],changed:[]}),send:async()=>({ok:false,error:'tidak dipakai'})});
  const settle=async e=>{for(let i=0;i<200&&e.running;i++)await new Promise(r=>setTimeout(r,25));};
  const reader=make('read');await reader.start({root,task:'Read docs/plan.md and count the tasks. Change nothing.',members:[gem],solo:true,directed:true,mode:'read-only'});await settle(reader);
  assert.notEqual(reader.job.phase,'prepare');assert(!/Repo belum bersih/.test(reader.job.note||''),'read-only work is not stopped by untracked folders: '+reader.job.note);
  assert.equal(git(root,'branch','--show-current').trim(),git(root,'rev-parse','--abbrev-ref','HEAD').trim());assert(!/kantor\//.test(git(root,'branch')),'read-only work creates no branch');
  published.length=0;const writer=make('write');await writer.start({root,task:'Update docs/plan.md',members:[gem],solo:true,directed:true,mode:'files'}).catch(()=>{});await settle(writer);
  const blocked=published.find(p=>/Repo belum bersih/.test(p.text));assert(blocked,'editing explains the untracked folder');
  assert(blocked.text.includes('catatan-baru/'));assert(/Tugas baca saja tetap bisa berjalan/.test(blocked.text));assert.equal(blocked.meta.level,'attention');
  assert(fs.existsSync(path.join(root,'catatan-baru/a.txt')));assert(!/kantor\//.test(git(root,'branch')));
  // Levels at the source.
  const L=k=>UnifiedWorkspace.eventLevel(k);
  assert.deepEqual(['start','handoff','master-progress:2','design:j:Raka:blocked','design-completed','development:completed','development:blocked','design-blocked','empty-result','auto-recovery:1','auto-recovery:blocked'].map(L),['progress','progress','progress','progress','done','done','attention','attention','attention','progress','attention']);
  {const {reportText}=require('./work-supervisor');const long='kata '.repeat(500);assert.strictEqual(reportText('Vier Aufgaben sind offen. ',6000),'Vier Aufgaben sind offen');assert.strictEqual(reportText(long,6000).length,long.trim().length);assert.ok(reportText(long,900).endsWith('kata …'));}
 console.log('PASS file task choice, single-member group, untracked folders and notice levels');
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exit(1)});
