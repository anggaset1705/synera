'use strict';
// Regression tests for the 2026-12-23 PC-control review failures:
// directed group member must be the worker, Gemini review JSON tolerance,
// reviewer bridge/transport/format failure must not hang a hash-valid job,
// and a concrete revise verdict is still honoured.
const assert=require('node:assert/strict'),fs=require('fs'),os=require('os'),path=require('path');
const {parseReply}=require('./workspace');
const {WorkSupervisor}=require('./work-supervisor');
const {localIntent}=require('./custom-chat-project');
async function until(fn){for(let n=0;n<400;n++){if(fn())return;await new Promise(r=>setTimeout(r,10));}throw Error('Timed out');}

// Parser tolerance (Gemini-style replies).
assert.equal(parseReply('Berikut hasilnya:\n```json\n{"nonce":"n1","status":"PASS","report":"ok","actions":[]}\n```\nSelesai.','n1').status,'pass');
assert.equal(parseReply('{“status”:“passed”,“summary”:“file benar”,“actions”:[]}','n2').report,'file benar');
assert.equal(parseReply('{"status":"continue","report":"baca","actions":[{"op":"read_file","file":"bukti.txt",}],}','n3').actions[0].path,'bukti.txt');
assert.throws(()=>parseReply('{"nonce":"lama","status":"pass","report":"x","actions":[]}','baru'),/Nonce/);
assert.throws(()=>parseReply('tidak ada json di sini','n4'));

// Directed group routing (owner rule 2026-12-26): @nama works alone,
// others standby; a reviewer joins only when review is requested.
const roster=[
 {id:'a-muse',accountId:'a-muse',dmRoom:'dm-muse',name:'SOUKLE',role:'Developer',service:'muse',connected:true},
 {id:'a-gemini',accountId:'a-gemini',dmRoom:'dm-gemini',name:'Roland',role:'Developer',service:'gemini',connected:true},
 {id:'a-claude',accountId:'a-claude',dmRoom:'dm-claude',name:'Baskara',role:'Developer',service:'claude',connected:true},
 {id:'a-chatgpt',accountId:'a-chatgpt',dmRoom:'dm-chatgpt',name:'Aldo',role:'DevOps',service:'chatgpt',connected:true},
];
for(const m of roster){
 const g=localIntent({text:'@'+m.name+' buat file bukti.txt',root:'/tmp/x',roster,thread:'global',group:true});
 assert.equal(g.selected[0].id,m.id,m.name+' harus pekerja pertama');
 assert.equal(g.selected.length,1,m.name+' bekerja sendiri, anggota lain standby');
 assert.equal(g.solo,true);assert.equal(g.directed,true);assert.equal(g.reviewerId,null);
 const r=localIntent({text:'@'+m.name+' buat file bukti.txt lalu minta review',root:'/tmp/x',roster,thread:'global',group:true});
 assert.equal(r.selected.length,2);assert.notEqual(r.reviewerId,m.id,m.name+' tidak boleh meninjau tugasnya sendiri');
}
const {classify}=require('./native-project-intent');
assert.equal(classify('@Roland Tambahkan baris baru ke file bukti.txt di folder proyek, jangan ubah baris yang sudah ada, lalu laporkan selesai.').mode,'files');
assert.equal(classify('Periksa folder proyek, jangan mengubah file apa pun.').mode,'read-only');
assert.equal(classify('Baca file bukti.txt tanpa mengubah isinya.').mode,'read-only');
const all=localIntent({text:'@semuanya buat file bukti.txt',root:'/tmp/x',roster,thread:'global',group:true});
assert.equal(all.selected.length,4);assert.equal(all.reviewerId,null);

async function runJob({members,solo=false,reviewer,send,workerEngine}){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'synera-review-recovery-'));
 const engine=new WorkSupervisor({file:path.join(dir,'job.json'),run:async()=>({ok:false,stderr:'not git'}),send,workerEngine,planGroup:true});
 await engine.start({root:dir,task:'Buat file bukti.txt berisi PENANDA',members,solo,mode:'files',reviewer});
 await until(()=>!engine.running);
 const job=engine.job,content=fs.existsSync(path.join(dir,'bukti.txt'))?fs.readFileSync(path.join(dir,'bukti.txt'),'utf8'):null;
 fs.rmSync(dir,{recursive:true,force:true});
 return {job,content};
}
const writeWorker=async({root})=>{fs.writeFileSync(path.join(root,'bukti.txt'),'PENANDA');const hash=require('crypto').createHash('sha256').update('PENANDA').digest('hex');return {ok:true,summary:'File ditulis',changed:['bukti.txt'],receipts:[{op:'write',path:'bukti.txt',ok:true,hash}]};};
const nonceOf=p=>p.match(/"nonce":"([^"]+)"/)[1];

(async()=>{
 // 1) Group reviewer claims the local bridge is unavailable -> hash pass.
 let r=await runJob({members:[roster[0],roster[3]],reviewer:'a-chatgpt',workerEngine:writeWorker,
  send:async(m,p)=>({ok:true,text:JSON.stringify({nonce:nonceOf(p),status:'blocked',report:'Local tool bridge tidak tersedia, saya tidak bisa memeriksa file.',actions:[]})})});
 assert.equal(r.job.status,'completed',JSON.stringify(r.job.log));
 assert.equal(r.job.reviewer,'Aldo');assert.equal(r.job.workers[0].name,'SOUKLE');
 assert(r.job.log.some(x=>x.text.includes('hash SYNERA')));

 // 2) Solo Gemini review: prose-wrapped JSON, synonym status, no nonce.
 r=await runJob({members:[roster[1]],solo:true,workerEngine:writeWorker,
  send:async()=>({ok:true,text:'Baik, sudah saya periksa.\n```json\n{"status":"passed","summary":"Isi file sesuai penanda.","actions":[]}\n```'})});
 assert.equal(r.job.status,'completed',JSON.stringify(r.job.log));

 // 3) Solo review transport failure (Claude/ChatGPT composer) -> hash pass.
 r=await runJob({members:[roster[2]],solo:true,workerEngine:writeWorker,
  send:async()=>({ok:false,error:'Kolom chat tidak menerima pesan (COMPOSER_REJECTED).'})});
 assert.equal(r.job.status,'completed',JSON.stringify(r.job.log));

 // 4) Review format never readable -> capped at 3 rounds, then hash pass.
 let reviewTurns=0;
 r=await runJob({members:[roster[1]],solo:true,workerEngine:writeWorker,
  send:async()=>{reviewTurns++;return {ok:true,text:'Maaf, saya tidak paham formatnya.'};}});
 assert.equal(r.job.status,'completed',JSON.stringify(r.job.log));
 assert.equal(reviewTurns,3);

 // 5) Concrete revise is honoured: job does not complete on hash alone.
 r=await runJob({members:[roster[0],roster[3]],reviewer:'a-chatgpt',workerEngine:writeWorker,
  send:async(m,p)=>({ok:true,text:JSON.stringify({nonce:nonceOf(p),status:'revise',report:'Isi bukti.txt salah: harus ada baris kedua.',actions:[]})})});
 assert.notEqual(r.job.status,'completed');

 // 6) Directed DevOps member works alone; no reviewer joins unasked.
 const g=localIntent({text:'@Aldo buat file bukti.txt berisi PENANDA',root:'/tmp/x',roster,thread:'global',group:true});
 assert.equal(g.selected.length,1);assert.equal(g.solo,true);assert.equal(g.directed,true);
 r=await runJob({members:g.selected,solo:g.solo,reviewer:g.reviewerId,workerEngine:writeWorker,
  send:async(m,p)=>({ok:true,text:JSON.stringify({nonce:nonceOf(p),status:'pass',report:'Sesuai.',actions:[]})})});
 assert.equal(r.job.status,'completed',JSON.stringify(r.job.log));
 assert.equal(r.job.workers[0].name,'Aldo');
 assert.equal(r.job.members.length,1);
 assert.equal(r.content,'PENANDA');

 // 7) Worker transport blocks after writing correctly; reviewer PASS on
 // hash evidence covers the blocked worker instead of hanging the job.
 r=await runJob({members:[roster[2],roster[3]],reviewer:'a-chatgpt',
  workerEngine:async p=>{const w=await writeWorker(p);return {...w,ok:false,summary:'Halaman grup berubah sebelum pengiriman.'};},
  send:async(m,p)=>({ok:true,text:JSON.stringify({nonce:nonceOf(p),status:'pass',report:'Bukti hash berhasil, isi sesuai.',actions:[]})})});
 assert.equal(r.job.status,'completed',JSON.stringify(r.job.log));
 assert.equal(r.job.workers[0].status,'covered');

 console.log('PASS review recovery: directed worker routing, Gemini JSON tolerance, bridge/transport/format hash fallback, revise honoured');
})().catch(e=>{console.error(e);process.exitCode=1;});
