'use strict';
const assert=require('node:assert/strict'),fs=require('fs'),path=require('path');
const P=path.join(__dirname,'../../../renderer/');const N=require(P+'system-notice.js');
const members=['Roland','Raka'],id=m=>N.view(m,{lang:'id',members}),en=m=>N.view(m,{lang:'en',members});
// Members and the owner keep their bubbles.
for(const m of [{name:'Raka',text:'Halo bos'},{sender:'me',text:'halo'},{name:'Raka',browser:{status:'Selesai'},text:''},{name:'Raka',kind:'work-log',text:'Selesai dan terverifikasi'}])assert.equal(N.view(m,{members}),null);
// Every coded error has both languages, names the member, and never mentions an internal code.
const ID=/\b(belum|tidak|sedang|anggota|pesan|akun|dihentikan|masih)\b/i;
for(const code of Object.keys(N.CODES)){
 const m={name:'SYNERA',kind:'error',member:'Roland',code,text:'⚠️ Roland: Pesan belum terkirim: '+code};
 const a=id(m),b=en(m);assert(!a.text.includes(code)&&!b.text.includes(code));assert(!ID.test(b.text),code+' English: '+b.text);assert(a.text!==b.text);
 assert.equal(a.level,code==='STOPPED'?'done':'attention');if(code!=='STOPPED')assert(a.text.includes('Roland')&&b.text.includes('Roland'),code);
}
// The draft case from the report: old saved text without a code, English app.
const draft={name:'SYNERA',kind:'error',text:'⚠️ Roland: Ada draf lama di HP yang bukan milik pengiriman ini. Kosongkan hanya jika tidak diperlukan.'};
assert.equal(en(draft).action,'draft');assert.equal(en(draft).member,'Roland');assert(/did not delete it/.test(en(draft).text));assert(en(draft).detail.startsWith('Roland: Ada draf lama'));
// A dangerous repeat is never suggested when a click may have happened.
const unsure=en({name:'SYNERA',kind:'error',member:'Roland',code:'SEND_UNCONFIRMED',text:'x'});assert(/Do not repeat it yet/.test(unsure.text));
// Without a known member there is no button.
assert.equal(id({name:'SYNERA',kind:'error',code:'UNSENT_DRAFT',text:'x'}).action,'');
// Old messages, no level saved.
const old=[['Design Studio: task started. Development will start only after the saved design handoff.','progress'],['Design revision 5 saved; handing off 2 artboard(s) to development.','progress'],['Unified task completed: design and development have verified completion records.','done'],['Unified task blocked; both checkpoints retained. Raka: Kuota layanan anggota terbatas.','attention'],['Pekerjaan belum selesai: Roland: Pesan belum terkirim: COMPOSER_CHANGED','attention'],['Pengawasan Master Asisten | 1/3 bagian selesai. Raka: selesai','progress'],['Keputusan Master Asisten: ACCEPT. ok','progress'],['Teks lain','done']];
for(const [text,level] of old){assert.equal(N.level({name:'SYNERA Sistem',text}),level,text);if(text!=='Teks lain')assert(!/checkpoint|artboard|Unified|COMPOSER/.test(id({name:'SYNERA Sistem',text}).text),text);}
assert(/Kuota akun Raka/.test(id({name:'SYNERA Sistem',text:old[3][0]}).text));
assert.equal(N.level({name:'Raka',kind:'work-log',text:'Design Studio — done: ok'}),'progress');
assert.equal(N.level({name:'SYNERA Sistem',level:'answer',text:'Proyek terpilih: x'}),'answer');
// The real dirty-repository message is recognised in both languages.
const src=fs.readFileSync(path.join(__dirname,'work-supervisor.js'),'utf8'),dirty=Function(src.match(/const dirtyRepoMessage=[\s\S]*?;\};/)[0]+'return dirtyRepoMessage')();
for(const s of ['?? docs/new/\n',' M a.txt\n?? b/\n']){const v=en({name:'SYNERA',kind:'error',text:'⚠️ '+dirty(s)});assert(/not saved in Git yet/.test(v.text)&&/Read-only tasks still work/.test(v.text),v.text);}
// A task that is still open says where to finish it.
for(const s of ['Room has an unfinished saved task.','Room has an active or unresolved task/terminal.','Selected agents must be idle.','Selesaikan atau batalkan tugas/terminal ruang ini terlebih dahulu.'])for(const f of [id,en]){const v=f({name:'SYNERA',kind:'error',text:'⚠️ '+s});assert.equal(v.level,'attention');assert(!/checkpoint|unresolved|terlebih/.test(v.text)&&/(kirim lagi|send this message again)/.test(v.text),v.text);}
assert.equal(en({name:'SYNERA Sistem',text:'Pekerjaan belum selesai: Belum semua penugasan selesai: Roland (blocked), Raka (blocked). Lanjutkan atau tugaskan ulang secara eksplisit.'}).text,'Work is not finished. Unfinished parts: Roland (blocked), Raka (blocked). Open the Project page to resume or cancel.');
assert(fs.readFileSync(path.join(__dirname,'../main.js'),'utf8').includes("throw Error('Room has an unfinished saved task.')"));
// The engine stopped while a member worked: said once, in plain words, in both languages.
{const {WorkSupervisor}=require('./work-supervisor'),dir=fs.mkdtempSync(path.join(require('os').tmpdir(),'synera-int-')),file=path.join(dir,'t.json');
fs.writeFileSync(file,JSON.stringify({id:'x',root:dir,task:'ubah a.html',mode:'development',status:'running',safetyPolicy:'shared-root-serial-write',recoveryState:{},log:[],workers:[{name:'Aldo',status:'ready'},{name:'Roland',status:'pending',rounds:1,checkpoint:{stage:'provider_wait'}}]}));
const one=new WorkSupervisor({file});assert.deepEqual(one.interruptedNow,['Roland']);assert.equal(one.job.status,'paused');
let stop='';try{one.resume(dir);}catch(e){stop=e.message;}assert(/^Interrupted worker/.test(stop));
assert.equal(new WorkSupervisor({file}).interruptedNow,undefined,'announced once');
for(const s of [stop,one.job.workers[1].report,'Tugas terputus karena mesin SYNERA berhenti saat Roland bekerja.'])for(const [f,w] of [[id,'Batalkan'],[en,'Cancel']]){const v=f({name:'SYNERA Sistem',text:s});assert.equal(v.level,'attention');assert(v.text.includes(w)&&!/checkpoint|provider|replay/.test(v.text),v.text);}
fs.rmSync(dir,{recursive:true,force:true});
const app=fs.readFileSync(P+'app.js','utf8'),eng=fs.readFileSync(P+'engine.js','utf8');assert.equal(app.split('workerReport(w)').length,4);assert(eng.includes('tellWork(room,r.error)'));}
// Final report: answer first, both languages, unknown text untouched.
{const N=require('../../../renderer/system-notice.js'),members=['Roland','Aldo'],one='Pekerjaan terverifikasi — Pemeriksaan read-only terverifikasi tanpa perubahan file. Review mandiri selesai. Hasil anggota: Roland: Vier Aufgaben sind offen. File diubah: tidak ada. Validasi: audit-read-only LULUS. Waktu kerja tiap anggota: Roland 2026-12-30T03:15:05.193Z → 2026-12-30T03:15:40.713Z.';
assert.equal(N.report(one,{lang:'en',members}),'Vier Aufgaben sind offen\n\n✓ Checked by SYNERA · no files changed');
assert.equal(N.report(one,{lang:'id',members}),'Vier Aufgaben sind offen\n\n✓ Sudah diperiksa SYNERA · tidak ada file yang diubah');
const two=N.report('Pekerjaan terverifikasi — Validasi sesuai tugas lulus. Penggabungan + review Aldo selesai sesudah semua bagian lulus. Hasil anggota: Roland: A | B | Aldo: C. File diubah: a.js, b.css. Validasi: readback: a.js GAGAL. Waktu kerja tiap anggota: Roland - → -; Aldo - → -.',{lang:'id',members});
assert.equal(two,'Roland:\nA | B\n\nAldo:\nC\n\nPemeriksaan: readback: a.js GAGAL · file diubah: a.js, b.css');
assert.equal(N.report('Halo bos',{lang:'id',members}),'Halo bos');}
// Page wiring: every script the opening screen loads exists, in dependency order.
const html=fs.readFileSync(P+'index.html','utf8'),files=JSON.parse(html.match(/id="boot-files">([^<]+)</)[1]);
for(const f of files)assert(fs.existsSync(P+f),f);assert(files.indexOf('system-notice.js')<files.indexOf('app.js')&&files.indexOf('app.js')<files.indexOf('workspace-v3.js'));
assert(html.indexOf('id="boot"')<html.indexOf('id="legacy-engine"'));
console.log('PASS system notices: levels, both languages, draft button, no internal codes');
