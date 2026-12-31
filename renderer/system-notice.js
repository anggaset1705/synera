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
 COMPOSER_CHANGED:['SYNERA tidak menekan tombol kirim ke {m} karena isi kolom chat berubah. Periksa chat asli sebelum mengulang.','SYNERA did not press Send to {m} because the chat field changed. Check the original chat before repeating.','chat'],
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
 [/^Pesan belum terkirim: (?:layanan memotong teks tugas karena terlalu panjang untuk akun ini|kolom chat hanya menampilkan sebagian teks tugas)\./,'attention','Teks lengkap belum terlihat di kolom chat. SYNERA tidak menekan tombol kirim. Periksa chat asli.','The full text is not visible in the chat field. SYNERA did not press Send. Check the original chat.','chat'],
 [/^Pekerjaan terverifikasi — /,'done','Tugas selesai dan diperiksa oleh SYNERA.','Task completed and verified by SYNERA.'],
 [/^Mode read-only: tanpa branch, penulisan, script, atau commit\.$/,'progress','Mode baca saja: tidak ada branch, penulisan, script, atau commit.','Read-only mode: no branch, writes, scripts, or commits.'],
 [/^Mesin SYNERA mulai bekerja untuk (.+?) pada (.+?)\.$/,'progress','Mesin SYNERA mulai bekerja untuk $1 pada $2.','The SYNERA engine started work for $1 at $2.'],
 [/^Mesin SYNERA belum selesai untuk (.+?): /,'attention','Tugas $1 belum selesai.','The task for $1 is not finished.'],
 [/^Alat lokal: ([a-z_]+)(?: (.*))?$/,'progress','Alat lokal: $1 $2','Local tool: $1 $2'],
 [/^Hasil alat ([a-z_]+): diterima$/,'progress','Hasil alat $1 diterima.','Tool result received: $1.'],
 [/^Hasil alat ([a-z_]+): belum berhasil$/,'attention','Alat $1 belum berhasil.','Tool $1 did not succeed.'],
 [/^Validasi pemeriksaan read-only: LULUS$/,'done','Pemeriksaan baca saja lulus.','Read-only verification passed.'],
 [/^Validasi pemeriksaan read-only: BELUM LULUS$/,'attention','Pemeriksaan baca saja belum lulus.','Read-only verification has not passed.'],
 [/^Validasi file dengan hash: LULUS$/,'done','Verifikasi hash file lulus.','File hash verification passed.'],
 [/^Validasi file dengan hash: BELUM LULUS$/,'attention','Verifikasi hash file belum lulus.','File hash verification has not passed.'],
 [/^Validasi npm run (.+?): LULUS$/,'done','Validasi npm run $1 lulus.','Validation npm run $1 passed.'],
 [/^Validasi npm run (.+?): GAGAL(?:\n[\s\S]*)?$/,'attention','Validasi npm run $1 gagal.','Validation npm run $1 failed.'],
 [/^Branch kerja lokal: (.+)$/,'progress','Branch kerja lokal: $1','Local working branch: $1'],
 [/^Menyiapkan pembagian tugas sesuai peran tim\.$/,'progress','Menyiapkan pembagian tugas sesuai peran tim.','Preparing assignments based on team roles.'],
 [/^Rencana pembagian tugas dari koordinator diterima\.$/,'progress','Rencana koordinator diterima.','The coordinator plan was received.'],
 [/^Koordinator belum memberikan rencana valid;/,'attention','Rencana koordinator belum valid; pembagian aman digunakan.','The coordinator plan was not valid; safe assignments are used.'],
 [/^Gelombang kerja (.+?): (.+)$/,'progress','Gelombang kerja dimulai.','Work wave started.'],
 [/^Menunggu bagian (.+?) yang terhalang\.$/,'attention','Menunggu bagian $1 yang terhalang.','Waiting for blocked assignment(s): $1.'],
 [/^Owner takeover could not reach a safe worker boundary\./,'attention','Serah terima kendali belum mencapai batas worker yang aman. Tugas tidak diulang.','Owner takeover could not reach a safe worker boundary. No task was replayed.'],
 [/^Original turn identity unverified\./,'attention','Identitas percakapan asli belum terverifikasi. Jurnal dipertahankan. Jangan kirim ulang.','Original turn identity is unverified. The journal is retained. Do not resend.'],
 [/^Sesi belum aman dipulihkan: Provider activity not verified idle\./,'attention','Sesi belum aman dipulihkan: status layanan belum terverifikasi idle.','The session cannot safely be restored: provider idle status is unverified.'],
 [/^(?:Aktivitas selesai|Activity finished)$/,'done','Aktivitas selesai.','Activity finished.'],
 [/^(?:Balasan diterima|Reply received)$/,'done','Balasan diterima.','Reply received.'],
 [/^(?:Balasan gagal atau belum terverifikasi|Reply failed or unverified)$/,'attention','Balasan gagal atau belum terverifikasi.','Reply failed or is unverified.'],
 [/^(?:Menunggu giliran|Waiting for a turn)$/,'progress','Menunggu giliran.','Waiting for a turn.'],
 [/^(?:Membuat media|Creating media)$/,'progress','Membuat media.','Creating media.'],
 [/^(?:Mengunduh hasil|Downloading result)$/,'progress','Mengunduh hasil.','Downloading result.'],
 [/^(?:Memproses permintaan|Processing request)$/,'progress','Memproses permintaan.','Processing request.'],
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
const ZH_MESSAGES={
 "There is still an old unsent draft in {m}'s chat. SYNERA did not delete it. Open that chat, send or clear the draft, then repeat this message.": "{m} 的聊天仍有旧的未发送草稿。SYNERA 没有删除它。请打开该聊天，发送或清空草稿，再重试此消息。",
 "There is still an old unsent attachment in {m}'s chat. SYNERA did not delete it. Open that chat, check the attachment, then repeat this message.": "{m} 的聊天仍有旧的未发送附件。SYNERA 没有删除它。请打开聊天检查附件，再重试此消息。",
 "SYNERA did not press Send to {m} because the chat field changed. Check the original chat before repeating.": "由于聊天输入框内容已变化，SYNERA 没有向 {m} 按下发送按钮。重试前请检查原始聊天。",
 "{m}'s chat field rejected the text. Nothing was sent, so you can safely repeat it.": "{m} 的聊天输入框拒绝了文本。消息尚未发送，可以安全重试。",
 "{m}'s chat field was not found. Open the chat and check that the account is still signed in.": "未找到 {m} 的聊天输入框。请打开聊天并确认账号仍处于登录状态。",
 "The send button in {m}'s chat is not active yet, so the message was not sent.": "{m} 的聊天发送按钮尚未启用，因此消息未发送。",
 "It is not certain that the message reached {m}. Do not repeat it yet; open the chat and check whether it arrived.": "尚不能确认消息是否送达 {m}。请勿立即重发；打开聊天检查是否已送达。",
 "{m}'s account needs to sign in again. The message was not sent.": "{m} 的账号需要重新登录。消息未发送。",
 "{m}'s account has reached its usage limit. Other members can keep working.": "{m} 的账号已达到使用额度限制。其他成员仍可继续工作。",
 "{m} is still finishing the previous answer. The new message was not sent.": "{m} 仍在完成上一条回复。新消息未发送。",
 "{m}'s service shows a notice that needs your decision. Open the chat and choose yourself.": "{m} 的服务显示需要你决定的提示。请打开聊天自行选择。",
 "{m}'s service is not ready for messages yet. Nothing was sent.": "{m} 的服务尚未准备好接收消息。消息未发送。",
 "{m} did not answer in time. Open the chat to check before repeating.": "{m} 未在规定时间内回复。重试前请打开聊天检查。",
 "{m}'s open conversation does not belong to this room, so the message was not sent.": "{m} 当前打开的对话不属于此房间，因此消息未发送。",
 "Attachments cannot be sent to {m} yet.": "暂时无法向 {m} 发送附件。",
 "{m} is handling another message.": "{m} 正在处理另一条消息。",
 "{m}'s queue is full. Wait for earlier messages to finish.": "{m} 的队列已满，请等待之前的消息处理完成。",
 "{m}'s session is being restored. The message was not sent.": "{m} 的会话正在恢复。消息未发送。",
 "Stopped at your request.": "已按你的要求停止。",
 "The full text is not visible in the chat field. SYNERA did not press Send. Check the original chat.": "聊天输入框未显示完整文本。SYNERA 没有按下发送按钮。请检查原始聊天。",
 "Task completed and verified by SYNERA.": "任务已完成并经 SYNERA 验证。",
 "Read-only mode: no branch, writes, scripts, or commits.": "只读模式：不创建分支、不写入、不运行脚本、不提交。",
 "The SYNERA engine started work for $1 at $2.": "SYNERA 引擎已于 $2 为 $1 开始工作。",
 "The task for $1 is not finished.": "$1 的任务尚未完成。",
 "Local tool: $1 $2": "本地工具：$1 $2",
 "Tool result received: $1.": "已收到工具 $1 的结果。",
 "Tool $1 did not succeed.": "工具 $1 执行失败。",
 "Read-only verification passed.": "只读验证通过。",
 "Read-only verification has not passed.": "只读验证未通过。",
 "File hash verification passed.": "文件哈希验证通过。",
 "File hash verification has not passed.": "文件哈希验证未通过。",
 "Validation npm run $1 passed.": "npm run $1 验证通过。",
 "Validation npm run $1 failed.": "npm run $1 验证失败。",
 "Local working branch: $1": "本地工作分支：$1",
 "Preparing assignments based on team roles.": "正在根据团队角色准备任务分工。",
 "The coordinator plan was received.": "已收到协调者计划。",
 "The coordinator plan was not valid; safe assignments are used.": "协调者计划无效，正在使用安全分工。",
 "Work wave started.": "工作批次已开始。",
 "Waiting for blocked assignment(s): $1.": "等待受阻的分工：$1。",
 "Owner takeover could not reach a safe worker boundary. No task was replayed.": "所有者接管未达到安全工作边界。没有重放任务。",
 "Original turn identity is unverified. The journal is retained. Do not resend.": "原始轮次身份未验证。日志已保留，请勿重发。",
 "The session cannot safely be restored: provider idle status is unverified.": "无法安全恢复会话：服务商空闲状态尚未验证。",
 "Activity finished.": "活动已完成。",
 "Reply received.": "已收到回复。",
 "Reply failed or is unverified.": "回复失败或尚未验证。",
 "Waiting for a turn.": "等待轮次。",
 "Creating media.": "正在创建媒体。",
 "Downloading result.": "正在下载结果。",
 "Processing request.": "正在处理请求。",
 "The team started designing. Development starts once the design is saved.": "团队已开始设计。保存设计后开始开发。",
 "The team started designing.": "团队已开始设计。",
 "The design could not start.": "无法开始设计。",
 "The design stopped before it was finished. Saved work is kept.": "设计尚未完成便已停止；已保存的成果保留。",
 "This task has no saved design yet.": "此任务尚无已保存的设计。",
 "Message passed to $1, who is designing now.": "消息已转交正在设计的 $1。",
 "The Master asked for design changes (round $1).": "主协调者要求修改设计（第 $1 轮）。",
 "Design finished and saved (revision $1).": "设计已完成并保存（版本 $1）。",
 "Design saved. The developers are starting on $2 screen(s).": "设计已保存。开发人员正开始处理 $2 个界面。",
 "The design could not be handed to the developers. The design is kept.": "无法将设计交给开发人员，设计已保留。",
 "\"$1\" and $2 are the same now. $3 changes went to the code, $4 to the design.": "“$1”和 $2 现已一致。$3 处更改同步到代码，$4 处同步到设计。",
 "\"$1\" and $2: $3 changes went to the code, $4 to the design. $5 differences still need your choice in Design Studio, Code tab.": "“$1”和 $2：$3 处更改已同步到代码，$4 处同步到设计。仍有 $5 处差异需要你在设计工作室的代码选项卡中选择。",
 "\"$1\" and $2 are the same.": "“$1”和 $2 一致。",
 "\"$1\" and $2 have $3 differences. See Design Studio, Code tab.": "“$1”和 $2 存在 $3 处差异，请查看设计工作室的代码选项卡。",
 "\"$1\" and $2 could not be synced. $3": "无法同步“$1”和 $2。$3",
 "No design in this room is linked to a code page yet. Open Design Studio, select an artboard, then the Code tab.": "此房间尚无关联代码页面的设计。请打开设计工作室，选择画板，再打开代码选项卡。",
 "Choose a project folder for this room first, then repeat.": "请先为此房间选择项目文件夹，再重试。",
 "The design \"$1\" is now linked to $2. See the differences in Design Studio, Code tab.": "设计“$1”现已关联 $2。请在设计工作室的代码选项卡查看差异。",
 "Task finished. The design and the code have been checked.": "任务完成，设计和代码已检查。",
 "The task stopped before it was finished. The saved design and code are kept.": "任务未完成便停止；已保存的设计和代码保留。",
 "Automatic recovery did not succeed. Saved work is kept.": "自动恢复未成功，已保存的成果保留。",
 "Continuing the design from the last safe point.": "正在从上一个安全点继续设计。",
 "Your changes were accepted. The team continues with the remaining parts.": "你的更改已接受，团队继续剩余部分。",
 "$1's old session was archived. The design and code are kept.": "$1 的旧会话已归档，设计和代码保留。",
 "Continuing the task after the app was reopened.": "重新打开应用后正在继续任务。",
 "Waiting for the running parts to finish before handing control to you.": "等待正在执行的部分完成，再将控制权交给你。",
 "You now control the project. All members are paused.": "你现在控制项目，所有成员均已暂停。",
 "$2 is taking over $1's part.": "$2 正在接管 $1 的部分。",
 "$1 is checking the team's results.": "$1 正在检查团队成果。",
 "Task resumed (stage: $1).": "任务已恢复（阶段：$1）。",
 "Task cancelled. The saved design and code were not deleted.": "任务已取消，已保存的设计和代码未删除。",
 "There is no design and code task in this room.": "此房间没有设计与代码任务。",
 "Choose a project folder for this room first, then repeat the task.": "请先为此房间选择项目文件夹，再重新执行任务。",
 "The previous task in this room is not finished. Open the Project page, choose Resume or Cancel, then send this message again.": "此房间之前的任务尚未完成。请打开项目页面选择继续或取消，然后重新发送此消息。",
 "This room is still working. Wait until it finishes or stop it first, then send this message again.": "此房间仍在工作，请等待完成或先停止，然后重新发送此消息。",
 "SYNERA stopped while $1 was working. Files already written are kept and nothing was sent again. Check the result, choose Cancel on the Project page, then send the missing part again.": "$1 工作时 SYNERA 已停止。已写入的文件保留，未重发任何内容。请检查结果，在项目页面选择取消，再发送缺失的部分。",
 "SYNERA stopped while this part was being done, so its result is not certain. Files already written are kept and nothing was sent again. Check the result, choose Cancel on the Project page, then send the missing part again.": "SYNERA 在执行此部分时停止，结果尚不确定。已写入的文件保留，未重发任何内容。请检查结果，在项目页面选择取消，再发送缺失的部分。",
 "The chosen members are still busy. Wait until they finish, then send this message again.": "所选成员仍在工作，请等待完成后再发送此消息。",
 "Unfinished parts: $1. Open the Project page to resume or cancel.": "未完成的部分：$1。请打开项目页面继续或取消。",
 "Copy the attachment into the project folder first, then name the file in your instruction.": "请先将附件复制到项目文件夹，再在指令中指定文件名。",
 "This member is not signed in yet.": "此成员尚未登录。",
 "No connected member matches that name. Check the @name.": "没有已连接的成员与该名称匹配，请检查 @名称。",
 "A group task needs at least two connected members, or name one member with @name.": "群组任务至少需要两位已连接成员，或使用 @名称 指定一位成员。",
 "Some files are not saved in Git yet: $1. Commit or ignore (.gitignore) them first, then repeat the editing task. Read-only tasks still work.": "有些文件尚未保存到 Git：$1。请先提交或通过 .gitignore 忽略它们，再重试编辑任务；只读任务仍可执行。",
 "Use this conversation as a direct message? Its history is kept. Automated work in the previous room will use a separate chat.": "将此对话用作私信？历史记录保留，之前房间的自动化工作将使用独立聊天。",
 "Direct message is ready. Send messages as usual.": "私信已就绪，请正常发送消息。",
 "Before retrying, confirm the previous context message was not sent. Continue?": "重试前确认上一条上下文消息没有发送。继续吗？",
 "Searching GitHub for skills...": "正在 GitHub 中搜索技能…",
 "Remove this skill from SYNERA?": "从 SYNERA 移除这个技能？",
 "Start work from the project instructions.": "按项目指令开始工作。",
 "Pause the task before cancelling it.": "取消前请先暂停任务。",
 "Note added. Start the task to send it to the team.": "已添加备注。开始任务后会发送给团队。",
 "File saved": "文件已保存",
 "You can continue any time from Members and Conversations.": "可随时从成员与对话页面继续。",
 "Delete group?": "删除群组？",
 "Could not open the file.": "无法打开文件。",
 "Direct project-task attachments are not supported yet. Put the file in the project folder first.": "暂不支持直接附加项目任务文件。请先把文件放入项目文件夹。",
 "No task in this room yet.": "此房间尚无任务。",
 "No members yet.": "暂无成员。",
 "Member not found.": "未找到成员。",
 "Restore this room with a new conversation? The old session reference is archived. Sign-in and provider history are kept; previous messages are not resent.": "使用新对话恢复此房间？旧会话引用将归档，登录状态和服务商历史保留；之前的消息不会重发。",
 "The old session was archived. The next send uses a new conversation; old messages are not resent.": "旧会话已归档。下次发送将使用新对话，旧消息不会重发。",
 "Cancel the task in this room? File changes are kept.": "取消此房间的任务？文件更改会保留。",
 "Start an isolated file task? Read files are sent to the team AI accounts. Results are saved to a separate Git copy, not applied to the source. No scripts or terminal.": "开始隔离文件任务？读取的文件会发送至团队 AI 账号。结果保存在独立 Git 副本中，不应用到源码。不运行脚本或终端。",
 "Allow configured owner Node tests/build scripts to execute candidate project code and configured local browser QA on this PC? Legacy QA uses a separate copy and Node permission restrictions, not a complete OS sandbox. An explicitly committed production policy uses a pinned local offline Docker container; it never falls back to host execution. Only enable for a trusted project.": "允许所有者配置的 Node 测试和构建脚本执行候选项目代码，并在本机执行已配置的浏览器 QA？旧版 QA 使用独立副本和 Node 权限限制，并非完整操作系统沙箱。明确提交的生产策略使用固定版本的本地离线 Docker 容器，绝不回退到宿主机执行。仅对可信项目启用。",
 "Start isolated project? Canonical tracked README/roadmap/architecture/specification/standards/decisions and quality documents may be sent to connected AI providers, along with file reads and dependency handoffs. Configured checks run on isolated copies; source stays unchanged unless explicitly applied after review. No AI-selected scripts or terminal.": "开始隔离项目？Git 跟踪的规范 README、路线图、架构、规格、标准、决策和质量文档可能随文件读取与依赖交接发送至已连接的 AI 服务商。配置的检查在独立副本执行；未经审查后明确应用，源码保持不变。不运行 AI 自选脚本或终端。",
 "Task completed": "任务已完成",
 "Completed": "已完成",
 "Stop failed": "停止失败",
 "Could not delete the account.": "无法删除账号。",
 "Could not save permission": "无法保存权限",
 "No newer version is available.": "暂无更新版本。",
 "Downloading update...": "正在下载更新…",
 "Operation failed": "操作失败",
 "No connected members.": "没有已连接的成员。",
 "Enter the project task.": "请输入项目任务。",
 "Open the previous room chat first.": "请先打开之前房间的聊天。",
 "Enter a skill search query.": "请输入技能搜索词。",
 "Browser control has not been taken.": "尚未接管浏览器。",
 "The send could not be verified after waiting. Do not resend until you check the original chat.": "等待后仍无法验证发送状态。请先检查原始聊天，不要重发。",
 "Session restored": "会话已恢复"
};
const noticeText=(lang,id,en)=>lang==='zh'?(ZH_MESSAGES[en]??en):lang==='en'?en:id;
function view(m,{lang='id',members=[],translate=x=>x}={}){
 const lv=level(m);if(!lv)return null;
 const en=lang==='en',raw=strip(m.text);let body=raw,member=m.member||m.who||'';
 if(!member){const n=members.find(n=>raw.startsWith(n+': '));if(n)member=n;}
 if(member&&body.startsWith(member+': '))body=body.slice(member.length+2);
 const fill=s=>s.replaceAll('{m}',member||(lang==='zh'?'此成员':en?'this member':'anggota ini')).replace(/^./,c=>c.toUpperCase());
 const work=body.match(/^Pekerjaan belum selesai:\s*([\s\S]*)$/);if(work)body=work[1].trim();
  let text='',action='',known=false;
 // A partial editor read is not proof of an account length restriction.
 if(/(?:kolom chat hanya menampilkan sebagian teks tugas|layanan memotong teks tugas karena terlalu panjang untuk akun ini)/i.test(body)){
  text=noticeText(lang,'Teks lengkap belum terlihat di kolom chat. SYNERA tidak menekan tombol kirim. Periksa chat asli.','The full text is not visible in the chat field. SYNERA did not press Send. Check the original chat.');
  return {level:'attention',text,detail:raw,action:member?'chat':'',member};
 }
 const hit=rule(body);
 if(hit){text=(noticeText(lang,hit.r[2],hit.r[3])).replace(/\$(\d)/g,(_,i)=>hit.x[i]||'');action=hit.r[4]||'';known=true;
  // A stopped task still tells why, in the same language when it is known.
  const why=lv==='attention'&&hit.x[1]&&!/\$1/.test(hit.r[2])?hit.x[1].trim():'';
  if(why&&!member){const n=members.find(n=>why.startsWith(n+': '));if(n)member=n;}
  if(why){const inner=codeOf({},why),line=inner?(noticeText(lang,CODES[inner][0],CODES[inner][1])):null;if(line){text+=' '+fill(line);action=CODES[inner][2];}/* Unmapped reasons are retained in the original detail, not appended to a translated summary. */}
 }else{
  const code=codeOf(m,body);
  if(code){text=fill(noticeText(lang,CODES[code][0],CODES[code][1]));action=CODES[code][2];known=true;}
  else{const done=/^Design Studio — (\w+)/.exec(body);
   if(done){const n=m.name;text=lang==='zh'?n+' · '+({done:'设计已完成',planned:'设计计划已就绪',blocked:'设计受阻',stopped:'已停止'}[done[1]]||done[1]):en?n+' · '+done[1]:n+' · '+({done:'desain selesai',planned:'rencana desain siap',blocked:'desain terhalang',stopped:'dihentikan'}[done[1]]||done[1]);known=true;}
   else{text=body.split('\n').map(l=>translate(l)||l).join('\n');}
  }
 }
 if(work){text=(lang==='zh'?'工作尚未完成。':en?'Work is not finished. ':'Pekerjaan belum selesai. ')+text;}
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
 return body.trim()+'\n\n'+(bad?(o?.lang==='zh'?'检查：':en?'Check: ':'Pemeriksaan: ')+m[4]:(o?.lang==='zh'?'✓ 已经 SYNERA 检查':en?'✓ Checked by SYNERA':'✓ Sudah diperiksa SYNERA'))+' · '+(none?(o?.lang==='zh'?'未更改文件':en?'no files changed':'tidak ada file yang diubah'):(o?.lang==='zh'?'已更改文件：':en?'files changed: ':'file diubah: ')+m[3]);
}
function localizeLog(text,{lang='id',members=[],translate=x=>x,code,member='',system=true}={}){
 const raw=String(text||''),body=strip(raw),en=lang==='en';
 if(!raw.trim())return {text:raw,detail:''};
 if(!system)return {text:raw,detail:''}; // actual agent/user report
 const hit=rule(body),coded=codeOf({code},body);
 if(hit||coded||/^Pekerjaan belum selesai:/.test(body)||/(?:kolom chat hanya menampilkan sebagian teks tugas|layanan memotong teks tugas karena terlalu panjang untuk akun ini)/i.test(body)){
  const v=view({name:'SYNERA Sistem',text:raw,code,member},{lang,members,translate});
  return {text:v?.text||raw,detail:v?.text!==raw?raw:''};
 }
 const t=translate(raw);
 if(t!==raw)return {text:t,detail:raw};
 // Unknown diagnostic wording must remain available, without being passed
 // off as translated text. No automatic translation of provider/file data.
 return {text:lang==='zh'?'已记录系统活动。':en?'System activity recorded.':'Aktivitas sistem tercatat.',detail:raw};
}
const UI_MESSAGES=[
 ['Gunakan percakapan ini sebagai DM? Riwayat tetap ada. Pekerjaan otomatis ruang lama akan memakai chat terpisah.','Use this conversation as a direct message? Its history is kept. Automated work in the previous room will use a separate chat.'],
 ['Percakapan DM siap. Kirim pesan seperti biasa.','Direct message is ready. Send messages as usual.'],
 ['Pastikan pesan konteks sebelumnya belum terkirim sebelum mencoba ulang. Lanjutkan?','Before retrying, confirm the previous context message was not sent. Continue?'],
 ['Mencari skill di GitHub...','Searching GitHub for skills...'],
 ['Hapus skill ini dari SYNERA?','Remove this skill from SYNERA?'],
 ['Mulai kerja dari instruksi proyek.','Start work from the project instructions.'],
 ['Jeda tugas terlebih dahulu sebelum membatalkan.','Pause the task before cancelling it.'],
 ['Catatan ditambahkan. Mulai tugas untuk mengirim ke tim.','Note added. Start the task to send it to the team.'],
 ['File tersimpan','File saved'],
 ['Bisa dilanjutkan kapan pun dari menu Anggota dan Percakapan','You can continue any time from Members and Conversations.'],
 ['Hapus grup?','Delete group?'],
 ['Gagal membuka file.','Could not open the file.'],
 ['Lampiran tugas proyek belum didukung langsung. Masukkan file ke folder proyek terlebih dahulu.','Direct project-task attachments are not supported yet. Put the file in the project folder first.'],
 ['Belum ada tugas di ruang ini.','No task in this room yet.'],
 ['Belum ada anggota.','No members yet.'],
 ['Anggota tidak ditemukan.','Member not found.'],
 ['Pulihkan sesi ruang ini dengan percakapan baru? Penunjuk sesi lama diarsipkan. Login dan histori layanan tetap tersimpan; pesan sebelumnya tidak dikirim ulang.','Restore this room with a new conversation? The old session reference is archived. Sign-in and provider history are kept; previous messages are not resent.'],
 ['Sesi lama diarsipkan. Pengiriman berikutnya menggunakan percakapan baru; pesan lama tidak dikirim ulang.','The old session was archived. The next send uses a new conversation; old messages are not resent.'],
 ['Batalkan tugas ruang ini? Perubahan file tetap ada.','Cancel the task in this room? File changes are kept.'],
 ['Mulai tugas file terisolasi? File yang dibaca dikirim ke akun AI tim. Hasil disimpan di salinan Git terpisah, tidak diterapkan ke source. Tidak ada script atau terminal.','Start an isolated file task? Read files are sent to the team AI accounts. Results are saved to a separate Git copy, not applied to the source. No scripts or terminal.'],
 ['Izinkan tes Node dan script build yang dikonfigurasi pemilik menjalankan kode kandidat proyek serta QA browser lokal yang dikonfigurasi pada PC ini? QA lama menggunakan salinan terpisah dan pembatasan izin Node, bukan sandbox OS lengkap. Kebijakan produksi yang di-commit secara eksplisit menggunakan kontainer Docker lokal offline yang dipatok; tidak pernah kembali ke eksekusi host. Aktifkan hanya untuk proyek tepercaya.','Allow configured owner Node tests/build scripts to execute candidate project code and configured local browser QA on this PC? Legacy QA uses a separate copy and Node permission restrictions, not a complete OS sandbox. An explicitly committed production policy uses a pinned local offline Docker container; it never falls back to host execution. Only enable for a trusted project.'],
 ['Mulai proyek terisolasi? README, roadmap, arsitektur, spesifikasi, standar, keputusan, dan dokumen kualitas kanonis yang dilacak Git dapat dikirim ke provider AI terhubung bersama pembacaan file dan serah terima dependensi. Pemeriksaan terkonfigurasi berjalan pada salinan terisolasi; source tetap utuh kecuali diterapkan secara eksplisit setelah review. Tidak ada script pilihan AI atau terminal.','Start isolated project? Canonical tracked README/roadmap/architecture/specification/standards/decisions and quality documents may be sent to connected AI providers, along with file reads and dependency handoffs. Configured checks run on isolated copies; source stays unchanged unless explicitly applied after review. No AI-selected scripts or terminal.'],
 ['Tugas selesai','Task completed'],
 ['Selesai','Completed'],
 ['Gagal menghentikan tugas','Stop failed'],
 ['Gagal menghapus akun.','Could not delete the account.'],
 ['Gagal simpan izin','Could not save permission'],
 ['Tidak ada versi terbaru.','No newer version is available.'],
 ['Mengunduh update...','Downloading update...'],
 ['Operasi gagal','Operation failed'],
 ['Tidak ada anggota terhubung.','No connected members.'],
 ['Isi tugas proyek.','Enter the project task.'],
 ['Buka chat ruang lama terlebih dahulu.','Open the previous room chat first.'],
 ['Isi kata pencarian skill.','Enter a skill search query.'],
 ['Browser belum dikendalikan.','Browser control has not been taken.'],
 ['Pengiriman belum terverifikasi setelah menunggu. Jangan kirim ulang sebelum memastikan keadaan di HP.','The send could not be verified after waiting. Do not resend until you check the original chat.'],
 ['Sesi dipulihkan','Session restored'],
];
function translateMessage(text,lang='id',fallback=x=>x){
 const raw=String(text??''),en=lang==='en';
 if(!raw.trim())return raw;
 // Two historical confirmation strings contain an EN/ID appendix. Select the
 // entire reviewed translation (not the short Indonesian appendix).
 for(const [id,eng] of UI_MESSAGES){
  if(raw===id||raw===eng||((eng.startsWith('Allow configured owner Node')||eng.startsWith('Start isolated project? Canonical'))&&raw.startsWith(eng+' / ')))return noticeText(lang,id,eng);
 }
 if(raw==='Stop failed')return noticeText(lang,'Gagal menghentikan tugas',raw);
 if(raw==='Session restored')return noticeText(lang,'Sesi dipulihkan',raw);
 const patterns=[
  [/^Mulai kerja otomatis di (.+?)\? Isi file yang dibaca akan diteruskan ke akun AI ruang ini\. Script npm berjalan dengan hak pengguna PC\. Gunakan proyek tepercaya\.$/,m=>'Start automated work in '+m[1]+'? Read file contents are sent to the AI accounts in this room. npm scripts run with the PC user privileges. Use a trusted project.'],
  [/^Mulai kerja otomatis di (.+?)\? Isi file yang dibaca dikirim ke layanan AI anggota\. Script berjalan dengan hak pengguna PC\. Gunakan proyek tepercaya\.$/,m=>'Start automated work in '+m[1]+'? Read file contents are sent to member AI services. Scripts run with the PC user privileges. Use a trusted project.'],
  [/^Putuskan (.+?)\? Token tersimpan di PC ini akan dihapus\.$/,m=>'Disconnect '+m[1]+'? The token stored on this PC will be deleted.'],
  [/^Merge PR #(\d+) sekarang\? Pastikan sudah ditinjau manusia atau anggota peninjau\.$/,m=>'Merge PR #'+m[1]+' now? Make sure a human or reviewer has reviewed it.'],
 ];
 if(lang==='zh'){
  let m;
  if((m=raw.match(patterns[0][0])))return '在 '+m[1]+' 中开始自动化工作？读取的文件内容会发送到此房间的 AI 账号。npm 脚本以本机用户权限运行。请使用可信项目。';
  if((m=raw.match(patterns[1][0])))return '在 '+m[1]+' 中开始自动化工作？读取的文件内容会发送至成员的 AI 服务。脚本以本机用户权限运行。请使用可信项目。';
  if((m=raw.match(patterns[2][0])))return '断开 '+m[1]+' 的连接？此电脑上保存的令牌将被删除。';
  if((m=raw.match(patterns[3][0])))return '现在合并 PR #'+m[1]+'？请确保人工或审查成员已审查。';
 }
 if(en)for(const [re,fn] of patterns){const m=raw.match(re);if(m)return fn(m);}
 const special=/(?:kolom chat hanya menampilkan sebagian teks tugas|layanan memotong teks tugas karena terlalu panjang untuk akun ini)/i;
 if(special.test(raw))return noticeText(lang,'Teks lengkap belum terlihat di kolom chat. SYNERA tidak menekan tombol kirim. Periksa chat asli.','The full text is not visible in the chat field. SYNERA did not press Send. Check the original chat.');
 return fallback(raw)||raw;
}
const api={LEVELS,CODES,level,view,isSystem,report,localizeLog,translateMessage};
if(typeof module==='object'&&module.exports)module.exports=api;else root.SYNERA_NOTICE=api;
})(typeof window==='undefined'?globalThis:window);
