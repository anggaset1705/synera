'use strict';
const fs=require('fs'),path=require('path'),crypto=require('crypto');
const {conversationUrl,fingerprint}=require('./conversations');
const {loadJson,saveJson}=require('./safe-json');
const {chatScope,isGroupRoom}=require('./rooms');
const {createAdapter}=require('./adapters');
const {classify}=require('./native-project-intent');
const {mediaRequested}=require('./chat-transport');
function dmFailure(code,message){return Object.assign(Error(message),{code});}
function dmIntent(text){const raw=String(text||'');if(mediaRequested(raw)&&!/^@(?:proyek|project)\b/i.test(raw)&&!/\b(?:file|berkas|lokal|terminal|repo|source code|kode)\b/i.test(raw))return null;const u=require('./unified-workspace').classifyUnified(raw);return u?{kind:'unified',unifiedKind:u.kind,task:u.task}:classify(raw);}
const START={muse:'https://muse.ai/thread/new',gemini:'https://gemini.google.com/app',chatgpt:'https://chatgpt.com/',claude:'https://claude.ai/new'};
function isStart(service,value){try{const u=new URL(value),t=new URL(START[service]);return u.protocol===t.protocol&&u.hostname===t.hostname&&!u.username&&!u.password&&u.port===t.port&&u.pathname.replace(/\/$/,'')===t.pathname.replace(/\/$/,'');}catch{return false;}}
class NativeDmManager{
 constructor({native,file,registry,now=Date.now,adapter=createAdapter,idleMs=120000,contextFor=()=>null,onContext=()=>{},onTask=async()=>null,onClaim=()=>false,onAnswer=()=>{},controlled=false,unified=false,policy=null,isReserved=()=>false,hasReceipt=()=>false,onVisibilityChange=()=>{},allowSleep=()=>true}){
  Object.assign(this,{native,file,registry,now,adapter,idleMs,contextFor,onContext,onTask,onClaim,onAnswer,controlled,unified,policy,isReserved,hasReceipt,onVisibilityChange,allowSleep});this.contextFile=file?file+'.context.json':null;this.receipts={};this.contextState=new Map();if(this.contextFile)this.receipts=loadJson(this.contextFile).value||{};
  this.records=new Map();this.current=null;this.serial=Promise.resolve();this.saved={};this.retired=0;this.probes=0;
  if(file)for(const [id,v] of Object.entries(loadJson(file).value||{}))if(/^[a-z0-9-]{1,100}$/.test(id)&&START[v?.service]&&conversationUrl(v.service,v.url))this.saved[id]={service:v.service,url:conversationUrl(v.service,v.url)};
 }
 enqueue(fn){const run=this.serial.then(fn);this.serial=run.catch(()=>{});return run;}
 save(){
  if(this.file)saveJson(this.file,this.saved);
 }
 valid(id,service,room,url){
  const v=conversationUrl(service,url);
  return v&&!this.registry.foreign(service,v,id+'|'+chatScope(room))?v:null;
 }
 async remember(rec){
  try{
   const url=this.valid(rec.id,rec.service,rec.room,await this.native('dm-url',{id:rec.id}));
   if(this.records.get(rec.id)===rec&&url&&(this.saved[rec.id]?.url!==url||this.saved[rec.id]?.service!==rec.service)){this.saved[rec.id]={service:rec.service,url};this.save();}
   return !!url;
  }catch{return false;}
 }
 contextStatus(rec,state,message,details={}){
  const v={id:rec.id,room:rec.room,state,message,...details};const old=this.contextState.get(rec.id);
  if(old?.state===state&&old?.message===message&&old?.claimToken===v.claimToken)return;
  this.contextState.set(rec.id,v);this.onContext(v);
 }
 contextAnswer(rec){
  const ctx=this.contextFor(rec);
  if(!ctx?.info?.root)return 'Belum ada folder proyek yang terhubung ke ruang ini. Pilih folder melalui Kerjakan proyek atau menu Proyek.';
  const i=ctx.info,lines=['Proyek terpilih: '+i.name,'Folder PC: '+i.root,'Status: '+i.status+(i.jobId?' (tugas '+i.jobId+', mode '+i.mode+')':'')];
  if(i.total)lines.push('Pekerja siap: '+i.ready+'/'+i.total);
  if(i.checks)lines.push('Validasi: '+i.passed+'/'+i.checks);
  if(i.changed)lines.push('File diubah: '+i.changedPaths.join(', '));
  lines.push('Info ini dari data internal SYNERA; pesan bos tidak diteruskan ke anggota.');
  return lines.join('\n');
 }
 async answerContext(rec,request,adapter,session){
  const text=this.contextAnswer(rec);
  if(request&&adapter.clearContextDraft)await adapter.clearContextDraft(session,{pageKey:request.pageKey,text:request.text}).catch(()=>false);
  this.contextStatus(rec,'context-answer','SYNERA Sistem: '+text);
  try{this.onAnswer(rec,text,request?.text||'');}catch{}
  global.__kantorLog?.('native-dm '+rec.service+' context question answered by SYNERA, not forwarded');
  return text;
 }
 foreignStatus(rec,route){
  const root=this.contextFor(rec)?.info?.root;
  if(rec.claim?.route!==route||rec.claim?.root!==root)rec.claim={route,root,token:crypto.randomBytes(16).toString('hex')};
  this.contextStatus(rec,'foreign','Chat ini tercatat sebagai ruang kerja lama. Gunakan sebagai DM untuk melanjutkan tanpa menghapus riwayat.',{claimToken:rec.claim.token});
 }
 async claimCurrent(id,room,token){
  const rec=this.records.get(id);if(!rec||this.current!==id||rec.room!==room||!token||token!==rec.claim?.token||rec.sending||rec.claiming)throw dmFailure('CLAIM_STALE','Buka percakapan yang ingin digunakan sebagai DM terlebih dahulu.');
  rec.claiming=true;
  try{
  for(let i=0;rec.syncing&&i<30;i++)await new Promise(r=>setTimeout(r,100));
  if(rec.syncing||rec.sending||this.current!==id||rec.claim?.token!==token)throw dmFailure('CLAIM_STALE','Tunggu proses yang aktif selesai.');
  const root=this.contextFor(rec)?.info?.root;
  if(!root||root!==rec.claim.root)throw dmFailure('ROOM_CHANGED','Folder proyek telah berubah.');
  const route=rec.claim.route;const adapter=this.adapter(rec.service),session={evaluate:expression=>this.native('dm-evaluate',{id,expression})};
  const before=await adapter.readReply(session);
  if(this.current!==id||this.contextFor(rec)?.info?.root!==root||rec.claim?.token!==token||conversationUrl(rec.service,before.pageKey)!==route||!this.registry.foreign(rec.service,route,id+'|'+chatScope(room))||!before.composer||before.authRequired||before.generating)throw dmFailure('CLAIM_STALE','Percakapan berubah atau masih aktif. Draf tetap dipertahankan.');
  if(!await this.onClaim(rec,before,{automatic:false}))throw dmFailure('CLAIM_DENIED','Percakapan belum bisa dipindahkan.');
  if(!this.valid(id,rec.service,room,route))throw dmFailure('CLAIM_DENIED','Kepemilikan percakapan belum terverifikasi.');
  rec.claim=null;this.saved[id]={service:rec.service,url:route};this.save();this.contextStatus(rec,'ready','Percakapan ini sekarang milik DM. Riwayat dan draf tetap ada; kirim pesan seperti biasa.');return {ok:true,state:this.contextState.get(id)};
  }finally{rec.claiming=false;}
 }
 saveReceipts(){
  if(!this.contextFile)return;const all=Object.entries(this.receipts).sort((a,b)=>(b[1].at||0)-(a[1].at||0)).slice(0,150);
  this.receipts=Object.fromEntries(all);
  saveJson(this.contextFile,this.receipts);
 }
 receiptKey(id,url){return crypto.createHash('sha256').update(id+'|'+url).digest('hex');}
 scheduleContext(rec,force=false){
  if(!rec||rec.syncing||rec.sending||rec.claiming||this.current!==rec.id)return;
  rec.syncing=true;
  this.step(rec,force).catch(()=>this.contextStatus(rec,'error','Sinkronisasi belum berhasil. Periksa chat layanan.')).finally(()=>{rec.syncing=false;});
 }
 queueConfig(rec){
  const ctx=this.contextFor(rec),root=ctx?.info?.root||null;
  if(!rec.queueToken||rec.queueRoot!==root){rec.queueRoot=root;rec.queueToken=crypto.randomBytes(16).toString('hex');rec.queueConfigured=false;}
  return {root,source:this.adapter(rec.service).nativeQueueScript(rec.queueToken,root?true:'context')};
 }
 async ensureQueue(rec){
  const cfg=this.queueConfig(rec);
  if(!rec.queueConfigured){await this.native('dm-configure',{id:rec.id,source:cfg.source});rec.queueConfigured=true;}
  return cfg;
 }
 pollActive(){if(this.unified){const rec=this.records.get(this.current);if(rec)this.scheduleContext(rec);}}
 async step(rec,force=false){
  const ctx=this.contextFor(rec);if(this.current!==rec.id)return;
  if(this.unified){
   const {root}=await this.ensureQueue(rec);if(this.current!==rec.id)return;
   if(rec.statusRoot!==root){rec.statusRoot=root;this.contextStatus(rec,root?'waiting':'none',root?'Menyiapkan penghubung proyek...':'Belum ada folder proyek.');}
   const adapter=this.adapter(rec.service),session={evaluate:expression=>this.native('dm-evaluate',{id:rec.id,expression})};
   if(root)await this.clearGroupDraft(rec,adapter,session);
   let observed=await adapter.pollNativeQueue(session,rec.queueToken);
   if(!observed?.installed){
    // Re-arm on the present document as well as the document-start script.
    // No send and no local work during navigation or authentication.
    await session.evaluate(adapter.nativeQueueScript(rec.queueToken,root?true:'context')).catch(()=>null);
    observed=await adapter.pollNativeQueue(session,rec.queueToken).catch(()=>null);
    if(!observed?.installed){this.contextStatus(rec,'waiting','Menunggu halaman AI siap.');return;}
   }
   const request=observed.pending;
   if(request?.id){
    try{
     if(request.token!==rec.queueToken||typeof request.text!=='string'||!Number.isFinite(request.at)||Math.abs(this.now()-request.at)>90000)throw dmFailure('REQUEST_EXPIRED','Permintaan kedaluwarsa. Kirim ulang bila belum terkirim.');
     if(this.current!==rec.id||request.pageKey!==observed.pageKey)throw dmFailure('ROOM_CHANGED','Percakapan berubah. Tidak ada pekerjaan lokal dimulai.');
     if(dmIntent(request.text)?.kind==='context'){await this.answerContext(rec,request,adapter,session);}
     else if(!root||this.contextFor(rec)?.info?.root!==root)throw dmFailure('ROOM_CHANGED','Folder berubah. Tidak ada pekerjaan lokal dimulai.');
     else await this.sendProjectInput(rec.id,rec.room,request.text,request);
    }catch(err){
     const msg=String(err.message||err).slice(0,300);
     if(err.code==='FOREIGN_ROOM'&&conversationUrl(rec.service,observed.pageKey))this.foreignStatus(rec,conversationUrl(rec.service,observed.pageKey));
     else if(this.contextState.get(rec.id)?.state!=='uncertain')this.contextStatus(rec,'send-error',msg);
     global.__kantorLog?.('native-unified '+rec.service+' rejected '+String(err.code||'REQUEST'));
    }finally{try{await adapter.ackNativeQueue(session,request);}catch{}}
    return;
   }
   if(!root){if(this.contextState.get(rec.id)?.state!=='context-answer')this.contextStatus(rec,'none','Belum ada folder proyek.');return;}
   if(!observed.ready){this.contextStatus(rec,'waiting','Menunggu kolom chat AI siap.');return;}
   const observedRoute=conversationUrl(rec.service,observed.pageKey);
   if(observedRoute&&this.registry.foreign(rec.service,observedRoute,rec.id+'|'+chatScope(rec.room))){this.foreignStatus(rec,observedRoute);return;}
   if(rec.claim){rec.claim=null;if(this.contextState.get(rec.id)?.state==='foreign')this.contextStatus(rec,'ready','Percakapan DM siap.');}
   if(!rec.lastResultPoll||this.now()-rec.lastResultPoll>=5000){rec.lastResultPoll=this.now();if(await this.syncContext(rec))return;}
   const old=this.contextState.get(rec.id),current=this.contextFor(rec);
   if(old?.state==='context-answer')return;
   if(current?.info?.jobStatus==='running'){this.contextStatus(rec,'work','Pekerjaan lokal sedang berjalan.');return;}
   if(!old||['none','waiting','error'].includes(old.state))this.contextStatus(rec,'ready','Folder terhubung. Kirim melalui kolom chat asli.');
   return;
  }
  if(this.controlled){
   const adapter=this.adapter(rec.service),session={evaluate:expression=>this.native('dm-evaluate',{id:rec.id,expression})};
   const active=!!ctx&&rec.projectMode!==false;
   const observed=await adapter.setProjectInputMode(session,active);
   if(this.current!==rec.id)return;
   if(!ctx){this.contextStatus(rec,'none','Belum ada folder proyek.');return;}
   if(!active){this.contextStatus(rec,'ready','Chat asli: pengiriman tidak terhubung mesin lokal.');return;}
   if(!observed?.ready){this.contextStatus(rec,'waiting','Menunggu halaman AI siap.');return;}
   if(observed.draft){this.contextStatus(rec,'waiting','Ada draf di chat asli. Selesaikan draf sebelum memakai input proyek.');return;}
   if(await this.syncContext(rec))return;
   const old=this.contextState.get(rec.id);
   if(ctx.info?.jobStatus==='running'){this.contextStatus(rec,'work','Pekerjaan lokal sedang berjalan.');return;}
   if(old&&['uncertain','work-error'].includes(old.state))return;
   this.contextStatus(rec,'ready','Folder terhubung. Kirim pesan atau tugas seperti biasa.');
   return;
  }
  if(!ctx){rec.watchRoot=null;rec.watchToken=null;rec.pendingRefresh=false;rec.seenDirect=new Set();this.contextStatus(rec,'none','Belum ada folder proyek.');return;}
  const adapter=this.adapter(rec.service),root=ctx.info?.root;
  if(root!==rec.watchRoot){rec.watchRoot=root;rec.watchToken=crypto.randomBytes(16).toString('hex');rec.seenDirect=new Set();rec.pendingRefresh=false;}
  if(!adapter.watchNativeInput){this.contextStatus(rec,'ready','Folder proyek dipilih.');return;}
  let beforeUrl;try{beforeUrl=await this.native('dm-url',{id:rec.id});}catch{return;}
  const beforeRoute=this.valid(rec.id,rec.service,rec.room,beforeUrl),start=isStart(rec.service,beforeUrl);
  if(!beforeRoute&&!start){this.contextStatus(rec,'waiting','Buka percakapan DM asli terlebih dahulu.');return;}
  const previous=beforeRoute&&this.receipts[this.receiptKey(rec.id,beforeRoute)];
  const needsBinding=previous?.bindingRevision!==ctx.revision||rec.pendingRefresh||force;
  // No send here. Binding is appended only if the user actually clicks Send/Enter.
  let observed=null;
  try{observed=await adapter.watchNativeInput({evaluate:expression=>this.native('dm-evaluate',{id:rec.id,expression})},rec.watchToken,null);}catch{}
  if(this.current!==rec.id)return;
  if(observed&&rec.watchReady!==observed.ready){rec.watchReady=observed.ready;global.__kantorLog?.('native-local '+rec.service+' watcher ready='+Boolean(observed.ready));}
  if(!observed?.ready){this.contextStatus(rec,'waiting','Menunggu halaman AI siap.');return;}
  let handled=false;
  for(const event of observed.events||[]){
   if(typeof event.text!=='string'||event.text.length>8000||!Number.isFinite(event.at)||Math.abs(this.now()-event.at)>90000)continue;
   const route=this.valid(rec.id,rec.service,rec.room,event.route),from=this.valid(rec.id,rec.service,rec.room,event.from);
   const wasStart=isStart(rec.service,event.from);
   if(!route||(!wasStart&&from!==route)||route!==this.valid(rec.id,rec.service,rec.room,observed.pageKey))continue;
   const current=this.contextFor(rec);if(!current||current.info?.root!==root)continue;
   const key=crypto.createHash('sha256').update(route+'|'+event.at+'|'+event.text).digest('hex');
   if(rec.seenDirect.has(key))continue;rec.seenDirect.add(key);if(rec.seenDirect.size>100)rec.seenDirect.delete(rec.seenDirect.values().next().value);
   const receiptKey=this.receiptKey(rec.id,route);
   if(event.marker===ctx.marker){
    this.receipts[receiptKey]={...(this.receipts[receiptKey]||{}),bindingRevision:ctx.revision,revision:ctx.revision,state:'sent',verified:true,at:this.now()};this.saveReceipts();rec.pendingRefresh=false;
    this.contextStatus(rec,'sent','Pesan bos terverifikasi di chat AI.');global.__kantorLog?.('native-local '+rec.service+' combined context verified');
   }
   const intent=dmIntent(event.text);if(!intent)continue;
   global.__kantorLog?.('native-local '+rec.service+' confirmed user instruction '+intent.kind+(intent.mode?' '+intent.mode:''));
   if(intent.kind==='context'){handled=true;continue;}
   handled=true;
   try{
    const result=await this.onTask(rec,intent,root);
    rec.taskNotice=result?.message||'Instruksi diteruskan ke mesin proyek lokal.';
    const j=this.contextFor(rec);
    const jobId=result?.jobId||j?.info?.jobId;
    if(jobId){this.receipts[receiptKey]={...(this.receipts[receiptKey]||{}),pendingJobId:jobId,resultState:'pending',verified:true,at:this.now()};this.saveReceipts();} // event user terkonfirmasi watcher; marker tidak lagi ditempel
    global.__kantorLog?.('native-local '+rec.service+' work accepted');this.contextStatus(rec,'work',rec.taskNotice);
   }catch(e){
    global.__kantorLog?.('native-local '+rec.service+' work rejected');rec.taskNotice='Instruksi lokal belum dijalankan: '+String(e.message||e).slice(0,220);this.contextStatus(rec,'work-error',rec.taskNotice);
   }
  }
  const current=this.contextFor(rec);
  // Result delivery is permitted only for a real, previously accepted DM job.
  const result=await this.syncContext(rec);
  if(!handled&&!result){
   const route=this.valid(rec.id,rec.service,rec.room,observed.pageKey),r=route&&this.receipts[this.receiptKey(rec.id,route)];
   if(current?.info?.jobStatus==='running'&&r?.pendingJobId===current.info.jobId){this.contextStatus(rec,'work','Pekerjaan lokal sedang berjalan.');}
   else if(r?.resultState==='uncertain'){this.contextStatus(rec,'uncertain','Hasil tugas belum terverifikasi di chat. Lihat menu Proyek.');}
   else if(r?.bindingRevision===ctx.revision&&!rec.pendingRefresh)this.contextStatus(rec,'sent','Pesan bos terverifikasi. Kerja lokal siap.');
   else this.contextStatus(rec,'ready','Proyek siap. Pesan terkirim apa adanya; tugas lokal dikenali internal.');
  }
 }
 async syncContext(rec){
  // Polling, opening, and returning to a DM must never send a provider message.
  const ctx=this.contextFor(rec);if(!ctx?.resultMarker||this.current!==rec.id)return false;
  let url;try{url=await this.native('dm-url',{id:rec.id});}catch{return false;}
  const route=this.valid(rec.id,rec.service,rec.room,url);if(!route)return false;
  const key=this.receiptKey(rec.id,route),prev=this.receipts[key];
  if(prev?.pendingJobId!==ctx.info.jobId||!['pending','attempted','uncertain','available'].includes(prev?.resultState))return false;
  if(prev.resultState!=='available'){this.receipts[key]={...prev,resultState:'available',resultRevision:ctx.resultRevision,at:this.now()};this.saveReceipts();}
  this.contextStatus(rec,'result-ready','Hasil tugas lokal tersedia di menu Proyek.');
  return true;
 }
 async clearGroupDraft(rec,adapter,session){
  const ready=await adapter.readReply(session);
  const text=String(ready?.composerText||'');
  // Only the known app-generated group envelope qualifies. Human drafts are untouched.
  const marker=this.contextFor(rec)?.resultMarker;const internal=text.startsWith('[Grup SYNERA: kamu ')||!!(marker&&text.startsWith('[Hasil proyek SYNERA | '+marker+']'));
  if(!internal||!ready.composer||ready.authRequired||ready.generating||ready.mediaPending||ready.pendingAttachment)return false;
  if(!this.file||!adapter.clearAutomationDraft)return false;
  const audit=this.file+'.draft-recovery-'+crypto.randomUUID()+'.json';
  fs.mkdirSync(path.dirname(this.file),{recursive:true});
  fs.writeFileSync(audit,JSON.stringify({at:new Date().toISOString(),id:rec.id,service:rec.service,page:ready.pageKey,draft:text},null,2),{flag:'wx'});
  return adapter.clearAutomationDraft(session,{pageKey:ready.pageKey,text});
 }
 async sendProjectInput(id,room,text,request=null){
  const rec=this.records.get(id),ctx=rec&&this.contextFor(rec),root=ctx?.info?.root;
  if((!this.controlled&&!this.unified)||!rec||this.current!==id||rec.room!==room||(!this.unified&&rec.projectMode===false)||!root||(this.unified&&(!request||request.token!==rec.queueToken)))throw Error('Buka DM dengan folder proyek dan mode proyek aktif.');
  const raw=String(text||'').trim();if(!raw||raw.length>8000)throw Error('Pesan harus berisi 1-8000 karakter.');
  if(rec.sending)throw Error('Pengiriman sebelumnya masih diproses.');
  rec.sending=true;
  const applicable=()=>this.current===id&&rec.room===room&&(this.unified||rec.projectMode!==false)&&this.contextFor(rec)?.info?.root===root;
  try{
   if(!request)for(let i=0;rec.syncing&&i<80;i++)await new Promise(r=>setTimeout(r,250));
   if((rec.syncing&&!request)||!applicable())throw Error('Ruang atau folder berubah. Periksa sebelum mengirim.');
   const adapter=this.adapter(rec.service),session={transportState:rec.transportState||(rec.transportState={uncertain:null}),evaluate:expression=>this.native('dm-evaluate',{id,expression})};
   const before=await adapter.readReply(session);
   let route=this.valid(id,rec.service,room,before.pageKey);const start=isStart(rec.service,before.pageKey),known=conversationUrl(rec.service,before.pageKey),foreign=!!known&&this.registry.foreign(rec.service,known,id+'|'+chatScope(room));
   if(!route&&!start&&!foreign)throw dmFailure('UNRECOGNIZED_ROUTE','Buka percakapan asli atau chat baru terlebih dahulu. Draf belum dikirim.');
   if(!before.composer||before.authRequired)throw dmFailure('EDITOR_NOT_READY','Halaman AI belum siap atau perlu login.');
   const liveSend=!!before.diagnostic?.send&&before.diagnostic.send!=='none';
   // Muse old document/image cards can remain aria-busy even after the native Send button is active.
   // A genuine native submission plus an enabled, scoped send control is authoritative for this issue.
   // Keep the actual generation and route guards, and require a confirmed user turn before local work.
   const museHistoricalMedia=rec.service==='muse'&&!!request&&liveSend&&!before.generating;
   global.__kantorLog?.('native-project '+rec.service+' preflight route='+!!route+' start='+start+' editor='+!!before.composer+' send='+liveSend+' generating='+!!before.generating+' mediaPending='+!!before.mediaPending+' attachment='+!!before.pendingAttachment+' draftMatches='+(!request||String(before.composerText||'').trim().replace(/\s+/g,' ')===raw.replace(/\s+/g,' ')));
   if(before.generating||(before.mediaPending&&!museHistoricalMedia))throw dmFailure('RESPONSE_ACTIVE','Tunggu balasan AI sebelumnya selesai. Draf belum dikirim.');
   const intent=dmIntent(raw);
   if(before.pendingAttachment&&intent&&intent.kind!=='context')throw dmFailure('LOCAL_ATTACHMENT','Untuk tugas lokal, simpan lampiran ke folder proyek dahulu. Draf tidak dikirim, agar file yang salah tidak dipakai.');
   if(request){
    if(rec.queueRoot!==root||request.pageKey!==before.pageKey||(typeof request.attachment==='boolean'&&request.attachment!==!!before.pendingAttachment)||String(before.composerText||'').trim().replace(/\s+/g,' ')!==raw.replace(/\s+/g,' '))throw dmFailure('DRAFT_CHANGED','Draf chat berubah. Ketik atau kirim kembali pesan yang diinginkan.');
   }else if(String(before.composerText||'').trim())throw Error('Ada draf di chat asli. Selesaikan terlebih dahulu.');
   if(intent?.kind==='context'){
    await this.answerContext(rec,request?{...request,text:raw}:null,adapter,session);
    return {ok:true,sent:false,context:true,state:this.contextState.get(id)};
   }
   if(foreign){
    // Only a verified real user submit can consume an explicit one-shot migration grant.
    if(!request||!applicable()||!await this.onClaim(rec,before,{automatic:true,request}))throw dmFailure('FOREIGN_ROOM','Percakapan ini tersimpan pada ruang lain. Gunakan sebagai DM terlebih dahulu.');
    route=this.valid(id,rec.service,room,before.pageKey);if(!route||!applicable())throw dmFailure('CLAIM_DENIED','Percakapan DM belum terverifikasi.');
    rec.claim=null;this.saved[id]={service:rec.service,url:route};this.save();
   }
   const current=this.contextFor(rec),prompt=raw; // Tahap 4: terkirim apa adanya, tanpa footer konteks.
   const guarded={...session,evaluate:expression=>{
    if(/,"(?:fill|send)",/.test(expression)){
     if(!applicable())throw Error('Ruang atau folder berubah.');
     return session.evaluate('((location.origin+location.pathname)==='+JSON.stringify(before.pageKey)+' ? ('+expression+') : ({ok:false,code:"CONTEXT_MISMATCH"}))');
    }
    return session.evaluate(expression);
   }};
   this.contextStatus(rec,'sending','Mengirim pesan proyek ke layanan AI...');
   try{await adapter.sendMessage(guarded,prompt,{sendButtonTimeoutMs:10000,confirmTimeoutMs:30000,strictUserTurn:true,nativeAttachment:!!before.pendingAttachment,...(request?{nativeRequest:request}:{})});}
   catch(e){if(['COMPOSER_CHANGED','COMPOSER_NOT_FOUND','COMPOSER_REJECTED','UNSENT_DRAFT','GENERATING','SEND_BUTTON_NOT_FOUND','CONTEXT_MISMATCH','UNSENT_ATTACHMENT'].includes(e.code)){this.contextStatus(rec,'send-error',String(e.message||e));}else this.contextStatus(rec,'uncertain','Pengiriman belum terverifikasi. Periksa chat asli sebelum mengulang.');throw e;}
   const after=await adapter.readReply(session),confirmed=this.valid(id,rec.service,room,after.pageKey);
   if(!confirmed||(!start&&route!==confirmed)||!applicable())throw Error('Pesan dikirim, tetapi ruang atau folder berubah. Tugas lokal tidak dimulai.');
   const ownerKey=id+'|'+chatScope(room),owned=this.registry.get(ownerKey,rec.service);if(owned?.url===confirmed&&fingerprint(after))this.registry.set(ownerKey,rec.service,confirmed,fingerprint(after));
   const key=this.receiptKey(id,confirmed);
   this.receipts[key]={...(this.receipts[key]||{}),bindingRevision:current.revision,revision:current.revision,state:'sent',verified:true,at:this.now()};this.saveReceipts();
   global.__kantorLog?.('native-project '+rec.service+' verified user send');
   if(intent&&intent.kind!=='context'){
    try{
     const result=await this.onTask(rec,intent,root),jobId=result?.jobId;
     if(jobId){this.receipts[key]={...this.receipts[key],pendingJobId:jobId,resultState:'pending',at:this.now()};this.saveReceipts();}
     this.contextStatus(rec,'work',result?.message||'Tugas lokal diterima.');
     return {ok:true,sent:true,state:this.contextState.get(id)};
    }catch(e){this.contextStatus(rec,'work-error','Pesan terkirim, tugas lokal belum berjalan: '+String(e.message||e));return {ok:true,sent:true,state:this.contextState.get(id)};}
   }
   this.contextStatus(rec,'sent','Pesan terverifikasi di chat AI, terkirim apa adanya.');
   return {ok:true,sent:true,state:this.contextState.get(id)};
  }finally{rec.sending=false;}
 }
 stateFor(id,room){const rec=this.records.get(id);if(!rec||this.current!==id||rec.room!==room)return null;return this.contextState.get(id)||null;}
 requestContext(id,room){
  const rec=this.records.get(id);if(!rec||this.current!==id||rec.room!==room)throw Error('Buka DM asli anggota terlebih dahulu.');
  rec.pendingRefresh=true;this.contextStatus(rec,'ready','Penghubung proyek diperiksa ulang; pesan tetap terkirim apa adanya.');this.scheduleContext(rec,true);return {ok:true};
 }
 async hideCurrent(){
  const rec=this.records.get(this.current);if(!rec){this.current=null;return;}
  await this.native('dm-hide',{id:rec.id});
  rec.hiddenAt=this.now();this.current=null;this.onVisibilityChange();
  await this.remember(rec);
 }
 setView(req){
  return this.enqueue(async()=>{
   if(!req){await this.hideCurrent();return {ok:true,visible:false};}
   const {id,service,room,rect,projectMode}=req;
   if(!/^[a-z0-9-]{1,100}$/.test(id)||!START[service]||!room||isGroupRoom(room))throw Error('Ruang DM tidak valid.');
   if(!rect||!['x','y','width','height'].every(k=>Number.isSafeInteger(rect[k])&&rect[k]>=0)||rect.width<80||rect.height<80)throw Error('Panel DM belum siap.');
   if(this.current&&this.current!==id)await this.hideCurrent();
   let rec=this.records.get(id);
   if(rec&&(rec.service!==service||rec.room!==room))throw Error('Identitas ruang atau layanan berubah. Buka ulang SYNERA.');
   if(!rec){
    const saved=this.saved[id]?.service===service?this.valid(id,service,room,this.saved[id].url):null;
    const old=this.registry.get(id+'|'+chatScope(room),service);
    const previous=old&&this.valid(id,service,room,old.url);
    rec={id,service,room,hiddenAt:null,quietSince:null};
    const boot=this.unified?this.queueConfig(rec).source:null;
    await this.native('dm-create',{id,service,url:saved||previous||START[service],rect,...(boot?{boot}:{})});
    if(boot)rec.queueConfigured=true;
    this.records.set(id,rec);
   }
   if(this.unified)await this.ensureQueue(rec);
   await this.native('dm-layout',{id,rect});
   rec.hiddenAt=null;rec.quietSince=null;rec.projectMode=projectMode!==false;this.current=id;this.onVisibilityChange();this.scheduleContext(rec);
   return {ok:true,visible:true,id,state:this.contextState.get(id)||null};
  });
 }
 async inspectIdle(rec){
  try{
   if(this.hasReceipt(rec.id+"|"+chatScope(rec.room))||this.registry.get(rec.id+"|"+chatScope(rec.room),rec.service)?.pending||await this.native('dm-downloads',{id:rec.id}))return false;
   const state=await this.adapter(rec.service).readReply({evaluate:expression=>this.native('dm-evaluate',{id:rec.id,expression})});
   // Never discard drafts, pending uploads/downloads, active generations, sign-in pages, or unknown UI.
   if(!state.composer||require('./session-wake').protectedState(state)||(rec.service==='muse'&&state.providerActivity?.state!=='idle'))return false;
   // Only sleep a saved conversation or a verified empty new chat.
   const url=this.valid(rec.id,rec.service,rec.room,state.pageKey);
   const routeSafe=!!url&&this.saved[rec.id]?.service===rec.service&&this.saved[rec.id]?.url===url||(!url&&isStart(rec.service,state.pageKey)&&!state.userCount&&!state.count&&!String(state.text||'').trim()&&!(state.media||[]).length);
   return routeSafe?JSON.stringify([state.pageKey,state.userCount??0,state.count??0,state.providerActivity?.state||null]):false;
  }catch{return false;}
 }
 async safe(rec){return !!await this.inspectIdle(rec);}
 resourceCounts(){return {views:this.records.size,visible:this.current?1:0,hidden:this.records.size-(this.current?1:0),contextStates:this.contextState.size,retired:this.retired,probes:this.probes};}
 probe(rec,ms=2500){if(rec.probing)return Promise.resolve(false);rec.probing=true;this.probes++;const work=this.inspectIdle(rec).finally(()=>{rec.probing=false;});return require("./session-health").boundedRead(work,ms);}
 tick(){if(this.ticking)return Promise.resolve();this.ticking=true;
  const observe=async()=>{
   const active=this.records.get(this.current);
   if(active){if(!active.remembering){active.remembering=true;void this.remember(active).finally(()=>{active.remembering=false;});}if(this.current===active.id&&this.records.get(active.id)===active)this.scheduleContext(active);}
   if(!this.allowSleep())return;
   const eligible=rec=>this.records.get(rec.id)===rec&&rec.id!==this.current&&!rec.syncing&&!rec.sending&&!rec.claiming&&!this.isReserved(rec.id)&&!this.hasReceipt(rec.id+"|"+chatScope(rec.room))&&rec.hiddenAt!=null&&this.now()-rec.hiddenAt>=(this.policy?.()?.dmIdleMs??this.idleMs);
   const rec=[...this.records.values()].filter(r=>eligible(r)&&!r.probing).sort((a,b)=>(a.lastIdleProbe??-1)-(b.lastIdleProbe??-1))[0];
   if(!rec)return;
   const hiddenAt=rec.hiddenAt;rec.lastIdleProbe=this.now();
   const unchanged=()=>eligible(rec)&&rec.hiddenAt===hiddenAt;
   const safe=await this.probe(rec);
   if(!unchanged())return;
   if(!safe){rec.quietSince=null;rec.quietSignature=null;return;}
   if(rec.quietSince==null||rec.quietSignature!==safe){rec.quietSince=this.now();rec.quietSignature=safe;return;}
   if(this.now()-rec.quietSince<15000)return;
   await this.enqueue(async()=>{
    if(!unchanged())return;
    // The final check is read-only, time bounded, and cannot close an
    // unverified view. Navigation is never queued behind an entire sweep.
    const check=await this.probe(rec,1200);
    if(!check||check!==rec.quietSignature||!unchanged()||!this.allowSleep()){rec.quietSince=null;return;}
    // Native sleep rechecks downloads and auth popup presence atomically.
    if(await this.native('dm-sleep',{id:rec.id})!==true){rec.quietSince=null;return;}
    this.records.delete(rec.id);this.contextState.delete(rec.id);this.retired++;
   });
  };
  return observe().finally(()=>{this.ticking=false;});
 }
 remove(id,force=false){
  return this.enqueue(async()=>{
   const rec=this.records.get(id);
   if(rec&&!force&&(rec.syncing||this.isReserved(rec.id)||!await this.safe(rec)))throw Error('DM asli masih memiliki draf, login, unduhan, atau respons aktif. Selesaikan dahulu.');
   if(rec&&!force)await this.remember(rec);
   // Owner-confirmed removal discards the local DM pointer/draft state;
   // provider-side history itself is not deleted by SYNERA.
   await this.native('dm-close',{id}).catch(()=>{});
   this.records.delete(id);this.contextState.delete(id);
   if(Object.prototype.hasOwnProperty.call(this.saved,id)){delete this.saved[id];this.save();}
   if(this.current===id){this.current=null;this.onVisibilityChange();}
  });
 }
}
module.exports={NativeDmManager,START};