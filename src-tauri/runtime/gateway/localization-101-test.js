'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const dir=path.resolve(__dirname,'../../../renderer'),N=require(path.join(dir,'system-notice.js'));
const tr=(s,lang)=>N.translateMessage(s,lang);
const local=(s,lang,meta={})=>N.localizeLog(s,{lang,...meta});
const old='Pesan belum terkirim: layanan memotong teks tugas karena terlalu panjang untuk akun ini. Persingkat tugas atau pakai anggota lain.';
for(const raw of [old,'Pesan belum terkirim: kolom chat hanya menampilkan sebagian teks tugas. Batas panjang akun belum terverifikasi. Periksa chat anggota; tidak ada pesan yang dikirim oleh SYNERA.']){
 const en=local(raw,'en',{code:'COMPOSER_CHANGED',member:'Roland'});
 assert(/full text is not visible/.test(en.text));assert(!/limit|too long|resend/.test(en.text));assert.equal(en.detail,raw);
 const id=local(raw,'id');assert(/Teks lengkap belum terlihat/.test(id.text));assert.equal(id.detail,raw);
}
for(const [id,en] of [
 ['File tersimpan','File saved'],['Selesai','Completed'],['Tugas selesai','Task completed'],['Gagal menghentikan tugas','Stop failed'],['Sesi dipulihkan','Session restored'],['Operasi gagal','Operation failed'],['Anggota tidak ditemukan.','Member not found.'],['Jeda tugas terlebih dahulu sebelum membatalkan.','Pause the task before cancelling it.']
]){assert.equal(tr(id,'en'),en);assert.equal(tr(en,'id'),id);}
const raw='Pekerjaan terverifikasi — validasi selesai. Hasil anggota: Guten Tag.';
assert.equal(local(raw,'en').text,'Task completed and verified by SYNERA.');
assert.equal(local(raw,'en').detail,raw);
assert.equal(local(raw,'id').text,'Tugas selesai dan diperiksa oleh SYNERA.');
const foreign='Laporan pengguna: Hallo, ini teks asli';
assert.equal(local(foreign,'en',{system:false}).text,foreign);
assert.equal(local(foreign,'en').detail,foreign);
assert.equal(local(foreign,'en').text,'System activity recorded.');
const nodeConsent='Allow configured owner Node tests/build scripts to execute candidate project code and configured local browser QA on this PC? Legacy QA uses a separate copy and Node permission restrictions, not a complete OS sandbox. An explicitly committed production policy uses a pinned local offline Docker container; it never falls back to host execution. Only enable for a trusted project.';
const bilingual=nodeConsent+' / Izinkan eksekusi kode proyek melalui tes Node pemilik? Gunakan hanya untuk proyek tepercaya.';
assert.equal(tr(bilingual,'en'),nodeConsent);const idConsent=tr(bilingual,'id');assert(idConsent.includes('bukan sandbox OS lengkap')&&idConsent.includes('tidak pernah kembali ke eksekusi host'));assert(!idConsent.includes('Allow configured'));
const app=fs.readFileSync(path.join(dir,'app.js'),'utf8'),dialogs=fs.readFileSync(path.join(dir,'dialogs.js'),'utf8'),act=fs.readFileSync(path.join(dir,'workspace-v3.js'),'utf8'),base=fs.readFileSync(path.join(dir,'workspace-v3-base.js'),'utf8');
assert(app.includes('SYNERA_NOTICE?.translateMessage(text,uiLang,trText)'));
assert(dialogs.includes('SYNERA_NOTICE?.translateMessage(text'));
assert(act.includes('localizedWorkLog(raw,l)'));assert(act.includes("wt('Log asli','Original log','原始日志')"));assert(!act.includes("title:v.text+(v.detail"));
assert(base.includes('localizedWorkLog'));
const c=vm.createContext({uiLang:'en'});vm.runInContext(app.slice(app.indexOf('const I18N={'),app.indexOf('function translateUi('))+';globalThis.translate=trText;',c);
const previouslyUnmapped=['Percakapan DM siap. Kirim pesan seperti biasa.','Pastikan pesan konteks sebelumnya belum terkirim sebelum mencoba ulang. Lanjutkan?','Mencari skill di GitHub...','Hapus skill ini dari SYNERA?','Mulai kerja dari instruksi proyek.','Jeda tugas terlebih dahulu sebelum membatalkan.','Catatan ditambahkan. Mulai tugas untuk mengirim ke tim.','File tersimpan','Bisa dilanjutkan kapan pun dari menu Anggota dan Percakapan','Hapus grup?','Gagal membuka file.','Lampiran tugas proyek belum didukung langsung. Masukkan file ke folder proyek terlebih dahulu.','Belum ada tugas di ruang ini.','Belum ada anggota.','Anggota tidak ditemukan.','Pulihkan sesi ruang ini dengan percakapan baru? Penunjuk sesi lama diarsipkan. Login dan histori layanan tetap tersimpan; pesan sebelumnya tidak dikirim ulang.','Sesi lama diarsipkan. Pengiriman berikutnya menggunakan percakapan baru; pesan lama tidak dikirim ulang.','Batalkan tugas ruang ini? Perubahan file tetap ada.','Gunakan percakapan ini sebagai DM? Riwayat tetap ada. Pekerjaan otomatis ruang lama akan memakai chat terpisah.',bilingual];
for(const x of previouslyUnmapped)assert.notEqual(N.translateMessage(x,'en',c.translate),x,x);
assert.equal(tr('Hapus grup?','zh'),'删除群组？');assert.equal(tr('File tersimpan','zh'),'文件已保存');assert.equal(local(raw,'zh').text,'任务已完成并经 SYNERA 验证。');
console.log('PASS 20 previously unmapped literal prompts, EN/ID roundtrip, correct partial-input diagnosis, localized Activity with raw detail, consent preservation, UI wiring');