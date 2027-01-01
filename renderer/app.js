'use strict';
const $=s=>s==='#app'?document.getElementById('app'):document.querySelector('#app '+s), $$=s=>[...document.querySelectorAll('#app '+s)];
const e=s=>String(s??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
const icon=(name,size='')=>'<i class="ico '+name+' '+size+'" aria-hidden="true"></i>';
const button=(label,action,ico='',cls='',attrs='')=>'<button type="button" class="btn '+cls+'" data-act="'+action+'" '+attrs+'>'+ (ico?icon(ico,'sm'):'')+e(label)+'</button>';
const ib=(ico,action,label,attrs='')=>'<button type="button" class="icon-btn" data-act="'+action+'" title="'+e(label)+'" aria-label="'+e(label)+'" '+attrs+'>'+icon(ico)+'</button>';
const badge=(s,t='')=>'<span class="badge '+t+'">'+e(s)+'</span>';
const progress=(n,t='')=>'<div class="progress" role="progressbar" aria-label="Progres" aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+n+'"><span class="'+t+'" style="width:'+n+'%"></span></div>';
const engine=window.syneraEngine, api=window.kantor;
const recoveryRooms=new Set(),stopRooms=new Set();
let firstRunShown=false,nativeOpenRoom=null,memberPerms={},team=[],groups=[],room=null,currentPage='chat',theme='professional',contextOpen=true,settingsTab='general',projectTab='board',files=[],terminalLines=[],projectStatus='Siap',projectPct=0,projectPath='',projectName='Belum ada proyek',job=null,settingState={designShots:true,designVision:true,master:false,failover:false,recovery:false,turbo:false,supervisor:true,sleep:true,rotate:true,quota:localStorage.getItem('synera-auto-usage')!=='false',notify:localStorage.getItem('synera-notify')!=='false'},sessionFiles=new Map(),drafts=new Map(),fileSeq=0,messages=new Map(),typingByRoom=new Map(),taskColumns=[],activity=[],state=null,workEdits=new Map();
window.syneraPrefs=settingState;
let automationLoaded=false;const automationPending=new Set();
async function refreshAutomationPrefs(){try{const r=await api.automationGet?.();if(r?.ok){for(const k of ['supervisor','sleep','rotate','turbo','recovery','failover','master','designShots','designVision'])settingState[k]=r.prefs[k]===true;automationLoaded=true;if(currentPage==='settings')renderPage();}}catch{}}
async function changeAutomationPref(key){if(!automationLoaded||automationPending.has(key))return;automationPending.add(key);try{const r=await api.automationSet({key,value:!settingState[key]});if(!r?.ok)throw Error(r?.error||'Unable to save preference');for(const k of ['supervisor','sleep','rotate','turbo','recovery','failover','master','designShots','designVision'])settingState[k]=r.prefs[k]===true;}catch(err){notify(String(err.message||err))}finally{automationPending.delete(key);if(currentPage==='settings')renderPage()}}
const dmContextStates=new Map();
function applyDmState(v){if(!v?.room)return;const prev=dmContextStates.get(v.room);dmContextStates.set(v.room,v);if(v.state==='context-answer'&&prev?.message!==v.message&&v.room===room){notify(v.message);if(currentPage==='chat')renderPage();}if(v.room===room){if($('#dm-context-status'))$('#dm-context-status').textContent=trText(v.message);for(const claim of $$('[data-act=claim-dm]'))claim.hidden=v.state!=='foreign';if($('#dm-inline-status')){$('#dm-inline-status').textContent=' · '+trText(dmInlineStatus(v));$('#dm-inline-status').title=trText(v.message);}}}
api.onDmContext?.(applyDmState);setInterval(async()=>{if(currentPage!=='chat'||document.hidden)return;const t=team.find(x=>x.dmRoom===room&&x.connected);if(!t)return;try{const r=await engine.syncDmContext(t.id,room,null,true);if(r?.state)applyDmState(r.state);}catch{}},1500);
function dmInlineStatus(v){return ({'result-ready':'Hasil tugas tersedia',ready:'Proyek siap',sent:'Lokal siap',work:'Tugas lokal diterima',sending:'Sinkronisasi...',waiting:'Menunggu AI',uncertain:'Konteks belum terverifikasi','work-error':'Tugas perlu tindakan','send-error':'Pesan tertahan',foreign:'Chat ruang lama',error:'Sinkronisasi gagal',none:'Pilih folder','context-answer':'Info proyek'})[v?.state]||'Folder terpilih';}
function dmContextMarkup(){const v=dmContextStates.get(room);return '<div style="margin-top:10px"><small id="dm-context-status" style="display:block;margin:0 0 6px;white-space:pre-line">'+e(v?.message||'Menyiapkan konteks proyek SYNERA.')+'</small><button type="button" class="btn primary" data-act="claim-dm" '+(v?.state==='foreign'?'':'hidden')+'>Gunakan sebagai DM</button></div>';}
function modeSelect(id,selected='auto'){return '<div class="field"><label>Jenis tugas</label><select class="select" id="'+id+'">'+[['auto','Otomatis'],['read-only','Pemeriksaan read-only'],['files','Pekerjaan file / dokumen'],...(groups.some(g=>g.id===room)?[['isolated-files','File paralel terisolasi (uji coba)']]:[]),['development','Pengembangan & validasi script'],['visual','Pengembangan & review visual']].map(([value,label])=>'<option value="'+value+'" '+(selected===value?'selected':'')+'>'+e(label)+'</option>').join('')+'</select></div>';}


// --- Theme (light/dark) + language (ID/EN) preferences, stored per PC ---
let uiMode=localStorage.getItem('synera-mode')==='dark'?'dark':'light';
let uiLang=['en','zh'].includes(localStorage.getItem('synera-lang'))?localStorage.getItem('synera-lang'):'id';
const tt=(id,en,zh)=>uiLang==='zh'?(zh??en):uiLang==='en'?en:id;
const I18N={
'Skill':'Skills','Skill terpasang':'Installed skills','Menunggu persetujuan':'Awaiting approval','Pasang skill':'Install skill','Cari di GitHub':'Search GitHub','Pasang dari tautan':'Install from link','Setujui':'Approve','Tolak':'Reject','Hapus':'Remove','Aktif':'On','Mati':'Off','Belum ada skill terpasang. Pasang folder, SKILL.md, atau ZIP skill.':'No skills installed yet. Install a skill folder, SKILL.md, or ZIP.','Skill yang cocok diambil otomatis saat tugas berjalan. Skill dari anggota, ZIP, dan pencarian menunggu persetujuan pemilik.':'Matching skills are picked automatically when a task runs. Skills from members, ZIPs, and search wait for owner approval.','Kata pencarian skill, mis. frontend design':'Skill search words, e.g. frontend design','Tautan GitHub atau ZIP skill':'GitHub link or skill ZIP','file':'files','Sumber':'Source','Skill terpasang dan aktif.':'Skill installed and active.','Skill menunggu persetujuan di menu Skill.':'Skill awaiting approval in the Skills menu.','Ringkasan':'Overview','Kanvas':'Canvas','Kanvas tim':'Team canvas','Serah terima langsung':'Live handoffs','Semua hasil':'All results','Buka hasil':'Open result','Buka chat grup':'Open group chat','bekerja barengan':'working in parallel','Geser kanvas':'Drag canvas','Klik frame untuk membuka hasil asli':'Click a frame to open the real result','Belum ada hasil':'No result yet','Menunggu tugas':'Waiting for a task','Kuota':'Quota','Meninjau':'Reviewing','Kemajuan proyek':'Project progress','Hanya anggota yang disebut yang membalas. Yang lain standby.':'Only named members reply. Others stay standby.','Design system — warna & komponen':'Design system — colors & components','Kartu radius 16, tombol utama biru, status hanya berwarna untuk makna.':'16px radius cards, blue primary button, color only for status meaning.','Hasil kerja anggota tampil di sini saat tugas berjalan.':'Member results appear here while tasks run.','Percakapan':'Conversations','Anggota':'Members','Proyek':'Project','Aktivitas':'Activity','Setelan':'Settings',
'Ruang kerja':'Workspace','Proyek aktif':'Active project','Pemilik workspace':'Workspace owner','terhubung':'connected','Aktivitas terbaru':'Recent activity','Setelan workspace':'Workspace settings',
'Ringkasan workspace':'Workspace overview','Pantau kerja tim, kuota akun, dan proyek dari satu tempat.':'Monitor team work, account quota, and projects in one place.','Mulai proyek':'Start project','Anggota aktif':'Active members','Akun terhubung':'Connected accounts','Sedang bekerja':'Working now','Bekerja':'Working','Tugas dalam proses':'Tasks in progress','Tugas selesai':'Tasks completed','Pemeriksaan lulus':'Checks passed','PROYEK AKTIF':'ACTIVE PROJECT','Pilih folder dan masukkan tugas proyek':'Choose a folder and enter a project task','Progres terverifikasi':'Verified progress','Buka proyek':'Open project','Tugas tim':'Team tasks','Lihat semua':'View all','Selesai':'Done','Koneksi tim':'Team connections','Kelola':'Manage','Aktivitas terakhir':'Recent activity','Belum ada aktivitas':'No activity yet','Log pekerjaan akan tampil di sini':'Work logs will appear here',
'Siap':'Ready','Dijeda':'Paused','Perlu tindakan':'Needs action','Dibatalkan':'Cancelled','Belum ada proyek':'No project yet','Anda':'You','Sistem':'System','Hari ini':'Today','Belum ada percakapan. Kirim pesan untuk memulai.':'No conversation yet. Send a message to start.','Kirim':'Send','Konteks ruang terpisah':'Separate room context','Enter untuk kirim · Shift+Enter baris baru':'Enter to send · Shift+Enter for a new line','Grup':'Groups','Pesan pribadi':'Direct messages','Buat grup baru':'Create new group','Buat grup':'Create group','Cari grup atau anggota':'Search groups or members','anggota':'members','Proyek tim':'Team project','Reset chat':'Reset chat','Kerjakan proyek':'Work on project','Buka chat asli':'Open native chat','Buka tab':'Open tab','Mengerjakan':'Working','Menunggu bantuan':'Waiting for help','Selesai':'Done','Diambil alih pemilik':'Taken over by owner','Kembalikan ke anggota':'Hand back to member','Pratinjau halaman belum tersedia':'Page preview not available yet','Kembali ke chat SYNERA':'Back to SYNERA chat','Chat asli':'Native chat','Belum ada grup. Buat grup dan pilih anggotanya sendiri.':'No groups yet. Create a group and choose its members yourself.','Buat grup dan pilih anggota sendiri.':'Create a group and choose members yourself.','Login untuk membuka chat asli.':'Sign in to open the native chat.','3. Buat grup sendiri':'3. Create your own group','Tidak ada grup bawaan. Buat grup, pilih anggota dan perannya, lalu pilih folder proyek.':'There is no built-in group. Create a group, choose members and roles, then choose a project folder.','Buat grup':'Create group','Riwayat SYNERA lokal':'Local SYNERA history','Pulihkan tampilan chat':'Restore chat view','Panel ruang kerja':'Workspace panel','Pengaturan ruang':'Room settings','Ketik pesan atau @nama anggota…':'Type a message or @member name…','Panggil anggota':'Mention a member','Lampirkan file':'Attach file','Pilih gambar':'Choose image','Ke pesan terbaru':'Jump to latest message','@semuanya':'@everyone','Seluruh anggota grup ini':'All members of this group','Pilih anggota':'Choose a member','Anggota ruang':'Room members','Proyek ruang':'Room project','Folder belum dipilih':'No folder selected','Pengawas':'Supervisor','Aktif':'Active','Nonaktif':'Inactive','Pantau anggota idle dan hasil tugas.':'Watch idle members and task results.','Pengawasan otomatis dihentikan.':'Automatic supervision is off.','Review sebelum selesai':'Review before done','Bukti sesuai jenis tugas':'Evidence matched to task type','Gunakan sebagai DM':'Use as DM','Menyiapkan konteks proyek SYNERA.':'Preparing the project link in the native AI chat.','Hasil tugas tersedia':'Task result available','Proyek siap':'Project ready','Lokal siap':'Local ready','Tugas lokal diterima':'Local task accepted','Sinkronisasi...':'Syncing...','Menunggu AI':'Waiting for AI','Konteks belum terverifikasi':'Context not verified yet','Pesan tertahan':'Message held','Chat ruang lama':'Old room chat','Sinkronisasi gagal':'Sync failed','Pilih folder':'Choose folder','Info proyek':'Project info','Folder terpilih':'Folder selected','Koneksi mesin proyek lokal':'Local project engine connection','Lampiran diteruskan':'Forwarded attachments','Simpan':'Save','Buang':'Discard','Simpan lalu lampirkan langsung di chat layanan.':'Save it, then attach it directly in the service chat.','Pilih anggota untuk membuka percakapan.':'Choose a member to open a conversation.','Login akun untuk membuka chat asli.':'Sign in to open the native chat.','Coba lagi':'Try again',
'Anggota AI':'AI Members','Kelola akun, peran, dan penggunaan kuota.':'Manage accounts, roles, and quota usage.','Refresh kuota':'Refresh quota','Tambah anggota':'Add member','Terhubung':'Connected','Belum login':'Not signed in','Sisa kuota':'Remaining quota','Segarkan kuota':'Refresh quota','Kuota belum tersedia dari akun ini.':'Quota is not available from this account.','Login untuk melihat kuota akun.':'Sign in to see account quota.','Diperbarui':'Updated','Kuota belum diperbarui':'Quota not updated yet','Menunggu login':'Waiting for sign-in','Hapus akun':'Remove account','Pengaturan':'Settings','Izin kendali PC':'PC control permission','Folder proyek':'Project folder','Penuh':'Full','Chat saja':'Chat only','Folder proyek tertentu (default aman)':'Specific project folder (safe default)','Penuh — pegang PC seperti pemilik':'Full — control the PC like the owner','Chat saja — tanpa kendali PC':'Chat only — no PC control','Izinkan file sensitif (.env/.ssh) — hanya izin penuh':'Allow sensitive files (.env/.ssh) — full permission only','Simpan izin':'Save permission','Pilih foto':'Choose photo','Hapus foto':'Remove photo','Opsional · JPG atau PNG, maks. 10 MB':'Optional · JPG or PNG, max 10 MB','Informasi akun':'Account info','Peran':'Role','Layanan AI':'AI service','Tutup':'Close',
'Workspace lokal terpisah untuk setiap grup dan DM.':'Separate local workspace for each group and DM.','Pilih folder':'Choose folder','Ganti ruang':'Switch room','Belum ada folder dipilih':'No folder selected yet','Jeda':'Pause','Lanjutkan':'Resume','Batalkan':'Cancel','Papan pekerjaan':'Work board','Tambah tugas':'Add task','Antrean':'Queued','Dikerjakan':'In progress','Instruksi proyek':'Project instructions','Otomatis':'Automatic','Tujuan pekerjaan':'Work goal','Jelaskan pekerjaan yang harus diselesaikan...':'Describe the work to be completed...','Jenis tugas':'Task type','Pemeriksaan read-only':'Read-only check','Pekerjaan file / dokumen':'File / document work','Pengembangan & validasi script':'Development & script validation','Pengembangan & review visual':'Development & visual review','URL preview':'Preview URL','Peninjau':'Reviewer','Mulai kerja tim':'Start team work','Mulai kerja pribadi':'Start personal work','Opsi kerja':'Work options','Review visual':'Visual review','Belum ada screenshot QA':'No QA screenshot yet','Hasil review localhost akan muncul di sini.':'Localhost review results will appear here.','Belum ada peninjau':'No reviewer yet','Terverifikasi':'Verified','Perlu review':'Needs review','Lihat hasil':'View result','Minta revisi':'Request revision','Log pengawasan':'Supervisor log',
'Log perintah dan hasil kerja ruang ini. Perintah dijalankan anggota AI, bukan ketik manual.':'Command and result log for this room. Commands are run by AI members, not typed manually.','Bersihkan tampilan':'Clear view','Hentikan proses':'Stop process','Log perintah & hasil':'Command & result log','Belum ada log pekerjaan di ruang ini.':'No work log in this room yet.','Bukti pemeriksaan':'Check evidence','Pemeriksaan':'Check','Lulus':'Passed','Belum ada bukti pemeriksaan.':'No check evidence yet.','Belum ada aktivitas ·':'No activity yet ·',
'Pengaturan sistem dan preferensi SYNERA.':'SYNERA system settings and preferences.','Umum':'General','Otomatisasi':'Automation','Akun & keamanan':'Accounts & security','Tentang & update':'About & updates','Tampilan aplikasi':'App appearance','Konsep visual':'Visual concept','Pilih tampilan yang akan digunakan.':'Choose the appearance to use.','Pembaruan kuota otomatis':'Automatic quota updates','Segarkan data kuota saat halaman anggota terbuka.':'Refresh quota data when the members page opens.','Pemberitahuan aktivitas':'Activity notifications','Tampilkan aktivitas anggota dan hasil tugas.':'Show member activity and task results.','Penyimpanan lokal':'Local storage','Data workspace':'Workspace data','Profil, proyek, percakapan, dan pengaturan disimpan di PC.':'Profiles, projects, conversations, and settings are stored on this PC.','Data aplikasi':'App data','Data Kantor AI tetap tersimpan aman di lokasi lama.':'Kantor AI data remains safely stored in its previous location.','Buka pengelolaan akun':'Open account management','Otomatisasi kerja':'Work automation','Turbo & persetujuan otomatis':'Turbo & automatic approval','Otomatis untuk operasi yang diizinkan dalam folder proyek.':'Automatic for allowed operations inside the project folder.','Pengawas tugas':'Task supervisor','Tindak lanjuti anggota yang idle ketika tugas masih aktif.':'Follow up idle members while a task is still active.','Pindah konteks otomatis':'Automatic context switch','Gunakan ringkasan serah-terima saat konteks penuh.':'Use a handover summary when context is full.','Mode hemat':'Saver mode','Istirahatkan browser anggota yang standby.':'Rest standby member browsers.','Diatur oleh engine saat ini':'Currently managed by the engine','Akun dan keamanan':'Accounts and security','Profil anggota terisolasi':'Isolated member profiles','Session browser per akun, login manual.':'Per-account browser session, manual sign-in.','Pengelola akun AI':'AI account manager','Tambah, ubah, hapus, dan login akun.':'Add, edit, remove, and sign in accounts.','Versi aplikasi':'App version','Versi aplikasi terpasang.':'Installed app version.','Cek pembaruan':'Check for updates','Update tersedia':'Update available','Update sekarang':'Update now','Aktivitas terbaru':'Latest activity','Versi baru SYNERA tersedia. Update dipasang otomatis tanpa menu setup, aplikasi keluar dan masuk lagi, data tetap utuh.':'A new SYNERA version is available. The update installs automatically with no setup screens; the app restarts and your data stays intact.','Mengunduh update...':'Downloading update...','Update gagal':'Update failed','Tidak ada versi terbaru.':'No newer version available.','Nanti saja':'Later',
'Selamat datang di SYNERA':'Welcome to SYNERA','Tiga langkah, semua bisa dilewati dan dilanjutkan dari Setelan.':'Three steps, all skippable and resumable from Settings.','1. Tambah anggota pertama':'1. Add your first member','Pilih layanan Muse, ChatGPT, Gemini, atau Claude, lalu login manual di jendela anggota. Password tidak disimpan aplikasi.':'Choose Muse, ChatGPT, Gemini, or Claude, then sign in manually in the member window. Passwords are never stored by the app.','2. Pilih folder proyek lokal':'2. Choose a local project folder','Anggota bekerja langsung di folder proyek PC ini. Chat bersih tanpa kata tambahan; SYNERA mengenali proyek secara internal.':'Members work directly in this PC project folder. Chat stays clean with no added words; SYNERA recognises the project internally.','Lewati dulu':'Skip for now','Tidak ada grup bawaan. Buat grup, pilih anggota dan perannya, lalu pilih folder proyek. Semua jalan langsung di PC ini, tanpa kode pasangan.':'There is no built-in group. Create a group, choose its members and roles, then choose a project folder. Everything runs on this PC, without a pairing code.','Pengaturan grup':'Group settings','Nama grup':'Group name','Anggota grup':'Group members','Hapus grup':'Delete group','Simpan':'Save','Batal':'Cancel','Pengaturan anggota':'Member settings','Nama anggota':'Member name','Login manual; password tidak disimpan aplikasi.':'Manual sign-in; passwords are never stored by the app.','Hapus anggota':'Remove member','Tambah grup':'Add group','Pengaturan anggota':'Member settings','Buka akun ruang':'Open room account','Pilih ruang proyek':'Choose project room','Ruang':'Room','Pilih':'Choose','Tambah tugas':'Add task','Instruksi':'Instruction','Tambahkan':'Add','Opsi kerja':'Work options','Server preview':'Preview server','Sudah berjalan / tidak perlu':'Already running / not needed','Commit lokal otomatis':'Automatic local commit','Push dan buat PR otomatis setelah review lulus':'Push and create PR automatically after review passes','Merge PR otomatis setelah review lulus':'Merge PR automatically after review passes','Izinkan AI menjalankan perintah sistem dengan hak akun Windows saya':'Allow AI to run system commands with my Windows account rights','Catatan QA':'QA note','Tambahkan ke instruksi':'Add to instruction','Explorer proyek':'Project explorer','Gambar':'Image','Teruskan lampiran':'Forward attachment','Teruskan':'Forward','Kerjakan proyek':'Work on project','Folder proyek lokal':'Local project folder','Mulai kerja':'Start work','Pilih folder untuk menghubungkan konteks. Instruksi lokal bisa dikirim lewat DM atau tombol Mulai kerja.':'Choose a folder to link context. Local instructions can be sent via DM or the Start work button.','Riwayat SYNERA sebelumnya':'Previous SYNERA history','Belum ada riwayat custom sebelumnya.':'No previous custom history.',
'Belum ada folder proyek yang terhubung ke ruang ini. Pilih folder melalui Kerjakan proyek atau menu Proyek.':'No project folder is linked to this room yet. Choose a folder via Work on project or the Project menu.','Proyek terpilih:':'Selected project:','Folder PC:':'PC folder:','Status:':'Status:','Info ini dari data internal SYNERA; pesan bos tidak diteruskan ke anggota.':'This info comes from SYNERA internal data; your message was not forwarded to the member.','Belum ada tugas aktif':'No active task','Mingguan':'Weekly','Saat ini':'Current','Bulanan':'Monthly','Token tambahan':'Extra tokens','Harian':'Daily'
};
Object.assign(I18N,{'File paralel terisolasi (uji coba)':'Isolated parallel files (preview)','Terintegrasi (salinan)':'Integrated (copy)','Siap ditinjau pemilik':'Ready for owner review','Batas worker paralel':'Parallel worker limit','Progres integrasi salinan':'Copy integration progress','Mode isolasi hanya bekerja pada salinan Git bersih. Source asli tidak digabung atau diubah otomatis.':'Isolation uses a clean Git snapshot. Original source is not merged or changed automatically.','Hasil isolasi':'Isolated result','Revisi integrasi':'Integration revision','Pemeriksaan struktur saja; belum ada pengujian fungsi/build atau penerapan ke source.':'Structural checks only; no functional/build tests or promotion to source.','Menyiapkan pekerjaan terisolasi…':'Preparing isolated work…','Mengerjakan tugas terisolasi…':'Working on isolated task…','Menunggu review':'Awaiting review','Terhalang':'Blocked','Gagal':'Failed','Status belum diketahui':'Unknown status','Lihat detail':'View details','Detail pekerjaan':'Task details','Belum ada laporan':'No report yet','Tidak diperlukan':'Not required','Belum terverifikasi':'Not verified','Tidak ada review visual untuk jenis tugas ini.':'Visual review is not required for this task type.','Review localhost':'Localhost review','Buka pratinjau':'Open preview','Buka browser':'Open browser','Kontrol browser':'Control browser','Salin jawaban':'Copy response','Memulihkan koneksi…':'Reconnecting…','Mengaktifkan koneksi…':'Activating connection…','Membuka halaman…':'Opening page…','Memeriksa…':'Checking…','Mencari…':'Searching…','Membaca…':'Reading…','Sedang bekerja…':'Working…','Menunggu proses provider…':'Waiting for provider…','Status pekerjaan provider belum terverifikasi…':'Provider activity not verified…','Memverifikasi balasan…':'Verifying response…','Tugas perlu tindakan':'Task needs action','Gambar':'Image','Bukti aktual':'Actual evidence','Lihat log lengkap':'View full log'});
const I18N_ZH={
 'Skill':'技能',
 'Skill terpasang':'已安装技能',
 'Menunggu persetujuan':'等待批准',
 'Pasang skill':'安装技能',
 'Cari di GitHub':'在 GitHub 搜索',
 'Pasang dari tautan':'从链接安装',
 'Setujui':'批准',
 'Tolak':'拒绝',
 'Hapus':'移除',
 'Aktif':'已启用',
 'Mati':'关闭',
 'Belum ada skill terpasang. Pasang folder, SKILL.md, atau ZIP skill.':'尚未安装技能。可安装技能文件夹、SKILL.md 或 ZIP。',
 'Skill yang cocok diambil otomatis saat tugas berjalan. Skill dari anggota, ZIP, dan pencarian menunggu persetujuan pemilik.':'任务运行时会自动选取匹配的技能。来自成员、ZIP 和搜索的技能需等待所有者批准。',
 'Kata pencarian skill, mis. frontend design':'技能搜索词，如 frontend design',
 'Tautan GitHub atau ZIP skill':'GitHub 链接或技能 ZIP',
 'file':'文件',
 'Sumber':'来源',
 'Skill terpasang dan aktif.':'技能已安装并启用。',
 'Skill menunggu persetujuan di menu Skill.':'技能正在技能菜单中等待批准。',
 'Ringkasan':'概览',
 'Kanvas':'画布',
 'Kanvas tim':'团队画布',
 'Serah terima langsung':'实时交接',
 'Semua hasil':'全部结果',
 'Buka hasil':'打开结果',
 'Buka chat grup':'打开群组聊天',
 'bekerja barengan':'并行工作中',
 'Geser kanvas':'拖动画布',
 'Klik frame untuk membuka hasil asli':'点击画框打开真实结果',
 'Belum ada hasil':'暂无结果',
 'Menunggu tugas':'等待任务',
 'Kuota':'额度',
 'Meninjau':'审查中',
 'Kemajuan proyek':'项目进度',
 'Hanya anggota yang disebut yang membalas. Yang lain standby.':'只有被点名的成员会回复，其他成员待命。',
 'Design system — warna & komponen':'设计系统 — 颜色与组件',
 'Kartu radius 16, tombol utama biru, status hanya berwarna untuk makna.':'16px 圆角卡片、蓝色主按钮、颜色仅用于状态含义。',
 'Hasil kerja anggota tampil di sini saat tugas berjalan.':'任务运行时，成员结果会显示在这里。',
 'Percakapan':'对话',
 'Anggota':'成员',
 'Proyek':'项目',
 'Aktivitas':'活动',
 'Setelan':'设置',
 'Ruang kerja':'工作区',
 'Proyek aktif':'当前项目',
 'Pemilik workspace':'工作区所有者',
 'terhubung':'已连接',
 'Aktivitas terbaru':'最新活动',
 'Setelan workspace':'工作区设置',
 'Ringkasan workspace':'工作区概览',
 'Pantau kerja tim, kuota akun, dan proyek dari satu tempat.':'在一个地方监控团队工作、账号额度和项目。',
 'Mulai proyek':'开始项目',
 'Anggota aktif':'活跃成员',
 'Akun terhubung':'已连接账号',
 'Sedang bekerja':'正在工作',
 'Bekerja':'工作中',
 'Tugas dalam proses':'进行中的任务',
 'Tugas selesai':'已完成任务',
 'Pemeriksaan lulus':'检查已通过',
 'PROYEK AKTIF':'当前项目',
 'Pilih folder dan masukkan tugas proyek':'选择文件夹并输入项目任务',
 'Progres terverifikasi':'已验证进度',
 'Buka proyek':'打开项目',
 'Tugas tim':'团队任务',
 'Lihat semua':'查看全部',
 'Selesai':'已完成',
 'Koneksi tim':'团队连接',
 'Kelola':'管理',
 'Aktivitas terakhir':'最近活动',
 'Belum ada aktivitas':'暂无活动',
 'Log pekerjaan akan tampil di sini':'工作日志将显示在这里',
 'Siap':'就绪',
 'Dijeda':'已暂停',
 'Perlu tindakan':'需要处理',
 'Dibatalkan':'已取消',
 'Belum ada proyek':'尚无项目',
 'Anda':'你',
 'Sistem':'系统',
 'Hari ini':'今天',
 'Belum ada percakapan. Kirim pesan untuk memulai.':'暂无对话。发送消息开始。',
 'Kirim':'发送',
 'Konteks ruang terpisah':'房间上下文相互独立',
 'Enter untuk kirim · Shift+Enter baris baru':'Enter 发送 · Shift+Enter 换行',
 'Grup':'群组',
 'Pesan pribadi':'私信',
 'Buat grup baru':'创建新群组',
 'Buat grup':'创建群组',
 'Cari grup atau anggota':'搜索群组或成员',
 'anggota':'成员',
 'Proyek tim':'团队项目',
 'Reset chat':'重置聊天',
 'Kerjakan proyek':'开始项目工作',
 'Buka chat asli':'打开原生聊天',
 'Buka tab':'打开标签页',
 'Mengerjakan':'处理中',
 'Menunggu bantuan':'等待协助',
 'Diambil alih pemilik':'已被所有者接管',
 'Kembalikan ke anggota':'交还给成员',
 'Pratinjau halaman belum tersedia':'页面预览尚不可用',
 'Kembali ke chat SYNERA':'返回 SYNERA 聊天',
 'Chat asli':'原生聊天',
 'Belum ada grup. Buat grup dan pilih anggotanya sendiri.':'尚无群组。创建群组并自行选择成员。',
 'Buat grup dan pilih anggota sendiri.':'创建群组并自行选择成员。',
 'Login untuk membuka chat asli.':'登录以打开原生聊天。',
 '3. Buat grup sendiri':'3. 创建你自己的群组',
 'Tidak ada grup bawaan. Buat grup, pilih anggota dan perannya, lalu pilih folder proyek.':'没有内置群组。创建群组、选择成员和角色，然后选择项目文件夹。',
 'Riwayat SYNERA lokal':'本地 SYNERA 历史',
 'Pulihkan tampilan chat':'恢复聊天视图',
 'Panel ruang kerja':'工作区面板',
 'Pengaturan ruang':'房间设置',
 'Ketik pesan atau @nama anggota…':'输入消息或 @成员名…',
 'Panggil anggota':'提及成员',
 'Lampirkan file':'附加文件',
 'Pilih gambar':'选择图片',
 'Ke pesan terbaru':'跳到最新消息',
 '@semuanya':'@所有人',
 'Seluruh anggota grup ini':'本群组全部成员',
 'Pilih anggota':'选择成员',
 'Anggota ruang':'房间成员',
 'Proyek ruang':'房间项目',
 'Folder belum dipilih':'未选择文件夹',
 'Pengawas':'监督者',
 'Nonaktif':'未启用',
 'Pantau anggota idle dan hasil tugas.':'监控空闲成员和任务结果。',
 'Pengawasan otomatis dihentikan.':'自动监督已关闭。',
 'Review sebelum selesai':'完成前审查',
 'Bukti sesuai jenis tugas':'与任务类型匹配的证据',
 'Gunakan sebagai DM':'用作私信',
 'Menyiapkan konteks proyek SYNERA.':'正在准备原生 AI 聊天中的项目关联。',
 'Hasil tugas tersedia':'任务结果可用',
 'Proyek siap':'项目就绪',
 'Lokal siap':'本地就绪',
 'Tugas lokal diterima':'本地任务已接受',
 'Sinkronisasi...':'同步中...',
 'Menunggu AI':'等待 AI',
 'Konteks belum terverifikasi':'上下文尚未验证',
 'Pesan tertahan':'消息已暂留',
 'Chat ruang lama':'旧房间聊天',
 'Sinkronisasi gagal':'同步失败',
 'Pilih folder':'选择文件夹',
 'Info proyek':'项目信息',
 'Folder terpilih':'已选择文件夹',
 'Koneksi mesin proyek lokal':'本地项目引擎连接',
 'Lampiran diteruskan':'转发的附件',
 'Simpan':'保存',
 'Buang':'丢弃',
 'Simpan lalu lampirkan langsung di chat layanan.':'保存后，直接在服务聊天中附加。',
 'Pilih anggota untuk membuka percakapan.':'选择成员以打开对话。',
 'Login akun untuk membuka chat asli.':'登录以打开原生聊天。',
 'Coba lagi':'重试',
 'Anggota AI':'AI 成员',
 'Kelola akun, peran, dan penggunaan kuota.':'管理账号、角色和额度用量。',
 'Refresh kuota':'刷新额度',
 'Tambah anggota':'添加成员',
 'Terhubung':'已连接',
 'Belum login':'未登录',
 'Sisa kuota':'剩余额度',
 'Segarkan kuota':'刷新额度',
 'Kuota belum tersedia dari akun ini.':'此账号暂无额度信息。',
 'Login untuk melihat kuota akun.':'登录以查看账号额度。',
 'Diperbarui':'已更新',
 'Kuota belum diperbarui':'额度尚未更新',
 'Menunggu login':'等待登录',
 'Hapus akun':'移除账号',
 'Pengaturan':'设置',
 'Izin kendali PC':'PC 控制权限',
 'Folder proyek':'项目文件夹',
 'Penuh':'完全',
 'Chat saja':'仅聊天',
 'Folder proyek tertentu (default aman)':'指定项目文件夹（安全默认）',
 'Penuh — pegang PC seperti pemilik':'完全 — 像所有者一样控制 PC',
 'Chat saja — tanpa kendali PC':'仅聊天 — 无 PC 控制',
 'Izinkan file sensitif (.env/.ssh) — hanya izin penuh':'允许敏感文件 (.env/.ssh) — 仅限完全权限',
 'Simpan izin':'保存权限',
 'Pilih foto':'选择照片',
 'Hapus foto':'移除照片',
 'Opsional · JPG atau PNG, maks. 10 MB':'可选 · JPG 或 PNG，最大 10 MB',
 'Informasi akun':'账号信息',
 'Peran':'角色',
 'Layanan AI':'AI 服务',
 'Tutup':'关闭',
 'Workspace lokal terpisah untuk setiap grup dan DM.':'每个群组和私信都有独立的本地工作区。',
 'Ganti ruang':'切换房间',
 'Belum ada folder dipilih':'尚未选择文件夹',
 'Jeda':'暂停',
 'Lanjutkan':'继续',
 'Batalkan':'取消',
 'Papan pekerjaan':'工作看板',
 'Tambah tugas':'添加任务',
 'Antrean':'排队中',
 'Dikerjakan':'进行中',
 'Instruksi proyek':'项目指令',
 'Otomatis':'自动',
 'Tujuan pekerjaan':'工作目标',
 'Jelaskan pekerjaan yang harus diselesaikan...':'描述需要完成的工作...',
 'Jenis tugas':'任务类型',
 'Pemeriksaan read-only':'只读检查',
 'Pekerjaan file / dokumen':'文件 / 文档工作',
 'Pengembangan & validasi script':'开发与脚本验证',
 'Pengembangan & review visual':'开发与视觉审查',
 'URL preview':'预览 URL',
 'Peninjau':'审查者',
 'Mulai kerja tim':'开始团队工作',
 'Mulai kerja pribadi':'开始个人工作',
 'Opsi kerja':'工作选项',
 'Review visual':'视觉审查',
 'Belum ada screenshot QA':'尚无 QA 截图',
 'Hasil review localhost akan muncul di sini.':'Localhost 审查结果将显示在这里。',
 'Belum ada peninjau':'尚无审查者',
 'Terverifikasi':'已验证',
 'Perlu review':'需要审查',
 'Lihat hasil':'查看结果',
 'Minta revisi':'请求修改',
 'Log pengawasan':'监督日志',
 'Log perintah dan hasil kerja ruang ini. Perintah dijalankan anggota AI, bukan ketik manual.':'本房间的命令与结果日志。命令由 AI 成员运行，而非手动输入。',
 'Bersihkan tampilan':'清除视图',
 'Hentikan proses':'停止进程',
 'Log perintah & hasil':'命令与结果日志',
 'Belum ada log pekerjaan di ruang ini.':'本房间尚无工作日志。',
 'Bukti pemeriksaan':'检查证据',
 'Pemeriksaan':'检查',
 'Lulus':'已通过',
 'Belum ada bukti pemeriksaan.':'尚无检查证据。',
 'Belum ada aktivitas ·':'暂无活动 ·',
 'Pengaturan sistem dan preferensi SYNERA.':'SYNERA 系统设置与偏好。',
 'Umum':'通用',
 'Otomatisasi':'自动化',
 'Akun & keamanan':'账号与安全',
 'Tentang & update':'关于与更新',
 'Tampilan aplikasi':'应用外观',
 'Konsep visual':'视觉概念',
 'Pilih tampilan yang akan digunakan.':'选择要使用的外观。',
 'Pembaruan kuota otomatis':'自动更新额度',
 'Segarkan data kuota saat halaman anggota terbuka.':'打开成员页面时刷新额度数据。',
 'Pemberitahuan aktivitas':'活动通知',
 'Tampilkan aktivitas anggota dan hasil tugas.':'显示成员活动和任务结果。',
 'Penyimpanan lokal':'本地存储',
 'Data workspace':'工作区数据',
 'Profil, proyek, percakapan, dan pengaturan disimpan di PC.':'个人资料、项目、对话和设置保存在此 PC 上。',
 'Data aplikasi':'应用数据',
 'Data Kantor AI tetap tersimpan aman di lokasi lama.':'Kantor AI 数据仍安全保存在原位置。',
 'Buka pengelolaan akun':'打开账号管理',
 'Otomatisasi kerja':'工作自动化',
 'Turbo & persetujuan otomatis':'Turbo 与自动批准',
 'Otomatis untuk operasi yang diizinkan dalam folder proyek.':'自动执行项目文件夹内允许的操作。',
 'Pengawas tugas':'任务监督者',
 'Tindak lanjuti anggota yang idle ketika tugas masih aktif.':'任务仍在进行时跟进空闲成员。',
 'Pindah konteks otomatis':'自动切换上下文',
 'Gunakan ringkasan serah-terima saat konteks penuh.':'上下文已满时使用交接摘要。',
 'Mode hemat':'省电模式',
 'Istirahatkan browser anggota yang standby.':'让待命成员的浏览器休眠。',
 'Diatur oleh engine saat ini':'目前由引擎管理',
 'Akun dan keamanan':'账号与安全',
 'Profil anggota terisolasi':'隔离的成员资料',
 'Session browser per akun, login manual.':'每个账号独立浏览器会话，手动登录。',
 'Pengelola akun AI':'AI 账号管理器',
 'Tambah, ubah, hapus, dan login akun.':'添加、编辑、移除账号并登录。',
 'Versi aplikasi':'应用版本',
 'Versi aplikasi terpasang.':'已安装的应用版本。',
 'Cek pembaruan':'检查更新',
 'Update tersedia':'有可用更新',
 'Update sekarang':'立即更新',
 'Versi baru SYNERA tersedia. Update dipasang otomatis tanpa menu setup, aplikasi keluar dan masuk lagi, data tetap utuh.':'有新版 SYNERA 可用。更新将自动安装，无需设置界面；应用会重启，数据保持完整。',
 'Mengunduh update...':'正在下载更新...',
 'Update gagal':'更新失败',
 'Tidak ada versi terbaru.':'没有更新的版本。',
 'Nanti saja':'稍后',
 'Selamat datang di SYNERA':'欢迎使用 SYNERA',
 'Tiga langkah, semua bisa dilewati dan dilanjutkan dari Setelan.':'三个步骤，均可跳过并从设置继续。',
 '1. Tambah anggota pertama':'1. 添加你的第一位成员',
 'Pilih layanan Muse, ChatGPT, Gemini, atau Claude, lalu login manual di jendela anggota. Password tidak disimpan aplikasi.':'选择 Muse、ChatGPT、Gemini 或 Claude，然后在成员窗口手动登录。应用绝不保存密码。',
 '2. Pilih folder proyek lokal':'2. 选择本地项目文件夹',
 'Anggota bekerja langsung di folder proyek PC ini. Chat bersih tanpa kata tambahan; SYNERA mengenali proyek secara internal.':'成员直接在此 PC 的项目文件夹中工作。聊天保持干净，不添加额外文字；SYNERA 会在内部识别项目。',
 'Lewati dulu':'暂时跳过',
 'Pengaturan grup':'群组设置',
 'Nama grup':'群组名称',
 'Anggota grup':'群组成员',
 'Hapus grup':'删除群组',
 'Batal':'取消',
 'Pengaturan anggota':'成员设置',
 'Nama anggota':'成员名称',
 'Login manual; password tidak disimpan aplikasi.':'手动登录；应用绝不保存密码。',
 'Hapus anggota':'移除成员',
 'Tambah grup':'添加群组',
 'Buka akun ruang':'打开房间账号',
 'Pilih ruang proyek':'选择项目房间',
 'Ruang':'房间',
 'Pilih':'选择',
 'Instruksi':'指令',
 'Tambahkan':'添加',
 'Server preview':'预览服务器',
 'Sudah berjalan / tidak perlu':'已在运行 / 不需要',
 'Commit lokal otomatis':'自动本地提交',
 'Push dan buat PR otomatis setelah review lulus':'审查通过后自动推送并创建 PR',
 'Merge PR otomatis setelah review lulus':'审查通过后自动合并 PR',
 'Izinkan AI menjalankan perintah sistem dengan hak akun Windows saya':'允许 AI 以我的 Windows 账号权限运行系统命令',
 'Catatan QA':'QA 备注',
 'Tambahkan ke instruksi':'添加到指令',
 'Explorer proyek':'项目浏览器',
 'Gambar':'图片',
 'Teruskan lampiran':'转发附件',
 'Teruskan':'转发',
 'Folder proyek lokal':'本地项目文件夹',
 'Mulai kerja':'开始工作',
 'Pilih folder untuk menghubungkan konteks. Instruksi lokal bisa dikirim lewat DM atau tombol Mulai kerja.':'选择文件夹以关联上下文。本地指令可通过私信或“开始工作”按钮发送。',
 'Riwayat SYNERA sebelumnya':'之前的 SYNERA 历史',
 'Belum ada riwayat custom sebelumnya.':'没有之前的自定义历史。',
 'Belum ada folder proyek yang terhubung ke ruang ini. Pilih folder melalui Kerjakan proyek atau menu Proyek.':'本房间尚未关联项目文件夹。通过“开始项目工作”或项目菜单选择文件夹。',
 'Proyek terpilih:':'已选项目：',
 'Folder PC:':'PC 文件夹：',
 'Status:':'状态：',
 'Info ini dari data internal SYNERA; pesan bos tidak diteruskan ke anggota.':'此信息来自 SYNERA 内部数据；你的消息未转发给成员。',
 'Belum ada tugas aktif':'没有进行中的任务',
 'Mingguan':'每周',
 'Saat ini':'当前',
 'Bulanan':'每月',
 'Token tambahan':'额外 token',
 'Harian':'每日',
 'File paralel terisolasi (uji coba)':'隔离并行文件（预览）',
 'Terintegrasi (salinan)':'已集成（副本）',
 'Siap ditinjau pemilik':'等待所有者审查',
 'Batas worker paralel':'并行 worker 上限',
 'Progres integrasi salinan':'副本集成进度',
 'Mode isolasi hanya bekerja pada salinan Git bersih. Source asli tidak digabung atau diubah otomatis.':'隔离使用干净的 Git 快照。原始源码不会被自动合并或修改。',
 'Hasil isolasi':'隔离结果',
 'Revisi integrasi':'集成版本',
 'Pemeriksaan struktur saja; belum ada pengujian fungsi/build atau penerapan ke source.':'仅结构检查；尚未进行功能/build 测试，也未应用到源码。',
 'Menyiapkan pekerjaan terisolasi…':'正在准备隔离工作…',
 'Mengerjakan tugas terisolasi…':'正在处理隔离任务…',
 'Menunggu review':'等待审查',
 'Terhalang':'已阻塞',
 'Gagal':'失败',
 'Status belum diketahui':'状态未知',
 'Lihat detail':'查看详情',
 'Detail pekerjaan':'任务详情',
 'Belum ada laporan':'尚无报告',
 'Tidak diperlukan':'不需要',
 'Belum terverifikasi':'未验证',
 'Tidak ada review visual untuk jenis tugas ini.':'此任务类型不需要视觉审查。',
 'Review localhost':'Localhost 审查',
 'Buka pratinjau':'打开预览',
 'Buka browser':'打开浏览器',
 'Kontrol browser':'控制浏览器',
 'Salin jawaban':'复制回复',
 'Memulihkan koneksi…':'正在重新连接…',
 'Mengaktifkan koneksi…':'正在激活连接…',
 'Membuka halaman…':'正在打开页面…',
 'Memeriksa…':'正在检查…',
 'Mencari…':'正在搜索…',
 'Membaca…':'正在读取…',
 'Sedang bekerja…':'工作中…',
 'Menunggu proses provider…':'等待服务商…',
 'Status pekerjaan provider belum terverifikasi…':'服务商活动尚未验证…',
 'Memverifikasi balasan…':'正在验证回复…',
 'Tugas perlu tindakan':'任务需要处理',
 'Bukti aktual':'实际证据',
 'Lihat log lengkap':'查看完整日志',
 'Tidak ada grup bawaan. Buat grup, pilih anggota dan perannya, lalu pilih folder proyek. Semua jalan langsung di PC ini, tanpa kode pasangan.':'没有内置群组。创建群组，选择成员及其角色，然后选择项目文件夹。一切都在这台 PC 上运行，无需配对码。',
};
const I18N_PATTERNS=[[/^Dijeda; perubahan dan log disimpan\.?$/,()=>'Paused; changes and the log are kept.'],
 [/^Proyek terpilih: (.+)$/,'Selected project: $1'],[/^Folder PC: (.+)$/,'PC folder: $1'],[/^Status: selesai(.*)$/i,'Status: finished$1'],[/^Pekerja siap: (.+)$/,'Members ready: $1'],[/^Validasi: (.+)$/,'Checks: $1'],[/^File diubah: (.+)$/,'Changed files: $1'],
 [/^Mengaktifkan sesi (.+)…$/,'Activating $1 session…'],[/^Informasi akun (.+)$/,'Account info: $1'],
 [/^(.+) mesin SYNERA berjalan…$/,'$1 SYNERA engine running…'],[/^(.+) alat lokal (.+)$/,'$1 local tool $2'],[/^(.+) hasil alat (.+) diterima, melanjutkan…$/,'$1 tool result $2 received, continuing…'],[/^(.+) hasil alat (.+) belum berhasil, melanjutkan…$/,'$1 tool result $2 not yet successful, continuing…'],[/^(.+) sedang mengetik…$/,'$1 is typing…'],[/^(.+) memeriksa hasil tim…$/,'$1 is reviewing the team result…'],[/^(.+) menyiapkan pembagian tugas tim…$/,'$1 is preparing the team assignments…'],[/^(.+) bagian selesai, menunggu penggabungan…$/,'$1 part done, waiting for merge…'],[/^(.+) menunggu bantuan pemilik di Browser SYNERA…$/,'$1 waiting for owner help in Browser SYNERA…'],[/^(.+) membuka Browser SYNERA…$/,'$1 opening SYNERA Browser…'],[/^(.+) menyinkronkan riwayat chat…$/,'$1 syncing chat history…'],[/^(.+) terhalang, pengawas menindaklanjuti…$/,'$1 blocked, supervisor following up…'],
 [/^(.+) pengawas mengingatkan: masih bekerja, menunggu hasil…$/,'$1 supervisor reminder: still working, waiting for the result…'],[/^(.+) serah terima belum masuk, pengawas tetap memegang pekerjaan ini…$/,'$1 handover not delivered yet, supervisor still holds this work…'],[/^(.+) pengawas: belum ada laporan selesai, titik macet di anggota ini — periksa akunnya$/,'$1 supervisor: no completion report yet, stuck point is this member — check the account'],[/^(.+) menunggu giliran…$/,'$1 waiting for a turn…'],[/^(.+) sedang membuat media…$/,'$1 is creating media…'],
 [/^(\d+) terhubung$/,'$1 connected'],[/^(\d+) bekerja barengan$/,'$1 working in parallel'],[/^Kanvas tim — (.+)$/,'Team canvas — $1'],[/^(.+) · (\d+) bekerja barengan$/,'$1 · $2 working in parallel'],[/^(\d+) anggota$/,'$1 members'],[/^(\d+) anggota · Belum ada proyek$/,'$1 members · No project yet'],[/^(.+) · Belum ada proyek$/,'$1 · No project yet'],[/^(\d+) anggota · (.+)$/,'$1 members · $2'],
 [/^Ketik pesan untuk (.+)…$/,'Type a message to $1…'],[/^Memuat chat asli (.+)\.\.\.$/,'Loading native $1 chat...'],
 [/^Sisa kuota (.+)$/,'Remaining $1 quota'],[/^Diperbarui (.+)$/,'Updated $1'],[/^Progres terverifikasi · (\d+)%$/,'Verified progress · $1%'],
 [/^Izin (.+) disimpan: (.+)$/,'Permission for $1 saved: $2'],[/^PC dicabut: (.+)$/,'PC revoked: $1'],[/^Versi (.+) tersedia\. Buka unduhan\?$/,'Version $1 is available. Open download?'],
 [/^Folder izin, mis\. (.+)$/,'Allowed folder, e.g. $1'],[/^Instruksi untuk (.+)$/,'Instruction for $1'],[/^Kerjakan proyek - (.+)$/,'Work on project - $1'],
 [/^Informasi akun (.+)$/,'Account info $1'],
 [/^(\d+) members · Belum ada proyek$/,'$1 members · No project yet'],[/^(\d+) anggota · Belum ada proyek$/,'$1 members · No project yet'],
];
const I18N_PATTERNS_ZH=[
 [/^Mengaktifkan sesi (.+)…$/, '正在激活 $1 会话…'],
 [/^Informasi akun (.+)$/, '账号信息：$1'],
 [/^(.+) mesin SYNERA berjalan…$/, '$1 SYNERA 引擎运行中…'],
 [/^(.+) alat lokal (.+)$/, '$1 本地工具 $2'],
 [/^(.+) hasil alat (.+) diterima, melanjutkan…$/, '$1 工具结果 $2 已收到，继续中…'],
 [/^(.+) hasil alat (.+) belum berhasil, melanjutkan…$/, '$1 工具结果 $2 尚未成功，继续中…'],
 [/^(.+) sedang mengetik…$/, '$1 正在输入…'],
 [/^(.+) memeriksa hasil tim…$/, '$1 正在审查团队结果…'],
 [/^(.+) menyiapkan pembagian tugas tim…$/, '$1 正在准备团队分工…'],
 [/^(.+) bagian selesai, menunggu penggabungan…$/, '$1 部分已完成，等待合并…'],
 [/^(.+) menunggu bantuan pemilik di Browser SYNERA…$/, '$1 正在 SYNERA 浏览器中等待所有者协助…'],
 [/^(.+) membuka Browser SYNERA…$/, '$1 正在打开 SYNERA 浏览器…'],
 [/^(.+) menyinkronkan riwayat chat…$/, '$1 正在同步聊天历史…'],
 [/^(.+) terhalang, pengawas menindaklanjuti…$/, '$1 已阻塞，监督者跟进中…'],
 [/^(.+) pengawas mengingatkan: masih bekerja, menunggu hasil…$/, '$1 监督者提醒：仍在工作，等待结果…'],
 [/^(.+) serah terima belum masuk, pengawas tetap memegang pekerjaan ini…$/, '$1 交接尚未送达，监督者仍在跟进此工作…'],
 [/^(.+) pengawas: belum ada laporan selesai, titik macet di anggota ini — periksa akunnya$/, '$1 监督者：尚无完成报告，卡点在此成员 — 请检查其账号'],
 [/^(.+) menunggu giliran…$/, '$1 等待轮次…'],
 [/^(.+) sedang membuat media…$/, '$1 正在创建媒体…'],
 [/^(\d+) terhubung$/, '$1 已连接'],
 [/^(\d+) bekerja barengan$/, '$1 并行工作中'],
 [/^Kanvas tim — (.+)$/, '团队画布 — $1'],
 [/^(.+) · (\d+) bekerja barengan$/, '$1 · $2 并行工作中'],
 [/^(\d+) anggota$/, '$1 位成员'],
 [/^(\d+) anggota · Belum ada proyek$/, '$1 位成员 · 尚无项目'],
 [/^(.+) · Belum ada proyek$/, '$1 · 尚无项目'],
 [/^(\d+) anggota · (.+)$/, '$1 位成员 · $2'],
 [/^Ketik pesan untuk (.+)…$/, '给 $1 发消息…'],
 [/^Memuat chat asli (.+)\.\.\.$/, '正在加载原生 $1 聊天...'],
 [/^Sisa kuota (.+)$/, '$1 剩余额度'],
 [/^Diperbarui (.+)$/, '已更新 $1'],
 [/^Progres terverifikasi · (\d+)%$/, '已验证进度 · $1%'],
 [/^Izin (.+) disimpan: (.+)$/, '$1 的权限已保存：$2'],
 [/^PC dicabut: (.+)$/, 'PC 已撤销：$1'],
 [/^Versi (.+) tersedia\. Buka unduhan\?$/, '版本 $1 可用。打开下载？'],
 [/^Folder izin, mis\. (.+)$/, '允许的文件夹，如 $1'],
 [/^Instruksi untuk (.+)$/, '给 $1 的指令'],
 [/^Kerjakan proyek - (.+)$/, '开始项目工作 - $1'],
 [/^Informasi akun (.+)$/, '账号信息 $1'],
 [/^(\d+) members · Belum ada proyek$/, '$1 位成员 · 尚无项目'],
 [/^(\d+) anggota · Belum ada proyek$/, '$1 位成员 · 尚无项目'],
];
const I18N_PATTERNS_ZH_EXTRA=[
 [/^Dijeda; perubahan dan log disimpan\.?$/,'已暂停；更改和日志已保留。'],
 [/^Proyek terpilih: (.+)$/,'所选项目：$1'],
 [/^Folder PC: (.+)$/,'PC 文件夹：$1'],
 [/^Status: selesai(.*)$/i,'状态：已完成$1'],
 [/^Pekerja siap: (.+)$/,'成员就绪：$1'],
 [/^Validasi: (.+)$/,'检查：$1'],
 [/^File diubah: (.+)$/,'已更改文件：$1'],
];
I18N_PATTERNS_ZH.push(...I18N_PATTERNS_ZH_EXTRA);
function trText(txt){
 if((uiLang!=='en'&&uiLang!=='zh')||!txt)return txt;
 const trimmed=txt.trim();if(!trimmed)return txt;
 let out=(uiLang==='zh'?I18N_ZH:I18N)[trimmed];
 if(!out){for(const [re,rep] of (uiLang==='zh'?I18N_PATTERNS_ZH:I18N_PATTERNS)){if(re.test(trimmed)){out=trimmed.replace(re,rep);break;}}}
 if(!out)return txt;
 return txt.replace(trimmed,out);
}
function translateUi(root){
 if((uiLang!=='en'&&uiLang!=='zh')||!root)return;
 const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
 const nodes=[];while(walker.nextNode())nodes.push(walker.currentNode);
 for(const n of nodes){
  const el=n.parentElement;if(!el)continue;
  if(el.closest('.bubble,[data-user-content],.terminal-output,.native-dm-host,script,style,textarea'))continue;
  const next=trText(n.nodeValue);if(next!==n.nodeValue)n.nodeValue=next;
 }
 root.querySelectorAll?.('[placeholder],[title],[aria-label]').forEach(el=>{
  if(el.closest('.bubble,[data-user-content]'))return;
  for(const a of ['placeholder','title','aria-label']){const v=el.getAttribute(a);if(v&&trText(v)!==v)el.setAttribute(a,trText(v));}
 });
}
function applyPrefs(){
 const app=$('#app');if(app){app.dataset.mode=uiMode;app.dataset.lang=uiLang;}
 document.documentElement.lang=uiLang;
 localStorage.setItem('synera-mode',uiMode);localStorage.setItem('synera-lang',uiLang);
}
const svgIcon=(paths)=>'<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+paths+'</svg>';
const sunIcon=()=>svgIcon('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>');
const moonIcon=()=>svgIcon('<path d="M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8z"/>');
const globeIcon=()=>svgIcon('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.6 3.8 5.7 3.8 9S14.5 18.4 12 21c-2.5-2.6-3.8-5.7-3.8-9S9.5 5.6 12 3z"/>');
function prefButtons(){
 const dark=uiMode==='dark';
 const modeTitle=uiLang==='zh'?(dark?'切换到浅色模式':'切换到深色模式'):uiLang==='en'?(dark?'Switch to light mode':'Switch to dark mode'):(dark?'Ganti ke mode terang':'Ganti ke mode gelap');
 const langTitle=uiLang==='en'?'Switch language to Chinese (ZH)':uiLang==='zh'?'切换语言为印尼语 (ID)':'Ganti bahasa ke English (EN)';
 return '<button type="button" class="icon-btn pref-btn" data-act="toggle-mode" title="'+modeTitle+'" aria-label="'+modeTitle+'">'+(dark?sunIcon():moonIcon())+'</button>'
 +'<button type="button" class="icon-btn pref-btn lang-btn" data-act="toggle-lang" title="'+langTitle+'" aria-label="'+langTitle+'">'+globeIcon()+'<span>'+uiLang.toUpperCase()+'</span></button>';
}

const navItems=[['dashboard','Ringkasan','dashboard'],['chat','Percakapan','chat'],['team','Anggota','team'],['project','Proyek','project'],['canvas','Design Studio','monitor'],['skills','Skill','zap'],['terminal','Aktivitas','activity'],['settings','Setelan','settings']];
function getAgent(id){return team.find(t=>t.id===id)}
function roster(){const g=groups.find(x=>x.id===room);return g?team.filter(t=>g.memberIds.includes(t.id)):team.filter(t=>t.dmRoom===room)}
function currentRoom(){return groups.find(g=>g.id===room)||team.find(t=>t.dmRoom===room)||groups[0]||team[0]}
const validPhoto=v=>typeof v==='string'&&v.length<=120000&&/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(v);
function avatar(t,size='',online=true){return '<span class="avatar '+size+'" style="--av:'+e(t.color||'#345d8d')+'">'+(validPhoto(t.photo)?'<img class="avatar-photo" src="'+e(t.photo)+'" alt="">':e(t.name?.[0]||'G'))+(online&&t.connected?'<i></i>':'')+'</span>'}
function profileAvatar(t,size='',online=true){return t?.id?'<button type="button" class="profile-trigger" data-act="account-info" data-id="'+e(t.id)+'" title="Informasi akun '+e(t.name)+'">'+avatar(t,size,online)+'</button>':avatar(t,size,online);}
const scrollByRoom=new Map();let mentionOpen=false,mentionSelection=null,photoDraft='',photoBusy=false,photoGeneration=0;
const nearBottom=m=>m.scrollHeight-m.clientHeight-m.scrollTop<=48;
function saveChatScroll(){const m=$('.messages');if(m?.dataset.room)scrollByRoom.set(m.dataset.room,{top:m.scrollTop,bottom:nearBottom(m),anchor:v3ScrollAnchor(m)})}
function updateJump(){const m=$('.messages'),b=$('[data-act=jump-bottom]');if(m&&b)b.hidden=nearBottom(m)}
function restoreChatScroll(){const m=$('.messages');if(!m)return;const st=scrollByRoom.get(m.dataset.room);m.scrollTop=!st||st.bottom?m.scrollHeight:v3RestoreAnchor(m,st);v3ScheduleVirtual(m);updateJump();}
function resizeComposer(){const t=$('#message');if(!t)return;const m=$('.messages'),pin=m&&nearBottom(m),top=m?.scrollTop;t.style.height='auto';const max=Math.min(320,Math.max(120,window.innerHeight*.38));t.style.height=Math.min(max,Math.max(38,t.scrollHeight+2))+'px';t.style.overflowY=t.scrollHeight>t.clientHeight+1?'auto':'hidden';if(m){m.scrollTop=pin?m.scrollHeight:top;updateJump()}}
function jumpBottom(){const m=$('.messages');if(m){m.scrollTop=m.scrollHeight;scrollByRoom.set(m.dataset.room,{top:m.scrollTop,bottom:true});v3ScheduleVirtual(m);updateJump()}}
function mentionMarkup(){if(!mentionOpen)return '';const all=groups.some(g=>g.id===room);return '<div class="mention-picker" role="listbox" aria-label="Pilih anggota">'+(all?'<button type="button" class="mention-option" data-act="mention-all"><span class="mention-all">@</span><span><b>@semuanya</b><small>Seluruh anggota grup ini</small></span></button>':'')+roster().map(t=>'<button type="button" class="mention-option" data-act="mention-select" data-id="'+e(t.id)+'">'+avatar(t,'small',false)+'<span><b>'+e(t.name)+'</b><small>'+e(t.role)+'</small></span></button>').join('')+'</div>'}
function toggleMention(force){const input=$('#message'),box=$('#mention-wrap');if(!input||!box)return;mentionOpen=typeof force==='boolean'?force:!mentionOpen;if(mentionOpen)mentionSelection={start:input.selectionStart,end:input.selectionEnd};box.innerHTML=mentionMarkup();translateUi(box);$('[data-act=mention]')?.setAttribute('aria-expanded',String(mentionOpen));}
function addMention(value){const input=$('#message');if(!input)return;const a=mentionSelection?.start??input.selectionStart,b=mentionSelection?.end??input.selectionEnd;const left=input.value.slice(0,a);const word=(left&&!/\s$/.test(left)?' ':'')+'@'+value+' ';input.setRangeText(word,a,b,'end');toggleMention(false);input.focus();drafts.set(room,input.value);resizeComposer();}
function photoMarkup(t){return '<div class="profile-photo-editor"><span id="photo-preview">'+avatar({...t,name:t?.name||'?',photo:photoDraft},'large',false)+'</span><div>'+button('Pilih foto','pick-photo','image')+' '+button('Hapus foto','remove-photo','','quiet')+'<small>Opsional · JPG atau PNG, maks. 10 MB</small></div></div>';}
function refreshPhoto(){const preview=$('#photo-preview');if(preview)preview.innerHTML=avatar({name:$('#agent-name')?.value||'?',photo:photoDraft,color:getAgent($('#dialog [data-act=save-agent]')?.dataset.id)?.color},'large',false)}
async function pickProfilePhoto(){const gen=++photoGeneration;photoBusy=true;const save=$('#dialog [data-act=save-agent]');if(save)save.disabled=true;try{const result=ok(await api.pickProfilePhoto());if(gen!==photoGeneration||result.canceled)return;if(!validPhoto(result.photo))throw Error('Foto tidak dapat diproses.');photoDraft=result.photo;refreshPhoto()}finally{if(gen===photoGeneration){photoBusy=false;if(save)save.disabled=false;}}}
function accountInfo(t){if(!t)return;modal('Informasi akun','<div class="account-info">'+avatar(t,'large',false)+'<h2>'+e(t.name)+'</h2></div><div class="profile-detail"><small>Peran</small><b>'+e(t.role)+'</b></div><div class="profile-detail"><small>Layanan AI</small><b>'+e(t.provider)+'</b></div>',button('Tutup','close-modal'));}
function groupAvatar(g){return '<span class="avatar" style="--av:'+(g.id==='g1'?'#285478':'#6552a3')+'">'+icon('team')+'</span>'}
function avatarStack(list){return '<div class="avatars">'+list.map(t=>avatar(t,'small',false)).join('')+'</div>'}
function logo(){return '<img class="logo" alt="Logo SYNERA" src="synera-logo.webp">'}
function timeNow(){return new Date().toLocaleTimeString('id-ID',{hour:'2-digit',minute:'2-digit'})}
let updateInfo=null,updateBusy=false;
function bellButton(){const label=updateInfo?.updateAvailable?(tt('Update tersedia','Update available','有可用更新')):(tt('Aktivitas terbaru','Latest activity','最新活动'));return '<span class="bell-wrap">'+ib('bell','notifications',label)+(updateInfo?.updateAvailable?'<span class="bell-badge" aria-label="1">1</span>':'')+'</span>'}
async function refreshUpdate(){try{const r=await api.checkUpdate();if(r&&(r.updateAvailable!==!!updateInfo?.updateAvailable||r.latestVersion!==updateInfo?.latestVersion)){updateInfo=r;shell();}else updateInfo=r;}catch{}}
function updatePanel(){if(!updateInfo?.updateAvailable)return '';return '<section class="card padded update-panel"><div class="card-head"><h2>'+tt('Update tersedia','Update available','有可用更新')+'</h2>'+badge('v'+e(updateInfo.latestVersion),'accent')+'</div><p>'+tt('Versi baru SYNERA tersedia. Update dipasang otomatis tanpa menu setup, aplikasi keluar dan masuk lagi, data tetap utuh.','A new SYNERA version is available. The update installs automatically with no setup screens; the app restarts and your data stays intact.','有新的 SYNERA 版本可用。更新会自动安装，无需设置界面；应用会重启，你的数据保持完整。')+'</p><p><small>'+tt('Versi sekarang','Current version','当前版本')+' v'+e(updateInfo.currentVersion||updateInfo.current||'')+' → v'+e(updateInfo.latestVersion)+'</small></p></section>'}
function notify(text){const t=$('#toast'),v=window.SYNERA_NOTICE?.translateMessage(text,uiLang,trText)??trText(text);t.innerHTML=icon('checkcircle')+'<span>'+e(v)+'</span>';t.hidden=false;clearTimeout(window.toastTimer);window.toastTimer=setTimeout(()=>t.hidden=true,2800)}
function navBtn([id,label,ico]){return '<button class="nav-btn '+(currentPage===id?'active':'')+'" data-nav="'+id+'" title="'+label+'">'+icon(ico)+'<span class="nav-label">'+label+'</span>'+(id==='chat'?'<span class="nav-num">'+groups.length+'</span>':'')+'</button>'}
function oldShell(){const app=$('#app');app.dataset.theme=theme;app.dataset.mode=uiMode;app.dataset.lang=uiLang;document.documentElement.lang=uiLang;app.innerHTML='<aside class="sidebar"><div class="brand">'+logo()+'<div><div class="brand-title">SYNERA</div><div class="brand-sub">AI Workspace</div></div></div><div class="section-label">Ruang kerja</div><nav class="nav">'+navItems.slice(0,6).map(navBtn).join('')+'</nav><div class="section-label">Developer tools</div><nav class="nav">'+navItems.slice(6,7).map(navBtn).join('')+'</nav><div class="side-footer"><button class="mini-project" data-nav="project"><span class="picon">'+icon('project','sm')+'</span><span><b style="font-size:11px">SYNERA Desktop</b><small style="display:block;margin-top:4px">Proyek aktif</small></span></button><nav class="nav">'+navBtn(navItems[7])+'</nav><div class="side-user"><span class="useravatar">P</span><div class="user-copy"><b>Pemilik</b><small>Pemilik workspace</small></div>'+icon('chevron','sm')+'</div></div></aside><header class="topbar"><div class="top-brand">'+logo()+'<b>SYNERA</b></div><div class="crumb"><span>Workspace</span>'+icon('right','sm')+'<b>'+navItems.find(x=>x[0]===currentPage)[1]+'</b></div><nav class="top-nav">'+navItems.map(navBtn).join('')+'</nav><div class="top-actions"><span class="live-chip"><span class="status-dot"></span>'+team.filter(t=>t.connected).length+' terhubung</span>'+prefButtons()+bellButton()+'<button type="button" class="useravatar" data-nav="settings" title="Setelan workspace">P</button></div></header><main id="main" class="main"></main><dialog id="dialog"></dialog><div id="toast" class="toast" hidden></div>';renderPage()}
function pageHead(title,sub,actions=''){return '<div class="pagehead"><div><h1>'+e(title)+'</h1>'+ (sub?'<p>'+e(sub)+'</p>':'')+'</div><div class="headline-actions">'+actions+'</div></div>'}
let dmDesired=null,dmApplied=undefined,dmUpdating=false,dmError='',dmRetry=0,dmObserved=null;
const dmObserver=new ResizeObserver(()=>syncNativeDm());
function dmTarget(){
 if(currentPage!=='chat'||nativeOpenRoom!==room||document.querySelector('dialog[open]')||document.hidden)return null;
 const host=$('#native-dm-host'),t=team.find(x=>x.dmRoom===room&&x.connected);
 if(!host||!t||host.dataset.account!==t.id)return null;
 const r=host.getBoundingClientRect(),scale=window.devicePixelRatio||1;
 const rect={x:Math.max(0,Math.round(r.left*scale)),y:Math.max(0,Math.round(r.top*scale)),width:Math.round(r.width*scale),height:Math.round(r.height*scale)};
 if(rect.width<80||rect.height<80)return null;
 return {id:t.id,room,rect,retry:dmRetry,projectMode:true,rootKey:projectPath||""};
}
function nativeDmHint(){
 const host=$('#native-dm-host');if(!host)return;
 const note=host.querySelector('.native-dm-status');
 const retry=host.querySelector('[data-act=retry-dm]');
 if(note)note.textContent=dmError||'Memuat chat asli '+(team.find(t=>t.dmRoom===room)?.provider||'AI')+'...';
 if(retry)retry.hidden=!dmError;
}
function syncNativeDm(force=false){
 const host=$('#native-dm-host');
 if(host!==dmObserved){dmObserver.disconnect();dmObserved=host;if(host)dmObserver.observe(host);}
 if(force)dmRetry++;
 const value=dmTarget(),key=JSON.stringify(value);
 if(dmDesired?.key!==key){dmDesired={value,key};dmError='';nativeDmHint();}
 if(dmUpdating||dmApplied===key)return;
 dmUpdating=true;
 (async()=>{
  while(dmDesired&&dmApplied!==dmDesired.key){
   const req=dmDesired;
   try{
    const v=req.value,r=await engine.originalDm(v?.id||null,v?.room,v?.rect);
    if(!r?.ok)throw Error(r?.error||'Chat asli tidak dapat dibuka.');
    if(dmDesired.key===req.key){dmError='';nativeDmHint();if(r.state)applyDmState(r.state);}
   }catch(err){if(dmDesired.key===req.key){dmError=String(err.message||err);nativeDmHint();}}
   dmApplied=req.key;
  }
 })().finally(()=>{dmUpdating=false;if(dmDesired&&dmApplied!==dmDesired.key)syncNativeDm();});
}
function nativeDmMarkup(cr){
 if(!cr?.id)return '<div class="native-dm-login"><b>Pilih anggota untuk membuka percakapan.</b></div>';
 if(!cr.connected)return '<div class="native-dm-login"><div>'+avatar(cr,'large')+'</div><h2>'+e(cr.provider)+'</h2><p>Login akun untuk membuka chat asli.</p>'+button('Login '+cr.provider,'open-account','external','primary','data-id="'+e(cr.id)+'"')+'</div>';
 const files=sessionFiles.get(room)||[];
 const forwarded=files.length?'<div class="native-dm-forward"><b>Lampiran diteruskan</b>'+files.map(f=>'<div class="native-dm-file"><span class="ellipsis">'+e(f.name)+'</span>'+button('Simpan','dm-save-file','download','','data-id="'+e(f.id)+'"')+button('Buang','remove-file','close','quiet','data-id="'+e(f.id)+'"')+'</div>').join('')+'<small>Simpan lalu lampirkan langsung di chat layanan.</small></div>':'';
 return forwarded+'<div id="native-dm-host" class="native-dm-host" data-account="'+e(cr.id)+'"><div class="native-dm-loading"><span class="dots"><i></i><i></i><i></i></span><p class="native-dm-status">Memuat chat asli '+e(cr.provider)+'...</p><button class="btn" data-act="retry-dm" hidden>Coba lagi</button></div></div>';
}
let skillState={skills:[],pending:[]},skillBusy=false;
async function refreshSkills(){try{const r=await api.skillList();if(r?.ok){skillState={skills:r.skills||[],pending:r.pending||[]};if(currentPage==='skills')renderPage();return true;}}catch{}return false;}
function skillCard(sk,pending){
 const meta=[sk.files+' file',sk.source].filter(Boolean).join(' · ');
 const actions=pending
  ?button('Setujui','skill-approve','check','primary','data-id="'+e(sk.id)+'"')+' '+button('Tolak','skill-reject','close','quiet','data-id="'+e(sk.id)+'"')
  :button(sk.enabled?'Aktif':'Mati','skill-toggle',sk.enabled?'checkcircle':'circle',sk.enabled?'primary':'quiet','data-id="'+e(sk.id)+'" data-enabled="'+(sk.enabled?'1':'0')+'"')+' '+button('Hapus','skill-remove','trash','quiet','data-id="'+e(sk.id)+'"');
 return '<section class="card padded" style="margin-bottom:12px"><div class="card-head"><h2 style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">'+e(sk.name)+'</h2>'+badge(pending?'Menunggu persetujuan':(sk.enabled?'Aktif':'Mati'),pending?'warn':(sk.enabled?'accent':''))+'</div>'
 +(sk.description?'<p style="overflow-wrap:anywhere">'+e(sk.description)+'</p>':'')
 +'<p><small>'+e(meta)+(sk.member?' · '+e(sk.member):'')+'</small></p><div style="display:flex;gap:8px;flex-wrap:wrap">'+actions+'</div></section>';
}
function baseSkillsPage(){
 if(!skillBusy){skillBusy=true;refreshSkills().finally(()=>skillBusy=false);}
 const pending=skillState.pending.length?'<h2 style="margin:18px 0 10px">Menunggu persetujuan</h2>'+skillState.pending.map(sk=>skillCard(sk,true)).join(''):'';
 const list=skillState.skills.length?skillState.skills.map(sk=>skillCard(sk,false)).join(''):'<section class="card padded"><p>Belum ada skill terpasang. Pasang folder, SKILL.md, atau ZIP skill.</p></section>';
 return '<div class="page">'+pageHead('Skill','Skill yang cocok diambil otomatis saat tugas berjalan. Skill dari anggota, ZIP, dan pencarian menunggu persetujuan pemilik.',
  button('Pasang skill','skill-pick','plus','primary'))
 +'<section class="card padded" style="margin-bottom:12px"><div style="display:flex;gap:8px;flex-wrap:wrap"><input id="skill-query" class="select" style="flex:1 1 220px;min-width:0" placeholder="Kata pencarian skill, mis. frontend design">'+button('Cari di GitHub','skill-search','search')+'</div>'
 +'<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px"><input id="skill-url" class="select" style="flex:1 1 220px;min-width:0" placeholder="Tautan GitHub atau ZIP skill">'+button('Pasang dari tautan','skill-url','download')+'</div></section>'
 +pending+'<h2 style="margin:18px 0 10px">Skill terpasang</h2>'+list+'</div>';
}
async function skillAction(fn,okText){
 const r=await fn();
 if(!r?.ok)throw Error(r?.error||'Skill gagal diproses.');
 skillState={skills:r.skills||[],pending:r.pending||[]};
 renderPage();
 if(okText)notify(okText);
}
function baseRenderPage(){const main=$('#main');if(!main)return;saveChatScroll();main.innerHTML=({dashboard:overviewPage,chat:chatPage,team:teamPage,project:projectPage,canvas:designStudioPage,skills:skillsPage,terminal:activityPage,settings:settingsPage})[currentPage]();if(currentPage==='chat'){resizeComposer();restoreChatScroll()}syncNativeDm();if(currentPage==='canvas'&&window.SYNERA_DS&&window.__dsCtx)window.SYNERA_DS.mount(window.__dsCtx);if(currentPage==='terminal'){const t=$('.terminal-output');if(t)t.scrollTop=t.scrollHeight}afterRender()}
function afterRender(){translateUi($('#app'))}
async function refreshPerms(){try{const r=await api.memberPermissions();if(r?.ok){memberPerms=r.permissions||{};if(currentPage==='team')renderPage();}}catch{}}function permOf(t){const k=String(t.name||'').toLowerCase().replace(/[^a-z0-9]+/g,'-');return memberPerms[k]||{level:'folder',folder:'',allowSensitive:false}}function permControls(t){const pm=permOf(t),id=e(t.id);return '<div class="quota-panel"><div class="quota-title"><span>Izin kendali PC</span>'+badge({penuh:'Penuh',folder:'Folder proyek',chat:'Chat saja'}[pm.level]||pm.level,pm.level==='penuh'?'warn':'accent')+'</div>'+'<select id="perm-level-'+id+'" class="select" style="width:100%;margin-bottom:8px">'+[['folder','Folder proyek tertentu (default aman)'],['penuh','Penuh — pegang PC seperti pemilik'],['chat','Chat saja — tanpa kendali PC']].map(([v,l])=>'<option value="'+v+'" '+(pm.level===v?'selected':'')+'>'+l+'</option>').join('')+'</select>'+'<input id="perm-folder-'+id+'" class="select" style="width:100%;margin-bottom:8px" placeholder="Folder izin, mis. C:\\Users\\NamaAnda\\Desktop\\ProyekSaya" value="'+e(pm.folder||'')+'">'+'<label style="display:flex;gap:8px;align-items:center;font-size:12px;margin-bottom:8px"><input type="checkbox" id="perm-sensitive-'+id+'" '+(pm.allowSensitive?'checked':'')+'> Izinkan file sensitif (.env/.ssh) — hanya izin penuh</label>'+button('Simpan izin','save-perm','shield','','data-id="'+id+'" data-name="'+e(t.name)+'"')+'</div>'}
function go(page){remember();saveChatScroll();v3SaveComposer();if(currentPage==='canvas'&&page!=='canvas')window.SYNERA_DS?.suspend?.();mentionOpen=false;currentPage=page;engine.page(page);syncState();shell();if(page==='dashboard')engine.refreshRooms().then(updateView);if(page==='skills'&&!skillBusy){skillBusy=true;refreshSkills().finally(()=>skillBusy=false);}if(page==='team')refreshPerms();if(page==='settings')refreshAutomationPrefs();}
function stat(ico,label,value,sub){return '<div class="card stat"><span class="stat-icon">'+icon(ico,'lg')+'</span><div><small>'+e(label)+'</small><strong>'+e(value)+'</strong><small>'+e(sub)+'</small></div></div>'}
function activityList(){let entries=activity.length?activity:[['history','Belum ada aktivitas','Log pekerjaan akan tampil di sini']];return '<div class="timeline">'+entries.map(([i,t,s])=>'<div class="timeline-entry"><span class="timeline-dot">'+icon(i,'sm')+'</span><div><b>'+e(t)+'</b><p>'+e(s)+'</p></div></div>').join('')+'</div>'}

// --- Kanvas visual C+A: anggota kiri, kanvas bebas tengah, serah terima kanan ---
let canvasFilter='all',canvasZoom=1,canvasPan={x:0,y:0};
function canvasKind(t){const r=String(t.role||'').toLowerCase();if(/mobile|apk|android/.test(r))return'mobile';if(/backend|api|data/.test(r))return'backend';if(/devops|qa|rilis|release/.test(r))return'devops';if(/ui|ux|desain|design/.test(r))return'design';return'web';}
function canvasWorker(t){return (job?.workers||[]).find(w=>w.name===t.name);}
function canvasStatus(t){const w=canvasWorker(t),st=String(w?.status||'').toLowerCase();if(/quota|kuota|blocked|terhalang/.test(st)||/tidak tersedia/.test(t.quotaStatus||''))return['Kuota','warn'];if(t.status==='Bekerja')return['Bekerja','accent'];if(/done|completed|selesai|verified|pass/.test(st))return['Selesai','good'];if(/review|meninjau/.test(st))return['Meninjau','accent'];return['Standby',''];}
function canvasTyping(t){return (typingByRoom.get(room)||[]).find(l=>l.startsWith(t.name+' '))||'';}
function canvasFrame(t){const kind=canvasKind(t),w=canvasWorker(t),[label,cls]=canvasStatus(t),ms=messages.get(room)||[];
 const bm=ms.slice().reverse().find(m=>m.browser&&(m.browser.member===t.name||m.name===t.name));
 const last=ms.slice().reverse().find(m=>m.name===t.name&&m.text);
 const shot=(kind==='web'||kind==='devops')?reviewFile():null;
 const dim=canvasFilter!=='all'&&canvasFilter!==kind&&!(canvasFilter==='design'&&kind==='web');
 let body='';
 if(bm?.browser?.preview)body='<img class="canvas-shot" src="'+e(bm.browser.preview)+'" alt="">'+'<p class="canvas-note">'+e(bm.browser.title||bm.browser.url||'')+'</p>';
 else if(shot)body='<img class="canvas-shot" src="'+e(shot.preview)+'" alt="">'+'<p class="canvas-note">'+e(job?.url||shot.name)+'</p>';
 else if(kind==='mobile')body='<div class="canvas-phone"><b>'+e(projectName)+'</b><p>'+e(w?.report||'Layar beranda APK')+'</p>'+progress(label==='Selesai'?100:label==='Bekerja'?55:25)+'</div>';
 else if(kind==='backend')body='<code class="canvas-code">'+e((w?.report||'API menunggu tugas').slice(0,220))+'</code>';
 else body='<b class="canvas-big">'+e(projectName)+'</b><p class="canvas-note">'+e((w?.report||last?.text||'Hasil kerja anggota tampil di sini saat tugas berjalan.').slice(0,220))+'</p>'+progress(label==='Selesai'?100:label==='Bekerja'?65:20);
 const note=canvasTyping(t)||(label==='Kuota'?'Terhalang kuota — sistem memberi tahu.':label==='Selesai'?'Hasil terverifikasi SYNERA.':'Menunggu tugas');
 return '<section class="canvas-frame kind-'+kind+(dim?' dim':'')+'" data-kind="'+kind+'"><h3><span class="canvas-frame-title">'+avatar(t,'small',false)+'<span class="ellipsis">'+e(t.name)+' · '+e(t.role)+'</span></span>'+badge(label,cls)+'</h3><div class="canvas-frame-body">'+body+'</div><footer><span class="ellipsis">'+e(note)+'</span><button type="button" class="btn quiet" data-act="canvas-open" data-member="'+e(t.name)+'">Buka hasil</button></footer></section>';}
function canvasDesignFrame(){const dim=canvasFilter!=='all'&&canvasFilter!=='design';return '<section class="canvas-frame kind-design wide'+(dim?' dim':'')+'" data-kind="design"><h3><span class="canvas-frame-title"><span class="ellipsis">Design system — warna &amp; komponen</span></span>'+badge(projectStatus==='Bekerja'?'Bekerja':'Standby',projectStatus==='Bekerja'?'accent':'')+'</h3><div class="canvas-frame-body"><div class="canvas-swatches"><i style="background:#2563eb"></i><i style="background:#7c3aed"></i><i style="background:#16a34a"></i><i style="background:#f59e0b"></i><i style="background:#172033"></i></div><p class="canvas-note">Kartu radius 16, tombol utama biru, status hanya berwarna untuk makna.</p></div><footer><span class="ellipsis">'+e(projectName)+'</span><button type="button" class="btn quiet" data-act="open-project">Buka hasil</button></footer></section>';}
function applyCanvasTransform(){const w=$('.canvas-world');if(w)w.style.transform='translate('+canvasPan.x+'px,'+canvasPan.y+'px) scale('+canvasZoom+')';const z=$('.canvas-zoom-label');if(z)z.textContent=Math.round(canvasZoom*100)+'%';}
function canvasPage(){const rs=roster().length?roster():team,g=groups.find(x=>x.id===room),working=rs.filter(t=>t.status==='Bekerja').length;
 const workers=job?.workers||[],done=workers.filter(w=>/done|completed|selesai|verified|pass/i.test(String(w.status))).length,pct=workers.length?Math.round(done/workers.length*100):projectPct;
 const feed=[...(job?.log||[]).slice(-6).reverse().map(l=>'<div class="canvas-feed-row"><b>'+e(l.who||'SYNERA')+'</b><span>'+e(String(l.text||'').slice(0,160))+'</span></div>'),...(messages.get(room)||[]).filter(m=>/@\w+/.test(m.text||'')).slice(-4).reverse().map(m=>'<div class="canvas-feed-row"><b>'+e(m.name||'Anda')+'</b><span>'+e(String(m.text).slice(0,160))+'</span></div>')].slice(0,8);
 const chips=[['all','Semua hasil'],['web','Frontend'],['backend','Backend'],['mobile','Mobile'],['design','Design']].map(([v,l])=>'<button type="button" class="chip '+(canvasFilter===v?'active':'')+'" data-act="canvas-filter" data-filter="'+v+'">'+l+'</button>').join('');
 return '<div class="canvas-page"><div class="canvas-toolbar"><h1>Kanvas tim — '+e(g?.name||currentRoom()?.name||'Grup')+'</h1>'+chips+'<span class="canvas-working">'+working+' bekerja barengan</span></div>'
 +'<div class="canvas-layout"><aside class="card canvas-side"><h2>Kanvas tim</h2><p class="screen-note ellipsis">'+e(g?.name||projectName)+' · '+working+' bekerja barengan</p>'
 +rs.map(t=>{const[l,c]=canvasStatus(t);return '<div class="canvas-member">'+avatar(t,'',true)+'<span class="grow"><b class="ellipsis">'+e(t.name)+'</b><small class="ellipsis">'+e(t.role)+' · '+e(t.provider)+'</small></span>'+badge(l,c)+'</div>'}).join('')
 +'<p class="canvas-progress-label">Kemajuan proyek <b>'+pct+'%</b></p>'+progress(pct)+button('Buka chat grup','open-chat','chat','primary')+'</aside>'
 +'<section class="canvas-stage" id="canvas-stage"><div class="canvas-world" style="transform:translate('+canvasPan.x+'px,'+canvasPan.y+'px) scale('+canvasZoom+')">'+rs.map(canvasFrame).join('')+canvasDesignFrame()+'</div>'
 +'<div class="canvas-zoom"><button type="button" data-act="canvas-zoom-out" aria-label="Perkecil">−</button><span class="canvas-zoom-label">'+Math.round(canvasZoom*100)+'%</span><button type="button" data-act="canvas-zoom-in" aria-label="Perbesar">+</button><button type="button" data-act="canvas-reset">Geser kanvas</button></div></section>'
 +'<aside class="card canvas-side"><h2>Serah terima langsung</h2><div class="canvas-feed">'+(feed.length?feed.join(''):'<p class="screen-note">Belum ada aktivitas</p>')+'</div><p class="screen-note">Hanya anggota yang disebut yang membalas. Yang lain standby.</p><p class="screen-note">Klik frame untuk membuka hasil asli</p></aside></div></div>';}
document.addEventListener('pointerdown',ev=>{const stage=ev.target.closest?.('#canvas-stage');if(!stage||ev.target.closest('button,.canvas-frame'))return;const sx=ev.clientX-canvasPan.x,sy=ev.clientY-canvasPan.y;const move=e2=>{canvasPan={x:e2.clientX-sx,y:e2.clientY-sy};applyCanvasTransform()};const up=()=>{removeEventListener('pointermove',move);removeEventListener('pointerup',up)};addEventListener('pointermove',move);addEventListener('pointerup',up);});

function baseDesignStudioPage(){if(!window.SYNERA_DS)window.syneraBoot?.loadDesign().then(()=>{if(currentPage==='canvas')renderPage();}).catch(err=>notify(String(err.message||err)));const ctx={team:roster(),room:room||'global',roomLabel:currentRoom()?.name||'Global',rooms:[...groups.map(g=>({id:g.id,name:g.name})),...team.map(m=>({id:m.dmRoom,name:m.name}))],projectName,projectPath,api,e,icon,badge,button,notify,uiLang,uiMode,goChat:()=>go('chat'),chooseRoom:key=>chooseRoom(key)};window.__dsCtx=ctx;return window.SYNERA_DS?window.SYNERA_DS.page(ctx):'<div class="page"><h1>Design Studio</h1><p>Memuat…</p></div>';}
function baseOverviewPage(){return '<div class="page">'+pageHead('Ringkasan workspace','Pantau kerja tim, kuota akun, dan proyek dari satu tempat.',button('Percakapan','open-chat','chat')+button('Mulai proyek','open-project','play','primary'))+'<div class="grid4 overview-cards">'+stat('team','Anggota aktif',team.filter(t=>t.connected).length+'/'+team.length,'Akun terhubung')+stat('activity','Sedang bekerja',team.filter(t=>t.status==='Bekerja').length,'Tugas dalam proses')+stat('list','Tugas selesai',state.done+'/'+state.jobs,'Proyek aktif')+stat('shield','Review & QA',state.checkOk+'/'+state.checkTotal,'Pemeriksaan lulus')+'</div><div class="overview-main"><div><section class="card project-banner"><div class="card-head"><span class="badge accent">'+icon('project','sm')+' PROYEK AKTIF</span>'+badge(projectStatus,projectStatus==='Bekerja'?'good':'warn')+'</div><h2>'+e(projectName)+'</h2><p>'+e(job?.task||'Pilih folder dan masukkan tugas proyek')+'</p>'+progress(projectPct)+'<div style="display:flex;justify-content:space-between"><small>Progres terverifikasi</small><b style="font-size:12px">'+projectPct+'%</b></div><div class="bottom">'+avatarStack(team)+button('Buka proyek','open-project','arrow','primary')+'</div></section><section class="card padded"><div class="card-head"><h2>Tugas tim</h2>'+button('Lihat semua','open-project','right','quiet')+'</div><div class="task-grid">'+(job?.workers||[]).map(w=>[team.find(x=>x.name===w.name)?.id||w.name,w.report||w.name,w.status]).map(([id,t,s])=>{let x=getAgent(id);return '<div class="task-mini">'+badge(s,s==='Selesai'?'good':s==='Bekerja'?'accent':'')+'<b>'+e(t)+'</b><small>'+e(x?.name||id)+'</small></div>'}).join('')+'</div></section></div><div><section class="card padded" style="margin-bottom:17px"><div class="card-head"><h2>Koneksi tim</h2>'+button('Kelola','open-team','right','quiet')+'</div>'+team.map(t=>'<div class="list-row">'+avatar(t)+'<div class="grow"><b>'+e(t.name)+'</b><small>'+e(t.provider)+' · '+e(t.role)+'</small></div>'+badge(t.status,t.status==='Bekerja'?'accent':'good')+'</div>').join('')+'</section><section class="card padded"><div class="card-head"><h2>Aktivitas terakhir</h2></div>'+activityList()+'</section></div></div></div>'}
function chatRow(x,isGroup){const active=room===(isGroup?x.id:x.dmRoom);return '<button class="conv-row '+(active?'active':'')+'" data-room="'+e(isGroup?x.id:x.dmRoom)+'">'+(isGroup?groupAvatar(x):avatar(x,'',true))+'<span class="conv-info"><strong>'+e(x.name)+'</strong><small>'+e(isGroup?x.memberIds.length+' anggota · '+x.project:x.role+' · '+x.provider)+'</small></span>'+'</button>'}
function oldBrowserCardMarkup(m){const b=m.browser||{};const status=b.status||'Mengerjakan';return '<div class="browser-card"><div class="browser-card-head"><span class="browser-card-icon">'+icon('globe','sm')+'</span><b>Browser</b><span class="browser-card-status '+(status==='Selesai'?'done':status==='Menunggu bantuan'?'help':'')+'">'+e(status)+'</span>'+(status==='Diambil alih pemilik'?'<button type="button" class="btn quiet browser-open-tab" data-act="handback-synera-browser" data-member="'+e(b.member||m.name||'')+'" data-url="'+e(b.url||'')+'" data-card="'+e(m.historyId||'')+'" data-status="'+e(status)+'">Kembalikan ke anggota</button>':'<button type="button" class="btn quiet browser-open-tab" data-act="open-synera-browser" data-member="'+e(b.member||m.name||'')+'" data-url="'+e(b.url||'')+'" data-card="'+e(m.historyId||'')+'" data-status="'+e(status)+'">Buka tab</button>')+'</div>'+(b.address?'<div class="browser-card-address" aria-readonly="true">'+e(b.address)+'</div>':'')+(b.preview?'<img class="browser-card-preview" src="'+e(b.preview)+'" alt="Pratinjau halaman Browser SYNERA">':'<div class="browser-card-preview empty">Pratinjau halaman belum tersedia</div>')+(b.step&&status!=='Selesai'?'<div class="browser-card-step">'+e(b.step)+'</div>':'')+'<div class="browser-card-url">'+e(b.title?b.title+' · ':'')+e(b.url||'')+'</div></div>'}
function baseMessageMarkup(m){if(m.browser){let t=getAgent(m.sender)||{name:m.name||'SYNERA',color:'#546a91',role:'Browser SYNERA'};return '<article class="msg">'+profileAvatar(t,'',false)+'<div class="msg-data"><div class="msg-meta"><strong>'+e(t.name)+'</strong><span>Browser SYNERA</span><span>· '+e(m.time)+'</span></div>'+browserCardMarkup(m)+'</div></article>'}let self=m.sender==='me',t=self?{name:'Anda',color:'#2e76ca',role:''}:getAgent(m.sender)||{name:m.name||'SYNERA',color:'#546a91',role:'Sistem'};return '<article class="msg '+(self?'self':'')+'">'+profileAvatar(t,'',false)+'<div class="msg-data"><div class="msg-meta">'+(t.id?'<button type="button" class="profile-name" data-act="account-info" data-id="'+e(t.id)+'">'+e(t.name)+'</button>':'<strong>'+e(t.name)+'</strong>')+(!self&&t.role?'<span>'+e(t.role)+'</span>':'')+'<span>· '+e(m.time)+'</span></div><div class="bubble">'+engine.richText(m.text||'')+(m.image?'<img class="chat-img" src="'+e(m.image)+'" alt="Gambar">':'')+engine.mediaHtml(m.files)+(m.warnings||[]).map(w=>'<p class="screen-note">'+e(w)+'</p>').join('')+'</div></div></article>'}
function baseChatPage(){
 let cr=currentRoom(),g=groups.find(x=>x.id===room),rs=roster(),ms=messages.get(room)||[];
 let attachments=clipboardDraftHtml(room);
 return '<div class="chat-layout '+(!contextOpen?'hide-context':'')+'"><aside class="conversations"><div class="conv-head"><h2>Percakapan</h2>'+ib('plus','new-group','Buat grup')+'</div><label class="search">'+icon('search','sm')+'<input id="conv-search" placeholder="Cari grup atau anggota"></label><div class="conv-scroll"><div class="conv-label">Grup <button data-act="new-group" title="Tambah grup">'+icon('plus','sm')+'</button></div><div id="group-rows">'+groups.map(x=>chatRow(x,true)).join('')+'</div><div class="conv-label">Pesan pribadi <span>'+team.length+'</span></div><div id="dm-rows">'+team.map(x=>chatRow(x,false)).join('')+'</div></div><div class="conv-bottom">'+button('Buat grup baru','new-group','plus')+'</div></aside><section class="chat-area"><header class="chat-head">'+(cr?(g?groupAvatar(g):profileAvatar(cr)):avatar({name:'S',color:'#486d94'}))+'<button class="room-title" '+(g?'data-act="edit-group"':'data-act="account-info" data-id="'+e(cr?.id)+'"')+'><strong>'+e(cr?.name||'Percakapan')+icon('chevron','sm')+'</strong><small>'+e(g?rs.length+' anggota · '+g.project:(cr?(cr.role||'Anggota')+(projectPath?' · Proyek: '+projectName:' · Belum ada proyek'):projectPath?'Proyek: '+projectName:'Belum ada proyek'))+(!g&&projectPath?' <span id="dm-inline-status" title="'+e(dmContextStates.get(room)?.message||'Koneksi mesin proyek lokal')+'" style="color:#2563eb">· '+e(dmInlineStatus(dmContextStates.get(room)))+'</span>':'')+'</small></button><div class="chat-actions">'+(g?button('Proyek tim','open-project','project','primary')+button(tt('Pulihkan sesi','Restore session','恢复会话'),'reset-chat','refresh'):(projectPath?'<button type="button" data-act="claim-dm" class="btn primary" '+(dmContextStates.get(room)?.state==='foreign'?'':'hidden')+'>Gunakan sebagai DM</button>':'')+button('Kerjakan proyek','dm-project','project','primary')+(cr?.connected?(nativeOpenRoom===room?button('Kembali ke chat SYNERA','close-native','chat'):button('Buka chat asli','open-native','external')):button('Login '+(cr?.provider||''),'open-account','external','primary','data-id="'+e(cr?.id)+'"'))+button(tt('Pulihkan sesi','Restore session','恢复会话'),'reset-chat','refresh')+ib('clock','dm-archive','Riwayat SYNERA lokal'))+ib('panel','toggle-context','Panel ruang kerja')+ib('menu','room-menu','Pengaturan ruang')+'</div></header>'+((!g&&cr&&!cr.connected)||(!g&&nativeOpenRoom===room)?nativeDmMarkup(cr):'<div class="message-stream"><div class="messages" data-room="'+e(room)+'"><div class="date-label">Hari ini</div>'+v3VirtualMarkup(ms)+(!ms.length?'<div class="empty">Belum ada percakapan. Kirim pesan untuk memulai.</div>':'')+(typingByRoom.get(room)||[]).map(line=>'<div class="typing work-status"><span class="dots"><i></i><i></i><i></i></span><span>'+e(line)+'</span></div>').join('')+'</div><button type="button" class="jump-bottom" data-act="jump-bottom" aria-label="Ke pesan terbaru" title="Ke pesan terbaru" hidden><span class="jump-arrow" aria-hidden="true"></span></button></div><footer class="message-footer"><form id="compose-form" class="composer"><div class="pill-row">'+attachments+'</div><textarea id="message" class="composer-input" placeholder="'+(g?'Ketik pesan atau @nama anggota…':'Ketik pesan untuk '+e(cr?.name||'anggota')+'…')+'">'+e(drafts.get(room)||'')+'</textarea><div class="composer-bottom"><div class="mention-anchor"><button type="button" class="ico-button mention-button" data-act="mention" title="Panggil anggota" aria-expanded="'+mentionOpen+'">@</button><div id="mention-wrap">'+mentionMarkup()+'</div></div><button type="button" class="ico-button" data-act="attach" title="Lampirkan file">'+icon('attach')+'</button><button type="button" class="ico-button" data-act="send-image" title="Pilih gambar">'+icon('image')+'</button>'+taskPickMarkup()+'<input id="attachment-input" type="file" multiple hidden><button type="submit" class="btn primary">'+icon('send','sm')+' Kirim</button></div></form><div class="composer-hint">'+icon('shield','sm')+' Konteks ruang terpisah <span style="margin-left:auto">Enter untuk kirim · Shift+Enter baris baru</span></div></footer>')+'</section><aside class="context"><div class="context-title"><h2>Anggota ruang</h2><span class="badge good">'+rs.filter(x=>x.connected).length+' Live</span></div>'+rs.map(t=>'<div class="list-row">'+avatar(t,'',true)+'<div class="grow"><b>'+e(t.name)+'</b><small>'+e(t.role)+'</small></div>'+badge(t.status,t.status==='Bekerja'?'accent':'')+'</div>').join('')+'<div class="context-section"><div class="context-title"><h2>Proyek ruang</h2>'+icon('project','sm')+'</div><div class="room-project"><b style="font-size:13px">'+e(projectName)+'</b><small style="display:block;margin-top:5px">'+e(projectPath||'Folder belum dipilih')+'</small>'+progress(projectPct)+'<div style="display:flex;justify-content:space-between"><small>'+e(projectStatus)+'</small><b style="font-size:11px">'+projectPct+'%</b></div>'+button('Buka proyek','open-project','arrow')+(!g?dmContextMarkup():'')+'</div></div><div class="context-section"><div class="context-title"><h2>Pengawas</h2>'+badge(settingState.supervisor?'Aktif':'Nonaktif',settingState.supervisor?'good':'warn')+'</div><p class="screen-note" style="margin-top:8px">'+e(settingState.supervisor?'Pantau anggota idle dan hasil tugas.':'Pengawasan otomatis dihentikan.')+'</p><div class="list-row" style="padding:9px 0"><span class="stat-icon" style="width:27px;height:27px">'+icon('shield','sm')+'</span><div class="grow"><b>Review sebelum selesai</b><small>Bukti sesuai jenis tugas</small></div></div></div></aside></div>'
}
function autoControls(t){if(String(t.provider||'').toLowerCase()==='muse')return '';if(String(t.provider||'').toLowerCase()==='gemini')return '<div class="quota-panel"><div class="quota-title"><span>Auto reasoning</span>'+badge(wt('Model provider','Provider model','服务商模型'),'warn')+'</div><small>'+e(wt('Gemini memakai model yang dipilih di chat asli agar pengiriman tetap stabil. Pemilihan otomatis belum tersedia.','Gemini retains the model selected in native chat for reliable sending. Automatic selection is not available yet.','Gemini 会保留原生聊天中选择的模型，以确保发送稳定。自动选择尚不可用。'))+'</small></div>';const auto=t.autoReasoning!==false,cap=t.reasoningCap||'Tinggi';return '<div class="quota-panel"><div class="quota-title"><span>Auto reasoning</span>'+badge(auto?'Hemat kuota':'Manual',auto?'good':'warn')+'</div><select data-auto="'+e(t.id)+'" class="select" style="width:100%;margin-bottom:8px"><option value="on" '+(auto?'selected':'')+'>Hemat kuota (auto)</option><option value="off" '+(!auto?'selected':'')+'>Manual</option></select><label style="display:block;font-size:12px;margin-bottom:4px">Batas tertinggi</label><select data-cap="'+e(t.id)+'" class="select" style="width:100%">'+['Rendah','Sedang','Tinggi'].map(x=>'<option '+(x===cap?'selected':'')+'>'+x+'</option>').join('')+'</select>'+(t.model?'<small style="display:block;margin-top:6px">Model terakhir: '+e(t.model)+'</small>':'')+'</div>'}
function baseTeamPage(){return '<div class="page">'+pageHead('Anggota AI','Kelola akun, peran, dan penggunaan kuota.',button('Refresh kuota','refresh-all','refresh')+button('Tambah anggota','new-agent','plus','primary'))+'<div class="quota-grid">'+team.map(t=>'<section class="card agent-card"><div class="agent-head">'+avatar(t,'large')+'<div><h2>'+e(t.name)+'</h2><small>'+e(t.role)+'</small></div>'+badge(t.status,t.status==='Bekerja'?'accent':'good')+'</div><div class="pill-row">'+badge(t.provider,'accent')+badge(t.connected?'Terhubung':'Belum login',t.connected?'good':'warn')+'</div><div class="quota-panel"><div class="quota-title"><span>Sisa kuota '+e(t.provider)+'</span><button data-act="refresh-quota" data-id="'+t.id+'" title="Segarkan kuota">'+icon('refresh','sm')+'</button></div>'+(t.connected?t.quota.length?t.quota.map(q=>'<div class="quota-line"><div class="quota-metric"><span>'+q.name+'</span><strong>'+q.n+'%</strong></div>'+progress(q.n,q.n<20?'danger':q.n<35?'warn':'')+'<small>'+e(q.reset)+'</small></div>').join(''):'<div class="quota-empty">'+e(t.quotaStatus||'Kuota belum tersedia dari akun ini.')+'</div>':'<div class="quota-empty">Login untuk melihat kuota akun.</div>')+'</div>'+autoControls(t)+permControls(t)+'<div class="agent-meta"><span class="status-dot" style="'+(t.connected?'':'background:var(--muted)')+'"></span><span>'+e(t.connected?t.refreshed?'Diperbarui '+t.refreshed:'Kuota belum diperbarui':'Menunggu login')+'</span><span style="margin-left:auto">'+e(t.provider)+'</span></div><div class="agent-foot">'+button(t.connected?'Hapus akun':'Login',t.connected?'delete-agent':'open-account',t.connected?'trash':'external',t.connected?'danger':'primary','data-id="'+t.id+'"')+button('Pengaturan','edit-agent','gear','','data-id="'+t.id+'"')+'</div></section>').join('')+'</div></div>'}
function projectPreview(){let f=job?.mode==='isolated-files'?null:reviewFile();return '<div class="preview-window"><div class="preview-bar"><span>● ● ● &nbsp; '+e(job?.url||'localhost')+'</span><span>'+e(f?.width&&f?.height?f.width+' × '+f.height:'Review visual')+'</span></div><div class="preview-body">'+(job?.mode&&job.mode!=='visual'&&!f?'<div class="preview-empty"><span>'+icon('monitor','lg')+'</span><b>'+e(trText('Tidak diperlukan'))+'</b><small>'+e(trText('Tidak ada review visual untuk jenis tugas ini.'))+'</small></div>':f?'<img class="review-image" src="'+e(f.preview)+'" alt="Screenshot review">':'<div class="preview-empty"><span>'+icon('monitor','lg')+'</span><b>Belum ada screenshot QA</b><small>Hasil review localhost akan muncul di sini.</small></div>')+'</div></div>'}
// A worker remains "ready" after successful final verification.
function projectWorkerState(j,w){
 const s=String(w?.status||'').toLowerCase(),p=String(j?.status||'').toLowerCase();
 const passed=Array.isArray(j?.checks)&&j.checks.length>0&&j.checks.every(c=>c.ok===true);
 if(p==='cancelled'||p==='canceled')return 'cancelled';
 if(s==='integrated')return 'integrated';
 if(['blocked','failed','error'].includes(s))return 'blocked';
 if(['ready','done','completed','verified','selesai'].includes(s))return p==='completed'&&passed?'done':'review';
 if(p==='paused')return 'paused';
 if(p==='blocked'||p==='failed')return 'blocked';
 if(['pending','queued'].includes(s))return p==='running'&&w.startedAt&&!w.finishedAt?'running':'queued';
 if(['running','working','in_progress','active'].includes(s)&&p==='running')return 'running';
 return 'unknown';
}
function projectBoardColumns(j,members){
 const columns=[['Antrean',[]],['Dikerjakan',[]],['Selesai',[]]],extra=new Map();
 const labels={integrated:'Terintegrasi (salinan)',review:'Menunggu review',blocked:'Terhalang',paused:'Dijeda',cancelled:'Dibatalkan',unknown:'Status belum diketahui'};
 for(const [index,w] of (j?.workers||[]).entries()){
  const key=projectWorkerState(j,w),t=members.find(t=>t.name===w.name),item=[t?.id||w.name,workerReport(w),index,key];
  if(key==='queued')columns[0][1].push(item);else if(key==='running')columns[1][1].push(item);else if(key==='done')columns[2][1].push(item);
  else{if(!extra.has(key))extra.set(key,[labels[key],[]]);extra.get(key)[1].push(item)}
 }
 return columns.concat([...extra.values()]);
}
function workerReport(w){return w.interruptedExecution&&window.SYNERA_NOTICE?.view({name:'SYNERA',text:w.report||''},{lang:uiLang})?.text||w.report||'';}
function taskBoard(){return '<div class="board">'+taskColumns.map(([name,items])=>'<div class="board-col"><h3><span class="board-label">'+e(trText(name))+'</span><span class="board-count">'+items.length+'</span></h3>'+items.map(([id,text,index,key])=>{const t=getAgent(id)||{name:id,color:'#52638b'},label={integrated:'Terintegrasi (salinan)',queued:'Antrean',running:'Dikerjakan',done:'Selesai',review:'Menunggu review',blocked:'Terhalang',paused:'Dijeda',cancelled:'Dibatalkan',unknown:'Status belum diketahui'}[key];return '<div class="board-task" data-task-state="'+e(key)+'"><div class="board-worker">'+avatar(t,'small',false)+'<strong data-user-content>'+e(t.name)+'</strong></div><div class="board-state">'+badge(trText(label),key==='done'?'good':key==='blocked'?'warn':'')+'</div><p class="board-summary" data-user-content>'+e(text||trText('Belum ada laporan'))+'</p>'+button('Lihat detail','task-detail','','quiet','data-index="'+index+'"')+'</div>'}).join('')+'</div>').join('')+'</div>'}
function projectLog(){const entries=(job?.log||[]).slice(-5).reverse();if(!entries.length)return '<p class="muted">'+e(trText('Belum ada aktivitas'))+'</p>';return '<div class="timeline project-log">'+entries.map(l=>'<details class="project-log-item"><summary class="timeline-entry"><span class="timeline-dot">'+icon('activity','sm')+'</span><div><b data-user-content>'+e(localizedWorkLog(l.text,l).text)+'</b><p data-user-content>'+e((l.who||'')+' · '+new Date(l.at).toLocaleTimeString(uiLang==='zh'?'zh-CN':uiLang==='en'?'en-US':'id-ID'))+'</p><small>'+e(trText('Lihat log lengkap'))+'</small></div></summary><pre data-user-content>'+e(String(l.text||''))+'</pre></details>').join('')+'</div>'}
function isolatedProjectOptions(){if(!groups.some(g=>g.id===room))return '';return '<div class="field"><label for="isolation-limit">'+e(trText('Batas worker paralel'))+'</label><select class="select" id="isolation-limit">'+Array.from({length:20},(_,i)=>i+1).map(n=>'<option value="'+n+'" '+(n===Number(workEdits.get(room)?.maxConcurrency||job?.maxConcurrency||5)?'selected':'')+'>'+n+'</option>').join('')+'</select><small>'+e(trText('Mode isolasi hanya bekerja pada salinan Git bersih. Source asli tidak digabung atau diubah otomatis.'))+'</small><label style="display:flex;align-items:center;gap:8px;margin-top:12px"><input type="checkbox" id="project-intelligence" '+((workEdits.get(room)?.projectIntelligence??job?.projectIntelligence??true)?'checked':'')+'> '+e(tt('Bagikan dokumen proyek dan jalankan quality gate','Share project documents and run quality gates','共享项目文档并运行质量门禁'))+'</label><small>'+e(tt('Khusus file terisolasi. Dokumen Git acuan dibagikan ke akun AI terpilih; quality gate sesuai konfigurasi. Kebijakan produksi terkomit memerlukan Docker offline dan lima review eksternal pemilik.','Only for isolated files. Tracked canonical documents are shared with selected AI accounts; configured quality gates. A committed production policy requires offline Docker and five external owner reviews.','仅限隔离文件。受跟踪的基准文档会与所选 AI 账号共享；质量门禁按配置执行。已提交的生产策略需要离线 Docker 和五次外部所有者审查。'))+'</small><label style="display:flex;align-items:center;gap:8px;margin-top:8px"><input type="checkbox" id="trusted-node-tests" '+(workEdits.get(room)?.trustedNodeTests===true?'checked':'')+'> '+e(tt('Izinkan tes/build/QA browser pemilik (proyek tepercaya saja)','Allow owner-configured tests/build/browser QA (trusted project only)','允许运行所有者配置的测试/build/浏览器 QA（仅限受信任项目）'))+'</label></div>'}
function isolatedProjectResult(){if(job?.safetyPolicy!=='isolated-files-v1')return '';const c=job.contextSummary,q=job.quality,a=job.approval,L=(id,enText,zh)=>tt(id,enText,zh);let details='';
 if(c){details+='<h3>'+e(L('Konteks proyek','Project context','项目上下文'))+'</h3><small>'+e(L('Revisi dokumen','Document revision','文档修订'))+' · <code>'+e(c.revision.slice(0,12))+'</code></small><p>'+e(c.documents.length+' '+L('dokumen acuan','reference documents','参考文档')+' · '+c.handoffCount+' handoff')+'</p>'+(c.documents.length?'<ul style="overflow-wrap:anywhere">'+c.documents.map(d=>'<li data-user-content>'+e(d.path)+' · <small>'+e(d.hash.slice(0,10))+'</small></li>').join('')+'</ul>':'<p>'+e(L('Tidak ada dokumen acuan Git yang dikenali.','No recognized tracked reference documents.','没有已识别的受跟踪参考文档。'))+'</p>');}
 if(c?.history?.length){details+='<h3>'+e(L('Riwayat proyek','Project history','项目历史'))+'</h3><ul style="overflow-wrap:anywhere">'+c.history.slice(0,8).map(h=>'<li data-user-content>'+e(h.createdAt.slice(0,10)+' · '+h.type+' · '+h.head.slice(0,10)+(h.eligible?' · '+L('sesuai revisi','matching revision','匹配的修订'):''))+'</li>').join('')+'</ul>';}if(q){details+='<h3>'+e(L('Pemeriksaan kualitas','Quality checks','质量检查'))+'</h3><p>'+e(q.checks.filter(x=>x.ok).length+'/'+q.checks.length+' '+L('pemeriksaan lulus','checks passed','项检查通过'))+'</p><ul style="overflow-wrap:anywhere">'+q.checks.slice(0,25).map(x=>'<li data-user-content>'+e((x.ok?'✓ ':'✕ ')+x.name)+' <small>'+e(x.detail)+'</small></li>').join('')+'</ul><small>'+e(q.advanced?L('Hanya pemeriksaan yang tercantum memiliki bukti.','Only listed checks have evidence.','仅列出的检查有证据。'):q.ownerNodeTests?L('Tes Node pemilik lulus sesuai bukti; build, visual, performa, dan audit keamanan penuh belum diuji.','Configured owner Node tests have evidence; build, visual, performance and full security audit not run.','已配置的所有者 Node 测试有证据；build、视觉、性能和完整安全审计未运行。'):L('Belum diuji: runtime, build, visual, performa, audit keamanan penuh.','Not run: runtime, build, visual, performance, full security audit.','未运行：运行时、build、视觉、性能、完整安全审计。'))+'</small>';}
 if(job.production||q?.production){const pr=q?.production||job.production;details+='<h3>'+e(L('Mode rilis produksi lokal','Local production release mode','本地生产发布模式'))+'</h3><p>'+e(q?.production?L('Tes dan build container lulus. Bukti eksternal pemilik tetap wajib.','Container tests and build passed. External owner evidence remains required.','容器测试和 build 已通过。仍需要外部所有者证据。'):L('Sandbox terverifikasi; pemeriksaan produk belum selesai.','Sandbox verified; product checks not yet complete.','沙盒已验证；产品检查尚未完成。'))+'</p><small style="overflow-wrap:anywhere" data-user-content>'+e(pr.engine+' · '+pr.image)+'</small>';}
 if(job.manualReview?.required?.length){details+='<h3>'+e(L('Bukti QA pemilik','Owner QA evidence','所有者 QA 证据'))+'</h3><ul>'+job.manualReview.required.map(x=>'<li data-user-content>'+e(x.category+' · '+x.status)+(x.evidence?' — '+e(x.evidence):'')+'</li>').join('')+'</ul><small>'+e(L('Pernyataan pemilik, bukan verifikasi otomatis.','Owner attestation, not automatically verified.','所有者证明，未自动验证。'))+'</small>';if(job.status==='review_ready'&&!a&&!job.running)details+=button(L('Catat bukti QA','Record QA evidence','记录 QA 证据'),'project-evidence','check');}
 if(q?.advanced){details+='<h3>'+e(L('Bukti otomatis','Automated evidence','自动化证据'))+'</h3><p>'+e(q.advanced.coverage.join(' · '))+'</p><ul style="overflow-wrap:anywhere">'+q.advanced.artifacts.map(x=>'<li data-user-content>'+e((x.evidencePath||x.path)+' · '+x.sha256.slice(0,12))+'</li>').join('')+'</ul><small>'+e(q.advanced.coverage.includes('interactive-chromium')?L('Interaksi DOM lokal yang dikonfigurasi teruji; bukan audit keamanan penuh atau pengujian backend produksi.','Configured local DOM interactions tested; not a full security audit or production backend test.','已测试已配置的本地 DOM 交互；不是完整安全审计或生产后端测试。'):L('Pratinjau statis, bukan pengujian interaksi atau audit keamanan penuh.','Static preview, not interactive testing or a full security audit.','静态预览，不是交互测试或完整安全审计。'))+'</small>';}
 if(a?.releasePacket){details+='<h3>'+e(L('Paket bukti rilis','Release evidence packet','发布证据包'))+'</h3><p style="overflow-wrap:anywhere" data-user-content>'+e(a.releasePacket.path)+'</p><small style="overflow-wrap:anywhere" data-user-content>'+e('SHA-256 '+a.releasePacket.sha256)+'</small><p>'+e(L('Bukti terikat revisi lokal, bukan sertifikasi atau deployment.','Local revision-bound evidence, not certification or deployment.','本地与修订绑定的证据，不是认证或部署。'))+'</p>';}
 if(job.delivery)details+='<p data-user-content>'+e(job.delivery.status+' · '+job.delivery.to)+'</p>';
 if(a?.status==='published'&&!job.running&&groups.some(g=>g.id===room)){if(!job.delivery)details+=button(L('Terapkan hasil ke proyek','Apply reviewed revision','应用已审查修订'),'project-deliver','check','primary');else if(job.delivery.status==='applied')details+=button(L('Rollback hasil','Rollback delivery','回滚交付'),'project-rollback','refresh');}
 if(a)details+='<p data-user-content>'+e(a.status+' · '+(a.branch||''))+'</p>';
 if(c&&q?.ok&&job.manualReview?.ok!==false&&job.status==='review_ready'&&!a&&!job.running&&groups.some(g=>g.id===room))details+=button(L('Setujui branch review','Approve review branch','批准审查 branch'),'project-approve','check','primary')+'<small>'+e(L('Membuat branch lokal baru; tidak merge atau push.','Creates a new local branch; no merge or push.','创建新的本地 branch；不合并或推送。'))+'</small>';
 return '<section class="card padded" style="margin-bottom:16px"><h2>'+e(trText('Hasil isolasi'))+'</h2><p>'+e(c?L('Konteks proyek terikat revisi. Persetujuan hanya membuat branch review.','Revision-bound project context. Approval creates a review branch only.','与修订绑定的项目上下文。批准仅创建审查 branch。'):trText('Pemeriksaan struktur saja; belum ada pengujian fungsi/build atau penerapan ke source.'))+'</p><small>'+e(trText('Revisi integrasi'))+': '+e(job.integrationHead||'—')+'</small><p class="isolated-path" data-user-content>'+e(job.integrationPath||'')+'</p><p data-user-content>'+e(job.note||'')+'</p>'+details+'</section>'}
function baseProjectPage(){return '<div class="page">'+pageHead('Proyek','Workspace lokal terpisah untuk setiap grup dan DM.',button('Pilih folder','pick-folder','folder')+button('Ganti ruang','choose-room','chevron')+button('Explorer','explorer','folder'))+'<section class="card padded" style="margin-bottom:17px"><div class="project-info"><span class="picon">'+icon('project','lg')+'</span><div class="grow"><h2>'+e(projectName)+'</h2><p class="ellipsis">'+e(projectPath||'Belum ada folder dipilih')+'</p></div>'+badge(projectStatus,projectStatus==='Bekerja'?'good':projectStatus==='Selesai'?'good':'warn')+'</div><div class="grid2" style="align-items:center"><div>'+progress(projectPct)+'<small style="display:block;margin-top:7px">'+(job?.mode==='isolated-files'?trText('Progres integrasi salinan'):trText('Progres terverifikasi'))+' · '+projectPct+'%</small></div><div style="display:flex;justify-content:flex-end;gap:8px">'+button(projectStatus==='Bekerja'?'Jeda':'Lanjutkan','project-toggle',projectStatus==='Bekerja'?'pause':'play')+button('Batalkan','project-cancel','stop','danger')+'</div></div></section><div class="project-main"><div><section class="card padded" style="margin-bottom:16px"><div class="card-head"><h2>Papan pekerjaan</h2>'+button('Tambah tugas','new-task','plus')+'</div>'+taskBoard()+'</section><section class="card padded task-form"><div class="card-head"><h2>Instruksi proyek</h2>'+badge('Otomatis','accent')+'</div><div class="field"><label>Tujuan pekerjaan</label><textarea id="task-input" placeholder="Jelaskan pekerjaan yang harus diselesaikan...">'+e(workEdits.get(room)?.task||job?.task||'')+'</textarea></div>'+modeSelect('project-mode',workEdits.get(room)?.mode||job?.mode||'auto')+isolatedProjectOptions()+'<div class="twofields"><div class="field"><label>URL preview</label><input class="input" id="project-url" value="'+e(workEdits.get(room)?.url||job?.url||'')+'" placeholder="http://localhost:5173"></div><div class="field"><label>Peninjau</label><select id="project-reviewer" class="select"><option value="">Otomatis</option>'+roster().filter(t=>t.connected).map(t=>'<option value="'+e(t.id)+'" '+((workEdits.get(room)?.reviewer===t.id||(!workEdits.get(room)?.reviewer&&t.name===job?.reviewer))?'selected':'')+'>'+e(t.name)+'</option>').join('')+'</select></div></div>'+button(groups.some(g=>g.id===room)?'Mulai kerja tim':'Mulai kerja pribadi','project-start','play','primary')+button('Opsi kerja','work-options','gear')+'</section></div><div>'+isolatedProjectResult()+'<section class="card padded project-review" style="margin-bottom:16px"><div class="card-head" style="margin-bottom:3px"><h2>Review visual</h2>'+badge('QA','accent')+'</div>'+projectPreview()+'<div style="display:flex;gap:8px;align-items:center">'+avatar(team.find(t=>t.name===job?.reviewer)||{name:'B',color:'#b97726'},'small')+'<div style="flex:1"><b style="font-size:12px">'+e(job?.reviewer||'Belum ada peninjau')+'</b><small style="display:block;margin-top:3px">Review localhost</small></div>'+badge(job?.mode==='isolated-files'||job?.mode&&job.mode!=='visual'&&!reviewFile()?'Tidak diperlukan':job?.status==='completed'&&reviewFile()?'Terverifikasi':'Belum terverifikasi',job?.mode!=='isolated-files'&&job?.status==='completed'&&!!reviewFile()?'good':'')+'</div><div class="preview-footer">'+button('Lihat hasil','preview-review','monitor')+button('Minta revisi','review-revise','edit','primary')+'</div></section><section class="card padded project-log-card"><div class="card-head"><h2>Log pengawasan</h2>'+badge(settingState.supervisor?'Aktif':'Nonaktif',settingState.supervisor?'good':'warn')+'</div>'+projectLog()+'</section></div></div></div>'}
function baseActivityPage(){const log=(job?.log||[]).slice().reverse();return '<div class="page">'+pageHead('Aktivitas','Log perintah dan hasil kerja ruang ini. Perintah dijalankan anggota AI, bukan ketik manual.',button('Bersihkan tampilan','activity-clear','trash')+button('Hentikan proses','activity-stop','stop'))+'<div class="terminal-grid"><section class="card terminal-card"><div class="terminal-top">'+icon('activity')+'<b style="font-size:12px">Log perintah & hasil</b><span class="grow ellipsis" style="font-size:11px;color:#8fa4c1">'+e(projectPath)+'</span></div><div class="terminal-output" id="terminal-output">'+terminalLines.join('\n')+'</div></section><div><section class="card padded"><div class="card-head"><h2>Log pengawasan</h2>'+badge(projectStatus,projectStatus==='Bekerja'?'good':'warn')+'</div>'+(log.length?'<div class="timeline">'+log.map(l=>'<div class="timeline-entry"><span class="timeline-dot">'+icon('activity','sm')+'</span><div><b>'+e(String(l.text||'').slice(0,300))+'</b><p>'+e(l.who||'')+' · '+e(new Date(l.at).toLocaleString('id-ID'))+'</p></div></div>').join('')+'</div>':'<p class="screen-note">Belum ada log pekerjaan di ruang ini.</p>')+'</section><section class="card padded" style="margin-top:15px"><div class="card-head"><h2>Bukti pemeriksaan</h2></div>'+((job?.checks||[]).length?(job.checks).map(c=>'<div class="list-row">'+icon(c.ok?'check':'shield')+'<div class="grow"><b>'+e(c.name||c.label||'Pemeriksaan')+'</b><small>'+e(c.detail||c.note||'')+'</small></div>'+badge(c.ok?'Lulus':'Perlu tindakan',c.ok?'good':'warn')+'</div>').join(''):'<p class="screen-note">Belum ada bukti pemeriksaan.</p>')+'</section></div></div></div>'}

function settingRow(title,desc,key){
 const managed=['supervisor','rotate','sleep','turbo','recovery','failover','master','designShots','designVision'].includes(key);
 const unavailable=managed&&(!automationLoaded||automationPending.has(key));
 return '<div class="setting-row"><div><b>'+e(title)+'</b><p>'+e(desc)+'</p></div><button type="button" class="toggle '+(settingState[key]?'on':'')+'" role="switch" aria-checked="'+!!settingState[key]+'" data-toggle="'+key+'" '+(unavailable?'disabled':'')+' aria-label="'+e(title)+'"></button></div>';
}
function baseSettingsPage(){let cats=[['general','Umum','gear'],['automation','Otomatisasi','zap'],['accounts','Akun & keamanan','shield'],['updates','Tentang & update','download']];let content;
 if(settingsTab==='automation')content='<section class="card padded"><div class="card-head"><h2>Otomatisasi kerja</h2></div>'+settingRow('Turbo & persetujuan otomatis','Otomatis menerbitkan branch review lokal yang memenuhi syarat. Izin sensitif tetap manual.','turbo')+settingRow('Pengawas tugas','Tindak lanjuti anggota yang idle ketika tugas masih aktif.','supervisor')+settingRow('Pindah konteks otomatis','Gunakan ringkasan serah-terima saat konteks penuh.','rotate')+settingRow('Mode hemat','Istirahatkan browser anggota yang standby.','sleep')+'</section>';
 else if(settingsTab==='accounts')content='<section class="card padded"><div class="card-head"><h2>Akun dan keamanan</h2></div><div class="setting-row"><div><b>Profil anggota terisolasi</b><p>Session browser per akun, login manual.</p></div>'+badge('Aktif','good')+'</div><div class="setting-row"><div><b>Pengelola akun AI</b><p>Tambah, ubah, hapus, dan login akun.</p></div>'+button('Anggota','open-team','team')+'</div></section>';
else if(settingsTab==='updates')content='<section class="card padded"><div class="project-info">'+logo()+'<div class="grow"><h2>SYNERA</h2><p>Desktop AI Workspace · '+e(window.SYNERA_VERSION||'unknown')+'</p></div>'+badge('Professional','accent')+'</div><div class="setting-row"><div><b>Versi aplikasi</b><p>Versi aplikasi terpasang.</p></div>'+button('Cek pembaruan','check-update','refresh')+'</div></section>';
 else content='<section class="card padded"><div class="card-head"><h2>Tampilan aplikasi</h2></div><div class="setting-row"><div><b>Mode gelap / terang & bahasa</b><p>Ikon matahari/bulan untuk tema, ikon globe untuk bahasa EN/ID. Pilihan tersimpan di PC ini.</p></div><span style="display:flex;gap:8px;align-items:center">'+prefButtons()+'</span></div>'+settingRow('Pembaruan kuota otomatis','Segarkan data kuota saat halaman anggota terbuka.','quota')+settingRow('Pemberitahuan aktivitas','Tampilkan aktivitas anggota dan hasil tugas.','notify')+'</section><section class="card padded"><div class="card-head"><h2>Penyimpanan lokal</h2></div><div class="setting-row"><div><b>Data workspace</b><p>Profil, proyek, percakapan, dan pengaturan disimpan di PC.</p></div>'+button('Buka proyek','open-project','folder')+'</div><div class="setting-row"><div><b>Data aplikasi</b><p>Data Kantor AI tetap tersimpan aman di lokasi lama.</p></div>'+button('Buka pengelolaan akun','open-team','team')+'</div></section>';
 return '<div class="page">'+pageHead('Setelan','Pengaturan sistem dan preferensi SYNERA.')+'<div class="settings-grid"><nav class="card settings-nav">'+cats.map(([id,label,i])=>'<button class="settings-item '+(settingsTab===id?'on':'')+'" data-settings-tab="'+id+'">'+icon(i)+' '+label+'</button>').join('')+'</nav><div class="settings-content">'+content+'</div></div></div>'}
// Real presentation adapter. No demo records or simulated responses.
function remember(){if(currentPage==='chat'&&$('#message'))drafts.set(room,$('#message').value);if(currentPage==='project'&&$('#task-input'))workEdits.set(room,{...(workEdits.get(room)||{}),task:$('#task-input').value,mode:$('#project-mode')?.value||'auto',url:$('#project-url').value,reviewer:$('#project-reviewer')?.value||'',maxConcurrency:Number($('#isolation-limit')?.value||5),projectIntelligence:$('#project-intelligence')?.checked===true,trustedNodeTests:$('#trusted-node-tests')?.checked===true});}
let chatProjection=null,chatProjectionRevision=0;
function syncState(){
 const s=engine.snapshot();state=s;const roots=new Map(s.roomRoots),jobs=new Map(s.roomJobs),quotaAttemptsById=new Map(s.quotaAttempts),quotaPendingIds=new Set(s.quotaPending);
 const activeNames=new Set(Object.values(s.typingState||{}).flat().filter(x=>Date.now()-(x.at||0)<120000).map(x=>x.name));team=s.members.map(m=>{m={...m,runtimeRole:String(m.role||''),role:String(m.role||'').replace(/\bBackned\b/gi,'Backend').replace(/\bFronted\b/gi,'Frontend'),status:activeNames.has(m.name)?'Bekerja':'Standby'};const q=s.quotaCache[m.accountId],last=quotaAttemptsById.get(m.accountId);return {...m,id:m.accountId,provider:m.service,reason:m.reasoning,quota:(q?.rows||[]).filter(x=>Number.isFinite(+x.remaining)).map(x=>({name:x.label,n:+x.remaining,reset:[x.reset,x.detail].filter(Boolean).join(' · ')})),refreshed:q?.checkedAt?new Date(q.checkedAt).toLocaleTimeString('id-ID',{hour:'2-digit',minute:'2-digit'}):'',quotaStatus:quotaPendingIds.has(m.accountId)?'Membaca kuota…':last?.status==='unavailable'?'Kuota tidak tersedia dari akun ini.':''};});
 groups=s.groups.map(g=>({...g,memberIds:g.all?team.map(t=>t.id):g.memberIds,project:roots.get(g.id)?roots.get(g.id).split(/[\\/]/).pop():'Belum ada proyek'}));
 const keys=[...groups.map(g=>g.id),...team.map(t=>t.dmRoom)];if(!keys.includes(room))room=keys.includes(s.thread)?s.thread:keys[0]||null;
 projectPath=roots.get(room)||'';projectName=projectPath.split(/[\\/]/).filter(Boolean).pop()||'Belum ada proyek';job=jobs.get(room)||null;projectStatus=({review_ready:'Siap ditinjau pemilik',running:'Bekerja',paused:'Dijeda',blocked:'Perlu tindakan',completed:'Selesai',cancelled:'Dibatalkan'})[job?.status]||'Siap';let checks=job?.checks||[];projectPct=job?.mode==='isolated-files'?(job.workers?.length?Math.round(job.workers.filter(w=>w.status==='integrated').length/job.workers.length*100):0):job?.status==='completed'?100:0;
 const all=[...jobs.values()].filter(Boolean);state.jobs=all.length;state.done=all.filter(j=>j.status==='completed').length;state.checkTotal=all.reduce((a,j)=>a+(j.checks||[]).length,0);state.checkOk=all.reduce((a,j)=>a+(j.checks||[]).filter(c=>c.ok).length,0);
 taskColumns=projectBoardColumns(job,team);
 activity=(job?.log||[]).slice(-5).reverse().map(l=>['activity',localizedWorkLog(l.text,l).text.slice(0,170),l.who+' · '+new Date(l.at).toLocaleTimeString(uiLang==='zh'?'zh-CN':uiLang==='en'?'en-US':'id-ID')]);
  const memberIdsByName=new Map(team.slice().reverse().map(t=>[t.name,t.id]));
 const raw=s.threads[room]||[],rosterKey=JSON.stringify([...memberIdsByName]);
 if(!chatProjection||chatProjection.room!==room||chatProjection.raw!==raw||chatProjection.length!==raw.length||chatProjection.last!==raw.at(-1)||chatProjection.rosterKey!==rosterKey){const append=chatProjection?.room===room&&chatProjection.raw===raw&&chatProjection.rosterKey===rosterKey&&raw.length>chatProjection.length&&(chatProjection.length===0||raw[chatProjection.length-1]===chatProjection.last);const project=m=>({...m,sender:m.me?'me':memberIdsByName.get(m.name)||m.name,time:m.at});const delta=(append?raw.slice(chatProjection.length):raw).map(project),list=append?chatProjection.list.concat(delta):delta,jobIds=append?new Set(chatProjection.jobIds):new Set();for(const m of delta)if(m.jobId)jobIds.add(m.jobId);chatProjection={room,raw,length:raw.length,last:raw.at(-1),rosterKey,list,jobIds,revision:++chatProjectionRevision};}
 messages=new Map(room?[[room,chatProjection.list]]:[]);
 typingByRoom=new Map(Object.entries(s.typingState).map(([k,v])=>[k,v.filter((m,i,list)=>{const withText=list.findIndex(x=>x.name===m.name&&x.statusText);const active=list.findIndex(x=>x.name===m.name&&x.stage!=='queued');return i===(withText>=0?withText:active>=0?active:list.findIndex(x=>x.name===m.name));}).map(m=>m.name+' '+(m.statusText||(m.stage==='media'||m.stage==='downloading'?'sedang membuat media…':m.stage==='queued'?'menunggu giliran…':'sedang mengetik…')))]).filter(x=>x[1].length));
 sessionFiles=new Map(s.draftFiles);terminalLines=[e(s.terminal||'Belum ada aktivitas · '+(projectPath||'Pilih folder proyek'))];
}
function reviewFile(){return (messages.get(room)||[]).flatMap(m=>m.files||[]).reverse().find(f=>f.kind==='image'&&f.preview&&String(f.name).toLowerCase().match(/review|qa|screenshot/));}
function modal(title,body,foot){const d=$('#dialog');d.innerHTML='<header class="modal-head"><h2>'+e(title)+'</h2>'+ib('close','close-modal','Tutup')+'</header><div class="modal-body">'+body+'</div><footer class="modal-foot">'+foot+'</footer>';d.showModal();translateUi(d);syncNativeDm()}
const cancel=()=>button('Batal','close-modal');
function closeModal(){if(memberEdit&&(memberEdit.starting||memberEdit.token)){void cancelMemberProvider(memberEdit);return;}memberEdit=null;const d=$('#dialog');photoGeneration++;photoBusy=false;if(d?.open)d.close();requestAnimationFrame(()=>syncNativeDm())}
const field=(id,label,value='',type='text')=>'<div class="field"><label for="'+id+'">'+e(label)+'</label><input type="'+type+'" class="input" id="'+id+'" value="'+e(value)+'"></div>';
function groupModal(g){modal(g?'Pengaturan grup':'Buat grup baru',field('view-group-name','Nama grup',g?.name)+ '<div class="field"><label>Anggota grup</label>'+team.map(t=>'<label class="check-row"><input type="checkbox" name="view-group-member" value="'+e(t.id)+'" '+(!g||g.memberIds.includes(t.id)?'checked':'')+'>'+avatar(t,'small',false)+' '+e(t.name)+' <small>'+e(t.role)+'</small></label>').join('')+'</div>',(g?button('Hapus grup','delete-group','trash','danger','data-id="'+e(g.id)+'"'):'')+cancel()+button('Simpan','save-group','check','primary','data-id="'+e(g?.id||'')+'"'))}
function firstRunModal(){modal('Selamat datang di SYNERA','<p class="screen-note">Tiga langkah, semua bisa dilewati dan dilanjutkan dari Setelan.</p>'
+'<div class="setting-row"><div><b>1. Tambah anggota pertama</b><p>Pilih layanan Muse, ChatGPT, Gemini, atau Claude, lalu login manual di jendela anggota. Password tidak disimpan aplikasi.</p></div></div>'
+'<div class="setting-row"><div><b>2. Pilih folder proyek lokal</b><p>Anggota bekerja langsung di folder proyek PC ini. Chat bersih tanpa kata tambahan; SYNERA mengenali proyek secara internal.</p></div></div>'
+'<div class="setting-row"><div><b>3. Buat grup sendiri</b><p>Tidak ada grup bawaan. Buat grup, pilih anggota dan perannya, lalu pilih folder proyek. Semua jalan langsung di PC ini, tanpa kode pasangan.</p></div></div>',
button('Lewati dulu','first-run-skip')+button('Buat grup','first-run-group','team')+button('Tambah anggota','first-run-member','plus','primary'))}
let memberEdit=null;
const ml=(id,en,zh)=>uiLang==='zh'?(zh??en):uiLang==='en'?en:id;
function skillModeLabel(mode){return ({automatic:ml('Otomatis','Automatic','自动'),manual:'Manual',hybrid:ml('Hibrida','Hybrid','混合'),disabled:ml('Nonaktif','Disabled','已禁用')})[mode]||mode;}
function agentSaveLabel(){
 const edit=memberEdit,btn=$('#dialog [data-act=save-agent]'),provider=$('#agent-provider');if(!edit||!btn||!provider)return;
 const changing=!!edit.id&&(provider.value!==edit.originalProvider||edit.sameAccount);
 btn.innerHTML=icon(changing?'login':'check','sm')+e(changing?ml('Login & Simpan','Login & Save','登录并保存'):ml('Simpan','Save','保存'));
 btn.disabled=photoBusy||edit.starting||!!edit.token;
}
function lockMemberEdit(edit,locked){
 if(memberEdit!==edit)return;
 for(const el of $('#dialog').querySelectorAll('.modal-body input,.modal-body select,.modal-body button,[data-act=delete-agent]')){
  if(locked&&el.dataset.memberPriorDisabled===undefined){el.dataset.memberPriorDisabled=el.disabled?'1':'0';el.disabled=true;}
  else if(!locked&&el.dataset.memberPriorDisabled!==undefined){el.disabled=el.dataset.memberPriorDisabled==='1';delete el.dataset.memberPriorDisabled;}
 }
 agentSaveLabel();
}
function filterAgentSkills(){
 const query=($('#agent-skill-search')?.value||'').trim().toLowerCase();
 for(const item of $('#agent-skill-list')?.querySelectorAll('label')||[])item.hidden=!!query&&!item.textContent.toLowerCase().includes(query);
}
document.addEventListener('input',ev=>{if(ev.target.id==='agent-skill-search')filterAgentSkills();});
function agentSkillVisibility(){
 const mode=$('#agent-skill-mode')?.value,list=$('#agent-skill-list');
 if($('#agent-skill-search'))$('#agent-skill-search').hidden=!['manual','hybrid'].includes(mode);if(list)list.hidden=!['manual','hybrid'].includes(mode);
 const hint=$('#agent-skill-hint');if(hint)hint.textContent=mode==='disabled'?ml('Tidak memuat instruksi skill untuk anggota ini.','No extra skill instructions for this member.','该成员没有额外的技能指令。'):mode==='manual'?ml('Hanya skill terpilih yang aktif untuk anggota ini.','Only selected, enabled skills are used.','仅使用已选择且已启用的技能。'):mode==='automatic'?ml('Memilih skill aktif berdasarkan kebutuhan tugas.','Select enabled skills based on the task.','根据任务选择已启用的技能。'):ml('Skill pilihan utama ditambah skill pendukung yang relevan.','Prefer selected skills and relevant supporting skills.','优先使用已选择的技能和相关的辅助技能。');
}
async function loadAgentSkills(edit,role){
 const gen=++edit.skillGeneration,member={role,skillConfig:edit.explicitConfig};
 try{
  const r=ok(await engine.skillMemberOptions(member));if(memberEdit!==edit||gen!==edit.skillGeneration||!$('#dialog').open||edit.starting||edit.token)return;
  edit.optionsReady=true;edit.options=r.skills||[];const cfg=r.config||{mode:'hybrid',ids:[]};
  if(!edit.skillTouched){edit.ids=new Set(cfg.ids||[]);$('#agent-skill-mode').value=cfg.mode;}
  const items=edit.options,known=new Set(items.map(x=>x.id));
  $('#agent-skill-list').innerHTML=items.map(sk=>'<label class="check-row"><input type="checkbox" name="agent-skill" value="'+e(sk.id)+'" '+(edit.ids.has(sk.id)?'checked':'')+'><span><b data-user-content>'+e(sk.name)+'</b><small> · '+e(sk.enabled?sk.source||ml('Milik pengguna','Custom','自定义'):ml('Nonaktif global','Globally disabled','全局禁用'))+'</small></span></label>').join('')
   +[...edit.ids].filter(id=>!known.has(id)).map(id=>'<label class="check-row"><input type="checkbox" name="agent-skill" value="'+e(id)+'" checked><span data-user-content>'+e(id)+'</span><small>'+e(ml('Tidak tersedia','Unavailable','不可用'))+'</small></label>').join('')
   +(!items.length?'<p class="screen-note">'+e(ml('Belum ada skill. Impor skill melalui menu Skill.','No skills installed. Import your own from Skills.','尚未安装技能。从「技能」中导入你自己的技能。'))+'</p>':'');
  $('#agent-skill-mode').disabled=false;agentSkillVisibility();filterAgentSkills();
  const suggestion=$('#agent-skill-suggest');if(suggestion)suggestion.textContent=(r.suggestions||[]).length?ml('Saran: ','Suggested: ','建议：')+(r.suggestions||[]).join(', '):'';
 }catch(err){if(memberEdit===edit&&gen===edit.skillGeneration){$('#agent-skill-list').textContent=ml('Daftar skill belum dapat dimuat. Pengaturan lama dipertahankan.','Skill library unavailable. Existing configuration will be retained.','技能库不可用。现有配置将被保留。');}}
}
function agentModal(t){
 photoGeneration++;photoBusy=false;photoDraft=validPhoto(t?.photo)?t.photo:'';
 const edit=memberEdit={id:t?.id||'',originalProvider:t?.provider||'Muse',originalName:t?.name||'',explicitConfig:t?.skillConfig,ids:new Set(t?.skillConfig?.ids||[]),skillTouched:false,optionsReady:false,skillGeneration:0,sameAccount:false,token:null,starting:false,polling:false};
 const skillSection='<div class="field"><label for="agent-skill-mode">'+e(ml('Konfigurasi skill','Skill configuration','技能配置'))+'</label><select id="agent-skill-mode" class="select" disabled>'+['automatic','manual','hybrid','disabled'].map(m=>'<option value="'+m+'" '+((t?.skillConfig?.mode||'hybrid')===m?'selected':'')+'>'+e(skillModeLabel(m))+'</option>').join('')+'</select><p class="screen-note" id="agent-skill-hint"></p><p class="screen-note" id="agent-skill-suggest"></p><input id="agent-skill-search" type="search" class="input" placeholder="'+e(ml('Cari skill…','Search skills…','搜索技能…'))+'" aria-label="'+e(ml('Cari skill','Search skills','搜索技能'))+'"><div id="agent-skill-list" class="member-skill-list">'+e(ml('Memuat daftar skill…','Loading skill library…','正在加载技能库…'))+'</div></div>';
 modal(t?'Pengaturan anggota':'Tambah anggota',photoMarkup(t)+field('agent-name','Nama anggota',t?.name)+field('agent-role','Peran',t?.role)+'<div class="field"><label>Layanan AI</label><select id="agent-provider" class="select">'+['Muse','ChatGPT','Gemini','Claude'].map(x=>'<option '+(t?.provider===x?'selected':'')+'>'+x+'</option>').join('')+'</select></div><p class="screen-note">Login manual; password tidak disimpan aplikasi.</p>'+(t?'<div class="field">'+button(ml('Ganti akun provider yang sama','Change account on same provider','更换同一服务商的账号'),'change-provider-account','','quiet')+'<p class="screen-note" id="agent-provider-note"></p></div>':'')+skillSection+'<p class="screen-note" role="status" id="agent-switch-status"></p>',(t?button('Hapus anggota','delete-agent','trash','danger','data-id="'+e(t.id)+'"'):'')+cancel()+button('Simpan','save-agent','check','primary','data-id="'+e(t?.id||'')+'"'));
 agentSaveLabel();agentSkillVisibility();void loadAgentSkills(edit,t?.role||'');
}
function memberValues(){
 const edit=memberEdit;
 return {name:$('#agent-name').value.trim(),role:$('#agent-role').value.trim(),provider:$('#agent-provider').value,photo:photoDraft,...(edit?.skillTouched&&edit.optionsReady?{skillConfig:{mode:$('#agent-skill-mode').value,ids:[...edit.ids]}}:{})};
}
function releaseMemberDialog(edit){
 if(memberEdit!==edit)return;
 clearTimeout(edit.pollTimer);memberEdit=null;closeModal();
}
function switchMessage(edit,msg){if(memberEdit===edit&&$('#agent-switch-status'))$('#agent-switch-status').textContent=msg;}
async function pollMemberProvider(edit){
 if(memberEdit!==edit||!edit.token||edit.polling)return;
 edit.polling=true;
 try{
  const r=ok(await engine.pollProviderSwitch(edit.id,edit.token));
  if(r.committed){edit.token=null;releaseMemberDialog(edit);updateView(true);notify(ml('Provider berhasil diganti.','Provider changed successfully.','服务商更换成功。'));return;}
  if(r.cancelled){edit.token=null;releaseMemberDialog(edit);return;}
  if(memberEdit===edit&&edit.token)edit.pollTimer=setTimeout(()=>pollMemberProvider(edit),2500);
 }catch(err){
  // The engine may have committed before a transport/UI interruption.
  // Query cancellation/reconciliation instead of claiming the old account was retained blindly.
  const token=edit.token;edit.token=null;
  if(token){try{const state=await engine.cancelProviderSwitch(edit.id,token);if(state?.committed){releaseMemberDialog(edit);updateView(true);return;}}catch{}}
  switchMessage(edit,String(err.message||err));if(memberEdit===edit){edit.starting=false;lockMemberEdit(edit,false);if(!edit.optionsReady)void loadAgentSkills(edit,$('#agent-role').value.trim());}
 }finally{edit.polling=false;}
}
async function cancelMemberProvider(edit){
 if(!edit||memberEdit!==edit)return;
 if(edit.starting&&!edit.token){switchMessage(edit,ml('Jendela login sedang dibuka.','Opening the login window.','正在打开登录窗口。'));return;}
 clearTimeout(edit.pollTimer);const token=edit.token;
 if(token){try{const r=ok(await engine.cancelProviderSwitch(edit.id,token));if(r.committed)updateView(true);}catch(err){switchMessage(edit,String(err.message||err));return;}}
 edit.token=null;releaseMemberDialog(edit);
}
async function saveMemberSettings(){
 const edit=memberEdit;if(!edit||photoBusy||edit.starting||edit.token)return;
 const values=memberValues();
 if(!values.name||!values.role)throw Error(ml('Isi nama dan peran.','Enter a member name and role.','请输入成员名称和角色。'));
 if(edit.id&&(values.provider!==edit.originalProvider||edit.sameAccount)){
  edit.starting=true;lockMemberEdit(edit,true);switchMessage(edit,ml('Memeriksa keamanan sesi lama…','Checking the previous session…','正在检查之前的会话…'));
  try{
   const r=ok(await engine.beginProviderSwitch(edit.id,values,edit.sameAccount));if(!r.token)throw Error('Missing login token.');
   edit.token=r.token;switchMessage(edit,ml('Login manual pada jendela provider baru. Simpan otomatis setelah terverifikasi, atau pilih Batal.','Sign in manually in the new provider window. Saves after verification, or choose Cancel.','在新的服务商窗口中手动登录。验证后保存，或选择取消。'));
   void pollMemberProvider(edit);
  }catch(err){switchMessage(edit,String(err.message||err));}
  finally{edit.starting=false;if(!edit.token)lockMemberEdit(edit,false);else agentSaveLabel();}
  return;
 }
 ok(await engine.saveAgent(edit.id,values));releaseMemberDialog(edit);updateView(true);
}
document.addEventListener('change',ev=>{
 const edit=memberEdit;if(!edit||!$('#dialog')?.open)return;
 const t=ev.target;
 if(t.id==='agent-provider'){edit.sameAccount=false;const note=$('#agent-provider-note');if(note)note.textContent=t.value!==edit.originalProvider?ml('Login baru diperlukan; akun lama dipertahankan sampai berhasil.','New login required; the old account remains until verified.','需要重新登录；验证前旧账号保持不变。'):'';agentSaveLabel();}
 if(t.id==='agent-skill-mode'){edit.skillTouched=true;agentSkillVisibility();}
 if(t.name==='agent-skill'){edit.skillTouched=true;if(t.checked)edit.ids.add(t.value);else edit.ids.delete(t.value);}
 if(t.id==='agent-role'&&!edit.skillTouched&&!edit.explicitConfig)void loadAgentSkills(edit,t.value.trim());
});
$('#dialog')?.addEventListener('cancel',ev=>{if(memberEdit&&(memberEdit.token||memberEdit.starting)){ev.preventDefault();void cancelMemberProvider(memberEdit);}else memberEdit=null;});
function ok(r){if(r?.ok===false)throw Error(r.error||r.stderr||'Operasi gagal');return r;}
function restoreInputs(){v3RestoreComposer();const d=workEdits.get(room);if(currentPage==='project'&&d){if($('#task-input'))$('#task-input').value=d.task||'';if($('#project-mode'))$('#project-mode').value=d.mode||'auto';if($('#project-url'))$('#project-url').value=d.url||'';if($('#project-reviewer'))$('#project-reviewer').value=d.reviewer||'';if($('#isolation-limit'))$('#isolation-limit').value=String(d.maxConcurrency||5);if($('#project-intelligence'))$('#project-intelligence').checked=d.projectIntelligence??true;if($('#trusted-node-tests'))$('#trusted-node-tests').checked=d.trustedNodeTests===true;}}
let previousKey='',lastActivity='';
const photoRevisions=new Map();let nextPhotoRevision=0;
function photoRevision(t){const value=t.photo||'',old=photoRevisions.get(t.id);if(old&&old.value===value)return old.revision;const revision=++nextPhotoRevision;photoRevisions.set(t.id,{value,revision});return revision;}
// The corner notification uses the same short wording as the chat.
function localizedWorkLog(text,meta={}){
 const raw=String(text||'');
 return window.SYNERA_NOTICE?.localizeLog(raw,{lang:uiLang,members:team.map(t=>t.name),translate:trText,system:meta.system!==false,code:meta.code,member:meta.member})||{text:raw,detail:''};
}
function activityToast(text){const last=(job?.log||[]).at(-1),v=localizedWorkLog(last?.text||text,last||{}),t=last?.system===false?(tt('Laporan agent diterima. Lihat Aktivitas.','Agent report received. See Activity.','已收到 Agent 报告。见「活动」。')):v.text;return t.length>140?t.slice(0,139).trimEnd()+'…':t;}
function signature(){let s=state;return JSON.stringify([currentPage,room,currentPage==='chat'?[engine.historyState(room),engine.historyPageState(room)]:null,team.map(t=>[t.id,t.name,t.role,photoRevision(t),t.connected,t.status,t.quota,t.quotaStatus,t.refreshed]),groups,projectPath,projectStatus,job,activity,['chat','canvas'].includes(currentPage)?[chatProjection?.revision,v3CompletedRevision]:null,typingByRoom.get(room),canvasFilter,sessionFiles.get(room),currentPage==='terminal'?s.terminal:null]);}
function updateView(force=false){if(!force&&(document.hidden||$('#dialog')?.open))return;remember();syncState();const key=signature();if(!force&&key===previousKey)return;if(!$('#main'))return;
 if($('#dialog')?.open)return;const active=document.activeElement,focused=active&&active.closest('#app')&&['INPUT','TEXTAREA','SELECT'].includes(active.tagName);
 if(focused&&currentPage!=='chat'&&!force)return;previousKey=key;const latestLog=(job?.log||[]).at(-1),newest=latestLog?String(latestLog.at||'')+'|'+String(latestLog.text||''):activity[0]?.[1]||'';if(lastActivity&&newest&&newest!==lastActivity&&settingState.notify)notify(activityToast(newest));lastActivity=newest;
 if(currentPage==='canvas'&&!force&&window.SYNERA_DS?.refresh?.({team:roster(),room:room||'global',roomLabel:currentRoom()?.name||'Global',projectName,projectPath,uiLang,uiMode})){return;} if(currentPage==='chat'&&typeof v3PatchChat==='function'&&v3PatchChat()){const chip=$('.live-chip');if(chip)chip.innerHTML='<span class="status-dot"></span>'+trText(team.filter(x=>x.connected).length+' terhubung');return;}
 const keep=focused?{id:active.id,val:active.value,start:active.selectionStart,end:active.selectionEnd}:null;renderPage();restoreInputs();if(keep?.id&&$('#'+keep.id)){const el=$('#'+keep.id);el.value=keep.val;el.focus();try{el.setSelectionRange(keep.start,keep.end)}catch{}}
 if(!firstRunShown&&!document.getElementById('boot')&&!team.length&&!localStorage.getItem('synera-first-run-done')&&!$('#dialog')?.open){firstRunShown=true;firstRunModal();}
 const chip=$('.live-chip');if(chip)chip.innerHTML='<span class="status-dot"></span>'+trText(team.filter(x=>x.connected).length+' terhubung');
}
let roomSelectionEpoch=0;
async function chooseRoom(key){const epoch=++roomSelectionEpoch;remember();saveChatScroll();v3SaveComposer();if(currentPage==='canvas')window.SYNERA_DS?.suspend?.();mentionOpen=false;nativeOpenRoom=null;room=key;const opening=engine.openRoom(key);syncState();renderPage();restoreInputs();syncNativeDm();await opening;if(epoch!==roomSelectionEpoch||room!==key)return false;updateView(true);return true;}
// File task choice for the next message, per room. It works in every language
// because the engine receives the choice itself, not a guess from the wording.
const taskModes=new Map();
function taskPickMarkup(){const v=taskModes.get(room)||'';return '<label class="task-pick '+(v?'on':'')+'" title="'+e(wt('Jadikan pesan ini tugas file di folder proyek','Make this message a file task in the project folder','将此消息设为项目文件夹中的文件任务'))+'">'+icon('project','sm')+'<select id="task-mode" aria-label="'+e(wt('Tugas file','File task','文件任务'))+'">'+[['',wt('Tugas file: otomatis','File task: automatic','文件任务：自动')],['read-only',wt('Tugas file: hanya baca','File task: read only','文件任务：只读')],['files',wt('Tugas file: boleh mengubah','File task: may edit','文件任务：可编辑')]].map(([k,l])=>'<option value="'+k+'" '+(k===v?'selected':'')+'>'+e(l)+'</option>').join('')+'</select></label>';}
document.addEventListener('change',ev=>{if(ev.target.id!=='task-mode')return;const v=ev.target.value;if(v)taskModes.set(room,v);else taskModes.delete(room);ev.target.closest('.task-pick').classList.toggle('on',!!v);if(v&&!projectPath)notify(wt('Pilih folder proyek ruang ini dahulu.','Choose a project folder for this room first.','请先为此房间选择项目文件夹。'));$('#message')?.focus();});
// While only the design team is working the owner can still write to them.
function designTyping(){const l=typingByRoom.get(room)||[];return l.length>0&&l.every(x=>/ Design Studio: /.test(x));}
const pendingOwnerSaves=new Set();
async function sendMessage(){if(clipboardPending.has(room)){notify(wt('Tunggu lampiran selesai ditambahkan.','Wait for attachments to finish importing.','请等待附件导入完成。'));return}if((typingByRoom.get(room)||[]).length&&!designTyping()||stopRooms.has(room)||pendingOwnerSaves.has(room))return;
 const input=$('#message'),text=input?.value.trim()||'';if(!room||(!text&&!(sessionFiles.get(room)||[]).length))return;
 if(/^\/kerja(?:\s|$)/i.test(text)){workEdits.set(room,{task:text.replace(/^\/kerja\s*/i,''),url:''});drafts.set(room,'');input.value='';go('project');restoreInputs();return}
 const sendRoom=room;pendingOwnerSaves.add(sendRoom);
 try{
  if(!await engine.ensureHistory(sendRoom)){notify(wt('Riwayat ruang belum siap. Draf tetap disimpan.','Room history is not ready. Draft retained.','房间历史尚未就绪。草稿已保留。'));return}
  if(room!==sendRoom||$('#message')?.value.trim()!==text)return;
  const taskMode=taskModes.get(sendRoom)||null;
  await engine.send(text,sendRoom,{taskMode,onAccepted:()=>{
    // Clear only the exact draft that was committed, not a newer edit.
    if(drafts.get(sendRoom)?.trim()===text)drafts.set(sendRoom,'');
    if(room===sendRoom){const readyInput=$('#message');if(readyInput?.value.trim()===text){readyInput.value='';drafts.set(sendRoom,'');toggleMention(false);resizeComposer();jumpBottom();}}
    if(taskModes.get(sendRoom)===taskMode)taskModes.delete(sendRoom);
    if(room===sendRoom){const picker=$('#task-mode');if(picker&&taskModes.get(sendRoom)==null){picker.value='';picker.closest('.task-pick').classList.remove('on');}}
    pendingOwnerSaves.delete(sendRoom);updateView(true);
  }});updateView(true);
 }finally{pendingOwnerSaves.delete(sendRoom);}
}
async function showExplorer(dir=projectPath){if(!dir)throw Error('Pilih folder proyek dahulu');let r=ok(await api.listFiles(dir,room));modal('Explorer proyek','<p class="screen-note">'+e(dir)+'</p>'+ (r.entries||[]).map(f=>button(f.name,f.isDir?'browse-dir':'edit-file',f.isDir?'folder':'file','','data-path="'+e(f.path)+'"')).join(''),button('Tutup','close-modal'))}
function workDraft(){remember();return {...(workEdits.get(room)||{}),task:workEdits.get(room)?.task||'',url:workEdits.get(room)?.url||'',preview:workEdits.get(room)?.preview||'',commit:!!workEdits.get(room)?.commit,autoGit:!!workEdits.get(room)?.autoGit,autoMerge:!!workEdits.get(room)?.autoMerge,freeTerminal:!!workEdits.get(room)?.freeTerminal}}
function dmProjectModal(task=workEdits.get(room)?.task||'',mode=workEdits.get(room)?.mode||job?.mode||'auto'){
 const member=team.find(t=>t.dmRoom===room);
 if(!member)throw Error('Pilih ruang DM.');
 modal('Kerjakan proyek - '+member.name,
   '<div class="field"><label>Folder proyek lokal</label><p class="screen-note">'+e(projectPath||'Folder belum dipilih')+'</p>'+button('Pilih folder','dm-project-folder','folder')+'</div><div class="field"><label>Instruksi untuk '+e(member.name)+'</label><textarea id="dm-task" style="width:100%;min-height:130px" placeholder="Jelaskan perubahan yang harus dikerjakan...">'+e(task)+'</textarea></div>'+modeSelect('dm-mode',mode)+'<p class="screen-note">Pilih folder untuk menghubungkan konteks. Instruksi lokal bisa dikirim lewat DM atau tombol Mulai kerja.</p>',
   cancel()+button('Buka proyek','open-project','project')+button('Mulai kerja','dm-project-start','play','primary'));
}
async function act(name,el){const id=el?.dataset.id,t=getAgent(id),g=groups.find(x=>x.id===id);switch(name){
case'dm-project':dmProjectModal();break;
case'dm-project-folder':{const task=$('#dm-task')?.value||'',mode=$('#dm-mode')?.value||'auto';await engine.project();syncState();closeModal();dmProjectModal(task,mode);break;}
case'dm-project-start':{
 const task=$('#dm-task')?.value.trim()||'';
 if(!task)throw Error('Isi instruksi proyek.');
 if(!projectPath)throw Error('Pilih folder proyek dahulu.');
 if(job?.running||job?.status==='paused'||job?.status==='blocked')throw Error('Ruang masih memiliki tugas aktif. Buka proyek untuk mengelolanya.');
 const mode=$('#dm-mode')?.value||'auto';const d={...workDraft(),task,mode,...(mode==='read-only'?{url:'',preview:'',commit:false}:{})};workEdits.set(room,d);await engine.startWork(d);closeModal();updateView(true);break;
}
case'claim-dm':{const m=team.find(t=>t.dmRoom===room),v=dmContextStates.get(room);if(!m||v?.state!=='foreign'||!v.claimToken)throw Error('Buka chat ruang lama terlebih dahulu.');if(!await syneraAsk('Gunakan percakapan ini sebagai DM? Riwayat tetap ada. Pekerjaan otomatis ruang lama akan memakai chat terpisah.'))break;const r=ok(await engine.syncDmContext(m.id,room,v.claimToken));if(r.state)applyDmState(r.state);notify('Percakapan DM siap. Kirim pesan seperti biasa.');break;}
case'sync-dm-context':{const m=team.find(t=>t.dmRoom===room);if(!m)throw Error('Buka DM anggota.');if(dmContextStates.get(room)?.state==='uncertain'&&!await syneraAsk('Pastikan pesan konteks sebelumnya belum terkirim sebelum mencoba ulang. Lanjutkan?'))break;await engine.syncDmContext(m.id,room);break;}
case'dm-archive':v3OpenArchive();break;

case'retry-dm':syncNativeDm(true);break;
case'skill-pick':await skillAction(()=>api.skillPick(),'Skill terpasang dan aktif.');break;
case'skill-search':{const q=$('#skill-query')?.value.trim();if(!q)throw Error('Isi kata pencarian skill.');notify('Mencari skill di GitHub...');await skillAction(()=>api.skillSearch({query:q}),'Skill menunggu persetujuan di menu Skill.');break;}
case'skill-url':{const u=$('#skill-url')?.value.trim();if(!u)throw Error('Isi tautan skill.');await skillAction(()=>api.skillInstallUrl({url:u}),'Skill menunggu persetujuan di menu Skill.');break;}
case'skill-approve':await skillAction(()=>api.skillApprove({id:el.dataset.id}),'Skill terpasang dan aktif.');break;
case'skill-reject':await skillAction(()=>api.skillReject({id:el.dataset.id}));break;
case'skill-toggle':await skillAction(()=>api.skillToggle({id:el.dataset.id,enabled:el.dataset.enabled!=='1'}));break;
case'skill-remove':if(await syneraAsk('Hapus skill ini dari SYNERA?',{danger:true}))await skillAction(()=>api.skillRemove({id:el.dataset.id}));break;
case'open-native':if(!groups.some(g=>g.id===room)&&team.some(t=>t.dmRoom===room&&t.connected)){remember();saveChatScroll();nativeOpenRoom=room;renderPage();}break;
case'close-native':nativeOpenRoom=null;syncNativeDm();renderPage();break;
case'dm-save-file':await api.saveAttachment(id);break;
case'open-team':go('team');break;case'open-chat':go('chat');break;case'open-project':closeModal();go('project');break;
case'new-group':groupModal();break;case'edit-group':groupModal(groups.find(x=>x.id===room));break;
case'save-group':{const r=ok(await engine.saveGroup(id,{name:$('#view-group-name').value.trim(),memberIds:$$('input[name=view-group-member]:checked').map(x=>x.value)}));closeModal();await chooseRoom(r.room);go('chat');break;}
case'delete-group':{const r=await engine.deleteGroup(id);if(r.cancelled)break;ok(r);closeModal();room=r.room;updateView(true);break;}
case'new-agent':agentModal();break;case'edit-agent':agentModal(t||team.find(t=>t.dmRoom===room));break;case'account-info':accountInfo(t||team.find(t=>t.dmRoom===room));break;case'pick-photo':await pickProfilePhoto();break;case'remove-photo':photoGeneration++;photoBusy=false;photoDraft='';if($('#dialog [data-act=save-agent]'))$('#dialog [data-act=save-agent]').disabled=false;refreshPhoto();break;
case'change-provider-account':if(memberEdit&&!memberEdit.starting&&!memberEdit.token){memberEdit.sameAccount=!memberEdit.sameAccount;$('#agent-provider').value=memberEdit.originalProvider;$('#agent-provider-note').textContent=memberEdit.sameAccount?ml('Akun baru pada provider yang sama akan menggunakan sesi terpisah.','The new account on the same provider will use an isolated session.','同一服务商的新账号将使用隔离会话。'):'';agentSaveLabel();}break;
case'save-agent':await saveMemberSettings();break;
case'delete-agent':if(memberEdit&&(memberEdit.token||memberEdit.starting))break;{const result=await engine.deleteAgent(id);if(result.ok){closeModal();updateView(true)}else if(!result.cancelled)notify(result.error||'Gagal menghapus akun.');break;}
case'open-account':await engine.account(id);updateView(true);break;
case'refresh-quota':await engine.quota(id);updateView(true);break;case'refresh-all':await engine.allQuotas();updateView(true);break;
case'toggle-context':contextOpen=!contextOpen;remember();renderPage();break;case'room-menu':modal('Pengaturan ruang',button('Pengaturan '+(groups.some(x=>x.id===room)?'grup':'anggota'),groups.some(x=>x.id===room)?'edit-group':'edit-agent','gear')+(groups.some(g=>g.id===room)?'':button('Buka akun ruang','open-room-browser','external'))+button('Buka proyek','open-project','folder'),button('Tutup','close-modal'));break;
case'open-synera-browser':await ok(await api.openSyneraBrowser({room,member:el.dataset.member,url:el.dataset.url,cardId:el.dataset.card,status:el.dataset.status}));break;case'handback-synera-browser':await ok(await api.handBackSyneraBrowser({room,member:el.dataset.member,url:el.dataset.url,cardId:el.dataset.card,status:el.dataset.status}));break;case'open-room-browser':closeModal();if(!groups.some(g=>g.id===room)&&team.some(t=>t.dmRoom===room&&t.connected)){remember();saveChatScroll();nativeOpenRoom=room;renderPage();}break;case'reset-chat':{const k=room;if(recoveryRooms.has(k))break;recoveryRooms.add(k);updateView(true);try{const r=await engine.recoverRoom(k);notify(r.ok?(tt('Sesi dipulihkan','Session restored','会话已恢复')):(r.error||(tt('Pemulihan belum selesai','Recovery incomplete','恢复未完成'))));}finally{recoveryRooms.delete(k);updateView(true)}break;}
case'attach':case'send-image':remember();await engine.attach();updateView(true);break;
case'remove-file':engine.removeFile(room,id);updateView(true);break;
case'mention':toggleMention();break;case'mention-select':if(t&&roster().some(x=>x.id===t.id))addMention(t.name);break;case'mention-all':if(groups.some(g=>g.id===room))addMention('semuanya');break;case'jump-bottom':jumpBottom();break;
case'chat-stop':{const k=room;if(stopRooms.has(k))break;stopRooms.add(k);updateView(true);try{const r=await api.chatStop(k);notify(r.ok?(tt('Permintaan berhenti dikirim; menunggu konfirmasi layanan.','Stop requested; waiting for provider confirmation.','已请求停止；等待服务商确认。')):(r.error||'Stop unavailable'));}finally{stopRooms.delete(k);updateView(true)}break;}
 case'media-preview':{const f=(messages.get(room)||[]).flatMap(m=>m.files||[]).find(f=>f.id===id);if(!f)break;if(wsState().control?.takenOver){notify(tt('Kembalikan kontrol browser dahulu','Return browser control first','请先交还浏览器控制'));break}await window.syneraBoot.loadPreview();await wsOpenAttachment(f);break;}
 case'media-back':await window.syneraBoot.loadPreview();if(await wsClearPreview(wsState()))refreshWorkspace(true);break;case'pdf-prev':await wsPdfPage(-1);break;case'pdf-next':await wsPdfPage(1);break;case'editor-copy':case'editor-find':case'editor-undo':case'editor-redo':case'editor-save':await wsEditorAction(name);break;
 case'media-fullscreen':{const v=$('.ws-media-view .chat-video')||$('.ws-media-view .chat-img');if(v?.requestFullscreen)await v.requestFullscreen();break;}
 case'preview-file':break;
case'choose-room':modal('Pilih ruang proyek','<div class="field"><label>Ruang</label><select id="choose-room-select" class="select">'+[...groups,...team].map(x=>'<option value="'+e(x.dmRoom||x.id)+'" '+((x.dmRoom||x.id)===room?'selected':'')+'>'+e(x.name)+'</option>').join('')+'</select></div>',cancel()+button('Pilih','confirm-room','check','primary'));break;
case'confirm-room':{const key=$('#choose-room-select').value;closeModal();await chooseRoom(key);break;}
case'pick-folder':await engine.project();updateView(true);break;
case'project-toggle':if(!job?.running&&['paused','blocked'].includes(job?.status)&&(job?.takeover||job?.takeoverRequested)){notify(tt('Gunakan serah-terima pemilik di Design Studio.','Use owner handback in Design Studio.','在 Design Studio 中使用所有者交还。'));break;}if(job?.running)await engine.workAction('workPause');else if(['paused','blocked'].includes(job?.status)){if(job?.safetyPolicy==='isolated-files-v1'&&job.status==='blocked'&&!await syneraAsk(tt('Lanjutkan checkpoint terverifikasi? Review yang gagal atau tugas timeout yang sudah tidak aktif dapat memulai percobaan baru dan memakai kuota. Hasil selesai dan jurnal lama dipertahankan. Pesan ambigu tidak dikirim ulang.','Resume verified checkpoint? A failed read-only review or a settled timed-out task may start a new independent attempt and use provider quota. Completed work and old receipts are retained. Uncertain sends are never replayed.','恢复已验证检查点？失败的只读审查或已结束的超时任务可能会开始新的独立尝试并消耗服务商额度。已完成工作和旧回执会保留。不确定的发送绝不重放。')))break;await engine.workAction('workResume');}else notify('Mulai kerja dari instruksi proyek.');updateView(true);break;
case'project-start':await engine.startWork(workDraft());updateView(true);break;
case'project-evidence':{const required=job?.manualReview?.required;if(!required?.length||job.status!=='review_ready'||job.approval)break;modal(tt('Catat bukti QA pemilik','Record owner QA evidence','记录所有者 QA 证据'),'<p>'+e(uiLang==='en'?'Only record checks you actually performed on revision '+job.integrationHead:'Catat hanya pemeriksaan yang benar-benar dilakukan pada revisi '+job.integrationHead)+'</p><input type="hidden" id="owner-qa-head" value="'+e(job.integrationHead)+'"><input type="hidden" id="owner-qa-room" value="'+e(room)+'"><div class="field"><label>'+e(tt('Kategori','Category','类别'))+'</label><select class="select" id="owner-qa-category">'+required.map(x=>'<option value="'+e(x.category)+'">'+e(x.category)+'</option>').join('')+'</select></div><div class="field"><label>'+e(tt('Hasil','Result','结果'))+'</label><select class="select" id="owner-qa-status"><option value="pass">PASS</option><option value="fail">FAIL</option></select></div><div class="field"><label>'+e(tt('Deskripsi bukti (tidak diverifikasi otomatis)','Evidence description (not verified automatically)','证据描述（不会自动验证）'))+'</label><textarea id="owner-qa-evidence" maxlength="2000" rows="4"></textarea></div>',cancel()+button(tt('Simpan','Record','保存'),'project-evidence-save','check','primary'));break;}
case'project-evidence-save':{if($('#owner-qa-head').value!==job?.integrationHead||$('#owner-qa-room').value!==room){closeModal();notify(tt('Revisi review berubah.','Review revision changed.','审查版本已变更。'));break;}const payload={head:$('#owner-qa-head').value,category:$('#owner-qa-category').value,status:$('#owner-qa-status').value,evidence:$('#owner-qa-evidence').value,confirm:true};if(payload.evidence.trim().length<12){notify(tt('Jelaskan bukti nyata.','Describe actual evidence.','请描述实际证据。'));break;}closeModal();await engine.workAction('workOwnerEvidence',payload);updateView(true);break;}
case'project-deliver':case'project-rollback':{const operation=name==='project-deliver'?'apply':'rollback',head=job?.integrationHead;if(job?.approval?.status==='published'&&await syneraAsk(operation==='apply'?(tt('Terapkan revisi review ini ke branch sumber lokal? Tidak push. Tutup operasi Git lain dahulu.','Apply this exact reviewed revision to the local source branch? No remote push. Close other Git operations first.','将此已审查版本应用到本地源码分支？不会推送到远程。请先关闭其他 Git 操作。')):(tt('Pulihkan tree sebelumnya dengan commit rollback baru? Hanya jika tidak ada perubahan atau commit baru.','Restore the previous tree with a new rollback commit? Only if there are no newer edits or commits.','用新的回滚提交恢复之前的目录树？仅当没有更新的编辑或提交时才可。')))){await engine.workAction('workDeliver',{head,operation,confirm:true});updateView(true);}break;}
case'project-approve':{const head=job?.integrationHead;if(job?.contextSummary&&job?.quality?.ok&&job.manualReview?.ok!==false&&job.status==='review_ready'&&!job.approval&&await syneraAsk(tt('Terbitkan revisi review ke branch lokal BARU? Source aktif tidak di-merge atau di-push. Hanya pemeriksaan yang dikonfigurasi memiliki bukti.','Publish this reviewed revision to a NEW local branch? Source checkout will not be merged or pushed. Only configured quality checks have evidence.','将此已审查版本发布到新的本地分支？当前源码检出不会被合并或推送。仅已配置的质量检查有证据。'))){await engine.workAction('workApprove',{head,confirm:true});updateView(true);}break;}
case'project-cancel':if(!job||!['paused','blocked'].includes(job.status)){notify('Jeda tugas terlebih dahulu sebelum membatalkan.');break;}if(await syneraAsk(tt('Batalkan tugas? Perubahan file tetap ada.','Cancel this task? File changes stay.','取消此任务？文件更改将保留。'),{danger:true,ok:tt('Batalkan tugas','Cancel task','取消任务'),cancel:tt('Jangan','Keep task','保留任务')}))await engine.workAction('workCancel');updateView(true);break;
case'task-detail':{const w=job?.workers?.[Number(el.dataset.index)];if(w)modal('Detail pekerjaan','<h3 data-user-content>'+e(w.name)+'</h3><pre class="project-task-detail" data-user-content>'+e(workerReport(w)||trText('Belum ada laporan'))+'</pre>',button('Tutup','close-modal'));break;}
case'new-task':remember();modal('Tambah tugas',field('view-task','Instruksi'),cancel()+button('Tambahkan','confirm-task','plus','primary'));break;
case'confirm-task':{const d=workDraft(),text=$('#view-task').value.trim();if(!text)throw Error('Isi instruksi tugas.');d.task=[d.task,text].filter(Boolean).join('\n');workEdits.set(room,d);closeModal();renderPage();restoreInputs();break;}
case'work-options':{const d=workDraft();modal('Opsi kerja','<div class="field"><label>Server preview</label><select class="select" id="view-preview">'+['','dev','start','preview'].map(v=>'<option value="'+v+'" '+(d.preview===v?'selected':'')+'>'+e(v?'npm run '+v:'Sudah berjalan / tidak perlu')+'</option>').join('')+'</select></div><label class="check-row"><input type="checkbox" id="view-commit" '+(d.commit?'checked':'')+'> Commit lokal otomatis</label><label class="check-row"><input type="checkbox" id="view-git" '+(d.autoGit?'checked':'')+'> Push dan buat PR otomatis setelah review lulus</label><label class="check-row"><input type="checkbox" id="view-merge" '+(d.autoMerge?'checked':'')+'> Merge PR otomatis setelah review lulus</label><label class="check-row"><input type="checkbox" id="view-terminal" '+(d.freeTerminal?'checked':'')+'> Izinkan AI menjalankan perintah sistem dengan hak akun Windows saya</label>',cancel()+button('Simpan','save-work-options','check','primary'));break;}
case'save-work-options':workEdits.set(room,{...workDraft(),preview:$('#view-preview').value,commit:$('#view-commit').checked||$('#view-git').checked,autoGit:$('#view-git').checked||$('#view-merge').checked,autoMerge:$('#view-merge').checked,freeTerminal:$('#view-terminal').checked});closeModal();break;
case'preview-review':modal('Review localhost',projectPreview(),button('Tutup','close-modal'));break;
case'review-revise':modal('Minta revisi',field('review-note','Catatan QA'),cancel()+button('Tambahkan ke instruksi','confirm-revise','send','primary'));break;
case'confirm-revise':{let d=workDraft();d.task=[d.task,'Revisi QA: '+$('#review-note').value].filter(Boolean).join('\n');workEdits.set(room,d);closeModal();renderPage();restoreInputs();notify('Catatan ditambahkan. Mulai tugas untuk mengirim ke tim.');break;}
case'explorer':await showExplorer();break;case'browse-dir':{let p=el.dataset.path;closeModal();await showExplorer(p);break;}
case'edit-file':{let p=el.dataset.path,editRoom=room,r=ok(await api.readFile(p,editRoom));if(room!==editRoom)throw Error('Room changed before editor opened');closeModal();modal(p,'<textarea id="file-editor" style="width:100%;min-height:300px" spellcheck="false">'+e(r.content)+'</textarea>',cancel()+button('Simpan','save-file','check','primary','data-path="'+e(p)+'" data-hash="'+e(r.hash||'')+'" data-edit-room="'+e(editRoom)+'"'));break;}
case'save-file':if(el.dataset.editRoom!==room)throw Error('Room changed; reopen the editor.');ok(await api.writeFile(el.dataset.path,$('#file-editor').value,room,el.dataset.hash||null));closeModal();notify('File tersimpan');break;
case'activity-clear':engine.clearTerminal();updateView(true);break;case'activity-stop':await engine.stopTerminal();updateView(true);break;
case'notifications':modal(updateInfo?.updateAvailable?'Update tersedia':'Aktivitas terbaru',updatePanel()+activityList(),(updateInfo?.updateAvailable?button('Nanti saja','close-modal')+button('Update sekarang','install-update','refresh','primary'):button('Tutup','close-modal')));break;
case'save-perm':{const id=el.dataset.id;const r=await api.setMemberPermission({member:el.dataset.name,level:$('#perm-level-'+id).value,folder:$('#perm-folder-'+id).value,allowSensitive:$('#perm-sensitive-'+id).checked});if(r?.ok){notify('Izin '+el.dataset.name+' disimpan: '+r.permission.level);await refreshPerms();}else notify(r?.error||'Gagal simpan izin');break;}
case'first-run-member':localStorage.setItem('synera-first-run-done','1');closeModal();go('team');agentModal();break;
case'first-run-skip':localStorage.setItem('synera-first-run-done','1');closeModal();notify('Bisa dilanjutkan kapan pun dari menu Anggota dan Percakapan');break;
case'first-run-group':localStorage.setItem('synera-first-run-done','1');closeModal();groupModal();break;
case'check-update':{await refreshUpdate();if(updateInfo?.updateAvailable){await act('notifications',el);}else notify(updateInfo?.error||'Tidak ada versi terbaru.');break;}
case'install-update':{if(updateBusy)break;updateBusy=true;notify('Mengunduh update...');const r=await api.installUpdate();if(r?.ok){notify('Mengunduh update...');setTimeout(()=>{try{window.__TAURI__?.window?.getCurrentWindow?.().close();}catch{}},600);}else{updateBusy=false;notify((tt('Update gagal: ','Update failed: ','更新失败：'))+(r?.error||''));}break;}
case'canvas-filter':canvasFilter=el.dataset.filter||'all';renderPage();break;case'canvas-zoom-in':canvasZoom=Math.min(1.6,+(canvasZoom+0.1).toFixed(2));applyCanvasTransform();break;case'canvas-zoom-out':canvasZoom=Math.max(0.5,+(canvasZoom-0.1).toFixed(2));applyCanvasTransform();break;case'canvas-reset':canvasZoom=1;canvasPan={x:0,y:0};applyCanvasTransform();break;case'canvas-open':{const m=team.find(x=>x.name===el.dataset.member);const bm=(messages.get(room)||[]).slice().reverse().find(x=>x.browser&&(x.browser.member===el.dataset.member||x.name===el.dataset.member));if(job?.url&&/frontend|devops|qa|ui/i.test(m?.role||''))await ok(await api.openExternal(job.url));else if(bm)await ok(await api.openSyneraBrowser({room,member:el.dataset.member}));else go('chat');break;}case'toggle-mode':uiMode=uiMode==='dark'?'light':'dark';applyPrefs();shell();break;
case'toggle-lang':uiMode=uiMode;uiLang=uiLang==='id'?'en':uiLang==='en'?'zh':'id';applyPrefs();shell();break;
case'close-modal':closeModal();break;
}}
document.addEventListener('click',async ev=>{const el=ev.target.closest('#app button');if(!el)return;try{
 if(el.dataset.nav){go(el.dataset.nav);return}if(el.dataset.room){if(await chooseRoom(el.dataset.room)){if(currentPage!=='chat')go('chat');else v3SyncSidebar();}return}if(el.dataset.settingsTab){settingsTab=el.dataset.settingsTab;renderPage();return}if(el.dataset.toggle){if(['quota','notify'].includes(el.dataset.toggle)){let k=el.dataset.toggle;settingState[k]=!settingState[k];localStorage.setItem(k==='quota'?'synera-auto-usage':'synera-notify',String(settingState[k]));renderPage()}else if(['supervisor','rotate','sleep','turbo','recovery','failover','master'].includes(el.dataset.toggle)){await changeAutomationPref(el.dataset.toggle)}return}if(el.dataset.act){await act(el.dataset.act,el);return}
 if(el.classList.contains('attachment-open-artifact'))ok(await api.openArtifact(el.dataset.fileId));else if(el.classList.contains('attachment-save'))ok(await api.saveAttachment(el.dataset.fileId));else if(el.classList.contains('attachment-forward')){let f=(messages.get(room)||[]).flatMap(m=>m.files||[]).find(f=>f.id===el.dataset.fileId);if(f){modal('Teruskan lampiran','<div class="field"><select id="forward-to" class="select">'+[...groups,...team].map(t=>'<option value="'+e(t.dmRoom||t.id)+'">'+e(t.name)+'</option>').join('')+'</select></div>',cancel()+button('Teruskan','forward-live','send','primary'));$('#dialog').querySelector('[data-act=forward-live]').onclick=async()=>{let k=$('#forward-to').value;engine.forwardFile(k,f);closeModal();await chooseRoom(k);};}}
 else if(el.classList.contains('code-open')){if(wsState().control?.takenOver)throw Error('Return browser control first');await window.syneraBoot.loadPreview();await wsCodeEditor(el.dataset.code,'script.'+window.SyneraSyntax.extension(el.dataset.lang),{lang:el.dataset.lang});}else if(el.classList.contains('code-copy'))await navigator.clipboard.writeText(el.dataset.code);else if(el.classList.contains('code-dl')){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([el.dataset.code],{type:'text/plain'}));a.download='script.'+window.SyneraSyntax.extension(el.dataset.lang);a.click();URL.revokeObjectURL(a.href);}
 }catch(err){notify(err.message||String(err))}});
document.addEventListener('submit',ev=>{if(!ev.target.closest('#app'))return;if(ev.target.id==='compose-form'){ev.preventDefault();sendMessage().catch(err=>notify(err.message))}});
document.addEventListener('keydown',ev=>{if(ev.target.id==='message'&&ev.key==='Enter'&&!ev.shiftKey&&!ev.isComposing){ev.preventDefault();sendMessage().catch(err=>notify(err.message))}});
document.addEventListener('input',ev=>{if(ev.target.id==='message'){drafts.set(room,ev.target.value);resizeComposer()}if(ev.target.id==='agent-name')refreshPhoto();if(ev.target.id==='conv-search'){const q=ev.target.value.toLowerCase();$$('.conv-row').forEach(row=>row.hidden=!row.innerText.toLowerCase().includes(q))}});
document.addEventListener('change',ev=>{const t=ev.target;if(!t.closest('#app'))return;if(t.dataset.model)engine.model(t.dataset.model,'model',t.value);if(t.dataset.reason)engine.model(t.dataset.reason,'reasoning',t.value);if(t.dataset.auto){engine.model(t.dataset.auto,'autoReasoning',t.value==='on');updateView(true)}if(t.dataset.cap)engine.model(t.dataset.cap,'reasoningCap',t.value);});
document.addEventListener('dragover',ev=>{if(ev.target.closest('#app .chat-area')&&Array.from(ev.dataTransfer?.types||[]).includes('Files'))ev.preventDefault()});
document.addEventListener('drop',ev=>{if(ev.target.closest('#app .chat-area')&&ev.dataTransfer?.files?.length){ev.preventDefault();importClipboardFiles(room,Array.from(ev.dataTransfer.files));}});
document.addEventListener('click',ev=>{const img=ev.target.closest('#app .chat-img');if(img&&!img.closest('[data-act="media-preview"]'))modal('Gambar','<img style="display:block;max-width:100%;max-height:70vh;object-fit:contain" src="'+e(img.src)+'">',button('Tutup','close-modal'));});
document.addEventListener('scroll',ev=>{if(ev.target?.matches?.('#app .messages')){saveChatScroll();updateJump();v3ScheduleVirtual(ev.target)}},true);
window.addEventListener('resize',()=>{if(currentPage==='chat'){resizeComposer();updateJump()}syncNativeDm()});document.addEventListener('visibilitychange',()=>syncNativeDm());document.addEventListener('close',ev=>{if(ev.target?.id==='dialog')syncNativeDm()},true);
document.addEventListener('load',ev=>{if(ev.target?.closest?.('#app .messages')){if(scrollByRoom.get(room)?.bottom)jumpBottom();else updateJump()}},true);
document.addEventListener('click',ev=>{if(mentionOpen&&!ev.target.closest('.mention-anchor'))toggleMention(false)});
document.addEventListener('keydown',ev=>{if(ev.key==='Escape'&&mentionOpen){toggleMention(false);$('#message')?.focus()}});
// Initialized by workspace-v2.js
