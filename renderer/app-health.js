/* What the owner must know about the app itself: the local engine was started
 * again, or a damaged data file was restored. Loaded last; uses the room, page
 * and drafts of app.js. */
(function(){
'use strict';
const KEY='synera-after-restart',en=()=>{try{return localStorage.getItem('synera-lang')==='en';}catch{return false;}};
const NAMES={
 'workspace-rooms.json':['folder proyek tiap ruang','the project folder of each room'],'member-permissions.json':['izin anggota','member permissions'],
 'room-conversations.json':['tautan percakapan layanan','provider conversation links'],'native-dm.json':['tautan pesan pribadi','private chat links'],'native-dm.json.context.json':['riwayat konteks pesan pribadi','private chat context history'],
 'automation-prefs.json':['setelan otomatisasi','automation settings'],'skills.json':['daftar skill','the skill list'],'attachment-index.json':['daftar lampiran','the attachment list'],
 'task-watch-rooms.json':['daftar pengawas tugas','the task watch list'],'workspace-roster.json':['cadangan anggota dan grup','the member and group backup']};
function noticeText(list,english){
 const name=n=>(NAMES[n.file]||[n.file,n.file])[english?1:0],pick=s=>[...new Set(list.filter(n=>n.state===s).map(name))].join(', '),back=pick('restored'),lost=pick('lost'),parts=[];
 if(back)parts.push(english?'A damaged data file was found and restored from its last good copy: '+back+'.':'Ada file data yang rusak dan sudah dipulihkan dari salinan terakhir: '+back+'.');
 if(lost)parts.push(english?'A damaged data file had no good copy, so this part starts empty: '+lost+'. The damaged file was kept.':'Ada file data yang rusak tanpa salinan yang baik, jadi bagian ini mulai kosong: '+lost+'. File yang rusak tetap disimpan.');
 return parts.join('\n\n');
}
let stopped=false,restarting=false,dataBusy=false;
async function checkData(){
 if(dataBusy||stopped)return;dataBusy=true;
 try{const r=await window.kantor.dataNotices();if(r?.notices?.length)await window.syneraTell(noticeText(r.notices,en()));}
 catch{/* A failed read is not proof that the engine exited. */}finally{dataBusy=false;}
}
function engineEvent(e){
 if(e?.final){
  if(stopped)return;stopped=true;
  for(const d of document.querySelectorAll('.synera-ask[open]'))d.close();
  void window.syneraTell(en()?'The local engine repeatedly stopped. No new automatic restart was attempted. Inspect any unresolved message before retrying; committed data remains on this PC.':'Mesin lokal berulang kali berhenti. Tidak ada restart otomatis tambahan. Periksa pengiriman yang belum terverifikasi sebelum mengulang; data yang sudah tersimpan tetap di PC ini.');return;}
 if(e?.restarted!==true||restarting||stopped)return;
 restarting=true;
 try{
  remember();saveChatScroll();
  const snapshot=window.syneraEngine.snapshot();
  sessionStorage.setItem(KEY,JSON.stringify({room,page:currentPage,drafts:[...drafts].filter(([,t])=>typeof t==='string'&&t),files:snapshot.draftFiles,workEdits:[...workEdits],taskModes:[...taskModes],scroll:[...scrollByRoom]}));
 }catch{
  restarting=false;void window.syneraTell(en()?'Engine restarted, but the current draft could not be checkpointed. Copy your draft before reopening SYNERA. No automatic resend.':'Engine restart, tetapi draf belum berhasil dicadangkan. Salin draf sebelum membuka ulang SYNERA. Tidak ada pengiriman ulang otomatis.');return;
 }
 location.reload();
}
async function afterRestart(){
 let saved=null;try{saved=JSON.parse(sessionStorage.getItem(KEY)||'null');}catch{}
 if(!saved)return;
 try{
  if(saved.room)await chooseRoom(saved.room);
  for(const [key,text] of saved.drafts||[])drafts.set(key,text);
  for(const [key,items] of saved.files||[])if(Array.isArray(items)&&items.length&&!window.syneraEngine.addDraftFiles(key,items))throw Error('Draft attachments could not be restored');
  for(const [key,value] of saved.workEdits||[])workEdits.set(key,value);
  for(const [key,value] of saved.taskModes||[])taskModes.set(key,value);
  for(const [key,value] of saved.scroll||[])scrollByRoom.set(key,value);
  const box=document.getElementById('message');if(box&&drafts.get(room)){box.value=drafts.get(room);resizeComposer();}
  if(saved.page&&saved.page!=='chat')go(saved.page);else{updateView(true);restoreInputs();restoreChatScroll();}
  sessionStorage.removeItem(KEY);
 }catch{
  await window.syneraTell(en()?'Some draft state could not be restored. The local restart checkpoint was kept. Inspect the room before sending.':'Sebagian draf belum dapat dipulihkan. Checkpoint restart tetap disimpan. Periksa ruang sebelum mengirim.');return;
 }
 await window.syneraTell(en()?'The local engine restarted. The monitor did not resend any message. Inspect unresolved sends before retrying.':'Mesin lokal sudah restart. Monitor tidak mengirim ulang pesan. Periksa pengiriman yang belum terverifikasi sebelum mengulang.');
}
// Read-only heartbeat, independent of provider activity. Background timer
// throttling and sleep/resume are not treated as freezes.
let healthResult=null,healthMisses=0,healthBusy=false,healthLast=performance.now(),healthPeak=0,healthLong=0,healthLongMax=0,healthIpc=0,healthTicks=0,healthResume=false;
function paintHealth(){
 const el=document.getElementById('synera-health-values');if(!el)return;
 const lang=en(),r=healthResult?.health,q=healthResult?.queue,fmt=(v,s='')=>Number.isFinite(v)?v+s:'-';
 const status=healthMisses>=2?(lang?'Engine heartbeat unavailable; inspect before retrying':'Heartbeat engine belum tersedia; periksa sebelum mengulang'):!r?(lang?'Collecting samples':'Mengumpulkan sampel'):r.signals.length?(lang?'Attention: ':'Perlu diperiksa: ')+r.signals.join(', '):(lang?'No current bottleneck signal':'Tidak ada sinyal bottleneck saat ini');
 const content=[status,'CPU '+fmt(r?.cpuPercent,'%')+' | RAM free '+fmt(r?.freeMiB,' MiB')+' | Engine RSS '+fmt(r?.rssMiB,' MiB'),'Engine delay p95 '+fmt(r?.driftP95Ms,' ms')+' | UI delay '+fmt(r?.renderer?.driftMs,' ms')+' | IPC '+fmt(healthIpc,' ms'),'WebViews '+fmt(r?.nativeViews)+' | Queue '+fmt(q?.active)+' active / '+fmt(q?.waiting)+' waiting | Limit '+fmt(healthResult?.admission),'Agent results: '+fmt(r?.agents?.completed)+' completed / '+fmt(r?.agents?.blocked)+' blocked (last observed accounts)',lang?'Monitoring never retries a send or closes a protected session.':'Monitor tidak mengirim ulang atau menutup sesi yang dilindungi.'].join('\n');if(el.textContent!==content)el.textContent=content;
}
async function healthPoll(){
 if(healthBusy||document.hidden||stopped||restarting||!window.kantor?.healthSample)return;healthBusy=true;const started=performance.now();
 const input={visible:true,driftMs:healthPeak,longTasks:healthLong,maxLongTaskMs:healthLongMax,ipcMs:healthIpc,resumed:healthResume};healthPeak=healthLong=healthLongMax=0;healthResume=false;
 try{const r=await window.kantor.healthSample(input);if(!r?.ok)throw Error('health unavailable');healthResult=r;healthMisses=0;healthIpc=Math.round(performance.now()-started);}
 catch{healthMisses++;healthIpc=Math.round(performance.now()-started);}finally{healthBusy=false;paintHealth();}
}
function startHealth(){
 if(typeof PerformanceObserver==='function')try{const o=new PerformanceObserver(list=>{if(!document.hidden)for(const e of list.getEntries()){healthLong++;healthLongMax=Math.max(healthLongMax,e.duration);}});o.observe({entryTypes:['longtask']});}catch{}
 document.addEventListener('visibilitychange',()=>{healthLast=performance.now();healthPeak=healthLong=healthLongMax=0;healthResume=true;if(!document.hidden)void healthPoll();});
 setInterval(()=>{const at=performance.now(),elapsed=at-healthLast;healthLast=at;if(document.hidden){healthResume=true;return;}if(elapsed>60000){healthResume=true;healthPeak=0;}else healthPeak=Math.max(healthPeak,elapsed-1000);healthTicks++;if(healthTicks%5===0||healthPeak>=2000)void healthPoll();paintHealth();},1000);
 void healthPoll();
}
window.SYNERA_HEALTH={noticeText,engineEvent,afterRestart,paintHealth,status:()=>({result:healthResult,misses:healthMisses,busy:healthBusy})};
window.kantor?.onEngineState?.(engineEvent);
(async()=>{await window.syneraEngine?.historyReady;
 while(document.getElementById('boot'))await new Promise(r=>setTimeout(r,50));
 await afterRestart();
 window.syneraBoot.idle(startHealth);
 // Rooms show their project folder from the start, not only after a click.
 window.syneraBoot.idle(async()=>{try{await window.syneraEngine?.refreshRooms?.();updateView();}catch{}});
 // The welcome guide waits for the opening screen, and an empty app has no later
 // change that would draw it.
 try{if(!team.length)updateView(true);}catch{}
 setTimeout(checkData,5000);setInterval(checkData,300000);})().catch(()=>{});
})();
