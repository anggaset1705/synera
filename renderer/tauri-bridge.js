(function(){
// Jembatan aman renderer <-> proses utama.
// Renderer hanya bisa memanggil fungsi yang didaftarkan di sini.
const api=window.__TAURI__;
const report=(data)=>api.core.invoke('engine',{channel:'dev:renderer-report',args:[data]}).catch(()=>{});
window.addEventListener('error',e=>report({type:'error',message:e.message||'resource load error',file:(e.filename||e.target?.src||'').split('/').pop(),line:e.lineno,col:e.colno,stack:(e.error?.stack||'').slice(0,1000)}));
window.addEventListener('unhandledrejection',e=>report({type:'rejection',message:String(e.reason?.message||e.reason),stack:(e.reason?.stack||'').slice(0,1000)}));
window.addEventListener('DOMContentLoaded',()=>setTimeout(()=>report({type:'render',engine:!!window.syneraEngine,ui:!!window.syneraUI,appChildren:document.getElementById('app')?.children.length,body:document.body?.children.length}),1200));
function transform(value){
 if(Array.isArray(value))return value.map(transform);
 if(value&&typeof value==='object'){const next={};for(const [k,v] of Object.entries(value)){
 if(k==='preview'&&typeof v==='string'&&v.startsWith('file:///')){try{next[k]=api.core.convertFileSrc(decodeURIComponent(new URL(v).pathname).replace(/^\/([a-z]:)/i,'$1'));}catch{next[k]=null;}}
 else next[k]=transform(v);
 }return next;}return value;
}
const ipcRenderer={
 invoke:(channel,...args)=>api.core.invoke('engine',{channel,args}).then(transform),
 on:(event,cb)=>{api.event.listen(event,e=>cb(null,transform(e.payload))).catch(console.error);}
};
const contextBridge={exposeInMainWorld:(name,value)=>{window[name]=value;}};
const webUtils={getPathForFile:()=>null};

contextBridge.exposeInMainWorld('kantor', {
  officeGroupChange:p=>ipcRenderer.invoke('office:group-change',p),
  officeMemberChange:p=>ipcRenderer.invoke('office:member-change',p),
  workStatus:room=>ipcRenderer.invoke('work:status',{room}),
  workStart:payload=>ipcRenderer.invoke('work:start',payload),
  workPause:room=>ipcRenderer.invoke('work:pause',{room}),
  workResume:room=>ipcRenderer.invoke('work:resume',{room}),
  workCancel:room=>ipcRenderer.invoke('work:cancel',{room}),
  onWorkStatus:cb=>ipcRenderer.on('work:status',(_e,data)=>cb(data)),
  startTerminal:(cmd,room)=>ipcRenderer.invoke('terminal:start',cmd,room),
  stopTerminal:room=>ipcRenderer.invoke('terminal:stop',room),
  terminalInput:(input,room)=>ipcRenderer.invoke('terminal:stdin',input,room),
  terminalStatus:room=>ipcRenderer.invoke('terminal:status',room),
  onTerminalOutput:cb=>ipcRenderer.on('terminal:output',(_e,data)=>cb(data)),
  pickFolder: room => ipcRenderer.invoke('kantor:pick-folder',room),
  listFiles: (dir,room) => ipcRenderer.invoke('kantor:list-files', dir,room),
  readFile: (filePath,room) => ipcRenderer.invoke('kantor:read-file', filePath,room),
  writeFile: (filePath, content,room) => ipcRenderer.invoke('kantor:write-file', filePath, content,room),
  runCommand: (command,room) => ipcRenderer.invoke('kantor:run-command', command,room),
  gitStatus: room => ipcRenderer.invoke('kantor:git-status',room),
  gitDetails:(room,file=null)=>ipcRenderer.invoke('synera:git-details',room,file),
  gitSwitch:(branch,room)=>ipcRenderer.invoke('synera:git-switch',branch,room),
  gitCommitSelected:(msg,push,files,room)=>ipcRenderer.invoke('synera:git-selected',msg,push,files,room),
  gitCommit:(msg,push,room)=>ipcRenderer.invoke('kantor:git-commit',msg,push,room),
  // GitHub/Gitea: token hanya lewat sekali saat connect, tidak pernah kembali.
  gitHostStatus: () => ipcRenderer.invoke('githost:status'),
  gitHostConnect: (provider, token, baseUrl) =>
    ipcRenderer.invoke('githost:connect', provider, token, baseUrl),
  gitHostDisconnect: (provider) => ipcRenderer.invoke('githost:disconnect', provider),
  gitHostListRepos: (provider) => ipcRenderer.invoke('githost:list-repos', provider),
  gitHostCreateRepo: (provider, name, description,room) =>
    ipcRenderer.invoke('githost:create-repo', provider, name, description,room),
  gitHostCreatePr: (title, base, body,room) =>
    ipcRenderer.invoke('githost:create-pr', title, base, body,room),
  gitHostMergePr: (number, method,room) =>
    ipcRenderer.invoke('githost:merge-pr', number, method,room),
  // Browser akun anggota + chat sungguhan lewat gateway.
  onChatTyping: (cb) => ipcRenderer.on('chat:typing', (_e, data) => cb(data)),
  onChatReply: (cb) => ipcRenderer.on('chat:reply', (_e, data) => cb(data)),
  onLoggedIn: (cb) => ipcRenderer.on('member:logged-in', (_e, data) => cb(data)),
  dmContext:payload=>ipcRenderer.invoke('member:dm-context',payload), onDmContext:cb=>ipcRenderer.on('dm:context-status',(_e,data)=>cb(data)),
  dmSend:payload=>ipcRenderer.invoke('member:dm-send',payload),
  dmView:payload=>ipcRenderer.invoke('member:dm-view',payload), roomHp:payload=>ipcRenderer.invoke('member:room-hp',payload),
  openHp: (member) => ipcRenderer.invoke('member:open-hp', member),
  sleepMember: (member) => ipcRenderer.invoke('member:sleep', member),
  memberStatus: () => ipcRenderer.invoke('member:status'),
  memberUsage: member=>ipcRenderer.invoke('member:usage',member),
  pickProfilePhoto:()=>ipcRenderer.invoke('profile:pick'),
  pickAttachments: () => ipcRenderer.invoke('attachment:pick'),
  dropAttachments: () => Promise.resolve({ok:false,error:'Gunakan tombol lampiran untuk memilih file pada versi pengembangan.'}),
  saveAttachment: (id) => ipcRenderer.invoke('attachment:save',id),
  openArtifact: id=>ipcRenderer.invoke('artifact:open',id),
  chatSend: (payload) => ipcRenderer.invoke('chat:send', payload),
  checkUpdate: () => ipcRenderer.invoke('kantor:check-update'),
  openExternal: (url) => ipcRenderer.invoke('kantor:open-external', url),
});

window.addEventListener('DOMContentLoaded',()=>api.core.invoke('engine',{channel:'dev:health',args:[]}).catch(console.error));

})();