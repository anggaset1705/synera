const et=(id,en,zh)=>{const l=localStorage.getItem('synera-lang');return l==='zh'?(zh??en):l==='en'?en:id;};
(function(){
// Kantor AI — logika renderer.
// Chat grup/DM lokal, routing sapaan terarah, kartu anggota,
// tambah anggota, proyek, terminal, dan Git lewat IPC (window.kantor).
'use strict';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[c]));
const nowTime = () => new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });

// ---------- data anggota awal ----------
const AVATAR_COLORS = ['#2563EB', '#7C3AED', '#DB2777', '#D97706', '#059669', '#0891B2', '#DC2626'];
// Aplikasi mulai KOSONG (keputusan bos 16 Des 2026): tidak ada akun contoh,
// pemakai menambah anggotanya sendiri. Anggota tersimpan di PC pemakai.
const rosterMissing=localStorage.getItem('kantor-members')===null&&localStorage.getItem('kantor-groups')===null;
const members = JSON.parse(localStorage.getItem('kantor-members') || '[]');
// Anggota dan grup hanya ada di penyimpanan WebView. Mesin lokal menyimpan
// salinannya di data aplikasi; dipakai hanya bila penyimpanan WebView kosong
// sama sekali (null), bukan ketika pengguna memang menghapus semua anggota.
let rosterReady=false,rosterTimer=null,providerSwitchRevision=Number(localStorage.getItem('synera-provider-switch-revision')||0);
if(!Number.isSafeInteger(providerSwitchRevision)||providerSwitchRevision<0)providerSwitchRevision=0;
const localRoster=()=>({members:JSON.parse(localStorage.getItem('kantor-members')||'[]'),groups:JSON.parse(localStorage.getItem('kantor-groups')||'[]'),providerSwitchRevision});
async function flushRoster(){
 if(!rosterReady||!window.kantor?.rosterSave)throw Error('Roster not ready. Reopen SYNERA.');
 clearTimeout(rosterTimer);const r=await window.kantor.rosterSave(localRoster());
 if(!r?.ok)throw Error(r?.error||'Roster save failed. Reopen SYNERA.');return r;
}
function rosterBackup(){if(!rosterReady||!window.kantor?.rosterSave)return;clearTimeout(rosterTimer);rosterTimer=setTimeout(()=>flushRoster().catch(()=>{}),1000);}
if(window.kantor?.rosterLoad)window.kantor.rosterLoad().then(r=>{
 if(!r?.ok)throw Error('roster');
 const remote=Number(r.providerSwitchRevision||0);
 if(remote>providerSwitchRevision||(rosterMissing&&!members.length&&!groups.length&&r.members?.length)){
  localStorage.setItem('kantor-members',JSON.stringify(r.members||[]));
  localStorage.setItem('kantor-groups',JSON.stringify(r.groups||[]));
  localStorage.setItem('synera-provider-switch-revision',String(remote));
  location.reload();return;
 }
 if(remote<providerSwitchRevision)throw Error('Stale roster backup');
 rosterReady=true;rosterBackup();
}).catch(()=>{if(rosterMissing&&!members.length&&!groups.length){localStorage.removeItem('kantor-members');localStorage.removeItem('kantor-groups');}});
members.forEach((m,i)=>{
 // Status kerja tidak pernah dipulihkan dari penyimpanan: saat aplikasi
 // baru dibuka belum ada tugas/chat aktif, jadi semua mulai Standby.
 // Badge Bekerja hanya hidup dari peristiwa typing/tugas sesi ini.
 m.status='Standby';
 m.color=m.color||AVATAR_COLORS[i%AVATAR_COLORS.length];
 m.accountId=m.accountId||m.name.toLowerCase().replace(/[^a-z0-9]+/g,'-');
 m.dmRoom=m.dmRoom||m.name;
});
const oldGroups=localStorage.getItem('kantor-groups');
// Install baru: grup kosong, pengguna membuat grup dan memilih anggota sendiri.
const groups=oldGroups?JSON.parse(oldGroups):[];
const saveGroups=()=>{localStorage.setItem('kantor-groups',JSON.stringify(groups));rosterBackup();};
const groupOf=key=>groups.find(g=>g.id===key);
const membersFor=key=>{const g=groupOf(key);return g?members.filter(m=>g.all||g.memberIds.includes(m.accountId)):members.filter(m=>m.dmRoom===key);};
const roomKeys=()=>[...groups.map(g=>g.id),...members.map(m=>m.dmRoom)];
const memberPayload=m=>({accountId:m.accountId,dmRoom:m.dmRoom,name:m.name,role:m.role,service:m.service,
 skillConfig:m.skillConfig,status:m.status,connected:!!m.connected,model:m.model,models:m.models,reasoning:m.reasoning,
 autoReasoning:m.service==='muse'?false:m.autoReasoning!==false,
 reasoningCap:m.reasoningCap||'Tinggi',
 quotaRemaining:(()=>{const rows=(typeof quotaCache!=='undefined'&&quotaCache[m.accountId]?.rows)||[];const vals=rows.map(r=>Number(r.remaining)).filter(Number.isFinite);return vals.length?Math.min(...vals):null;})()});
saveGroups();
function saveMembers() { localStorage.setItem('kantor-members', JSON.stringify(members.map(m=>({...m,status:'Standby'}))));rosterBackup(); }
saveMembers();

// Cadangan tampilan saja; opsi nyata dibaca dari pemilih web chat akun.
const MODELS = {
  chatgpt: ['GPT-5', 'GPT-5 Mini', 'GPT-4o'],
  claude: ['Claude Opus 4.1', 'Claude Sonnet 4.5', 'Claude Haiku 4.5'],
  gemini: ['Auto', 'Everyday help · 4 Hydrogen', 'Deeper analysis · 4 Neon', 'Code & complex work · 4 Carbon'],
};
const REASONING = ['Rendah', 'Sedang', 'Tinggi'];

// ---------- navigasi layar ----------
document.querySelectorAll('.rail-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.rail-btn').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    document.querySelectorAll('.screen').forEach((s) => s.classList.remove('active'));
    $('screen-' + btn.dataset.screen).classList.add('active');
    if (btn.dataset.screen === 'git') {refreshGit();loadGitHost().catch(()=>{});}
    if (btn.dataset.screen === 'anggota'&&window.syneraPrefs?.quota!==false) refreshAllQuotas();
  });
});

// ---------- chat ----------
let thread=roomKeys()[0]||null;
const textDrafts=new Map();
const threads=Object.create(null);
roomKeys().forEach(k=>{threads[k]=[];});
// Custom chat history is local to this WebView profile, separated by room.
// IndexedDB records are append-only; no provider-native history is overwritten.
let historyDB,historyWarned=false;
function historyOpen(){
 if(historyDB)return historyDB;
 historyDB=new Promise((resolve,reject)=>{
  const req=indexedDB.open('synera-custom-chat-history',2);
  req.onupgradeneeded=()=>{const db=req.result;let store;if(!db.objectStoreNames.contains('messages')){store=db.createObjectStore('messages',{autoIncrement:true});store.createIndex('room','room',{unique:false});}else store=req.transaction.objectStore('messages');if(!store.indexNames.contains('roomHistoryId'))store.createIndex('roomHistoryId',['room','message.historyId'],{unique:false});};
  req.onsuccess=()=>{const db=req.result;db.onversionchange=()=>{db.close();historyDB=null;};resolve(db);};
  req.onerror=()=>reject(req.error||Error('Riwayat tidak dapat dibuka.'));
  req.onblocked=()=>reject(Error('Riwayat sedang digunakan versi lain.'));
 });
 historyDB.catch(()=>{historyDB=null;});return historyDB;
}
function historyError(err,key=thread){
 console.warn('SYNERA chat history:',err);
 if(historyWarned||!key||!roomKeys().includes(key))return;historyWarned=true;
 (threads[key]=threads[key]||[]).push({name:'SYNERA',text:'Riwayat lokal tidak dapat disimpan. Percakapan saat ini tetap tampil; periksa ruang penyimpanan sebelum menutup aplikasi.',at:nowTime()});
 if(thread===key)renderMessages();
}
// Indexed upsert preserves original primary key and removes only duplicates
// of the same room/history ID. Old v1 records remain in place.
function persistMessage(key,msg){
 const snapshot=structuredClone(msg);
 return historyOpen().then(db=>new Promise((resolve,reject)=>{
  const tx=db.transaction('messages','readwrite',{durability:'strict'}),store=tx.objectStore('messages');
  tx.oncomplete=()=>resolve(true);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||Error('History write aborted'));
  if(!snapshot.historyId){store.add({room:key,message:snapshot});return;}
  let first=null,best=snapshot;
  const req=store.index('roomHistoryId').openCursor(IDBKeyRange.only([key,snapshot.historyId]));
  req.onsuccess=()=>{const cursor=req.result;if(cursor){
   const old=cursor.value?.message;if(Number.isFinite(old?.browser?.revision)&&(!Number.isFinite(best.browser?.revision)||old.browser.revision>best.browser.revision))best=old;
   if(first===null)first=cursor.primaryKey;else cursor.delete();cursor.continue();return;
  }if(first===null)store.add({room:key,message:best});else store.put({room:key,message:best},first);};
 })).catch(err=>{historyError(err,key);return false;});
}
const HISTORY_PAGE=200,loadedHistory=new Set(),historyLoads=new Map(),historyFailures=new Set(),historyPages=new Map(),olderLoads=new Map(),historyEpoch=new Map();
const historyState=key=>!key||loadedHistory.has(key)?'ready':historyLoads.has(key)?'loading':historyFailures.has(key)?'error':'loading';
const historyPageState=key=>({more:!!historyPages.get(key)?.more,loading:olderLoads.has(key),error:!!historyPages.get(key)?.error});
async function readHistoryPage(key,before=null){
 const db=await historyOpen();
 return new Promise((resolve,reject)=>{
  const tx=db.transaction('messages','readonly'),req=tx.objectStore('messages').index('room').openCursor(IDBKeyRange.only(key),'prev'),rows=[];let more=false;
  tx.oncomplete=()=>resolve({rows:rows.reverse(),before:rows[0]?.pk??before,more});tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||Error('History read aborted'));
  req.onsuccess=()=>{const cursor=req.result;if(!cursor)return;
   if(before!==null&&cursor.primaryKey>=before){if(cursor.primaryKey>before)cursor.continuePrimaryKey(key,before);else cursor.continue();return;}
   if(rows.length>=HISTORY_PAGE){more=true;return;}
   rows.push({pk:cursor.primaryKey,message:cursor.value?.message});cursor.continue();
  };
 });
}
function mergeHistory(key,rows){
 const byId=new Map(),saved=[];
 for(const m of [...rows.map(r=>r.message),...(threads[key]||[])].filter(m=>m&&typeof m==='object')){
  const prev=m.historyId&&byId.get(m.historyId);
  if(prev){if(!(Number.isFinite(prev.browser?.revision)&&Number.isFinite(m.browser?.revision)&&m.browser.revision<prev.browser.revision))Object.assign(prev,m);}
  else{saved.push(m);if(m.historyId)byId.set(m.historyId,m);}
 }
 const normUrl=u=>String(u||'').replace(/^https?:\/\/(www\.)?/,'').replace(/\/$/,'');
 const activeCards=new Set(saved.filter(m=>m.browser&&!/Menyiapkan browser/.test(m.browser.step||'')).map(m=>JSON.stringify([m.name,normUrl(m.browser.url)])));
 threads[key]=saved.filter(m=>!(m.browser&&/Menyiapkan browser/.test(m.browser.step||'')&&activeCards.has(JSON.stringify([m.name,normUrl(m.browser.url)]))));
}
function refreshHistoryUi(key){if(thread===key){renderThreadList();renderMessages();if(window.syneraUI&&!document.hidden)window.syneraUI.updateView();}}
function restoreHistory(key=thread){
 if(!key||!roomKeys().includes(key))return Promise.resolve(true);
 if(loadedHistory.has(key))return Promise.resolve(true);
 if(historyLoads.has(key))return historyLoads.get(key);
 const epoch=historyEpoch.get(key)||0;
 const promise=(async()=>{try{
  const page=await readHistoryPage(key);
  if(!roomKeys().includes(key)||(historyEpoch.get(key)||0)!==epoch)return false;
  mergeHistory(key,page.rows);historyPages.set(key,{before:page.before,more:page.more});
  loadedHistory.add(key);historyFailures.delete(key);refreshHistoryUi(key);return true;
 }catch(err){historyFailures.add(key);historyError(err,key);return false;}
 finally{historyLoads.delete(key);}})();
 historyLoads.set(key,promise);return promise;
}
function loadOlderHistory(key=thread){
 if(olderLoads.has(key))return olderLoads.get(key);
 const state=historyPages.get(key);if(!state?.more||!roomKeys().includes(key))return Promise.resolve(false);
 const epoch=historyEpoch.get(key)||0;
 const p=(async()=>{try{
  const page=await readHistoryPage(key,state.before);
  if(!roomKeys().includes(key)||(historyEpoch.get(key)||0)!==epoch)return false;
  mergeHistory(key,page.rows);historyPages.set(key,{before:page.before,more:page.more});return true;
 }catch(err){state.error=true;historyError(err,key);return false;}
 finally{olderLoads.delete(key);refreshHistoryUi(key);}})();
 olderLoads.set(key,p);return p;
}

function avatarHtml(member, size) {
  const initial = esc(member.name.charAt(0).toUpperCase());
  const dot = member.connected && member.status !== 'Idle hemat' ? '<span class="live-dot"></span>' : '';
  const style = size ? ` style="width:${size}px;height:${size}px;background:${member.color}"` : ` style="background:${member.color}"`;
  return `<span class="avatar"${style}>${initial}${dot}</span>`;
}

function renderThreadList() {
 const list=$('thread-list');
 const query=$('chat-search')?.value?.trim().toLowerCase()||'';
 list.innerHTML=groups.filter(g=>g.name.toLowerCase().includes(query)).map(g=>
  '<button class="thread '+(thread===g.id?'active':'')+'" data-thread="'+esc(g.id)+'"><span class="avatar" style="background:#0F1B2D">🌐</span><span><div class="t-name">'+esc(g.name)+'</div><div class="t-sub">'+membersFor(g.id).length+' anggota'+(roomJobs.get(g.id)?.running?' · Bekerja':'')+'</div></span></button>'
 ).join('')+members.filter(m=>(m.name+' '+m.role+' '+m.service).toLowerCase().includes(query)).map(m=>
  '<button class="thread '+(thread===m.dmRoom?'active':'')+'" data-thread="'+esc(m.dmRoom)+'">'+avatarHtml(m)+'<span><div class="t-name">'+esc(m.name)+'</div><div class="t-sub">'+esc(m.role)+' · '+esc(m.service)+(roomJobs.get(m.dmRoom)?.running?' · Bekerja':'')+'</div></span></button>'
 ).join('');
 list.querySelectorAll('.thread').forEach(el=>el.onclick=()=>openThread(el.dataset.thread));
 $('member-count').textContent=members.length;$('anggota-count').textContent=members.length+' anggota';
 $('live-pill').textContent='● '+membersFor(thread).filter(m=>m.connected&&m.status!=='Idle hemat').length+' Live';
 refreshRoomSelectors();
}
function openThread(key) {
 if(!roomKeys().includes(key))key=roomKeys()[0]||null;
 if(thread!==key){if(thread)textDrafts.set(thread,$("composer-input").value);$("composer-input").value=textDrafts.get(key)||"";}
 thread=key;const g=groupOf(key),m=membersFor(key)[0];
 $('chat-title').textContent=g?'🌐 '+g.name:m?m.name:'Percakapan';
 $('chat-title').classList.toggle('editable-group',!!g);
 $('chat-title').disabled=!g;
 $('chat-title').title=g?'Pengaturan grup':'';
 $('chat-subtitle').textContent=g?membersFor(key).length+' anggota · percakapan grup':m?m.role+' · '+m.service+' · chat pribadi':'Buat grup atau tambah anggota.';
 for(const id of ['composer-input','send-btn','attach-btn','room-reset-btn'])$(id).disabled=!key;
 renderThreadList();renderMessages();renderAttachmentDraft();
 void restoreHistory(key);
 switchWorkspace(key);
}

function highlightCode(code,language) {return window.SyneraSyntax.tokenize(code,language);}
function chatIcon(name){
 const paths={download:'<path d="M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4"/>',forward:'<path d="m15 4 7 7-7 7v-5H9c-3 0-5 2-6 5 0-7 4-10 9-10h3z"/>',expand:'<path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5"/>',copy:'<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V4H4v12h4"/>',file:'<path d="M14 2H5v20h14V7zM14 2v5h5M8 12h8m-8 4h8"/>',code:'<path d="m8 6-6 6 6 6m8-12 6 6-6 6m-3-15-2 18"/>'};
 return '<svg aria-hidden="true" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">'+(paths[name]||paths.file)+'</svg>';
}
function iconAction(cls,attrs,label,ico){return '<button type="button" class="'+cls+'" '+attrs+' title="'+esc(label)+'" aria-label="'+esc(label)+'">'+chatIcon(ico)+'</button>'}
function richText(text) {
 let source=String(text||'');
 if(!source.includes('\x60\x60\x60')){
  const named=source.match(/^([\s\S]*?)\n+(python|javascript|typescript|bash|html|css|json|sql|rust|powershell)\s*\n([\s\S]*)$/i);
  if(named&&window.SyneraSyntax.lang(named[2],named[3])!=='text')source=named[1]+'\n\x60\x60\x60'+named[2]+'\n'+named[3]+'\n\x60\x60\x60';
 }
 const parts=source.split(/\x60\x60\x60([\w.+#-]*)[ \t]*\r?\n?([\s\S]*?)\x60\x60\x60/g);
 let out='';
 for(let i=0;i<parts.length;i+=3){
  if(parts[i])out+=esc(parts[i]).replace(/\n/g,'<br>');
  if(parts[i+2]!==undefined){
   const code=parts[i+2].replace(/\r?\n$/,''),lang=window.SyneraSyntax.lang(parts[i+1],code),attrs='data-code="'+esc(code)+'" data-lang="'+esc(lang)+'"';
   out+='<div class="code-block"><div class="code-head"><span>'+chatIcon('code')+esc(lang)+'</span><span class="code-actions">'+iconAction('code-copy',attrs,et('Salin kode','Copy code','复制代码'),'copy')+iconAction('code-dl',attrs,et('Unduh kode','Download code','下载代码'),'download')+iconAction('code-open',attrs,et('Buka Workspace','Open in Workspace','在工作区打开'),'expand')+'</span></div><div class="syntax-body" tabindex="0">'+window.SyneraSyntax.lines(code,lang)+'</div></div>';
  }
 }
 return out;
}
const draftFiles=new Map();
const draftFor=key=>draftFiles.get(key)||[];
const fileSize=n=>n>=1024*1024?(n/(1024*1024)).toFixed(1)+' MB':Math.max(1,Math.round(n/1024))+' KB';
function mediaHtml(files){
 return (files||[]).map(f=>{
  const preview=typeof f.preview==='string'&&/^(?:file:\/\/\/|asset:\/\/localhost\/|http:\/\/asset\.localhost\/)/i.test(f.preview)?esc(f.preview):'';
  const view=et('Buka di Workspace','Open in Workspace','在工作区打开'),id=esc(f.id),isMedia=['image','video'].includes(f.kind)&&preview;
  const w=Number(f.width),h=Number(f.height),valid=w>0&&h>0&&Number.isFinite(w)&&Number.isFinite(h);
  const width=valid?Math.min(640,440*w/h):f.kind==='video'?480:320;
  const cls='attachment-card '+(isMedia?'attachment-visual':'attachment-document'),sizing=isMedia?' style="--media-width:'+Math.round(width)+'px"':'';
  const image=f.kind==='image'&&preview?'<button type="button" class="media-open" data-act="media-preview" data-id="'+id+'" title="'+view+'" aria-label="'+view+'"><img class="chat-img" src="'+preview+'" alt="'+esc(f.name)+'" loading="lazy" decoding="async"'+(valid?' width="'+w+'" height="'+h+'"':'')+'></button>':'';
  const video=f.kind==='video'&&preview?'<video class="chat-video" src="'+preview+'" controls preload="none" playsinline'+(valid?' width="'+w+'" height="'+h+'"':'')+'></video>':'';
  const dimensions=valid?' · '+w+' × '+h+' px':'';
  const quality=f.quality==='original'?(et(' · Unduhan asli',' · Original',' · 原始')):f.quality==='display'?(et(' · Versi tampilan layanan',' · Provider display',' · 服务商显示版')):f.quality==='display-reencoded'?(et(' · Pratinjau Gemini',' · Gemini preview',' · Gemini 预览')):f.quality==='claude-export'?' · Claude PNG':f.quality==='claude-preview'?' · Artifact preview':'';
  const stored=f.kind!=='artifact';
  const meta=esc(stored?fileSize(f.size)+dimensions+quality:'Claude Artifact · '+(et('Akses akun','Account access','账号访问')));
  const info='<div class="attachment-details"><span class="attachment-name" title="'+esc(f.name)+'">'+esc(f.name)+'</span><small title="'+meta+'">'+meta+'</small></div>';
  const head=isMedia?image+video+info:'<button type="button" class="attachment-file-open" data-act="media-preview" data-id="'+id+'" title="'+view+'"><span class="attachment-file-symbol">'+chatIcon('file')+'</span>'+info+'</button>';
  const attrs='data-file-id="'+id+'"';
  const actions=(f.artifact?iconAction('attachment-open-artifact',attrs,et('Buka artifact asli','Open original artifact','打开原始 artifact'),'expand'):'')+(stored?iconAction('attachment-save',attrs,et('Unduh','Download','下载'),'download')+iconAction('attachment-forward',attrs,et('Teruskan','Forward','转发'),'forward'):'')+(isMedia?iconAction('media-preview-link','data-act="media-preview" data-id="'+id+'"',view,'expand'):'');
  return '<div class="'+cls+'"'+sizing+'>'+head+'<div class="attachment-actions">'+actions+'</div></div>';
 }).join('');
}
function attachmentNotice(message){
  const hint=$('route-hint');hint.hidden=false;hint.textContent=message;
}
function renderAttachmentDraft(){
  const files=draftFor(thread);
  const box=$('attachment-draft');box.hidden=!files.length;
  box.replaceChildren();
  for(const f of files){
    const item=document.createElement('div');item.className='attachment-chip';
    const name=document.createElement('span');name.textContent=f.name+' · '+fileSize(f.size);
    const remove=document.createElement('button');remove.type='button';remove.textContent='×';remove.title=et('Buang lampiran','Remove attachment','移除附件');
    remove.addEventListener('click',()=>{draftFiles.set(thread,draftFor(thread).filter(x=>x.id!==f.id));renderAttachmentDraft();});
    item.append(name,remove);box.appendChild(item);
  }
  if(files.length&&groupOf(thread)){
    const note=document.createElement('small');note.className='attachment-route';note.textContent=et('Tanpa @nama atau sapaan terarah, lampiran dikirim ke semua anggota grup.','Without an @name or directed greeting, attachments are sent to all group members.','没有 @名称 或定向问候时，附件将发送给所有群组成员。');box.appendChild(note);
  }
}
function addDraftFiles(key,files){if(!roomKeys().includes(key))return false;
  const all=[...draftFor(key),...(files||[])].filter((f,i,a)=>a.findIndex(x=>x.id===f.id)===i);
  if(all.length>5||all.reduce((n,f)=>n+f.size,0)>150*1024*1024){
    attachmentNotice(et('Maksimal 5 lampiran dan total 150 MB per pesan. Buang lampiran sebelum menambah lagi.','Maximum 5 attachments and 150 MB total per message. Remove an attachment before adding more.','每条消息最多 5 个附件，总计 150 MB。添加更多前请先移除附件。'));return false;
  }
  draftFiles.set(key,all);if(thread===key)renderAttachmentDraft();return true;
}
async function chooseFiles(dropped){
  const key=thread,button=$('attach-btn');if(!key)return;button.disabled=true;
  try{
    const res=dropped?await window.kantor.dropAttachments(dropped):await window.kantor.pickAttachments();
    if(!res.ok)attachmentNotice(res.error);else addDraftFiles(key,res.files);
  }catch(err){attachmentNotice(et('Lampiran gagal: ','Attachment failed: ','附件失败：')+String(err.message||err));}
  finally{button.disabled=false;}
}
let forwardFile=null;
function beginForward(f){
  forwardFile=f; $('forward-name').textContent=f.name;
  const select=$('forward-recipient');select.replaceChildren();
  for(const [key,label] of roomKeys().map(k=>[k,roomLabel(k)])){
    const opt=document.createElement('option');opt.value=key;opt.textContent=label;select.appendChild(opt);
  }
  select.value=thread;$('forward-dialog').showModal();
}
$('forward-confirm').addEventListener('click',()=>{
  if(!forwardFile)return;
  const key=$('forward-recipient').value;addDraftFiles(key,[forwardFile]);
  $('forward-dialog').close();forwardFile=null;openThread(key);$('composer-input').focus();
});
$('forward-cancel').addEventListener('click',()=>{$('forward-dialog').close();forwardFile=null;});
$('attach-btn').addEventListener('click',()=>chooseFiles());
const dropZone=$('chat-main');
dropZone.addEventListener('dragover',e=>{if(Array.from(e.dataTransfer?.types||[]).includes('Files')){e.preventDefault();e.dataTransfer.dropEffect='copy';dropZone.classList.add('drop-active');}});
dropZone.addEventListener('dragleave',e=>{if(!dropZone.contains(e.relatedTarget))dropZone.classList.remove('drop-active');});
dropZone.addEventListener('drop',e=>{dropZone.classList.remove('drop-active');if(e.dataTransfer?.files?.length){e.preventDefault();chooseFiles(Array.from(e.dataTransfer.files));}});
window.addEventListener('dragover',e=>{if(Array.from(e.dataTransfer?.types||[]).includes('Files'))e.preventDefault();});
window.addEventListener('drop',e=>{if(e.dataTransfer?.files?.length)e.preventDefault();});
function bubbleHtml(msg) {
  if (msg.me) {
    return `<div class="msg me"><div class="bub">${richText(msg.text)}${mediaHtml(msg.files)}<div class="tm">${msg.at}</div></div></div>`;
  }
  const m = members.find((x) => x.name === msg.name) || { name: msg.name, role: '', color: '#64748B', status: 'Standby' };
  const img = msg.image
    ? `<img class="chat-img" src="${esc(msg.image)}" alt="Gambar dari ${esc(msg.name)}">` : '';
  return `<div class="msg">${avatarHtml(m, 34)}
    <div class="bub${msg.image ? ' has-img' : ''}">
      <div class="who" style="color:${m.color}">${esc(msg.name)}<span class="role-tag">${esc(m.role)}</span></div>
      ${richText(msg.text)}${img}${mediaHtml(msg.files)}${(msg.warnings||[]).map(w=>'<div class="attachment-warning">⚠ '+esc(w)+'</div>').join('')}
      <div class="tm">${msg.at}</div>
    </div></div>`;
}

const typingState = Object.create(null); // key -> [member]
function renderMessages() {
  const box = $('msgs');
 // Modern UI consumes the model directly; do not build an invisible duplicate chat.
 if(getComputedStyle($('legacy-engine')).display==='none')return;
box.innerHTML = (threads[thread] || []).map(bubbleHtml).join('')
    + (typingState[thread] || []).filter((m,i,list)=>list.findIndex(x=>x.name===m.name&&x.statusText)>=0?i===list.findIndex(x=>x.name===m.name&&x.statusText):list.findIndex(x=>x.name===m.name&&x.stage!=='queued')>=0?i===list.findIndex(x=>x.name===m.name&&x.stage!=='queued'):i===list.findIndex(x=>x.name===m.name)).map((m) =>
      `<div class="msg typing">${avatarHtml(m, 34)}<div class="bub"><span class="dots"><i></i><i></i><i></i></span> ${esc(m.name)} ${esc(m.statusText||({queued:'menunggu giliran…',ready:'sedang mengetik…',generating:'sedang mengetik…',media:'sedang membuat media…',verifying:'sedang mengetik…',downloading:'sedang membuat media…'})[m.stage]||'sedang mengetik…')}</div></div>`).join('');
  box.scrollTop = box.scrollHeight;
  box.querySelectorAll('.code-copy').forEach((b) => {
    b.addEventListener('click', () => { navigator.clipboard.writeText(b.dataset.code); b.textContent = '✓ Tersalin'; });
  });
  box.querySelectorAll('.code-dl').forEach((b) => {
    b.addEventListener('click', () => {
      const ext = { python: 'py', javascript: 'js', typescript: 'ts', bash: 'sh', html: 'html', css: 'css', json: 'json' }[b.dataset.lang] || 'txt';
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([b.dataset.code], { type: 'text/plain' }));
      a.download = 'script.' + ext; a.click(); URL.revokeObjectURL(a.href);
    });
  });
  const files=new Map((threads[thread]||[]).flatMap(m=>(m.files||[]).map(f=>[f.id,f])));
  box.querySelectorAll('.attachment-save').forEach(b=>b.addEventListener('click',async()=>{
    try{const res=await window.kantor.saveAttachment(b.dataset.fileId);if(!res.ok)attachmentNotice(res.error);}
    catch(err){attachmentNotice(String(err.message||err));}
  }));
  box.querySelectorAll('.attachment-forward').forEach(b=>b.addEventListener('click',()=>{const f=files.get(b.dataset.fileId);if(f)beginForward(f);}));
  box.querySelectorAll('img.chat-img').forEach((img) => {
    img.addEventListener('click', () => openLightbox(img.src));
  });
}

let uiEventFrame=0;
function scheduleRoomUi(key){if(key!==thread||document.hidden||uiEventFrame)return;uiEventFrame=requestAnimationFrame(()=>{uiEventFrame=0;if(window.syneraUI&&!document.hidden)window.syneraUI.updateView();});}
const messageIndexes=new WeakMap();
function messageIndex(list){let m=messageIndexes.get(list);if(!m||m.length!==list.length){m={length:list.length,ids:new Map(list.map((x,i)=>[x.historyId,i]).filter(([id])=>id))};messageIndexes.set(list,m);}return m;}
function pushMessage(key, msg, alreadyPersisted=false) {
  if(!roomKeys().includes(key))return;
  msg={...msg,ts:msg.ts||Date.now(),historyId:msg.historyId||crypto.randomUUID()};
  const list=threads[key]=threads[key]||[],index=messageIndex(list),existing=index.ids.get(msg.historyId);if(existing!==undefined){threads[key]=list.map((x,i)=>i===existing?{...x,...msg}:x);}else{index.ids.set(msg.historyId,list.length);list.push(msg);index.length=list.length;}
  const durable=alreadyPersisted?Promise.resolve(true):persistMessage(key,msg);
  if (thread === key) renderMessages();scheduleRoomUi(key);return durable;
}

// Owner messages must have a durable local row before any provider dispatch.
const outgoingWrites=new Set();
async function persistOutgoing(key,msg){
 if(outgoingWrites.has(key))throw Error('Pesan sebelumnya sedang disimpan.');
 outgoingWrites.add(key);
 try{
  const record={...msg,ts:Date.now(),historyId:crypto.randomUUID()};
  if(!await persistMessage(key,record))throw Error('Pesan belum tersimpan. Tidak dikirim ke provider; draf dipertahankan.');
  if(!roomKeys().includes(key))throw Error('Ruang berubah sebelum pengiriman.');
  pushMessage(key,record,true);return record;
 }finally{outgoingWrites.delete(key);}
}
function clearSentFiles(key,files){const ids=new Set(files.map(f=>f.id));draftFiles.set(key,draftFor(key).filter(f=>!ids.has(f.id)));if(thread===key)renderAttachmentDraft();}
// Sapaan terarah di awal pesan ("Aldo —", "@Aldo", "untuk Aldo:")
// hanya diteruskan ke anggota itu, walau isi pesan menyebut nama lain.
function directedTarget(text) {
  const head = String(text).trim().split('\n')[0].toLowerCase();
  for (const m of members) {
    const first = m.name.split(' ')[0].toLowerCase();
    const re = new RegExp('^\\s*(?:@|untuk\\s+|kepada\\s+)?' + first + '\\b\\s*(?:—|-|:|,|\\s)');
    if (re.test(head)) return m;
  }
  return null;
}

// Real chat only. A failed provider appears as a system message, never a fake AI reply.
const browserPersistAt=new Map();
const seenReplies = new Set();
const endedTyping=new Set();
function endTyping(room,name,jobId){if(jobId){endedTyping.add(jobId);if(endedTyping.size>5000)endedTyping.delete(endedTyping.values().next().value);}typingState[room]=(typingState[room]||[]).filter(m=>jobId?m.jobId!==jobId:m.name!==name);}
const stillTyping=name=>Object.values(typingState).some(list=>list.some(x=>x.name===name));
function displayReply(key, reply) {
  if (!reply) return;
  if(reply.kind==='browser-card'&&reply.browser){
    const list=threads[key]=threads[key]||[];
    let existing=list.find(m=>m.historyId===reply.id);const previous=existing?.browser;if(Number.isFinite(previous?.revision)&&Number.isFinite(reply.browser.revision)&&reply.browser.revision<previous.revision)return;const changed=!existing||previous?.status!==reply.browser.status||previous?.url!==reply.browser.url||previous?.title!==reply.browser.title;
    if(existing){existing.browser=reply.browser;existing.name=reply.name;}
    else{existing={name:reply.name,text:'',at:nowTime(),historyId:reply.id,browser:reply.browser};list.push(existing);}
    // Satu gelembung per tugas browser: buang duplikat id yang sama dan
    // kartu "Menyiapkan browser…" anggota+alamat yang sama yang tertinggal
    // dari id lama; kartu yang hidup berubah di tempat.
    const normUrl=u=>String(u||'').replace(/^https?:\/\/(www\.)?/,'').replace(/\/$/,'');
    threads[key]=list.filter(m=>m===existing||!(m.browser&&(m.historyId===reply.id||(m.name===reply.name&&normUrl(m.browser.url)===normUrl(reply.browser.url)&&/Menyiapkan browser/.test(m.browser.step||'')&&!/Menyiapkan browser/.test(reply.browser.step||'')))));
    // Manual frames are live-only. Avoid rewriting IndexedDB every frame.
    if(!reply.browser.transient&&(changed||Date.now()-(browserPersistAt.get(reply.id)||0)>4000)){browserPersistAt.set(reply.id,Date.now());persistMessage(key,existing);}
    if(thread===key&&changed){renderMessages();scheduleRoomUi(key);}
    return;
  }
  if (reply.id && seenReplies.has(reply.id)) return;
  if(reply.jobId&&reply.kind!=='browser-progress')endTyping(key,reply.name,reply.jobId);
  if (reply.id) {
    seenReplies.add(reply.id);
    if(seenReplies.size>5000) seenReplies.delete(seenReplies.values().next().value);
  }
  const member=members.find(m=>m.name===reply.name);
  if(!['work-log','browser-progress','design-shot','design-note'].includes(reply.kind)&&!['BUSY','QUEUE_FULL'].includes(reply.code)) {
    if(!reply.jobId)endTyping(key,reply.name,null);
    if(member) {
      member.status=stillTyping(member.name)?'Bekerja':'Standby';
      if(reply.ok) {member.connected=true;member.task='Balasan diterima';saveMembers();}
      else {member.task='Perlu diperiksa: '+(reply.error||'Komunikasi gagal');if(reply.needsLogin){member.connected=false;saveMembers();}}
    }
  }
  if(reply.ok && (reply.displayText || reply.text || (reply.images||[]).length || (reply.files||[]).length || (reply.warnings||[]).length)) {
    pushMessage(key,{historyId:reply.id||undefined,name:reply.name,text:reply.displayText||reply.text||'',at:nowTime(),image:reply.images?.[0],files:reply.files||[],warnings:reply.warnings||[],replyId:reply.id||'',jobId:reply.jobId||'',workJobId:reply.workJobId||'',kind:reply.kind||'',workStatus:reply.workStatus||'',...(reply.designShot?{designShot:reply.designShot}:{}),...(reply.designVision?{designVision:reply.designVision}:{}),...(reply.level?{level:reply.level}:{}),...(reply.member?{member:reply.member}:{}),...(reply.code?{code:reply.code}:{})});
  } else {
    pushMessage(key,{historyId:reply.id||undefined,name:'SYNERA',text:(reply.code==='STOPPED'?'':'⚠️ ')+(reply.name?reply.name+': ':'')+(reply.error||'Balasan belum terverifikasi.'),at:nowTime(),replyId:reply.id||'',jobId:reply.jobId||'',kind:'error',member:reply.name||'',code:reply.code||''});
  }
  renderMembers();renderThreadList();
  if(thread===key) renderMessages();
}
if(window.kantor?.onChatTyping) {
  window.kantor.onChatTyping(({thread:t,name,stage='ready',jobId,statusText})=>{
    const m=members.find(x=>x.name===name);
    if(!m||!roomKeys().includes(t))return;
    if(stage==='done'){endTyping(t,name,jobId);m.status=stillTyping(name)?'Bekerja':'Standby';renderMembers();renderThreadList();if(thread===t)renderMessages();return;}
    if(jobId&&(seenReplies.has(jobId)||endedTyping.has(jobId)))return;
    const current=(typingState[t]||[]).find(x=>jobId?x.jobId===jobId:x.name===name);
    if(stage==='queued'&&current&&current.stage!=='queued')return;
    typingState[t]=[...(typingState[t]||[]).filter(x=>!(x.name===name&&String(x.jobId||'').startsWith('dispatch-'))&&(jobId?x.jobId!==jobId:x.name!==name)),{...m,stage,jobId,statusText:statusText||null,at:Date.now()}];
    m.status='Bekerja';renderMembers();renderThreadList();
    if(thread===t) renderMessages();
  });
}
// typing expiry: a status line only lives while work is really running;
 // stale entries (finished/blocked/error without a done event) disappear.
 setInterval(()=>{let changed=false;for(const t of Object.keys(typingState)){const before=typingState[t].length;typingState[t]=typingState[t].filter(x=>Date.now()-(x.at||0)<120000);if(typingState[t].length!==before)changed=true;}for(const m of members){const want=stillTyping(m.name)?'Bekerja':'Standby';if(m.status!==want){m.status=want;changed=true;}}if(changed){renderMembers();renderThreadList();renderMessages();}},5000);
 if(window.kantor?.onChatReply) {
  window.kantor.onChatReply(({thread:t,reply})=>{if(loadedHistory.has(t))displayReply(t,reply);else void restoreHistory(t).then(()=>displayReply(t,reply));});
}
// Last visible talk of a room, used only as background when a design task starts.
function recentChat(key){
  return (threads[key]||[]).slice(0,-1).filter(m=>m.text&&!m.browser&&!window.SYNERA_NOTICE?.isSystem(m)).slice(-10).map(m=>({from:m.me?'Pemilik':m.name||'',text:String(m.text).slice(0,400)}));
}
async function sendReal(text,key,files=[],taskMode=null) {
  if(!await restoreHistory(key)){displayReply(key,{ok:false,error:'Riwayat ruang belum siap. Pesan belum dikirim ke provider.'});return;}
  if(!window.kantor?.chatSend) {
    displayReply(key,{ok:false,error:'Gateway Electron belum tersedia.'});return;
  }
  const hint=$('route-hint');
  try {
    const res=await window.kantor.chatSend({
      text,thread:key,fileIds:files.map(f=>f.id),members:membersFor(key).map(memberPayload),recent:recentChat(key),...(taskMode?{taskMode}:{}),
    });
    for(const r of res.replies||[]) displayReply(key,r);
    if(!(res.replies||[]).length&&res.ok&&(res.targets||[]).length) {
      // Pekerjaan proyek berjalan: proses tampil sebagai status hidup
      // per anggota, bukan gelembung SYNERA Sistem.
    }else if(!(res.replies||[]).length) {
      const message=res.error||'Tidak ada anggota penerima.';if(hint){hint.hidden=false;hint.textContent=message;}
      displayReply(key,{ok:false,code:res.code||'',error:message});
    }
  } catch(err) {
    displayReply(key,{ok:false,error:'Gateway gagal: '+String(err.message||err)});
  }
}

$('composer').addEventListener('submit',async e=>{
  e.preventDefault();
  const input=$('composer-input'),text=input.value.trim();
  const key=thread,files=draftFor(key);
  if(!key||(!text&&!files.length))return;
  if(/^\/kerja(?:\s|$)/i.test(text)){if(files.length){syneraTell('Lampiran tugas proyek belum didukung langsung. Masukkan file ke folder proyek terlebih dahulu.');return;}input.value='';openWorkFromChat(text.replace(/^\/kerja\s*/i,''));return;}
  if(!await restoreHistory(key))return;
  if(thread!==key||input.value.trim()!==text||outgoingWrites.has(key))return;
  try{await persistOutgoing(key,{me:true,text,files,at:nowTime()});}
  catch(err){attachmentNotice(String(err.message||err));return;}
  if(thread===key&&input.value.trim()===text)input.value='';
  if(textDrafts.get(key)?.trim()===text)textDrafts.delete(key);
  clearSentFiles(key,files);$('route-hint').hidden=true;
  sendReal(text,key,files);
});

// ---------- anggota ----------
function markConnected(m, model, models) {
  if (models && models.length) { m.models = models; }
  if (model && models?.includes(model)) m.model = model; else if (models?.length && !models.includes(m.model)) m.model="";
  m.status = 'Standby'; m.connected = true; m.task = 'Terhubung — siap menerima tugas'; m.progress = 0;
  m.active = 'Baru saja terhubung'; saveMembers(); renderMembers(); renderThreadList();
  if($('screen-anggota').classList.contains('active'))refreshMemberQuota(m,true);
}
if (window.kantor && window.kantor.onLoggedIn) {
  window.kantor.onLoggedIn(({ name, accountId, model, models }) => {
    const m = members.find(x=>accountId?x.accountId===accountId:x.name===name);
    if (m) markConnected(m, model, models);
  });
}
function statusClass(status) {
  return status === 'Bekerja' ? 'status-bekerja' : status === 'Standby' ? 'status-standby' : 'status-idle';
}

// Local, per-account quota cache. Never calculate a quota from message count.
const quotaCache=(()=>{try{return JSON.parse(localStorage.getItem('kantor-usage-v1')||'{}')||{};}catch{return {};}})();
const quotaPending=new Set(),quotaAttempts=new Map();
let quotaBatch=false;
const QUOTA_TTL=5*60*1000;
const quotaTime=t=>{if(!t)return '';const d=new Date(t),now=new Date();return (d.toDateString()===now.toDateString()?'':d.toLocaleDateString('id-ID',{day:'numeric',month:'short'})+' ')+d.toLocaleTimeString('id-ID',{hour:'2-digit',minute:'2-digit'});};
const quotaReset=s=>String(s||'').replace(/^weekly limit resets on /i,'Reset ').replace(/^resets? (?:at|on) /i,'Reset ').replace(/^resets? in /i,'Reset dalam ').replace(/^resets? /i,'Reset ').replace(/^never expires$/i,'Tidak kedaluwarsa');
function quotaInner(m){
 const cached=quotaCache[m.accountId],latest=quotaAttempts.get(m.accountId),loading=quotaPending.has(m.accountId);
 const data=cached?.rows||[];
 const head='<div class="quota-head"><strong>Sisa kuota</strong><button type="button" class="quota-refresh" data-quota-refresh="'+esc(m.accountId)+'" title="Perbarui kuota" aria-label="Perbarui kuota '+esc(m.name)+'" '+(!m.connected||loading?'disabled':'')+'>'+ (loading?'…':'⟳')+'</button></div>';
 if(!m.connected)return head+'<div class="quota-empty">Login untuk melihat kuota.</div>';
 if(!data.length)return head+'<div class="quota-empty">'+esc(loading?'Membaca kuota…':latest?.status==='busy'?'Anggota sedang bekerja. Coba lagi nanti.':latest?.status==='unavailable'?'Kuota tidak ditampilkan atau belum dapat dibaca.':latest?.status==='error'?'Gagal membaca kuota. Klik perbarui.':'Memuat kuota akun…')+'</div>';
 const rows=data.map(q=>{
  const n=Number(q.remaining);if(!Number.isFinite(n)||n<0||n>100)return '';
  const pct=new Intl.NumberFormat('id-ID',{maximumFractionDigits:1}).format(n);
  const tone=n<=10?'quota-low':n<=30?'quota-warn':'';
  return '<div class="quota-metric"><div class="quota-metric-top"><span>'+esc(q.label)+'</span><strong class="'+tone+'">'+pct+'%</strong></div><div class="quota-track" role="progressbar" aria-label="'+esc(q.label)+'" aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+n+'"><span class="'+tone+'" style="width:'+n+'%"></span></div><div class="quota-reset">'+esc([quotaReset(q.reset),String(q.detail||'').replace(/tokens? left|tokens? remaining/i,'token tersisa')].filter(Boolean).join(' · ')||'')+'</div></div>';
 }).join('');
 const stale=latest&&latest.status!=='ok'&&latest.checkedAt>=cached.checkedAt;
 return head+rows+(cached.note?'<div class="quota-scope">'+esc(cached.note)+'</div>':'')+'<div class="quota-updated">'+esc(loading?'Memperbarui…':stale?'Data terakhir '+quotaTime(cached.checkedAt)+' · belum diperbarui':'Diperbarui '+quotaTime(cached.checkedAt))+'</div>';
}
function updateQuotaCard(m){
 const el=Array.from(document.querySelectorAll('[data-quota-account]')).find(x=>x.dataset.quotaAccount===m.accountId);
 if(el)el.innerHTML=quotaInner(m);
}
async function refreshMemberQuota(m,force=false){
 if(!m?.connected||!window.kantor?.memberUsage||quotaPending.has(m.accountId))return;
 const last=quotaAttempts.get(m.accountId)||quotaCache[m.accountId];
 if(!force&&last?.checkedAt&&Date.now()-last.checkedAt<(last.status==='busy'?30000:QUOTA_TTL))return;
 if(m.status==='Bekerja'){quotaAttempts.set(m.accountId,{status:'busy',checkedAt:Date.now()});updateQuotaCard(m);return;}
 quotaPending.add(m.accountId);updateQuotaCard(m);
 try{
  const result=await window.kantor.memberUsage({...memberPayload(m),connected:m.connected});
  if(!members.some(x=>x.accountId===m.accountId))return;
  const checkedAt=result.checkedAt||Date.now();
  quotaAttempts.set(m.accountId,{status:result.status,checkedAt});
  if(result.status==='ok'&&Array.isArray(result.rows)&&result.rows.length){
   quotaCache[m.accountId]={status:'ok',checkedAt,rows:result.rows,note:result.note||''};
   localStorage.setItem('kantor-usage-v1',JSON.stringify(quotaCache));
  }
 }catch{quotaAttempts.set(m.accountId,{status:'error',checkedAt:Date.now()});}
 finally{quotaPending.delete(m.accountId);updateQuotaCard(m);}
}
async function refreshAllQuotas(){
 if(quotaBatch)return;quotaBatch=true;
 try{for(const m of members.filter(m=>m.connected)){if(document.hidden||!$('screen-anggota').classList.contains('active'))break;await refreshMemberQuota(m);}}
 finally{quotaBatch=false;}
}
$('member-grid').addEventListener('click',e=>{const btn=e.target.closest('[data-quota-refresh]');if(btn)refreshMemberQuota(members.find(m=>m.accountId===btn.dataset.quotaRefresh),true);});
setInterval(()=>{if($('screen-anggota').classList.contains('active')&&window.syneraPrefs?.quota!==false)refreshAllQuotas();},60000);
function renderMembers() {
  if (!members.length) {
    $('member-grid').innerHTML = '<div class="empty-state"><h3>Belum ada anggota</h3><p>Kantor masih kosong. Klik <b>+ Tambah Anggota</b> untuk menambah akun pertama — pilih nama, peran, dan layanannya (Muse, ChatGPT, Claude, atau Gemini), lalu login manual melalui tombol Login.</p></div>';
    return;
  }
  $('member-grid').innerHTML = members.map((m, i) => {
    // Pengaturan model + reasoning HANYA untuk layanan non-Muse.
    const modelRow = m.service === 'Muse' ? '' : `
      <div class="model-row">
        <label>Auto reasoning
          <select data-auto-reasoning="${i}">
            <option value="on" ${m.autoReasoning !== false ? 'selected' : ''}>Hemat kuota (auto)</option>
            <option value="off" ${m.autoReasoning === false ? 'selected' : ''}>Manual</option>
          </select>
        </label>
        <label>Batas tertinggi
          <select data-reasoning-cap="${i}">${REASONING.map((x) =>
            `<option ${x === (m.reasoningCap || 'Tinggi') ? 'selected' : ''}>${x}</option>`).join('')}</select>
        </label>
        <label>Model${m.autoReasoning !== false ? ' (auto)' : ''}
          <select data-model="${i}" ${m.autoReasoning !== false ? 'disabled' : ''}>${(m.models && m.models.length ? m.models : MODELS[m.service] || []).map((x) =>
            `<option ${x === m.model ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select>
        </label>
      </div>`;
    return `
    <article class="member-card ${m.status === 'Idle hemat' ? 'idle' : ''}">
      <div class="member-top">
        ${avatarHtml(m)}
        <div><div class="member-name">${esc(m.name)}</div><div class="member-role">${esc(m.role)}</div></div>
        <span class="status-pill ${statusClass(m.status)}">● ${esc(m.status)}</span>
      </div>
      <span class="service-badge">${esc(m.service)}${m.connected ? ' · ● Terhubung' : ' · ○ Belum login'}</span>
      <div class="member-quota" data-quota-account="${esc(m.accountId)}">${quotaInner(m)}</div>
      ${modelRow}
      <div class="member-meta"><span>🕐 ${esc(m.active)}</span><span>${m.service}</span></div>
      <div class="btn-row">
        <button class="btn-primary" data-open-hp="${esc(m.accountId)}">${m.connected?"Buka":"Login"}</button>
        <button class="btn-ghost" data-settings="${esc(m.accountId)}">⚙️ Pengaturan</button>
      </div>
    </article>`;
  }).join('');

  $('member-grid').querySelectorAll('[data-model]').forEach((sel) => {
    sel.addEventListener('change', () => { members[Number(sel.dataset.model)].model = sel.value;saveMembers(); });
  });
  $('member-grid').querySelectorAll('[data-auto-reasoning]').forEach((sel) => {
    sel.addEventListener('change', () => { members[Number(sel.dataset.autoReasoning)].autoReasoning = sel.value === 'on';saveMembers();renderMembers(); });
  });
  $('member-grid').querySelectorAll('[data-reasoning-cap]').forEach((sel) => {
    sel.addEventListener('change', () => { members[Number(sel.dataset.reasoningCap)].reasoningCap = sel.value;saveMembers(); });
  });
  $('member-grid').querySelectorAll('[data-open-hp]').forEach(btn=>{
    btn.onclick=async()=>{
      const m=members.find(x=>x.accountId===btn.dataset.openHp);if(!m)return;
      const action=m.connected?'open':'login';btn.disabled=true;btn.textContent='Membuka…';
      try{
       const res=await window.kantor.openHp({...memberPayload(m),action});
       if(!res.ok)throw Error(res.error);
       if(res.loggedIn)markConnected(m,res.model,res.models);
       else{m.connected=false;m.task=action==='login'?'Menunggu login — jendela menutup setelah berhasil':'Sesi login belum aktif. Silakan login kembali.';saveMembers();renderMembers();renderThreadList();}
      }catch(e){syneraTell('Gagal membuka '+m.name+': '+String(e.message||e));}
      finally{btn.disabled=false;btn.textContent=m.connected?'Buka':'Login';}
    };
  });
  $('member-grid').querySelectorAll('[data-settings]').forEach(btn=>btn.onclick=()=>openMemberModal(members.find(x=>x.accountId===btn.dataset.settings)));
}
const modal=$('member-modal');let editingMember=null,pendingProfilePhoto,pendingSkillConfig;
function openMemberModal(m=null){
 editingMember=m||null;pendingProfilePhoto=undefined;pendingSkillConfig=undefined;modal.hidden=false;
 $('member-modal-title').textContent=m?'Pengaturan Anggota':'Tambah Anggota';
 $('member-save').textContent=m?'Simpan':'Buat Anggota';
 $('member-delete').hidden=!m;
 $('new-name').value=m?.name||'';$('new-service').value=m?.service||'Muse';
 $('new-service').disabled=!!m;
 const role=m?.role||'Mobile Developer (APK)',roles=$('new-role');
 roles.value=Array.from(roles.options).some(o=>o.value===role)?role:'lainnya';
 $('new-role-custom').hidden=roles.value!=='lainnya';$('new-role-custom').value=roles.value==='lainnya'?role:'';
 $('member-error').textContent='';$('new-name').focus();
}
$('add-member-btn').onclick=()=>openMemberModal();
$('member-cancel').onclick=()=>{modal.hidden=true;};
$('new-role').onchange=e=>{$('new-role-custom').hidden=e.target.value!=='lainnya';};
function forgetRoom(room){historyEpoch.set(room,(historyEpoch.get(room)||0)+1);historyPages.delete(room);loadedHistory.delete(room);historyFailures.delete(room);textDrafts.delete(room);delete threads[room];delete typingState[room];draftFiles.delete(room);workDrafts.delete(room);roomJobs.delete(room);roomRoots.delete(room);}
function officeRefresh(){
 saveMembers();saveGroups();renderMembers();
 openThread(roomKeys().includes(thread)?thread:roomKeys()[0]||null);
}
$('member-save').onclick=async()=>{
 const name=$('new-name').value.trim(),role=$('new-role').value==='lainnya'?$('new-role-custom').value.trim():$('new-role').value;
 const err=$('member-error'),m=editingMember,service=$('new-service').value;
 if(!name||name.length>100||/[\u0000-\u001f]/.test(name)||name.toLowerCase()==='global'||!role||role.length>100){err.textContent='Isi nama dan peran yang valid (maks. 100 karakter).';return;}
 if(members.some(x=>x!==m&&x.name.toLowerCase()===name.toLowerCase())){err.textContent='Nama sudah digunakan.';return;}
 const btn=$('member-save');btn.disabled=true;
 try{
  if(m){const res=await window.kantor.officeMemberChange({member:memberPayload(m)});if(!res.ok)throw Error(res.error);m.name=name;m.role=role;if(pendingProfilePhoto!==undefined)m.photo=pendingProfilePhoto;if(pendingSkillConfig!==undefined)m.skillConfig=pendingSkillConfig;}
  else{const id=crypto.randomUUID();const n={accountId:'a-'+id,dmRoom:'dm-'+id,name,role,service,connected:false,status:'Standby',task:'Menunggu login',progress:0,active:'Baru dibuat',color:AVATAR_COLORS[members.length%AVATAR_COLORS.length]};
   if(service!=='Muse'){n.model=(MODELS[service]||[])[0];n.reasoning='Sedang';n.autoReasoning=true;n.reasoningCap='Tinggi';}if(pendingProfilePhoto!==undefined)n.photo=pendingProfilePhoto;if(pendingSkillConfig!==undefined)n.skillConfig=pendingSkillConfig;members.push(n);threads[n.dmRoom]=[];}
  modal.hidden=true;officeRefresh();
 }catch(e){err.textContent=String(e.message||e);}finally{btn.disabled=false;}
};
function confirmDeleteMember(m){
 return new Promise(resolve=>{
  const overlay=document.createElement('div');
  overlay.id='delete-member-confirm';
  overlay.setAttribute('role','alertdialog');
  overlay.setAttribute('aria-modal','true');
  overlay.style.cssText='position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;padding:24px;background:rgba(3,9,20,.58);backdrop-filter:blur(3px)';
  const card=document.createElement('div');
  card.style.cssText='width:min(480px,100%);border-radius:18px;padding:24px;background:var(--surface,#fff);color:var(--ink,#172033);box-shadow:0 24px 70px rgba(0,0,0,.35);border:1px solid var(--line,#dbe3ef)';
  const title=document.createElement('h2');
  title.textContent=et('Hapus '+m.name+'?','Remove '+m.name+'?','移除 '+m.name+'？');
  title.style.cssText='margin:0 0 12px;font-size:22px';
  const body=document.createElement('p');
  body.textContent=et('Hapus '+m.name+' dari SYNERA dan semua grup? Draf atau pesan yang belum terkonfirmasi akan dibuang. Sesi/profil anggota, izin kendali PC, dan data DM di SYNERA akan dibersihkan. File proyek tidak ikut dihapus.','Remove '+m.name+' from SYNERA and every group? Any draft or unconfirmed message will be discarded. The member session/profile, PC permission, and DM data in SYNERA will be cleaned. Project files will not be deleted.','将 '+m.name+' 从 SYNERA 和所有群组中移除？任何草稿或未确认消息将被丢弃。该成员在 SYNERA 中的会话/资料、PC 权限和私信数据将被清理。项目文件不会被删除。');
  body.style.cssText='margin:0 0 22px;line-height:1.55;color:var(--muted,#5b6b82)';
  const row=document.createElement('div');
  row.style.cssText='display:flex;justify-content:flex-end;gap:10px;flex-wrap:wrap';
  const cancel=document.createElement('button');
  cancel.type='button';cancel.className='btn-ghost';cancel.textContent=et('Batal','Cancel','取消');cancel.style.cssText='padding:10px 16px;border-radius:10px;border:1px solid var(--line,#dbe3ef);background:transparent;color:inherit;cursor:pointer;font-weight:600';
  const accept=document.createElement('button');
  accept.type='button';accept.className='btn-danger';accept.textContent=et('Tetap hapus','Remove account','移除账号');accept.style.cssText='padding:10px 16px;border-radius:10px;border:1px solid #dc2626;background:#dc2626;color:#fff;cursor:pointer;font-weight:700';
  const done=value=>{document.removeEventListener('keydown',onKey);overlay.remove();resolve(value);};
  const onKey=e=>{if(e.key==='Escape')done(false);};
  cancel.onclick=()=>done(false);
  accept.onclick=()=>done(true);
  overlay.onclick=e=>{if(e.target===overlay)done(false);};
  document.addEventListener('keydown',onKey);
  row.append(cancel,accept);card.append(title,body,row);overlay.append(card);(document.querySelector('#dialog[open]')||document.body).append(overlay);
  cancel.focus();
 });
}
$('member-delete').onclick=async()=>{
 const m=editingMember;if(!m||!await confirmDeleteMember(m))return;
 const btn=$('member-delete');btn.disabled=true;
 try{const res=await window.kantor.officeMemberChange({member:memberPayload(m),remove:true,force:true});if(!res.ok)throw Error(res.error);
  delete quotaCache[m.accountId];quotaAttempts.delete(m.accountId);localStorage.setItem('kantor-usage-v1',JSON.stringify(quotaCache));
  members.splice(members.indexOf(m),1);for(const g of groups)g.memberIds=g.memberIds.filter(id=>id!==m.accountId);
  forgetRoom(m.dmRoom);modal.hidden=true;officeRefresh();
 }catch(e){$('member-error').textContent=String(e.message||e);}finally{btn.disabled=false;}
};
let editingGroup=null;
function openGroupModal(g=null){
 editingGroup=g;const box=$('group-member-list');box.replaceChildren();
 $('group-modal-title').textContent=g?et('Pengaturan Grup','Group settings','群组设置'):et('Buat Grup','Create group','创建群组');
 $('group-delete').textContent=et('Hapus grup','Delete group','删除群组');$('group-cancel').textContent=et('Batal','Cancel','取消');$('group-save').textContent=et('Simpan','Save','保存');
 $('group-name').value=g?.name||'';$('group-delete').hidden=!g;$('group-error').textContent='';
 for(const m of members){const label=document.createElement('label'),cb=document.createElement('input');cb.type='checkbox';cb.value=m.accountId;cb.checked=!!g&&(g.all||g.memberIds.includes(m.accountId));
  label.append(cb,document.createTextNode(m.name+' · '+m.role));box.append(label);}
 $('group-modal').hidden=false;$('group-name').focus();
}
$('add-group-btn').onclick=()=>openGroupModal();
$('chat-title').onclick=()=>{const g=groupOf(thread);if(g)openGroupModal(g);};
$('group-cancel').onclick=()=>{$('group-modal').hidden=true;};
$('group-save').onclick=async()=>{
 const g=editingGroup,name=$('group-name').value.trim(),err=$('group-error');
 const ids=[...$('group-member-list').querySelectorAll('input:checked')].map(el=>el.value);
 if(!name||name.length>100||groups.some(x=>x!==g&&x.name.toLowerCase()===name.toLowerCase())){err.textContent='Nama grup wajib diisi dan harus unik (maks. 100 karakter).';return;}
 const btn=$('group-save');btn.disabled=true;
 try{
  if(g){const previous=membersFor(g.id).map(m=>m.accountId);const changed=previous.length!==ids.length||ids.some(id=>!previous.includes(id));
   const res=await window.kantor.officeGroupChange({room:g.id,membersChanged:changed});if(!res.ok)throw Error(res.error);
   g.name=name;if(changed){g.all=false;g.memberIds=ids;}
  }else{const n={id:'group:'+crypto.randomUUID(),name,all:false,memberIds:ids};groups.push(n);threads[n.id]=[];}
  $('group-modal').hidden=true;officeRefresh();if(!g)openThread(groups[groups.length-1].id);
 }catch(e){err.textContent=String(e.message||e);}finally{btn.disabled=false;}
};
$('group-delete').onclick=async()=>{
 const g=editingGroup;if(!g||!await syneraAsk(et('Hapus grup '+g.name+'? Anggota dan file di folder proyek tetap aman.','Delete the group '+g.name+'? Members and project files stay.','删除群组 '+g.name+'？成员和项目文件夹中的文件将保留。'),{danger:true,ok:et('Hapus grup','Delete group','删除群组')}))return;
 const btn=$('group-delete');btn.disabled=true;
 try{const res=await window.kantor.officeGroupChange({room:g.id,remove:true});if(!res.ok)throw Error(res.error);
  groups.splice(groups.indexOf(g),1);forgetRoom(g.id);$('group-modal').hidden=true;officeRefresh();
 }catch(e){$('group-error').textContent=String(e.message||e);}finally{btn.disabled=false;}
};

// ---------- lightbox gambar ----------
function openLightbox(src) {
  $('lightbox-img').src = src;
  $('lb-download').href = src;
  $('lightbox').hidden = false;
}
function closeLightbox() { $('lightbox').hidden = true; $('lightbox-img').src = ''; }
$('lb-close').addEventListener('click', closeLightbox);
$('lightbox').addEventListener('click', (e) => { if (e.target.id === 'lightbox') closeLightbox(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeLightbox(); });

// ---------- workspace rooms ----------
let workspaceRoom=thread,roomEpoch=0,currentFile=null,loadedRoom=false;
const workDrafts=new Map(),roomJobs=new Map(),roomRoots=new Map();
const roomLabel=room=>groupOf(room)?.name||(membersFor(room)[0]?'DM '+membersFor(room)[0].name:'Belum ada ruang');
function refreshRoomSelectors(){
 const selected=workspaceRoom||'';
 for(const id of ['project-room','terminal-room','git-room']){
  const el=$(id);if(!el)continue;const values=roomKeys();
  const html=values.map(r=>'<option value="'+esc(r)+'">'+esc(roomLabel(r))+'</option>').join('');
  if(el.innerHTML!==html)el.innerHTML=html;el.value=selected;
 }
}
function draftSnapshot(){return {task:$('work-task').value,url:$('work-url').value,preview:$('work-preview').value,commit:$('work-commit').checked};}
function applyDraft(d={}){$('work-task').value=d.task||'';$('work-url').value=d.url||'';$('work-preview').value=d.preview||'';$('work-commit').checked=!!d.commit;}
function refreshRoot(room,root){roomRoots.set(room,root||null);if(workspaceRoom!==room)return;$('project-path').textContent=root||'Belum ada folder dipilih.';$('terminal-path').textContent=root||'Pilih folder proyek ruang ini.';$('git-path').textContent=root||'Pilih folder proyek ruang ini.';}
function clearEditor(){currentFile=null;$('editor').value='';$('editor-file').textContent='Belum ada file dibuka';$('save-file-btn').disabled=true;$('file-tree').innerHTML='<p class="muted">Pilih folder untuk melihat isinya.</p>';}
function resetGitPanel(){for(const id of ['git-result','create-repo-result','pr-result','merge-result','commit-msg','pr-title','pr-body','merge-pr-number','repo-name','repo-desc']){const el=$(id);if(el){if('value' in el)el.value='';else el.textContent='';}}$('git-branch').textContent='—';$('git-remote').textContent='Memuat ruang…';$('git-changes').innerHTML='';$('pr-list').innerHTML='';}
async function switchWorkspace(room,force=false){
 if(!force&&loadedRoom&&workspaceRoom===room)return;
 if(loadedRoom)workDrafts.set(workspaceRoom,draftSnapshot());
 workspaceRoom=room;loadedRoom=true;const epoch=++roomEpoch;refreshRoomSelectors();clearEditor();resetGitPanel();$('terminal-input').value='';$('terminal-out').textContent='Terminal — '+roomLabel(room);refreshRoot(room,roomRoots.get(room));
 $('work-mode-title').textContent=groupOf(room)?'Kerja Tim AI':'Kerja Pribadi '+(membersFor(room)[0]?.name||'');
 $('work-start').textContent=groupOf(room)?'Mulai kerja tim':'Mulai kerja pribadi';
 $('work-start').disabled=true;$('pick-folder-btn').disabled=true;
 applyDraft(workDrafts.get(room)||{});
 if(!window.kantor||!room){renderWork(null);$('pick-folder-btn').disabled=true;$('work-note').textContent='Pilih percakapan dahulu.';return;}
 try{
 const r=await window.kantor.workStatus(room,membersFor(room).map(memberPayload));if(epoch!==roomEpoch)return;
 if(!r.ok){$('work-note').textContent=r.error;return;}
 roomJobs.set(room,r.job);refreshRoot(room,r.root);if(!workDrafts.has(room))applyDraft(r.job||{});
 renderWork(r.job);if(r.root)loadFiles(r.root,room,epoch);
 const terminal=await window.kantor.terminalStatus(room);if(epoch===roomEpoch&&terminal.ok)$('terminal-out').textContent=terminal.text||'Terminal — '+roomLabel(room);
 if(epoch===roomEpoch)refreshGit();
 }catch(e){if(epoch===roomEpoch)$('work-note').textContent=String(e.message||e);}
}
for(const id of ['project-room','terminal-room','git-room'])$(id).addEventListener('change',e=>openThread(e.target.value));
async function openWorkFromChat(task=''){
 if(workspaceRoom!==thread||!loadedRoom)await switchWorkspace(thread);
 document.querySelector('[data-screen="proyek"]').click();$('work-panel').open=true;
 if(task){$('work-task').value=task;workDrafts.set(workspaceRoom,draftSnapshot());}
 $('work-task').focus();
}
async function roomHp(room,task=false,reset=false){
 let options=membersFor(room);
 if(task){const j=roomJobs.get(room);if(!j){syneraTell('Belum ada tugas di ruang ini.');return;}options=options.filter(m=>j.members.some(x=>x.accountId?x.accountId===m.accountId:x.name===m.name));}
 if(!options.length)return syneraTell('Belum ada anggota.');
 let member=options[0];if(options.length>1){const name=prompt('Pilih nama anggota: '+options.map(m=>m.name).join(', '),member.name);if(name===null)return;member=options.find(m=>m.name.toLowerCase()===name.trim().toLowerCase());if(!member)return syneraTell('Anggota tidak ditemukan.');}
 if(reset&&!await syneraAsk('Pulihkan sesi ruang ini dengan percakapan baru? Penunjuk sesi lama diarsipkan. Login dan histori layanan tetap tersimpan; pesan sebelumnya tidak dikirim ulang.'))return;
 const r=await window.kantor.roomHp({room,member,task,reset});if(!r.ok)syneraTell(r.error);else if(reset)syneraTell('Sesi lama diarsipkan. Pengiriman berikutnya menggunakan percakapan baru; pesan lama tidak dikirim ulang.');
}
$('room-reset-btn').onclick=()=>roomHp(thread,false,true);
$('work-hp').onclick=()=>roomHp(workspaceRoom,true);
$('work-reset').onclick=()=>roomHp(workspaceRoom,true,true);
$('pick-folder-btn').onclick=async()=>{
 if(!window.kantor)return;const room=workspaceRoom,epoch=roomEpoch;
 const res=await window.kantor.pickFolder(room);if(!res.ok){syneraTell(res.error);return;}if(!res.root)return;
 roomRoots.set(room,res.root);if(epoch!==roomEpoch)return;
 clearEditor();refreshRoot(room,res.root);renderWork(roomJobs.get(room));await loadFiles(res.root,room,epoch);refreshGit();
};
async function loadFiles(dir,room=workspaceRoom,epoch=roomEpoch){
 const res=await window.kantor.listFiles(dir,room);if(epoch!==roomEpoch||room!==workspaceRoom)return;
 const tree=$('file-tree');if(!res.ok){tree.innerHTML='<p class="error">'+esc(res.error)+'</p>';return;}
 tree.innerHTML=res.entries.map(e=>'<button class="file-item" data-path="'+esc(e.path)+'" data-dir="'+e.isDir+'">'+(e.isDir?'📁':'📄')+' '+esc(e.name)+'</button>').join('')||'<p class="muted">Folder kosong.</p>';
 tree.querySelectorAll('.file-item').forEach(el=>el.onclick=async()=>{
  if(epoch!==roomEpoch)return;if(el.dataset.dir==='true'){loadFiles(el.dataset.path,room,epoch);return;}
  const f=await window.kantor.readFile(el.dataset.path,room);if(epoch!==roomEpoch)return;if(!f.ok)return syneraTell(f.error);
  currentFile={room,path:el.dataset.path,hash:f.hash};$('editor-file').textContent=currentFile.path;$('editor').value=f.content;$('save-file-btn').disabled=false;
 });
}
$('save-file-btn').onclick=async()=>{
 if(!currentFile||currentFile.room!==workspaceRoom)return;const f=currentFile,epoch=roomEpoch;
 const r=await window.kantor.writeFile(f.path,$('editor').value,f.room,f.hash);if(r.ok&&r.hash)f.hash=r.hash;if(epoch===roomEpoch&&currentFile===f)$('editor-file').textContent=f.path+(r.ok?' — tersimpan ✓':' — gagal: '+r.error);
};

if(window.kantor?.onTerminalOutput)window.kantor.onTerminalOutput(({room,text})=>{
 if(room!==workspaceRoom)return;const out=$('terminal-out');out.textContent=(out.textContent+text).slice(-150000);out.scrollTop=out.scrollHeight;
});
$('terminal-stop').onclick=()=>window.kantor?.stopTerminal(workspaceRoom);
function renderWork(j){
 const labels={review_ready:'Siap ditinjau pemilik',running:'Bekerja',paused:'Dijeda',blocked:'Perlu tindakan',completed:'Terverifikasi',cancelled:'Dibatalkan'};
 $('work-badge').textContent=j?labels[j.status]||j.status:'Siap';
 $('work-note').textContent=j?(j.note||'')+(j.branch?' • Branch '+j.branch:'')+' • '+(j.changed||[]).length+' file • '+(j.checks||[]).filter(c=>c.ok).length+'/'+(j.checks||[]).length+' validasi lulus':'Pilih folder, lalu masukkan tugas.';
 $('work-members').textContent=j?(j.workers||[]).map(w=>w.name+': '+w.status).join(' · ')+' · '+(j.solo?'Review mandiri':'Peninjau: '+j.reviewer):'';
 $('work-log').textContent=j?(j.log||[]).slice(-18).map(l=>new Date(l.at).toLocaleTimeString('id-ID')+' '+l.who+': '+l.text).join('\n'):'';
 $('work-log').scrollTop=$('work-log').scrollHeight;
 $('work-start').disabled=!!j?.running||j?.status==='paused'||!roomRoots.get(workspaceRoom);
 $('work-pause').disabled=!j?.running;
 $('work-resume').disabled=!!j?.running||!['paused','blocked'].includes(j?.status)||!!j?.takeover||!!j?.takeoverRequested;
 $('work-cancel').disabled=!!j?.running||!['paused','blocked'].includes(j?.status);
 $('pick-folder-btn').disabled=!!j?.running||['paused','blocked'].includes(j?.status);
 $('work-hp').disabled=!j;$('work-reset').disabled=!j||!!j?.running;
}
// Pause, Resume and Cancel must answer the owner; the old note line is not on screen.
function tellWork(room,error){
 const v=window.SYNERA_NOTICE?.view({name:'SYNERA',level:'attention',text:String(error)},{lang:typeof uiLang==='string'?uiLang:'id'});
 if(workspaceRoom===room)$('work-note').textContent=error;
 syneraTell((workspaceRoom===room?'':roomLabel(room)+': ')+(v?.text||error));
}
async function workCall(method,p,room=workspaceRoom){
 try{const r=['workStart','workApprove','workOwnerEvidence','workDeliver'].includes(method)?await window.kantor[method]({...p,room}):await window.kantor[method](room);
 if(!r.ok){if(p?.mode==='isolated-files'||['workApprove','workOwnerEvidence','workDeliver'].includes(method)){syneraTell(r.error);return;}tellWork(room,r.error);return;}
 roomJobs.set(room,r.job);if(workspaceRoom===room){refreshRoot(room,r.root);renderWork(r.job);}
 }catch(e){tellWork(room,String(e.message||e));}
}
$('work-start').onclick=async()=>{
 const room=workspaceRoom,d=draftSnapshot(),roster=membersFor(room).filter(m=>m.connected);
 if(!await syneraAsk('Mulai kerja otomatis di '+roomLabel(room)+'? Isi file yang dibaca akan diteruskan ke akun AI ruang ini. Script npm berjalan dengan hak pengguna PC. Gunakan proyek tepercaya.'))return;
 workDrafts.set(room,d);workCall('workStart',{...d,members:roster.map(memberPayload)},room);
};
$('work-pause').onclick=()=>workCall('workPause');
$('work-resume').onclick=()=>workCall('workResume');
$('work-cancel').onclick=async()=>{if(await syneraAsk('Batalkan tugas ruang ini? Perubahan file tetap ada.'))workCall('workCancel');};
if(window.kantor?.onWorkStatus)window.kantor.onWorkStatus(({room,job})=>{roomJobs.set(room,job);renderThreadList();if(room===workspaceRoom)renderWork(job);scheduleRoomUi(room);});
// ---------- git & repo ----------
async function refreshGit() {
  if (!window.kantor||!workspaceRoom) return;
  const room=workspaceRoom,epoch=roomEpoch;
  const res = await window.kantor.gitStatus(room);if(epoch!==roomEpoch)return;
  if (!res.ok) {
    $('git-branch').textContent = '—';
    $('git-remote').textContent = res.error + '. Pilih folder proyek yang sudah repo git.';
    $('git-changes').innerHTML = '<li class="muted">Tidak ada data.</li>';
    return;
  }
  $('git-branch').textContent = res.branch;
  $('git-remote').textContent = res.remote ? 'Remote: ' + res.remote : 'Belum ada remote origin.';
  $('git-changes').innerHTML = res.changes.length
    ? res.changes.map((c) => `<li><span class="change-state">${esc(c.state)}</span>${esc(c.file)}</li>`).join('')
    : '<li class="muted">Tidak ada perubahan. Bersih ✓</li>';
}
$('refresh-git-btn').addEventListener('click', () => { refreshGit(); loadGitHost(); });

async function doCommit(push) {
  const msg = $('commit-msg').value.trim();
  const result = $('git-result');
  if (!msg) { result.textContent = 'Isi pesan commit dulu.'; return; }
  if (!window.kantor) { result.textContent = 'Git hanya jalan di aplikasi desktop.'; return; }
  result.textContent = 'Menjalankan git…';
  const room=workspaceRoom,epoch=roomEpoch;
  const res=await window.kantor.gitCommit(msg,push,room);if(epoch!==roomEpoch)return;
  result.textContent = (res.stdout || res.stderr || (res.ok ? 'Berhasil ✓' : 'Gagal')).trim().slice(0, 400);
  refreshGit();
}
$('commit-btn').addEventListener('click', () => doCommit(false));
$('commit-push-btn').addEventListener('click', () => doCommit(true));

// ---------- connect GitHub / Gitea sungguhan ----------
// Token dimasukkan pemilik, divalidasi proses utama ke API layanan,
// disimpan mode 600 di PC ini, dan tidak pernah tampil lagi di UI.
let gitHostMeta = { permissions: {}, tokenGuide: {} };
let gitHostStatus = {};
let connectProvider = null;
const PROVIDER_LABEL = { github: 'GitHub', gitea: 'Gitea' };

function renderGitHostStatus() {
  for (const p of ['github', 'gitea']) {
    const st = gitHostStatus[p] || { connected: false };
    $(p + '-state').textContent = st.connected
      ? 'Terhubung sebagai ' + st.username + (st.baseUrl ? ' · ' + st.baseUrl : '')
      : 'Belum terhubung';
    document.querySelector(`[data-connect="${p}"]`).hidden = !!st.connected;
    document.querySelector(`[data-disconnect="${p}"]`).hidden = !st.connected;
  }
}

async function loadGitHost() {
  if (!window.kantor || !window.kantor.gitHostStatus) return;
  const res = await window.kantor.gitHostStatus();
  if (!res.ok) return;
  gitHostStatus = res.status || {};
  gitHostMeta = { permissions: res.permissions || {}, tokenGuide: res.tokenGuide || {} };
  renderGitHostStatus();
  loadRepoList();
}

async function loadRepoList() {
  const provider = $('repo-provider').value;
  const list = $('repo-list');
  if (!gitHostStatus[provider] || !gitHostStatus[provider].connected) {
    list.innerHTML = `<li class="muted">${PROVIDER_LABEL[provider]} belum terhubung.</li>`;
    return;
  }
  list.innerHTML = '<li class="muted">Memuat daftar repo…</li>';
  const res = await window.kantor.gitHostListRepos(provider);
  if (!res.ok) { list.innerHTML = `<li class="error">${esc(res.error)}</li>`; return; }
  list.innerHTML = res.repos.length
    ? res.repos.slice(0, 20).map((r) =>
        `<li>${r.private ? '🔒' : '🌐'} <strong>${esc(r.fullName)}</strong></li>`).join('')
    : '<li class="muted">Belum ada repo.</li>';
}
$('repo-provider').addEventListener('change', loadRepoList);

document.querySelectorAll('#legacy-engine [data-connect]').forEach((btn) => {
  btn.addEventListener('click', () => {
    connectProvider = btn.dataset.connect;
    $('connect-title').textContent = 'Connect ' + PROVIDER_LABEL[connectProvider];
    $('connect-permissions').innerHTML =
      (gitHostMeta.permissions[connectProvider] || []).map((x) => `<li>${esc(x)}</li>`).join('');
    $('connect-guide').textContent = gitHostMeta.tokenGuide[connectProvider] || '';
    $('gitea-url-row').hidden = connectProvider !== 'gitea';
    $('connect-token').value = '';
    $('connect-error').textContent = '';
    $('connect-form').hidden = false;
    $(connectProvider === 'gitea' ? 'gitea-base-url' : 'connect-token').focus();
  });
});
$('connect-cancel').addEventListener('click', () => {
  $('connect-token').value = '';
  $('connect-form').hidden = true;
});
$('connect-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!connectProvider || !window.kantor) return;
  const tokenInput = $('connect-token');
  const token = tokenInput.value.trim();
  tokenInput.value = ''; // kosongkan seketika; token tidak ditampilkan lagi
  if (!token) { $('connect-error').textContent = 'Token wajib diisi.'; return; }
  $('connect-submit').disabled = true;
  $('connect-error').textContent = 'Memvalidasi token ke ' + PROVIDER_LABEL[connectProvider] + '…';
  const res = await window.kantor.gitHostConnect(
    connectProvider, token,
    connectProvider === 'gitea' ? $('gitea-base-url').value.trim() : null);
  $('connect-submit').disabled = false;
  if (!res.ok) { $('connect-error').textContent = res.error; return; }
  gitHostStatus = res.status;
  $('connect-form').hidden = true;
  $('repo-provider').value = connectProvider;
  renderGitHostStatus();
  loadRepoList();
});
document.querySelectorAll('#legacy-engine [data-disconnect]').forEach((btn) => {
  btn.addEventListener('click', async () => {
    const p = btn.dataset.disconnect;
    if (!await syneraAsk('Putuskan ' + PROVIDER_LABEL[p] + '? Token tersimpan di PC ini akan dihapus.')) return;
    const res = await window.kantor.gitHostDisconnect(p);
    if (res.ok) { gitHostStatus = res.status; renderGitHostStatus(); loadRepoList(); }
  });
});

$('create-repo-btn').addEventListener('click', async () => {
  const provider = $('repo-provider').value;
  const name = $('repo-name').value.trim();
  const result = $('create-repo-result');
  if (!name) { result.textContent = 'Isi nama repo dulu.'; return; }
  if (!gitHostStatus[provider] || !gitHostStatus[provider].connected) {
    result.textContent = PROVIDER_LABEL[provider] + ' belum terhubung. Connect dulu di atas.';
    return;
  }
  result.textContent = 'Membuat repo private di ' + PROVIDER_LABEL[provider] +
    ', git init folder proyek, lalu push pertama…';
  const epoch=roomEpoch;const res = await window.kantor.gitHostCreateRepo(provider, name, $('repo-desc').value.trim(),workspaceRoom);if(epoch!==roomEpoch)return;
  if (!res.ok) { result.textContent = res.error; return; }
  result.textContent = `Repo private ${res.repo.fullName} jadi dan folder proyek sudah ter-push ke branch ${res.branch}. ${res.repo.htmlUrl}`;
  $('repo-name').value = ''; $('repo-desc').value = '';
  refreshGit();
  loadRepoList();
});

$('create-pr-btn').addEventListener('click', async () => {
  const title = $('pr-title').value.trim();
  const result = $('pr-result');
  if (!title) { result.textContent = 'Isi judul pull request dulu.'; return; }
  result.textContent = 'Push branch saat ini lalu membuat PR…';
  const epoch=roomEpoch;const res = await window.kantor.gitHostCreatePr(
    title, $('pr-base').value.trim() || 'main', $('pr-body').value.trim(),workspaceRoom);if(epoch!==roomEpoch)return;
  if (!res.ok) { result.textContent = res.error; return; }
  result.textContent = `PR #${res.pr.number} dibuat: ${res.pr.htmlUrl}`;
  $('merge-pr-number').value = res.pr.number;
  $('pr-list').innerHTML =
    `<li><strong>PR #${res.pr.number}</strong> ${esc(res.pr.title)} ` +
    `<span class="muted">(${esc(res.pr.head)} → ${esc(res.pr.base)})</span></li>`;
  $('pr-title').value = ''; $('pr-body').value = '';
});

$('merge-pr-btn').addEventListener('click', async () => {
  const number = Number($('merge-pr-number').value);
  const result = $('merge-result');
  if (!Number.isInteger(number) || number <= 0) {
    result.textContent = 'Isi nomor PR yang mau di-merge.';
    return;
  }
  if (!await syneraAsk(`Merge PR #${number} sekarang? Pastikan sudah ditinjau manusia atau anggota peninjau.`)) return;
  result.textContent = 'Me-merge PR #' + number + '…';
  const epoch=roomEpoch;const res = await window.kantor.gitHostMergePr(number, $('merge-method').value,workspaceRoom);if(epoch!==roomEpoch)return;
  result.textContent = res.ok
    ? (res.result.message || ('PR #' + number + ' ter-merge ✓'))
    : res.error;
  if (res.ok) refreshGit();
});

// ---------- mulai ----------
$('chat-search').addEventListener('input',renderThreadList);
openThread(thread);
renderMembers();
window.syneraBoot.idle(loadGitHost);



// Update checks are owned by workspace-v3.js after the first paint.

// State and real operations of existing engine exposed to the new presentation.
const getMember=id=>members.find(m=>m.accountId===id||m.dmRoom===id);
const historyReady=restoreHistory();
let summaryRun=null;
function refreshRoomSummaries(){if(summaryRun)return summaryRun;summaryRun=(async()=>{const keys=roomKeys(),ordered=[thread,...keys.filter(k=>k!==thread)].filter(Boolean);for(const r of ordered){try{const s=await window.kantor.workStatus(r);if(s.ok&&roomKeys().includes(r)){roomRoots.set(r,s.root);roomJobs.set(r,s.job);}}catch{}await new Promise(resolve=>setTimeout(resolve,25));}})().finally(()=>{summaryRun=null});return summaryRun;}
window.syneraEngine={
 historyReady, ensureHistory:restoreHistory, historyState, historyPageState, loadOlderHistory, historyStatus:()=>({loaded:[...loadedHistory],loading:[...historyLoads.keys()]}),
 // Opens the member's own provider chat for this room (or its file task).
 async openMemberChat(id,room,task=false){const m=getMember(id);if(!m)throw Error('Anggota tidak ditemukan');const r=await window.kantor.roomHp({room,member:memberPayload(m),task});if(!r?.ok)throw Error(r?.error||'Chat anggota belum bisa dibuka.');},
 syncDmContext:(id,room,claimToken,poll)=>window.kantor.dmContext({member:{...memberPayload(getMember(id)),connected:!!getMember(id)?.connected},room,claimToken,poll}),
 sendNativeProject:(id,room,text)=>window.kantor.dmSend({member:{...memberPayload(getMember(id)),connected:!!getMember(id)?.connected},room,text}),
 originalDm:(id,room,rect)=>id?window.kantor.originalView({member:{...memberPayload(getMember(id)),connected:!!getMember(id)?.connected},room,rect}):window.kantor.originalView(null),
 nativeDm:(id,room,rect,projectMode)=>id?window.kantor.dmView({member:{...memberPayload(getMember(id)),connected:!!getMember(id)?.connected},room,rect,projectMode}):window.kantor.dmView(null), snapshot:()=>({members,groups,thread,threads,typingState,quotaCache,quotaPending:[...quotaPending],quotaAttempts:[...quotaAttempts],roomJobs:[...roomJobs.entries()],roomRoots:[...roomRoots.entries()],workspaceRoom,terminal:$('terminal-out').textContent,gitBranch:$('git-branch').textContent,gitRemote:$('git-remote').textContent,gitHostStatus,gitHostMeta,draftFiles:[...draftFiles.entries()],workDraft:draftSnapshot()}),
 getMember,richText,mediaHtml,fileSize,chatIcon,highlightCode,
 async openRoom(key){if(roomKeys().includes(key)){openThread(key);await Promise.all([restoreHistory(key),switchWorkspace(key)]);}},
 page(name){const map={dashboard:'chat',chat:'chat',team:'anggota',project:'proyek',terminal:'terminal',git:'git',settings:'chat'},screen=map[name]||'chat';document.querySelector('#legacy-engine [data-screen="'+screen+'"]')?.click();},
 async send(text,key,{taskMode=null,onAccepted=null}={}){if(thread!==key)openThread(key);if(!await restoreHistory(key))throw Error('Riwayat ruang belum siap. Pesan belum dikirim.');let files=draftFor(key).slice();if(!text.trim()&&!files.length)return;await persistOutgoing(key,{me:true,text,files,at:nowTime(),...(taskMode?{taskMode}:{})});clearSentFiles(key,files);if(typeof onAccepted==='function')onAccepted();const target=membersFor(key);const local='dispatch-'+Date.now()+'-'+Math.random();if(target.length===1){const t=target[0];typingState[key]=[...(typingState[key]||[]),{...t,stage:'ready',jobId:local,statusText:null,at:Date.now()}];renderMessages();}try{await sendReal(text,key,files,taskMode);}finally{typingState[key]=(typingState[key]||[]).filter(x=>x.jobId!==local);renderMessages();}},
 addDraftFiles, attach:chooseFiles,removeFile(key,id){draftFiles.set(key,draftFor(key).filter(x=>x.id!==id));renderAttachmentDraft();},
 forwardFile:(key,file)=>addDraftFiles(key,[file]),
 async saveAgent(id,values){const m=getMember(id);if(m&&m.service!==values.provider)return {ok:false,error:"Use Login & Save for a provider change."};openMemberModal(m||null);$('new-name').value=values.name;$('new-role').value='lainnya';$('new-role-custom').value=values.role;$('new-service').value=values.provider;pendingSkillConfig=values.skillConfig;pendingProfilePhoto=typeof values.photo==='string'&&values.photo.length<=120000&&/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(values.photo)?values.photo:'';await $('member-save').onclick();return {ok:$('member-modal').hidden,error:$('member-error').textContent};},
 async skillMemberOptions(member){return window.kantor.skillMemberOptions({member});},
 async beginProviderSwitch(id,values,allowSame=false){
  const m=getMember(id);if(!m)throw Error('Member not found.');
  if(textDrafts.get(m.dmRoom)||draftFor(m.dmRoom).length||(thread===m.dmRoom&&$("composer-input").value.trim()))throw Error('Save or clear the local DM draft before changing provider.');
  await flushRoster();
  return window.kantor.providerSwitch({action:'start',id,values,allowSame});
 },
 applyProviderRoster(next){
  const rev=Number(next?.providerSwitchRevision||0);
  if(!Array.isArray(next?.members)||!Array.isArray(next?.groups)||rev<=providerSwitchRevision)return;
  clearTimeout(rosterTimer);
  try{
   // Revision is written last. A crash between keys triggers authoritative
   // roster recovery on next startup, not a stale save over the commit.
   localStorage.setItem('kantor-members',JSON.stringify(next.members));
   localStorage.setItem('kantor-groups',JSON.stringify(next.groups));
   localStorage.setItem('synera-provider-switch-revision',String(rev));
  }catch(err){rosterReady=false;location.reload();throw err;}
  providerSwitchRevision=rev;members.splice(0,members.length,...next.members);groups.splice(0,groups.length,...next.groups);
  officeRefresh();
 },
 async pollProviderSwitch(id,token){const r=await window.kantor.providerSwitch({action:'poll',id,token});if(r?.committed)this.applyProviderRoster(r.roster);return r;},
 async cancelProviderSwitch(id,token){const r=await window.kantor.providerSwitch({action:'cancel',id,token});if(r?.committed)this.applyProviderRoster(r.roster);return r;},
 async deleteAgent(id){openMemberModal(getMember(id));await $('member-delete').onclick();const error=$('member-error').textContent;const ok=$('member-modal').hidden;if(!ok&&!error)$('member-modal').hidden=true;return {ok,error,cancelled:!ok&&!error};},
 async saveGroup(id,values){const g=groupOf(id);openGroupModal(g||null);$('group-name').value=values.name;for(const cb of $('group-member-list').querySelectorAll('input'))cb.checked=values.memberIds.includes(cb.value);await $('group-save').onclick();return {ok:$('group-modal').hidden,error:$('group-error').textContent,room:thread};},
 async deleteGroup(id){openGroupModal(groupOf(id));await $('group-delete').onclick();const ok=$('group-modal').hidden,error=$('group-error').textContent;$('group-modal').hidden=true;return {ok,cancelled:!ok&&!error,error,room:thread};},
 async account(id){const m=getMember(id);if(!m)throw Error('Anggota tidak ditemukan');const res=await window.kantor.openHp({...memberPayload(m),action:m.connected?'open':'login'});if(!res.ok)throw Error(res.error);if(res.loggedIn)markConnected(m,res.model,res.models);else if(!(m.service==='Muse'&&res.loginUnknown)){m.connected=false;saveMembers();renderMembers();renderThreadList();}},
 async quota(id){return refreshMemberQuota(getMember(id),true);}, async allQuotas(){if(quotaBatch)return;quotaBatch=true;try{for(const m of members.filter(m=>m.connected)){if(document.hidden||!$('screen-anggota').classList.contains('active'))break;await refreshMemberQuota(m,true);}}finally{quotaBatch=false;}},
 model(id,key,value){const m=getMember(id);if(m){m[key]=value;saveMembers()}},
 project:async()=>{await $('pick-folder-btn').onclick();}, async recoverRoom(key){const roster=membersFor(key).filter(m=>m.connected);if(!roster.length)return {ok:false,error:'Tidak ada anggota terhubung.'};const results=await Promise.all(roster.map(async member=>{try{return {name:member.name,...await window.kantor.roomHp({room:key,member:memberPayload(member),task:false,reset:true})}}catch(e){return {name:member.name,ok:false,error:String(e.message||e)}}}));return {ok:results.every(r=>r.ok),results,error:results.filter(r=>!r.ok).map(r=>r.name+': '+r.error).join(' · ')};}, resetRoom:()=>roomHp(thread,false,true), openRoomBrowser:()=>roomHp(thread,false,false),
 workDraftSet(d){applyDraft(d);if(workspaceRoom)workDrafts.set(workspaceRoom,d);},
 async startWork(d){applyDraft(d);const room=workspaceRoom; const roster=membersFor(room).filter(m=>m.connected);if(!d.task.trim())throw Error('Isi tugas proyek.');if(d.mode==='isolated-files'&&d.projectIntelligence&&d.trustedNodeTests&&!await syneraAsk('Allow configured owner Node tests/build scripts to execute candidate project code and configured local browser QA on this PC? Legacy QA uses a separate copy and Node permission restrictions, not a complete OS sandbox. An explicitly committed production policy uses a pinned local offline Docker container; it never falls back to host execution. Only enable for a trusted project. / Izinkan eksekusi kode proyek melalui tes Node pemilik? Gunakan hanya untuk proyek tepercaya.'))return;if(!await syneraAsk(d.mode==='isolated-files'?(d.projectIntelligence?'Start isolated project? Canonical tracked README/roadmap/architecture/specification/standards/decisions and quality documents may be sent to connected AI providers, along with file reads and dependency handoffs. Configured checks run on isolated copies; source stays unchanged unless explicitly applied after review. No AI-selected scripts or terminal. / Mulai proyek terisolasi? Dokumen Git yang dipilih otomatis, pembacaan file dan handoff dikirim ke akun AI tim. Source asli tidak diubah; tidak ada script atau terminal.':'Mulai tugas file terisolasi? File yang dibaca dikirim ke akun AI tim. Hasil disimpan di salinan Git terpisah, tidak diterapkan ke source. Tidak ada script atau terminal.'):'Mulai kerja otomatis di '+roomLabel(room)+'? Isi file yang dibaca dikirim ke layanan AI anggota. Script berjalan dengan hak pengguna PC. Gunakan proyek tepercaya.'))return;workDrafts.set(room,d);return workCall('workStart',{...d,members:roster.map(memberPayload)},room);},
 workAction(method,p){return workCall(method,p);},
 clearTerminal(){ $('terminal-out').textContent=''; },
 stopTerminal:()=>window.kantor.stopTerminal(workspaceRoom),
 async refreshRooms(){return refreshRoomSummaries();},
 setDraft(key,d){textDrafts.set(key,d)},
};

})();