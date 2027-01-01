'use strict';
// Workspace presentation; existing engine remains the source of truth.
const wsRooms=new Map(),wsEvents=new Map(),wsTerminal=new Map(),wsActiveRuns=new Map();
let wsCollapsed=localStorage.getItem('synera-layout-left')==='collapsed',wsWidth=Math.max(30,Math.min(75,Number(localStorage.getItem('synera-layout-width-v3'))||43)),wsAuto=localStorage.getItem('synera-layout-auto')!=='false',wsMax=false,wsLastRender='',wsNativeBusy=false,wsNativeKey='',wsNativeApplied=null;
const wt=(id,en,zh)=>uiLang==='zh'?(zh??en):uiLang==='en'?en:id;
function wsState(key=room){if(!wsRooms.has(key))wsRooms.set(key,{open:false,tab:'info',pin:false,seen:new Set(),fileDir:'',fileRows:null,file:null,loading:false,err:'',browser:null});return wsRooms.get(key)}
function wsNav(id){return navBtn(navItems.find(n=>n[0]===id))}
function v2Shell(){
 const app=$('#app');app.dataset.theme=theme;app.dataset.mode=uiMode;app.dataset.lang=uiLang;app.dataset.workspace='v2';document.documentElement.lang=uiLang;
 app.innerHTML='<aside class="ws-rail" aria-label="Navigation"><button class="ws-brand" data-nav="chat" title="SYNERA">'+logo()+'</button>'+ib('panel','ws-collapse','Tampilkan atau perkecil sidebar')+'<div class="ws-nav">'+['chat','project','team','skills'].map(wsNav).join('')+'</div><div class="ws-rail-bottom">'+ib('menu','ws-tools','Menu lainnya')+wsNav('settings')+'</div></aside><header class="ws-topbar"><div class="ws-title"><b>SYNERA</b><span> / </span><span>'+e(navItems.find(x=>x[0]===currentPage)?.[1]||'Workspace')+'</span></div><div class="top-actions"><span class="live-chip"><span class="status-dot"></span>'+team.filter(t=>t.connected).length+' terhubung</span>'+prefButtons()+bellButton()+ib('panel','ws-toggle','Workspace')+'</div></header><main id="main" class="main"></main><dialog id="dialog"></dialog><div id="toast" class="toast" hidden></div>';
 renderPage();refreshWorkspace(true);
}
function wsLatest(){return (messages.get(room)||[]).slice().reverse().find(m=>m.browser)||null}
function wsBrowserData(m){const a=m?.browser||{};return {room,member:a.member||m?.name||'',url:a.url||'',cardId:m?.historyId||a.id||'',status:a.status||''}}
function wsSelect(tab,auto=false){if(!room)return;const w=wsState();if(auto&&(['browser','files'].includes(tab)||w.editor||!wsAuto||w.pin||w.dismissed||(w.open&&w.tab==='browser')))return;w.open=true;w.tab=tab;wsMax=false;wsLastRender='';if(currentPage==='chat'){wsApplyLayout();refreshWorkspace(true)}}
function wsEvent(key,who,stage,detail,jobId='',status=''){
 if(!key)return;let rows=wsEvents.get(key);if(!rows){rows=[];wsEvents.set(key,rows)}
 const title=String(detail||stage||'').trim();if(!title)return;
 const recent=rows.slice(-12).find(r=>r.who===who&&r.title===title&&r.status===status&&r.jobId===jobId&&Date.now()-r.at<5000);if(recent)return;
 rows.push({who:String(who||'SYNERA'),title:title.slice(0,500),stage,status,jobId,at:Date.now()});if(rows.length>100)rows.splice(0,rows.length-100);
}
api.onChatTyping?.(v=>{v3Typing(v);
 if(!v?.thread||!v.name||!team.some(t=>t.name===v.name)||(!groups.some(g=>g.id===v.thread)&&!team.some(t=>t.dmRoom===v.thread)))return;
 const s=v.stage||'ready',key=v.thread+'|'+v.name+'|'+(v.jobId||''),prev=wsActiveRuns.get(key);
 if(s==='done'){if(!prev)return;wsActiveRuns.delete(key);wsEvent(v.thread,v.name,s,v.statusText||'Aktivitas selesai',v.jobId||'','done');return;}
 const label=v.statusText||({queued:'Menunggu giliran',media:'Membuat media',downloading:'Mengunduh hasil',ready:'Memproses permintaan'}[s]||s);
 if(prev?.stage===s&&prev?.label===label)return;
 wsActiveRuns.set(key,{stage:s,label});wsEvent(v.thread,v.name,s,label,v.jobId||'',s==='queued'?'queued':'running');
});
api.onChatReply?.(v=>{v3Reply(v);const k=v.thread,r=v.reply||{};if(!k||(!groups.some(g=>g.id===k)&&!team.some(t=>t.dmRoom===k)))return;if(r.browser){const b=r.browser,w=wsState(k),card=b.id||r.id||b.url,fresh=!w.seen.has('b:'+card);w.seen.add('b:'+card);w.browser=b;wsEvent(k,r.name||b.member,'browser',b.step||b.title||b.url||'Browser',card,b.status==='Selesai'?'done':b.status==='Menunggu bantuan'||b.status==='Terhalang'?'blocked':b.status==='Diambil alih pemilik'?'queued':'running');if(fresh&&!w.open&&!w.control?.takenOver)w.selectedBrowser=null;}else{if(!r.name&&!r.text&&!r.error)return;wsEvent(k,r.name,'reply',r.ok===false?'Balasan gagal atau belum terverifikasi':'Balasan diterima',r.jobId||r.id||'',r.ok===false?'failed':'done');/* Attachments stay inline. */}});
api.onTerminalOutput?.(v=>{const k=v.room;if(!k)return;wsTerminal.set(k,((wsTerminal.get(k)||'')+String(v.text||'')).slice(-150000));const w=wsState(k);if(!w.seen.has('terminal-live')){w.seen.add('terminal-live');if(k===room&&currentPage==='chat'&&!(w.open&&w.tab==='browser'&&['Menunggu bantuan','Diambil alih pemilik'].includes(w.browser?.status)))wsSelect('terminal',true)}});
api.onWorkStatus?.(v=>{v3WorkStatus(v);const k=v.room,j=v.job;if(!k||!j)return;const w=wsState(k),changed=j.changed||[],sig=JSON.stringify(changed);if(changed.length&&w.changed!==sig){w.changed=sig;w.fileRows=null;}if(j.status!=='running')w.seen.delete('terminal-live')});
function wsRows(rows){return rows.length?'<div class="ws-timeline">'+rows.map(r=>'<div class="ws-step"><span class="ws-step-mark '+e(r.status||'')+'">'+icon(r.status==='done'?'checkcircle':r.status==='failed'||r.status==='blocked'?'shield':r.stage==='browser'?'globe':'activity','sm')+'</span><div><strong>'+e(r.title)+'</strong><small>'+e(r.who||'SYNERA')+' · '+e(new Date(r.at||Date.now()).toLocaleTimeString(uiLang==='zh'?'zh-CN':uiLang==='en'?'en-US':'id-ID'))+'</small></div></div>').join('')+'</div>':'<p class="ws-empty">'+wt('Aktivitas nyata akan muncul saat AI bekerja.','Actual activity will appear as AI works.','AI 工作时，实际活动将显示在这里。')+'</p>'}
function wsTimeline(compact=false){
 const all=(wsEvents.get(room)||[]).map(r=>r.stage==='browser'?r:{...r,title:localizedWorkLog(r.title).text}),logs=(job?.log||[]).slice(-35).map(l=>({who:l.who,title:localizedWorkLog(String(l.text||'').slice(0,450),l).text,at:l.at,status:'',stage:'work'})),rows=[...all,...logs].sort((a,b)=>(a.at||0)-(b.at||0)).slice(compact?-8:-70);
 if(!rows.length)return '';if(!compact)return wsRows(rows);
 const active=Boolean((typingByRoom.get(room)||[]).length||job?.running||[...wsActiveRuns.keys()].some(k=>k.startsWith(room+'|')));
 return '<details class="ws-activity-summary" '+(active?'open':'')+'><summary>'+icon(active?'activity':'history','sm')+'<span>'+e(active?wt('AI sedang bekerja','AI is working','AI 正在工作'):wt('Riwayat aktivitas sesi','Session activity','会话活动'))+'</span><small>'+rows.length+' event</small></summary>'+wsRows(rows)+'</details>';
}
function oldBrowserCardMarkup(m){const b=m.browser||{},d=wsBrowserData(m);return '<div class="ws-browser-message"><span class="ws-file-icon">'+icon('globe')+'</span><div><b>'+e(b.title||b.url||'Browser')+'</b><small>'+e(b.step||b.status||'')+'</small></div>'+button(wt('Lihat','View','查看'),'ws-browser-card','panel','quiet','data-card="'+e(d.cardId)+'"')+'</div>'}
function v2ChatPage(){
 const t=document.createElement('template');t.innerHTML=baseChatPage();const layout=t.content.querySelector('.chat-layout');if(!layout)return t.innerHTML;
 const w=wsState(),conv=layout.querySelector('.conversations'),context=layout.querySelector('.context');
 if(conv){conv.querySelector('.conv-label button')?.remove();conv.querySelector('.conv-bottom')?.remove()}
 if(context){const cache=document.createElement('template');cache.className='ws-info-cache';cache.innerHTML=context.innerHTML;context.replaceWith(cache)}
 const host=document.createElement('aside');host.className='ws-workspace';host.id='ws-workspace';host.innerHTML='<div class="ws-workhead"><b>Workspace</b><div>'+ib('panel','ws-pin','Kunci / buka kunci tab')+ib('monitor','ws-max','Perbesar workspace')+ib('close','ws-close','Tutup workspace')+'</div></div><div id="ws-tabs" class="ws-tabs"></div><div id="ws-content" class="ws-content"></div>';
 const grip=document.createElement('div');grip.className='ws-grip';grip.id='ws-grip';grip.tabIndex=0;grip.setAttribute('role','separator');grip.setAttribute('aria-orientation','vertical');grip.setAttribute('aria-label','Ubah lebar workspace');grip.setAttribute('aria-valuemin','30');grip.setAttribute('aria-valuemax','75');grip.setAttribute('aria-valuenow',String(wsWidth));layout.append(grip,host);
 layout.querySelector('[data-act=toggle-context]')?.remove();
 layout.classList.remove('hide-context');layout.classList.toggle('ws-left-collapsed',wsCollapsed);layout.classList.toggle('ws-open',w.open);layout.classList.toggle('ws-left-overlay',wsLeftOverlay&&window.innerWidth<=1100&&w.open);layout.classList.toggle('ws-max',wsMax&&w.open);layout.style.setProperty('--ws-width',wsWidth+'%');return t.innerHTML;
}
function v2TeamPage(){const t=document.createElement('template');t.innerHTML=baseTeamPage();for(const card of t.content.querySelectorAll('.agent-card')){card.querySelector('.agent-foot [data-act=delete-agent]')?.remove();for(const panel of [...card.querySelectorAll('.quota-panel')].slice(1)){const detail=document.createElement('details');detail.className='ws-agent-details';const label=document.createElement('summary');label.textContent=panel.querySelector('.quota-title span')?.textContent||'Pengaturan';detail.append(label);panel.before(detail);detail.append(panel)}}return t.innerHTML;}
function v2ApplyLayout(){const l=$('.chat-layout'),w=wsState();if(!l)return;l.classList.toggle('ws-left-collapsed',wsCollapsed);l.classList.toggle('ws-open',w.open);l.classList.toggle('ws-left-overlay',wsLeftOverlay&&window.innerWidth<=1100&&w.open);l.classList.toggle('ws-max',wsMax&&w.open);l.style.setProperty('--ws-width',wsWidth+'%');$('#ws-grip')?.setAttribute('aria-valuenow',String(wsWidth));syncNativeDm();wsSyncNative()}
function wsFileList(w){if(w.editor)return wsEditorHtml(w.editor);
 const changed=(job?.changed||[]).map(f=>typeof f==='string'?f:f.path||f.file||'').filter(Boolean),attachments=(messages.get(room)||[]).flatMap(m=>m.files||[]).slice(-18).reverse();
 const selected=(messages.get(room)||[]).flatMap(m=>m.files||[]).find(f=>f.id===w.mediaId);if(selected){return '<div class="ws-files ws-media-view"><div class="ws-section-head"><b>'+e(selected.name)+'</b>'+button(wt('Semua file','All files','全部文件'),'media-back','folder','quiet')+(['image','video'].includes(selected.kind)?button(wt('Layar penuh','Fullscreen','全屏'),'media-fullscreen','monitor','quiet'):'')+'</div>'+engine.mediaHtml([selected])+wsAttachmentBody(w)+'</div>';}return '<div class="ws-files"><div class="ws-section-head"><b>'+wt('File proyek','Project files','项目文件')+'</b>'+button(wt('Jelajahi','Browse','浏览'),'ws-files-root','folder','quiet')+'</div>'+
 (changed.length?'<p class="ws-label">'+wt('Perubahan terdeteksi','Detected changes','检测到的更改')+'</p>'+changed.map(f=>button(f,'ws-read-file','file','ws-file-row','data-path="'+e(f)+'"')).join(''):'')+
 (w.fileDir?'<p class="ws-path">'+e(w.fileDir)+'</p>':'')+
 (w.fileRows?w.fileRows.map(f=>button(f.name,f.isDir?'ws-browse':'ws-read-file',f.isDir?'folder':'file','ws-file-row','data-path="'+e(f.path)+'"')).join(''):'')+
 (attachments.length?'<p class="ws-label">'+wt('Lampiran & hasil','Attachments & results','附件与结果')+'</p>'+engine.mediaHtml(attachments):'')+
 (w.loading?'<p class="ws-empty">'+wt('Memuat…','Loading…','加载中…')+'</p>':'')+(w.err?'<p class="ws-error">'+e(w.err)+'</p>':'')+
 (w.file?'<div class="ws-section-head"><b class="ellipsis">'+e(w.file.path)+'</b>'+button(wt('Edit','Edit','编辑'),'edit-file','file','quiet','data-path="'+e(w.file.path)+'"')+'</div><div class="ws-code v-code">'+String(w.file.content||'').split('\n').slice(0,12000).map((line,i)=>'<div class="v-code-line"><span>'+String(i+1)+'</span><code>'+e(line)+'</code></div>').join('')+'</div>':'')+
 (!projectPath&&!attachments.length?'<p class="ws-empty">'+wt('Pilih folder proyek untuk melihat file.','Choose a project folder to view files.','选择项目文件夹以查看文件。')+'</p>':'')+'</div>';
}
async function wsLoad(path,dir){if(!dir&&projectPath&&!/^(?:[a-z]:[\\/]|\\\\|\/)/i.test(path))path=projectPath.replace(/[\\/]+$/,'')+'\\'+path;const key=room,w=wsState(key);w.loading=true;w.err='';refreshWorkspace(true);try{if(dir){const r=ok(await api.listFiles(path,key));w.fileRows=r.entries||[];w.fileDir=path;w.file=null}else{const r=ok(await api.readFile(path,key));w.file={path,content:String(r.content??'')}}}catch(err){w.err=String(err.message||err)}finally{w.loading=false;if(key===room)refreshWorkspace(true)}}
function oldBrowserMarkup(w){
 const m=w.selectedBrowser||wsLatest(),b=m?.browser||w.browser;if(!b)return '<div class="ws-empty ws-center">'+icon('globe','lg')+'<b>'+wt('Browser belum digunakan','No browser activity yet','尚无浏览器活动')+'</b><p>'+wt('Saat AI membuka halaman, tampilan sesi yang sama muncul di sini.','When AI opens a page, the same session preview appears here.','AI 打开页面时，同一会话预览会显示在这里。')+'</p></div>';
 const d=wsBrowserData(m||{browser:b}),taken=b.status==='Diambil alih pemilik',attrs='data-member="'+e(d.member)+'" data-url="'+e(d.url)+'" data-card="'+e(d.cardId)+'" data-status="'+e(d.status)+'"';
 const safe=/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(String(b.preview||''));
 return '<div class="ws-browserbar">'+icon('globe','sm')+'<span class="ellipsis" title="'+e(b.url||'')+'">'+e(b.address||b.url||'about:blank')+'</span>'+button(wt('Jendela','Window','窗口'),'ws-window','external','quiet',attrs)+'</div><div class="ws-browser-meta"><span>'+e(b.status||'')+'</span><small>'+e(b.step||b.title||'')+'</small></div><div id="ws-browser-host" class="ws-browser-host">'+(safe?'<img class="ws-browser-image" src="'+e(b.preview)+'" alt="Pratinjau sesi browser agent">':'<div class="ws-empty ws-center">'+wt('Menunggu tangkapan browser sebenarnya…','Waiting for an actual browser capture…','等待实际浏览器截图…')+'</div>')+'</div><div class="ws-browser-foot"><small>'+wt('Pratinjau sesi agent · diperbarui oleh engine','Agent session preview · updated by engine','Agent 会话预览 · 由引擎更新')+'</small>'+button(taken||w.dock?wt('Kembalikan','Hand back','交还'):wt('Ambil alih','Take over','接管'),taken||w.dock?'ws-handback':'ws-takeover',taken||w.dock?'check':'monitor','',attrs)+'</div>';
}
function refreshWorkspace(force=false){
 v3SyncSidebar();if(currentPage!=='chat'||!$('#ws-content')){wsSyncNative();return}const w=wsState(),l=$('.chat-layout');if(!l)return;if(w.selectedBrowser){const id=wsBrowserData(w.selectedBrowser).cardId;w.selectedBrowser=(messages.get(room)||[]).find(m=>m.browser&&wsBrowserData(m).cardId===id)||w.selectedBrowser;}
 v3RefreshLive();
 if(!w.open){wsSyncNative();return}
 const latest=wsLatest();if(latest&&!w.selectedBrowser)w.browser=latest.browser;
 const b=w.selectedBrowser?.browser||w.browser||latest?.browser;
 const key=w.tab==='files'&&w.editor?JSON.stringify([room,'editor',w.editor.sessionId,w.pin,uiLang,uiMode]):JSON.stringify([room,w.tab,w.mediaId,w.attachmentPreview?.kind,w.attachmentPreview?.page,w.attachmentPreview?.loading,w.editor?.name,w.pin,w.loading,w.err,w.fileDir,w.fileRows,w.file?.path,w.file?.content,w.dock,w.tab==='browser'?[b?.id,b?.status,b?.title,b?.url,w.control?.tabs,w.control?.tabId,w.control?.takenOver]:null,w.tab==='activity'?[wsEvents.get(room),job?.log]:null,w.tab==='terminal'?wsTerminal.get(room)||state?.terminal:null,w.tab==='files'?[job?.changed,(messages.get(room)||[]).map(m=>m.files?.map(f=>f.id))]:null,w.tab==='info'?[projectName,projectStatus,projectPct,dmContextStates.get(room),roster().map(t=>[t.name,t.status])]:null]);
 if((!force||w.editor&&$('#ws-code-editor'))&&key===wsLastRender&&$('#ws-tabs')?.children.length){browserRefreshFrames();wsSyncNative();return}wsLastRender=key;
 $('#ws-tabs').innerHTML=[['browser','Browser','globe'],['files',wt('File','Files','文件'),'folder'],['terminal','Terminal','activity'],['activity',wt('Aktivitas','Activity','活动'),'history'],['info','Info','team']].map(([id,label,i])=>'<button class="ws-tab '+(w.tab===id?'on':'')+'" data-act="ws-tab" data-tab="'+id+'" aria-pressed="'+(w.tab===id)+'">'+icon(i,'sm')+e(label)+'</button>').join('');
 const c=$('#ws-content');
 if(w.tab==='browser'){const a=document.activeElement,keep=a?.id==='ws-address'?{value:a.value,start:a.selectionStart,end:a.selectionEnd}:null;c.innerHTML=wsBrowserMarkup(w);if(keep){const field=$('#ws-address');if(field){field.value=keep.value;field.focus();try{field.setSelectionRange(keep.start,keep.end)}catch{}}}browserRefreshFrames();}
 else if(w.tab==='files')c.innerHTML=wsFileList(w);
 else if(w.tab==='terminal')c.innerHTML='<div class="ws-section-head"><b>Terminal</b>'+button(wt('Hentikan','Stop','停止'),'activity-stop','stop','quiet')+'</div><pre class="ws-terminal">'+e(wsTerminal.get(room)||state?.terminal||wt('Belum ada output terminal.','No terminal output yet.','尚无终端输出。'))+'</pre>';
 else if(w.tab==='activity')c.innerHTML=wsTimeline(false)||'<p class="ws-empty">'+wt('Belum ada aktivitas.','No activity yet.','暂无活动。')+'</p>';
 else c.innerHTML='<div class="ws-info">'+($('.ws-info-cache')?.innerHTML||'')+'<div class="ws-section-head"><b>Workspace</b><button data-act="ws-auto" class="btn quiet">'+(wsAuto?'Auto-open: ON':'Auto-open: OFF')+'</button></div></div>';
 if(w.tab==='terminal'){const o=$('.ws-terminal');if(o)o.scrollTop=o.scrollHeight}
 const pin=$('[data-act=ws-pin]');if(pin){pin.classList.toggle('on',w.pin);pin.setAttribute('aria-pressed',String(w.pin))}translateUi(c);wsSyncNative();
}
async function wsSyncNative(){
 if(wsNativeBusy)return;const w=wsState(),host=$('#ws-browser-host');if(w.releasePending)return;let desired=null;
 if(currentPage==='chat'&&w.open&&w.tab==='browser'&&w.dock&&host&&!document.querySelector('dialog[open]')&&!document.hidden){const r=host.getBoundingClientRect(),s=window.devicePixelRatio||1,left=Math.max(0,Math.ceil(r.left*s)),top=Math.max(0,Math.ceil(r.top*s)),right=Math.min(Math.floor(innerWidth*s),Math.floor(r.right*s)),bottom=Math.min(Math.floor(innerHeight*s),Math.floor(r.bottom*s));if(right-left>=120&&bottom-top>=100)desired={...w.dock,rect:{x:left,y:top,width:right-left,height:bottom-top}}}
 const key=JSON.stringify(desired);if(key===wsNativeKey){if(desired&&wsNativeApplied)host?.classList.add('ws-docked');return}wsNativeBusy=true;
 try{if(wsNativeApplied&&(!desired||desired.room!==wsNativeApplied.room||desired.member!==wsNativeApplied.member||desired.tabId!==wsNativeApplied.tabId)){const prev=wsNativeApplied;wsNativeApplied=null;await api.dockBrowser({...prev,rect:null})}
 if(desired){const r=await api.dockBrowser(desired);if(r?.ok){wsNativeApplied=desired;$('#ws-browser-host')?.classList.add('ws-docked')}else{wsNativeKey='';notify((r?.error||'Browser dock unavailable')+' — tutup lalu buka kembali panel untuk mencoba lagi.');return}}wsNativeKey=key}
 catch(err){wsNativeKey='';notify(String(err.message||err))}finally{wsNativeBusy=false}
}
function wsTools(){modal(wt('Alat workspace','Workspace tools','工作区工具'),'<div class="ws-tool-list">'+[['dashboard','Ringkasan'],['canvas','Design Studio'],['terminal','Aktivitas']].map(([id,label])=>'<button class="btn" data-act="ws-go-tool" data-page="'+id+'">'+e(label)+'</button>').join('')+'</div>',button('Tutup','close-modal'))}
async function wsAct(name,el){const w=wsState();switch(name){
 case 'ws-collapse':if(browserFocus()){w.focusExpanded=!w.focusExpanded;wsApplyLayout();return;}wsCollapsed=!wsCollapsed;localStorage.setItem('synera-layout-left-v3',wsCollapsed?'collapsed':'expanded');wsApplyLayout();if(currentPage==='settings')renderPage();return;
 case 'ws-toggle':w.focusExpanded=false;if(currentPage!=='chat'){go('chat');wsState().open=true;wsState().dismissed=false}else{w.open=!w.open;w.dismissed=!w.open}wsMax=false;wsApplyLayout();refreshWorkspace(true);return;
 case 'ws-close':for(const video of $$('#ws-content video'))video.pause();w.focusExpanded=false;w.open=false;w.dismissed=true;wsMax=false;wsApplyLayout();return;
 case 'ws-max':wsMax=!wsMax;wsApplyLayout();return;
 case 'ws-pin':w.pin=!w.pin;refreshWorkspace(true);return;
 case 'ws-auto':wsAuto=!wsAuto;localStorage.setItem('synera-layout-auto',String(wsAuto));refreshWorkspace(true);return;
 case 'ws-tab':w.tab=el.dataset.tab;wsLastRender='';wsApplyLayout();refreshWorkspace(true);return;
 case 'ws-tools':wsTools();return;
 case 'ws-go-tool':closeModal();go(el.dataset.page);return;
 case 'ws-browser-card':{if(w.control?.takenOver&&w.dock?.cardId!==el.dataset.card)throw Error('Selesaikan kontrol browser aktif terlebih dahulu.');w.dismissed=false;const m=(messages.get(room)||[]).find(m=>m.browser&&wsBrowserData(m).cardId===el.dataset.card);w.selectedBrowser=m||null;wsSelect('browser');return}
 case 'ws-takeover':case 'ws-handback':await browserOwnerAction(name,el);return;
 case 'ws-browser-nav':case 'ws-browser-new':case 'ws-browser-switch':case 'ws-browser-close-tab':await browserNavAction(name,el);return;
 case 'ws-files-root':await window.syneraBoot.loadPreview();if(!await wsClearPreview(w))return;if(!projectPath)throw Error('Pilih folder proyek dahulu');await wsLoad(projectPath,true);return;
 case 'ws-browse':await window.syneraBoot.loadPreview();if(!await wsClearPreview(w))return;await wsLoad(el.dataset.path,true);return;
 case 'ws-read-file':{const origin=room;await window.syneraBoot.loadPreview();if(!await wsClearPreview(w))return;await wsLoad(el.dataset.path,false);if(!w.err&&w.file&&room===origin)await wsCodeEditor(w.file.content,w.file.path.split(/[\\/]/).pop(),{path:w.file.path});return;}
}}
document.addEventListener('click',ev=>{const el=ev.target.closest('#app [data-act^="ws-"]');if(!el)return;ev.preventDefault();ev.stopImmediatePropagation();wsAct(el.dataset.act,el).catch(err=>notify(err.message||String(err)))},true);
let wsDragging=false,wsLeftOverlay=false;
document.addEventListener('pointerdown',ev=>{if(ev.target.id!=='ws-grip')return;wsDragging=true;ev.target.setPointerCapture(ev.pointerId);ev.preventDefault()});
document.addEventListener('pointermove',ev=>{if(!wsDragging)return;const l=$('.chat-layout');if(!l)return;const r=l.getBoundingClientRect();const next=Math.max(30,Math.min(75,Math.round((r.right-ev.clientX)/r.width*100)));if(browserFocus())wsState().browserWidth=next;else wsWidth=next;wsApplyLayout()});
document.addEventListener('pointerup',()=>{if(wsDragging){wsDragging=false;localStorage.setItem('synera-layout-width-v3',String(wsWidth));wsSyncNative()}});
document.addEventListener('pointercancel',()=>{wsDragging=false});
document.addEventListener('keydown',ev=>{if(ev.target.id==='ws-grip'&&['ArrowLeft','ArrowRight'].includes(ev.key)){ev.preventDefault();const next=Math.max(30,Math.min(75,(browserFocus()?wsState().browserWidth||68:wsWidth)+(ev.key==='ArrowLeft'?2:-2)));if(browserFocus())wsState().browserWidth=next;else wsWidth=next;localStorage.setItem('synera-layout-width-v3',String(wsWidth));wsApplyLayout()}});
setInterval(()=>{if(document.hidden||currentPage!=="chat")return;refreshWorkspace();browserRefreshFrames();},600);
window.addEventListener('resize',()=>{wsApplyLayout();wsSyncNative()});document.addEventListener('visibilitychange',wsSyncNative);
