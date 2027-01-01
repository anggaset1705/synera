(function(){
// Jembatan aman renderer <-> proses utama.
// Renderer hanya bisa memanggil fungsi yang didaftarkan di sini.
const api=window.__TAURI__;
const report=(data)=>api.core.invoke('engine',{channel:'dev:renderer-report',args:[data]}).catch(()=>{});
window.addEventListener('error',e=>report({type:'error',message:e.message||'resource load error',file:(e.filename||e.target?.src||'').split('/').pop(),line:e.lineno,col:e.colno,stack:(e.error?.stack||'').slice(0,1000)}));
window.addEventListener('unhandledrejection',e=>report({type:'rejection',message:String(e.reason?.message||e.reason),stack:(e.reason?.stack||'').slice(0,1000)}));
// The opening screen loads this file after the page itself is ready.
const whenReady=run=>typeof document==='undefined'||document.readyState==='loading'?window.addEventListener('DOMContentLoaded',run):run();
whenReady(()=>setTimeout(()=>report({type:'render',engine:!!window.syneraEngine,ui:!!window.syneraUI,appChildren:document.getElementById('app')?.children.length,body:document.body?.children.length}),1200));
function transform(value){
 if(Array.isArray(value))return value.map(transform);
 if(value&&typeof value==='object'){const next={};for(const [k,v] of Object.entries(value)){
 if(k==='preview'&&typeof v==='string'&&v.startsWith('file:///')){try{next[k]=api.core.convertFileSrc(decodeURIComponent(new URL(v).pathname).replace(/^\/([a-z]:)/i,'$1'));}catch{next[k]=null;}}
 else next[k]=transform(v);
 }return next;}return value;
}
const chatChannels=new Set(['chat:typing','chat:reply','chat:partial']),chatListeners=new Map();
let chatCursor=0,chatEpoch=null,chatPolling=false,chatWake=false,chatScheduled=false,chatActiveUntil=0,chatFastTimer=false,reportedGap=0;
const scheduleChat=()=>{if(chatScheduled)return;chatScheduled=true;setTimeout(()=>{chatScheduled=false;void pollChat();},0);};
async function pollChat(){
 if(chatPolling||!chatListeners.size)return;chatPolling=true;chatWake=false;
 try{
  const batch=await api.core.invoke('engine',{channel:'chat:events',args:[{since:chatCursor,epoch:chatEpoch}]});
  if(batch?.epoch&&batch.epoch!==chatEpoch){chatEpoch=batch.epoch;chatCursor=0;reportedGap=0;}
  if(batch?.gap&&batch.lostThrough>reportedGap){reportedGap=batch.lostThrough;report({type:'chat-journal-gap',message:'Some retained chat events expired before delivery; inspect original provider, no replay requested.'});}
  let delivered=0;
  for(const evt of batch?.events||[]){if(evt.seq<=chatCursor)continue;const data=transform(evt.data);for(const cb of chatListeners.get(evt.event)||[]){try{cb(null,data)}catch(err){report({type:'error',message:'Chat event consumer: '+String(err.message||err)})}}chatCursor=evt.seq;delivered++;if(delivered%8===0)await new Promise(r=>setTimeout(r,0));}
  if(Number.isSafeInteger(batch?.cursor))chatCursor=Math.max(chatCursor,batch.cursor);
  if(delivered)chatActiveUntil=Date.now()+3000;if(batch?.more)chatWake=true;
 }catch(err){/* transient failure: keep cursor for retry */}finally{chatPolling=false;if(chatWake)scheduleChat();if(!chatFastTimer&&Date.now()<chatActiveUntil){chatFastTimer=true;setTimeout(()=>{chatFastTimer=false;void pollChat();},400);}}
}
api.event.listen('chat:available',e=>{const hint=e.payload;if(hint?.epoch!==chatEpoch||hint?.cursor>chatCursor){chatWake=true;scheduleChat();}}).catch(()=>{});
api.event.listen('engine:state',()=>{chatWake=true;scheduleChat();}).catch(()=>{});
// Native notification is only a wake-up hint; ordered replay is authoritative.
setInterval(pollChat,1600);
const ipcRenderer={
 invoke:(channel,...args)=>api.core.invoke('engine',{channel,args}).then(transform),
 on:(event,cb)=>{if(chatChannels.has(event)){const list=chatListeners.get(event)||[];list.push(cb);chatListeners.set(event,list);return;}api.event.listen(event,e=>cb(null,transform(e.payload))).catch(console.error);}
};
const contextBridge={exposeInMainWorld:(name,value)=>{window[name]=value;}};
const webUtils={getPathForFile:()=>null};

contextBridge.exposeInMainWorld('kantor', {
  automationGet:()=>ipcRenderer.invoke('automation:get'),automationSet:p=>ipcRenderer.invoke('automation:set',p),officeGroupChange:p=>ipcRenderer.invoke('office:group-change',p),
  officeMemberChange:p=>ipcRenderer.invoke('office:member-change',p), providerSwitch:p=>ipcRenderer.invoke('member:provider-switch',p), skillMemberOptions:p=>ipcRenderer.invoke('skill:member-options',p),
  workStatus:(room,members)=>ipcRenderer.invoke('work:status',{room,...(Array.isArray(members)?{recoverBoundary:true,members}:{})}),
  workStart:payload=>ipcRenderer.invoke('work:start',payload),
  workPause:room=>ipcRenderer.invoke('work:pause',{room}),
  workResume:room=>ipcRenderer.invoke('work:resume',{room}),
  workCancel:room=>ipcRenderer.invoke('work:cancel',{room}),
  workApprove:payload=>ipcRenderer.invoke('work:approve',payload),
  workDeliver:payload=>ipcRenderer.invoke('work:deliver',payload),
  workOwnerEvidence:payload=>ipcRenderer.invoke('work:owner-evidence',payload),
  onWorkStatus:cb=>ipcRenderer.on('work:status',(_e,data)=>cb(data)),
  stopTerminal:room=>ipcRenderer.invoke('terminal:stop',room),
  terminalStatus:room=>ipcRenderer.invoke('terminal:status',room),
  onTerminalOutput:cb=>ipcRenderer.on('terminal:output',(_e,data)=>cb(data)),
  pickFolder: room => ipcRenderer.invoke('kantor:pick-folder',room),
  listFiles: (dir,room) => ipcRenderer.invoke('kantor:list-files', dir,room),
  readFile: (filePath,room) => ipcRenderer.invoke('kantor:read-file', filePath,room),
  writeFile: (filePath, content,room,expectedHash=null) => ipcRenderer.invoke('kantor:write-file', filePath, content,room,expectedHash),
  gitStatus: room => ipcRenderer.invoke('kantor:git-status',room),
  gitCommit:(msg,push,room)=>ipcRenderer.invoke('kantor:git-commit',msg,push,room),
  // Browser akun anggota + chat sungguhan lewat gateway.
  onChatTyping: (cb) => ipcRenderer.on('chat:typing', (_e, data) => cb(data)),
  onChatReply: (cb) => ipcRenderer.on('chat:reply', (_e, data) => cb(data)),
  onChatPartial: cb=>ipcRenderer.on('chat:partial',(_e,data)=>cb(data)),
  onWorkTool: cb=>ipcRenderer.on('work:tool',(_e,data)=>cb(data)),
  onLoggedIn: (cb) => ipcRenderer.on('member:logged-in', (_e, data) => cb(data)),
  dmContext:payload=>ipcRenderer.invoke('member:dm-context',payload), onDmContext:cb=>ipcRenderer.on('dm:context-status',(_e,data)=>cb(data)),
  dmSend:payload=>ipcRenderer.invoke('member:dm-send',payload),
  originalView:payload=>ipcRenderer.invoke('member:original-view',payload),
 dmView:payload=>ipcRenderer.invoke('member:dm-view',payload), roomHp:payload=>ipcRenderer.invoke('member:room-hp',payload),
  openHp: (member) => ipcRenderer.invoke('member:open-hp', member),
  sleepMember: (member) => ipcRenderer.invoke('member:sleep', member),
  memberStatus: () => ipcRenderer.invoke('member:status'),
  healthSample: data=>ipcRenderer.invoke('health:sample',data),
  memberUsage: member=>ipcRenderer.invoke('member:usage',member),
  pickProfilePhoto:()=>ipcRenderer.invoke('profile:pick'),
  pickAttachments: () => ipcRenderer.invoke('attachment:pick'),
  dropAttachments: async files=>{
   let id;
   try{
    files=Array.from(files||[]);
    if(!files.length||files.length>5||files.some(f=>!Number.isSafeInteger(f.size)||f.size<1||f.size>50*1024*1024)||files.reduce((n,f)=>n+f.size,0)>150*1024*1024)throw Error('Maximum 5 attachments, 50 MB/file, 150 MB total');
    const call=async(op,p)=>{const r=await ipcRenderer.invoke('attachment:clipboard-'+op,p);if(!r?.ok)throw Error(r?.error||'Attachment import failed');return r;};
    const r=await call('begin',{files:files.map(f=>({name:f.name,size:f.size}))});id=r.id;
    for(let index=0;index<files.length;index++){const f=files[index];for(let offset=0;offset<f.size;){const b=new Uint8Array(await f.slice(offset,offset+262144).arrayBuffer());let binary='';for(let i=0;i<b.length;i+=8192)binary+=String.fromCharCode(...b.subarray(i,i+8192));const next=await call('chunk',{id,index,offset,data:btoa(binary)});if(next.offset!==offset+b.length)throw Error('Attachment byte offset mismatch');offset=next.offset;}}
    const done=await call('finish',{id});id=null;return done;
   }catch(e){if(id)await ipcRenderer.invoke('attachment:clipboard-abort',{id}).catch(()=>{});return {ok:false,error:String(e.message||e)}}
  },
  saveAttachment: (id) => ipcRenderer.invoke('attachment:save',id), previewAttachment:(id,page=1)=>ipcRenderer.invoke('attachment:preview',{id,page}), saveEditedAttachment:p=>ipcRenderer.invoke('attachment:save-edited',p),
  openArtifact: id=>ipcRenderer.invoke('artifact:open',id),
  chatSend: (payload) => ipcRenderer.invoke('chat:send', payload),
  chatStop: room=>ipcRenderer.invoke('chat:stop',{room}),
  takeDockBrowser: p => ipcRenderer.invoke('browser:take-dock',p),
  dockBrowser: p => ipcRenderer.invoke('browser:dock',p),
  controlBrowser: p => ipcRenderer.invoke('browser:control',p),
  openSyneraBrowser: p => ipcRenderer.invoke('browser:open-tab',p),
  handBackSyneraBrowser: p => ipcRenderer.invoke('browser:hand-back',p),
  memberPermissions: () => ipcRenderer.invoke('pc:permissions'),
  setMemberPermission: p => ipcRenderer.invoke('pc:set-permission',p),
  rosterSave:p=>ipcRenderer.invoke('roster:save',p), rosterLoad:()=>ipcRenderer.invoke('roster:load'), dataNotices:()=>ipcRenderer.invoke('data:notices'), onEngineState:cb=>ipcRenderer.on('engine:state',(_e,data)=>cb(data)),
  checkUpdate: () => ipcRenderer.invoke('kantor:check-update'),
  installUpdate: () => ipcRenderer.invoke('kantor:install-update'),
  openExternal: (url) => ipcRenderer.invoke('kantor:open-external', url),
  designState: room => ipcRenderer.invoke('design:state',{room}), unifiedControl:p=>ipcRenderer.invoke('unified:control',p),
  designApply: p => ipcRenderer.invoke('design:apply', p),
  designExport: p => ipcRenderer.invoke('design:export', p), designCapture:p=>ipcRenderer.invoke('design:capture',p), designNote:p=>ipcRenderer.invoke('design:note',p), designShare:p=>ipcRenderer.invoke('design:share',p), designAudit:p=>ipcRenderer.invoke('design:audit',p), designLook:p=>ipcRenderer.invoke('design:look',p), designSync:p=>ipcRenderer.invoke('design:sync',p), designSaveRendered:p=>ipcRenderer.invoke('design:save-rendered',p), designStart:p=>ipcRenderer.invoke('design:start',p), designStop:p=>ipcRenderer.invoke('design:stop',p),
  skillList: () => ipcRenderer.invoke('skill:list'),
  skillPick: () => ipcRenderer.invoke('skill:pick'),
  skillInstallUrl: p => ipcRenderer.invoke('skill:install-url', p),
  skillSearch: p => ipcRenderer.invoke('skill:search', p),
  skillApprove: p => ipcRenderer.invoke('skill:approve', p),
  skillReject: p => ipcRenderer.invoke('skill:reject', p),
  skillToggle: p => ipcRenderer.invoke('skill:toggle', p),
  skillRemove: p => ipcRenderer.invoke('skill:remove', p),
});

whenReady(()=>api.core.invoke('engine',{channel:'dev:health',args:[]}).catch(console.error));

})();