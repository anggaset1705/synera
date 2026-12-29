'use strict';
const fs=require('fs'),path=require('path'),crypto=require('crypto');
const PROVIDER_HOST={muse:'muse.ai',chatgpt:'chatgpt.com',claude:'claude.ai',gemini:'gemini.google.com'};
function conversationUrl(service,value){
 try{const u=new URL(value);if(u.protocol!=='https:'||u.hostname!==PROVIDER_HOST[service]||u.username||u.password)return null;
 const p=u.pathname.replace(/\/$/,'');if(service==='muse'&&p==='/thread/new')return null;const patterns={chatgpt:/^\/(?:c|g\/[\w-]+\/c)\/[\w-]+$/,claude:/^\/chat\/[\w-]+$/,gemini:/^\/app\/[\w-]+$/,muse:/^\/(?:chat|chats|conversation|conversations|c|thread|threads)\/[\w-]+$/};
 return patterns[service]?.test(p)?u.origin+p:null;}catch{return null;}
}
const fingerprint=s=>{
 const v=String(s?.userText||s?.text||'').trim();return v?crypto.createHash('sha256').update(v).digest('hex'):null;
};
const museFresh=s=>{try{const u=new URL(s?.pageKey);return u.origin==='https://muse.ai'&&u.pathname.replace(/\/$/,'')==='/thread/new';}catch{return false;}};
const blank=s=>!!s?.composer&&!s.authRequired&&!s.generating&&!s.mediaPending&&!['active','waiting','dormant'].includes(s.providerActivity?.state)&&!s.pendingAttachment&&!String(s.composerText||'').trim()&&!s.count&&!s.userCount&&!String(s.text||'').trim()&&!(s.media||[]).length;
function contextError(msg){return Object.assign(Error(msg),{code:'CONTEXT_MISMATCH'});}
class ConversationRegistry{
 constructor(file){this.file=file;this.records=new Map();if(file)try{for(const [key,v] of Object.entries(JSON.parse(fs.readFileSync(file,'utf8'))))if(v?.service&&conversationUrl(v.service,v.url))this.records.set(key,v);}catch{}}
 save(){if(!this.file)return;fs.mkdirSync(path.dirname(this.file),{recursive:true});const tmp=this.file+'.tmp';fs.writeFileSync(tmp,JSON.stringify(Object.fromEntries(this.records),null,2));fs.renameSync(tmp,this.file);}
 get(key,service){const v=this.records.get(key);return v?.service===service?v:null;}
 owner(service,url,key){const known=conversationUrl(service,url);if(!known)return null;for(const [k,v] of this.records)if(k!==key&&v.service===service&&v.url===known)return k;return null;}
 // Separate account profiles may legitimately have identical URL paths; keys include member id.
 foreignOwners(service,url,key){const account=key.split('|')[0],known=conversationUrl(service,url);return known?[...this.records].filter(([k,v])=>k!==key&&k.split('|')[0]===account&&v.service===service&&v.url===known).map(([k])=>k):[];}
 foreign(service,url,key){return this.foreignOwners(service,url,key).length>0;}
 // User-authorized migration of an old provider conversation. No provider history
 // is erased; automation starts afresh in the displaced scope, and the archived
 // pointers permit audit/rollback. Never migrate another account or service.
 reassignNative(key,service,url,mark){
  url=conversationUrl(service,url);if(!url||!mark||!/^[-a-z0-9]+\|chat-dm-[a-f0-9]{32}$/.test(key))throw contextError('Identitas percakapan DM tidak valid.');
  const owners=this.foreignOwners(service,url,key);if(!owners.length)return false;
  const old=new Map(this.records),displaced=Object.fromEntries([...new Set([...owners,key])].filter(k=>old.has(k)).map(k=>[k,old.get(k)]));
  if(this.file){const audit=this.file+'.native-reassigned-'+crypto.randomUUID()+'.json';fs.writeFileSync(audit,JSON.stringify({at:new Date().toISOString(),destination:key,service,url,displaced},null,2),{flag:'wx'});}
  for(const k of owners)this.records.delete(k);this.records.set(key,{service,url,mark});
  try{this.save();}catch(e){this.records=old;throw e;}return true;
 }
 set(key,service,url,mark,pending=null){url=conversationUrl(service,url);if(!url||!mark)return false;if(this.foreign(service,url,key))throw contextError('Percakapan layanan milik ruang lain. Pengiriman diblokir.');this.records.set(key,{service,url,mark,...(pending?{pending}:{})});this.save();return true;}
 archiveGroup(key,service,state){
  if(!/^[^|]+|(?:chat-(?:global|grp-[a-f0-9]{32})|task-(?:global|grp-[a-f0-9]{32})-[a-z0-9-]+)$/.test(key))throw contextError('Ruang pemulihan tidak valid.');
  if(!this.file)throw contextError('Arsip lokal tidak tersedia; pemulihan dibatalkan.');
  const audit=this.file+'.group-recovery-'+crypto.randomUUID()+'.json';
  fs.mkdirSync(path.dirname(this.file),{recursive:true});
  fs.writeFileSync(audit,JSON.stringify({at:new Date().toISOString(),key,service,mapping:this.get(key,service),page:state.pageKey,draft:String(state.composerText||'')},null,2),{flag:'wx'});
  return audit;
 }
 archiveContext(key,service,state){
  if(!this.file)return null;
  const audit=this.file+'.context-recovery-'+crypto.randomUUID()+'.json';
  fs.mkdirSync(path.dirname(this.file),{recursive:true});
  fs.writeFileSync(audit,JSON.stringify({at:new Date().toISOString(),key,service,mapping:this.get(key,service),page:state?.pageKey||null,draft:String(state?.composerText||'')},null,2),{flag:'wx'});
  return audit;
 }
 clear(key){const previous=this.records.get(key);this.records.delete(key);try{this.save();}catch(e){if(previous)this.records.set(key,previous);throw e;}}
}
async function ensureContext(session,adapter,ready,opts={}){
 if(!session.roomContext)return ready;
 const c=session.roomContext,read=()=>adapter.waitForReady(session,{timeoutMs:60000});
 const pause=opts.wait||((ms)=>new Promise(r=>setTimeout(r,ms)));
 const check=async s=>{
  if(c.registry.foreign(c.service,s.pageKey,c.key))throw contextError('Percakapan ini terhubung ke ruang lain.');
  return s;
 };
 const draft=s=>String(s?.composerText||'').trim();
 const safeToMove=s=>!!s?.composer&&!s.authRequired&&!s.generating&&!s.mediaPending&&!['active','waiting','dormant'].includes(s.providerActivity?.state)&&!s.pendingAttachment&&!draft(s)&&!session.transportState?.uncertain&&!session.transportState?.draftPending;
 const bindFresh=s=>{c.registry.clear(c.key);c.started=true;c.restored=false;c.lastMark=null;c.lastPage=s.pageKey;return s;};
 const resetFresh=async current=>{
  // Riwayat berbeda ditangani SYNERA sendiri: arsipkan penunjuk lama,
  // buka chat baru yang terverifikasi kosong, lalu lanjutkan tugas.
  // Riwayat layanan tidak dihapus dan pemilik tidak disuruh reset manual.
  if(!safeToMove(current))throw contextError('Konteks chat belum aman disinkronkan otomatis.');
  c.registry.archiveContext?.(c.key,c.service,current);
  const oldUrl=conversationUrl(c.service,current.pageKey);
  await adapter.openNewChat(session);
  let next=await read();
  if(c.service==='muse'){
   let consecutive=0;
   for(let i=0;i<14;i++){
    await pause(750);next=await read();
    const safe=blank(next)&&museFresh(next)&&!c.registry.foreign(c.service,next.pageKey,c.key)&&!(oldUrl&&oldUrl===conversationUrl(c.service,next.pageKey));
    consecutive=safe?consecutive+1:0;if(consecutive>=2)break;
    if(draft(next)||next.pendingAttachment)throw contextError('Ada draf di browser Muse. Tidak ada pesan yang dikirim.');
   }
   if(consecutive<2)throw contextError('Chat baru Muse belum dapat diverifikasi. Tidak ada pesan yang dikirim.');
  }else{
   await pause(700);next=await read();
   if(c.registry.foreign(c.service,next.pageKey,c.key)||!blank(next)||(oldUrl&&oldUrl===conversationUrl(c.service,next.pageKey)))throw contextError('Chat baru belum dapat diverifikasi. Tidak ada pesan yang dikirim.');
  }
  global.__kantorLog?.('context recovery '+c.service+' fresh=true');
  return bindFresh(next);
 };
 if(c.started||c.restored){
  if(session.transportState?.uncertain)throw Object.assign(Error('Pesan sebelumnya belum terkonfirmasi. Tidak dikirim ulang.'),{code:'SEND_UNCONFIRMED'});
  const mapped=c.registry.get(c.key,c.service);let url=conversationUrl(c.service,ready.pageKey);
  if((c.registry.foreign(c.service,ready.pageKey,c.key)||(mapped&&mapped.url!==url))&&!safeToMove(ready))throw contextError('Percakapan berbeda masih memiliki draf, lampiran, atau proses aktif. Tidak ada pesan dikirim.');
  if(mapped&&mapped.url!==url&&opts.recoverMapped&&session.page?.navigate&&safeToMove(ready)&&!c.registry.foreign(c.service,mapped.url,c.key)){
   // Pulihkan percakapan yang sudah terikat bila halamannya bergeser.
   await session.page.navigate(mapped.url);await pause(700);ready=await read();url=conversationUrl(c.service,ready.pageKey);
   global.__kantorLog?.('scope recovery '+c.service+' restored='+String(url===mapped.url));
  }
  const expected=c.lastMark||mapped?.mark;let actual=fingerprint(ready);
  if(expected&&actual!==expected){await pause(900);ready=await read();url=conversationUrl(c.service,ready.pageKey);actual=fingerprint(ready);}
  if(c.registry.foreign(c.service,ready.pageKey,c.key))return resetFresh(ready);
  if(url&&actual){
   // Halaman percakapan ruang ini yang riwayatnya berubah (mis. pemilik
   // chat manual di chat asli): sinkronkan penanda diam-diam dan lanjut.
   // Percakapan milik ruang lain sudah ditangani resetFresh di atas.
   if(!mapped||mapped.url!==url||expected!==actual){
    c.registry.archiveContext?.(c.key,c.service,ready);
    c.registry.set(c.key,c.service,url,actual);
    global.__kantorLog?.('context recovery '+c.service+' synced=true');
   }
   c.started=true;c.restored=true;c.lastMark=actual;c.lastPage=ready.pageKey;return ready;
  }
  if(blank(ready)&&!c.registry.foreign(c.service,ready.pageKey,c.key))return bindFresh(ready);
  return resetFresh(ready);
 }
 if(String(ready.composerText||'').trim()||ready.pendingAttachment||session.transportState?.uncertain)throw contextError('Ada draf di browser ruang yang belum terkirim.');
 // Always request a fresh conversation if the service shows a conversation or non-empty thread.
 const oldUrl=conversationUrl(c.service,ready.pageKey);
 if(!blank(ready)||oldUrl||(c.service==='muse'&&!museFresh(ready))||c.registry.foreign(c.service,ready.pageKey,c.key)){
  await adapter.openNewChat(session);
  ready=await read();
 }
 if(c.service==='muse'){
  // A side chat may mount asynchronously and briefly expose the old turn.
  // Require two consecutive empty snapshots; no relaxation of the guard.
  let consecutive=0;
  for(let i=0;i<14;i++){
   await pause(750);ready=await read();
   const safe=blank(ready)&&museFresh(ready)&&!c.registry.foreign(c.service,ready.pageKey,c.key)&&!(oldUrl&&oldUrl===conversationUrl(c.service,ready.pageKey));
   consecutive=safe?consecutive+1:0;if(consecutive>=2)break;
   // A draft or attachment is never discarded to force a new chat.
   if(String(ready.composerText||'').trim()||ready.pendingAttachment)throw contextError('Ada draf di browser Muse. Tidak ada pesan yang dikirim.');
  }
  if(consecutive<2){if(global.__kantorLog)global.__kantorLog('muse context fresh=false composer='+!!ready.composer+' replies='+Number(ready.count||0)+' users='+Number(ready.userCount||0)+' text='+!!ready.text+' pending='+!!ready.pendingAttachment);throw contextError('Chat baru Muse belum dapat diverifikasi. Tidak ada pesan yang dikirim.');}
 }else{
  await pause(700);ready=await read();await check(ready);
  if(!blank(ready)||(oldUrl&&oldUrl===conversationUrl(c.service,ready.pageKey)))throw contextError('Chat baru belum dapat diverifikasi. Tidak ada pesan yang dikirim.');
 }
 c.started=true;c.lastMark=null;c.lastPage=ready.pageKey;return ready;
}
async function recordContext(session,adapter,verify=null){
 const c=session.roomContext;if(!c)return;
 const state=await adapter.readReply(session);if(verify&&!verify(state))throw contextError('Identitas balasan berubah sebelum hasil disimpan.');const mark=fingerprint(state);
 if(c.registry.foreign(c.service,state.pageKey,c.key))throw contextError('Balasan berada di percakapan ruang lain.');
 c.lastPage=state.pageKey;if(mark){c.lastMark=mark;c.registry.set(c.key,c.service,state.pageKey,mark);}
}
module.exports={ConversationRegistry,conversationUrl,fingerprint,blank,ensureContext,recordContext,contextError};
