/* SYNERA system notices: one place that decides how engine messages look.
 * progress  = temporary status, never a row in the chat
 * done      = thin line in the middle of the chat
 * attention = thin line that needs the owner, with a button when one helps
 * answer    = direct answer to a command the owner typed
 * Everything stays in the Activity page, whatever its level. */
(function(root){
'use strict';
const LEVELS=['progress','done','attention','answer'];
const SYSTEM=/^SYNERA(?: Sistem)?$/;
// code: [Indonesian, English, action]. {m} is the member's name.
const CODES={
 UNSENT_DRAFT:['Masih ada draf lama yang belum dikirim di chat {m}. SYNERA tidak menghapusnya. Buka chat itu, kirim atau kosongkan drafnya, lalu ulangi pesan ini.','There is still an old unsent draft in {m}\'s chat. SYNERA did not delete it. Open that chat, send or clear the draft, then repeat this message.','draft'],
 UNSENT_ATTACHMENT:['Masih ada lampiran lama yang belum dikirim di chat {m}. SYNERA tidak menghapusnya. Buka chat itu, periksa lampirannya, lalu ulangi pesan ini.','There is still an old unsent attachment in {m}\'s chat. SYNERA did not delete it. Open that chat, check the attachment, then repeat this message.','draft'],
 COMPOSER_CHANGED:['Pesan ke {m} belum terkirim karena isi kolom chatnya berubah sebelum tombol kirim ditekan. Pesan boleh diulang.','The message to {m} was not sent because the chat field changed before the send button was pressed. You can safely repeat it.','chat'],
 COMPOSER_REJECTED:['Kolom chat {m} menolak isi pesan. Pesan belum terkirim dan boleh diulang.','{m}\'s chat field rejected the text. Nothing was sent, so you can safely repeat it.','chat'],
 COMPOSER_NOT_FOUND:['Kolom chat {m} tidak ditemukan. Buka chatnya dan periksa apakah akun masih login.','{m}\'s chat field was not found. Open the chat and check that the account is still signed in.','chat'],
 SEND_BUTTON_NOT_FOUND:['Tombol kirim di chat {m} belum aktif, jadi pesan belum terkirim.','The send button in {m}\'s chat is not active yet, so the message was not sent.','chat'],
 SEND_UNCONFIRMED:['Pengiriman ke {m} belum bisa dipastikan. Jangan ulangi dulu; buka chatnya dan lihat apakah pesan sudah masuk.','It is not certain that the message reached {m}. Do not repeat it yet; open the chat and check whether it arrived.','chat'],
 LOGIN_REQUIRED:['Akun {m} perlu login lagi. Pesan belum terkirim.','{m}\'s account needs to sign in again. The message was not sent.','login'],
 QUOTA_LIMIT:['Kuota akun {m} sedang habis atau dibatasi. Anggota lain tetap bisa bekerja.','{m}\'s account has reached its usage limit. Other members can keep working.',''],
 GENERATING:['{m} masih menyelesaikan jawaban sebelumnya. Pesan baru belum dikirim.','{m} is still finishing the previous answer. The new message was not sent.','chat'],
 PROVIDER_ACTION_REQUIRED:['Layanan {m} menampilkan pemberitahuan yang perlu diputuskan pemilik. Buka chatnya dan pilih sendiri.','{m}\'s service shows a notice that needs your decision. Open the chat and choose yourself.','chat'],
 PROVIDER_DORMANT:['Layanan {m} belum siap menerima pesan. Pesan belum terkirim.','{m}\'s service is not ready for messages yet. Nothing was sent.','chat'],
 REPLY_TIMEOUT:['{m} belum memberi jawaban sampai batas waktu. Buka chatnya untuk melihat keadaannya sebelum mengulang.','{m} did not answer in time. Open the chat to check before repeating.','chat'],
 CONTEXT_MISMATCH:['Percakapan {m} yang terbuka bukan milik ruang ini, jadi pesan tidak dikirim.','{m}\'s open conversation does not belong to this room, so the message was not sent.','chat'],
 UPLOAD_NOT_SUPPORTED:['Lampiran belum bisa dikirim ke {m}.','Attachments cannot be sent to {m} yet.',''],
 BUSY:['{m} sedang menangani pesan lain.','{m} is handling another message.',''],
 QUEUE_FULL:['Antrean {m} penuh. Tunggu pesan sebelumnya selesai.','{m}\'s queue is full. Wait for earlier messages to finish.',''],
 RECOVERING:['Sesi {m} sedang dipulihkan. Pesan belum dikirim.','{m}\'s session is being restored. The message was not sent.',''],
 STOPPED:['Dihentikan atas permintaan pemilik.','Stopped at your request.',''],
};
// Older saved messages carry no code, only the original wording.
const TEXT_CODE=[
 [/draf (?:lama di HP|belum terkirim)|UNSENT_DRAFT/i,'UNSENT_DRAFT'],[/lampiran belum terkirim di HP|UNSENT_ATTACHMENT/i,'UNSENT_ATTACHMENT'],
 [/COMPOSER_CHANGED/,'COMPOSER_CHANGED'],[/COMPOSER_REJECTED/,'COMPOSER_REJECTED'],[/Kolom chat tidak ditemukan|COMPOSER_NOT_FOUND/i,'COMPOSER_NOT_FOUND'],
 [/Tombol kirim belum aktif|SEND_BUTTON_NOT_FOUND/i,'SEND_BUTTON_NOT_FOUND'],[/Pengiriman (?:sebelumnya masih )?belum terverifikasi|SEND_UNCONFIRMED/i,'SEND_UNCONFIRMED'],
 [/meminta login|LOGIN_REQUIRED/i,'LOGIN_REQUIRED'],[/kuota layanan|QUOTA_LIMIT/i,'QUOTA_LIMIT'],[/masih menghasilkan balasan|menyelesaikan respons sebelumnya/i,'GENERATING'],
 [/dialog yang memerlukan tindakan pemilik|PROVIDER_ACTION_REQUIRED/i,'PROVIDER_ACTION_REQUIRED'],[/Provider (?:belum siap|masih tidak aktif)|PROVIDER_DORMANT/i,'PROVIDER_DORMANT'],[/REPLY_TIMEOUT/,'REPLY_TIMEOUT'],[/CONTEXT_MISMATCH/,'CONTEXT_MISMATCH'],
];
// [pattern, level, Indonesian, English, action]
const RULES=[
 [/^Design Studio: task started\. Development/,'progress','Tim mulai mendesain. Pengembangan dimulai setelah desain tersimpan.','The team started designing. Development starts once the design is saved.'],
 [/^Design Studio: task started/,'progress','Tim mulai mendesain.','The team started designing.'],
 [/^Design start blocked: ([\s\S]*)$/,'attention','Desain belum bisa dimulai.','The design could not start.'],
 [/^Design stopped or blocked\. Development has not started\.\s*([\s\S]*)$/,'attention','Desain berhenti sebelum selesai. Hasil yang sudah ada tetap tersimpan.','The design stopped before it was finished. Saved work is kept.'],
 [/^No saved editable design result/,'attention','Belum ada desain yang tersimpan dari tugas ini.','This task has no saved design yet.'],
 [/^Design note passed to (.+?)\.$/,'done','Pesan diteruskan ke $1 yang sedang mendesain.','Message passed to $1, who is designing now.'],
 [/^Design revision round (\d+) requested/,'progress','Master meminta perbaikan desain (putaran $1).','The Master asked for design changes (round $1).'],
 [/^Design completed at saved revision (\d+)/,'done','Desain selesai dan tersimpan (revisi $1).','Design finished and saved (revision $1).'],
 [/^Design revision (\d+) saved; handing off (\d+)/,'progress','Desain tersimpan. Tim pengembang mulai mengerjakan $2 layar.','Design saved. The developers are starting on $2 screen(s).'],
 [/^Handoff blocked\. Design retained\.\s*([\s\S]*)$/,'attention','Desain belum bisa diteruskan ke tim pengembang. Desain tetap tersimpan.','The design could not be handed to the developers. The design is kept.'],
 [/^Design sync "([^"]*)" \/ (\S+): (\d+) to code, (\d+) to design, 0 open\.$/,'answer','"$1" dan $2 sekarang sama. $3 perubahan masuk ke kode, $4 masuk ke desain.','"$1" and $2 are the same now. $3 changes went to the code, $4 to the design.'],
 [/^Design sync "([^"]*)" \/ (\S+): (\d+) to code, (\d+) to design, (\d+) open\.$/,'attention','"$1" dan $2: $3 perubahan masuk ke kode, $4 masuk ke desain. $5 perbedaan masih menunggu pilihan di Design Studio, tab Kode.','"$1" and $2: $3 changes went to the code, $4 to the design. $5 differences still need your choice in Design Studio, Code tab.'],
 [/^Design check "([^"]*)" \/ (\S+): same\.$/,'answer','"$1" dan $2 sudah sama.','"$1" and $2 are the same.'],
 [/^Design check "([^"]*)" \/ (\S+): (\d+) differences\.$/,'answer','"$1" dan $2 punya $3 perbedaan. Rinciannya ada di Design Studio, tab Kode.','"$1" and $2 have $3 differences. See Design Studio, Code tab.'],
 [/^Design sync failed for "([^"]*)" \/ (\S+): ([\s\S]*)$/,'attention','"$1" dan $2 belum bisa disamakan. $3','"$1" and $2 could not be synced. $3'],
 [/^Design sync: no linked page\.$/,'answer','Belum ada desain yang terhubung ke halaman kode di ruang ini. Buka Design Studio, pilih artboard, lalu tab Kode.','No design in this room is linked to a code page yet. Open Design Studio, select an artboard, then the Code tab.'],
 [/^Design sync: no project folder\.$/,'attention','Pilih folder proyek untuk ruang ini dahulu, lalu ulangi.','Choose a project folder for this room first, then repeat.','folder'],
 [/^Design linked "([^"]*)" \/ (\S+)\.$/,'done','Desain "$1" sekarang terhubung ke $2. Bedanya bisa dilihat di Design Studio, tab Kode.','The design "$1" is now linked to $2. See the differences in Design Studio, Code tab.'],
 [/^Unified task completed/,'done','Tugas selesai. Desain dan kodenya sudah diperiksa.','Task finished. The design and the code have been checked.'],
 [/^Unified task blocked; both checkpoints retained\.\s*([\s\S]*)$/,'attention','Tugas berhenti sebelum selesai. Desain dan kode yang sudah ada tetap tersimpan.','The task stopped before it was finished. The saved design and code are kept.'],
 [/^Automatic recovery blocked; checkpoint retained\.\s*([\s\S]*)$/,'attention','Pemulihan otomatis belum berhasil. Hasil yang sudah ada tetap tersimpan.','Automatic recovery did not succeed. Saved work is kept.'],
 [/^Automatic recovery:/,'progress','Melanjutkan desain dari titik terakhir yang aman.','Continuing the design from the last safe point.'],
 [/^Owner handoff confirmed\. Design revision/,'progress','Perubahan pemilik diterima. Tim melanjutkan bagian yang belum dikerjakan.','Your changes were accepted. The team continues with the remaining parts.'],
 [/^Task session safely archived for (.+?)\. Saved/,'progress','Sesi lama $1 diarsipkan. Desain dan kode tetap tersimpan.','$1\'s old session was archived. The design and code are kept.'],
 [/^Persistent recovery:/,'progress','Melanjutkan tugas setelah aplikasi dibuka lagi.','Continuing the task after the app was reopened.'],
 [/^Owner requested takeover\./,'progress','Menunggu bagian yang sedang berjalan selesai sebelum kendali diserahkan ke pemilik.','Waiting for the running parts to finish before handing control to you.'],
 [/^Owner now holds project/,'done','Kendali proyek ada di tangan pemilik. Semua anggota dijeda.','You now control the project. All members are paused.'],
 [/^Owner changes confirmed;/,'progress','Perubahan pemilik diterima. Tim melanjutkan bagian yang belum dikerjakan.','Your changes were accepted. The team continues with the remaining parts.'],
 [/^Recovery: (.+?) \(.+?\) -> (.+?) \(/,'progress','$2 melanjutkan bagian $1.','$2 is taking over $1\'s part.'],
 [/^(?:Keputusan Master|Pengawasan Master) ([^:|]+?)(?::| \|)/,'progress','$1 sedang memeriksa hasil tim.','$1 is checking the team\'s results.'],
 [/^Unified checkpoint: (.+)$/,'answer','Tugas dilanjutkan (tahap: $1).','Task resumed (stage: $1).'],
 [/^Unified task cancelled/,'answer','Tugas dibatalkan. Desain dan kode yang tersimpan tidak dihapus.','Task cancelled. The saved design and code were not deleted.'],
 [/^No unified task in this room/,'answer','Belum ada tugas desain dan kode di ruang ini.','There is no design and code task in this room.'],
 [/^Pilih folder proyek ruang ini dahulu/,'attention','Pilih folder proyek untuk ruang ini dahulu, lalu ulangi tugasnya.','Choose a project folder for this room first, then repeat the task.','folder'],
 [/^Room has an unfinished saved task\.$|^Selesaikan atau batalkan tugas\/terminal ruang ini/,'attention','Tugas sebelumnya di ruang ini belum selesai. Buka halaman Proyek, pilih Lanjutkan atau Batalkan, lalu kirim lagi pesan ini.','The previous task in this room is not finished. Open the Project page, choose Resume or Cancel, then send this message again.'],
 [/^Room has an active or unresolved task\/terminal\.$|^Ruang sedang bekerja\.$/,'attention','Ruang ini masih bekerja. Tunggu sampai selesai atau hentikan dahulu, lalu kirim lagi pesan ini.','This room is still working. Wait until it finishes or stop it first, then send this message again.'],
 [/^Tugas terputus karena mesin SYNERA berhenti saat (.+?) bekerja\.$/,'attention','SYNERA berhenti saat $1 sedang bekerja. File yang sudah ditulis tetap ada dan tidak ada pesan yang dikirim ulang. Periksa hasilnya, pilih Batalkan di halaman Proyek, lalu kirim lagi bagian yang kurang.','SYNERA stopped while $1 was working. Files already written are kept and nothing was sent again. Check the result, choose Cancel on the Project page, then send the missing part again.'],
 [/^Execution interrupted inside a worker\.|^Interrupted worker has an uncertain|^Interrupted local execution needs/,'attention','SYNERA berhenti saat bagian ini dikerjakan, jadi hasilnya belum pasti. File yang sudah ditulis tetap ada dan tidak ada pesan yang dikirim ulang. Periksa hasilnya, pilih Batalkan di halaman Proyek, lalu kirim lagi bagian yang kurang.','SYNERA stopped while this part was being done, so its result is not certain. Files already written are kept and nothing was sent again. Check the result, choose Cancel on the Project page, then send the missing part again.'],
 [/^Selected agents must be idle\.$/,'attention','Anggota yang dipilih masih mengerjakan hal lain. Tunggu sampai selesai, lalu kirim lagi pesan ini.','The chosen members are still busy. Wait until they finish, then send this message again.'],
 [/^Belum semua penugasan selesai: ([\s\S]*?)\. Lanjutkan atau tugaskan ulang/,'attention','Bagian yang belum selesai: $1. Buka halaman Proyek untuk melanjutkan atau membatalkan.','Unfinished parts: $1. Open the Project page to resume or cancel.'],
 [/^Masukkan lampiran ke folder proyek/,'attention','Salin lampiran ke folder proyek dahulu, lalu sebut nama filenya di instruksi.','Copy the attachment into the project folder first, then name the file in your instruction.'],
 [/^Login akun anggota DM/,'attention','Akun anggota ini belum login.','This member is not signed in yet.'],
 [/^Tidak ada anggota terhubung yang cocok|^No matching connected mentioned agent|^Tidak ada penerima yang cocok/,'attention','Tidak ada anggota terhubung dengan nama yang disebut. Periksa @nama anggota.','No connected member matches that name. Check the @name.'],
 [/^Pekerjaan grup membutuhkan minimal dua anggota/,'attention','Tugas grup butuh minimal dua anggota yang terhubung, atau sebut satu anggota dengan @nama.','A group task needs at least two connected members, or name one member with @name.'],
 [/^Repo belum bersih, ada (?:file atau folder yang belum dilacak Git|perubahan yang belum di-commit): ([\s\S]*?)\. Tugas yang/,'attention','Ada file yang belum disimpan di Git: $1. Commit atau abaikan (.gitignore) dahulu, lalu ulangi tugas ubah file. Tugas baca saja tetap bisa berjalan.','Some files are not saved in Git yet: $1. Commit or ignore (.gitignore) them first, then repeat the editing task. Read-only tasks still work.'],
];
const clip=(s,n)=>s.length>n?s.slice(0,n-1).trimEnd()+'…':s;
function strip(text){return String(text||'').replace(/^⚠️\s*/,'').replace(/^SYNERA Sistem:\s*/i,'').trim();}
function isSystem(m){return !!m&&!m.me&&m.sender!=='me'&&!m.browser&&(m.kind==='error'||LEVELS.includes(m.level)||SYSTEM.test(String(m.name||''))||m.kind==='work-log'&&/^Design Studio — /.test(m.text||''));}
function rule(text){for(const r of RULES){const x=text.match(r[0]);if(x)return {r,x};}return null;}
function level(m){
 if(!isSystem(m))return null;
 if(LEVELS.includes(m.level))return m.level;
 if(m.kind==='error')return m.code==='STOPPED'?'done':'attention';
 const t=strip(m.text);if(/^Design Studio — /.test(t))return 'progress';
 if(/^Pekerjaan belum selesai:/.test(t))return 'attention';
 const hit=rule(t);if(hit)return hit.r[1];
 if(TEXT_CODE.some(([re])=>re.test(t))||/^Riwayat lokal tidak dapat disimpan/.test(t))return 'attention';
 return 'done';
}
/* → {level,text,detail,action,member}; text is in the app language, detail keeps
 * the original wording so nothing the engine said is lost. */
function view(m,{lang='id',members=[],translate=x=>x}={}){
 const lv=level(m);if(!lv)return null;
 const en=lang==='en',raw=strip(m.text);let body=raw,member=m.member||m.who||'';
 if(!member){const n=members.find(n=>raw.startsWith(n+': '));if(n)member=n;}
 if(member&&body.startsWith(member+': '))body=body.slice(member.length+2);
 const fill=s=>s.replaceAll('{m}',member||(en?'this member':'anggota ini')).replace(/^./,c=>c.toUpperCase());
 const work=body.match(/^Pekerjaan belum selesai:\s*([\s\S]*)$/);if(work)body=work[1].trim();
 let text='',action='',known=false;
 const hit=rule(body);
 if(hit){text=(en?hit.r[3]:hit.r[2]).replace(/\$(\d)/g,(_,i)=>hit.x[i]||'');action=hit.r[4]||'';known=true;
  // A stopped task still tells why, in the same language when it is known.
  const why=lv==='attention'&&hit.x[1]&&!/\$1/.test(hit.r[2])?hit.x[1].trim():'';
  if(why&&!member){const n=members.find(n=>why.startsWith(n+': '));if(n)member=n;}
  if(why){const inner=codeOf({},why),line=inner?(en?CODES[inner][1]:CODES[inner][0]):null;if(line){text+=' '+fill(line);action=CODES[inner][2];}else if(why.length<=160)text+=' '+why;}
 }else{
  const code=codeOf(m,body);
  if(code){text=fill(en?CODES[code][1]:CODES[code][0]);action=CODES[code][2];known=true;}
  else{const done=/^Design Studio — (\w+)/.exec(body);
   if(done){const n=m.name;text=en?n+' · '+done[1]:n+' · '+({done:'desain selesai',planned:'rencana desain siap',blocked:'desain terhalang',stopped:'dihentikan'}[done[1]]||done[1]);known=true;}
   else{text=body.split('\n').map(l=>translate(l)||l).join('\n');}
  }
 }
 if(work){text=(en?'Work is not finished. ':'Pekerjaan belum selesai. ')+text;}
 const long=!known&&lv!=='answer'&&text.length>220;
 const detail=long||(known&&body!==text&&(lv==='attention'))?raw:'';
 return {level:lv,text:long?clip(text,200):text,detail,action:member||!['chat','draft','login'].includes(action)?action:'',member};
}
function codeOf(m,text){if(m.code&&CODES[m.code])return m.code;for(const [re,c] of TEXT_CODE)if(re.test(text))return c;return null;}
// Final report of a file task: the answer first, the check result as one short line.
// Display only; the saved message keeps every detail. Unknown shapes stay as they are.
const REPORT=/^Pekerjaan terverifikasi — ([\s\S]*?) ?Hasil anggota: ([\s\S]*)\. File diubah: ([\s\S]*?)\. Validasi: ([\s\S]*?)\. Waktu kerja tiap anggota: [^\n]*\.?$/;
function report(text,o){
 const m=REPORT.exec(String(text||'').trim());if(!m)return text;
 const en=o?.lang==='en',names=(o?.members||[]).filter(n=>m[2].startsWith(n+': ')||m[2].includes(' | '+n+': '));
 let body=m[2];
 if(names.length===1&&body.startsWith(names[0]+': '))body=body.slice(names[0].length+2);
 else for(const n of names){if(body.startsWith(n+': '))body=n+':\n'+body.slice(n.length+2);body=body.split(' | '+n+': ').join('\n\n'+n+':\n');}
 const none=m[3]==='tidak ada',bad=/GAGAL/.test(m[4]);
 return body.trim()+'\n\n'+(bad?(en?'Check: ':'Pemeriksaan: ')+m[4]:(en?'✓ Checked by SYNERA':'✓ Sudah diperiksa SYNERA'))+' · '+(none?(en?'no files changed':'tidak ada file yang diubah'):(en?'files changed: ':'file diubah: ')+m[3]);
}
const api={LEVELS,CODES,level,view,isSystem,report};
if(typeof module==='object'&&module.exports)module.exports=api;else root.SYNERA_NOTICE=api;
})(typeof window==='undefined'?globalThis:window);
