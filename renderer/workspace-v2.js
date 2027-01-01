'use strict';
// Workspace presentation; existing engine remains the source of truth.
const wsRooms=new Map(),wsEvents=new Map(),wsTerminal=new Map(),wsActiveRuns=new Map();
let wsCollapsed=localStorage.getItem('synera-layout-left')==='collapsed',wsWidth=Math.max(30,Math.min(65,Number(localStorage.getItem('synera-layout-width'))||46)),wsAuto=localStorage.getItem('synera-layout-auto')!=='false',wsMax=false,wsLastRender='',wsNativeBusy=false,wsNativeKey='',wsNativeApplied=null;
const wt=(id,en,zh)=>uiLang==='zh'?(zh??en):uiLang==='en'?en:id;
function wsState(key=room){if(!wsRooms.has(key))wsRooms.set(key,{open:false,tab:'info',pin:false,seen:new Set(),fileDir:'',fileRows:null,file:null,loading:false,err:'',browser:null});return wsRooms.get(key)}
function wsNav(id){return navBtn(navItems.find(n=>n[0]===id))}
function shell(){
 const app=$('#app');app.dataset.theme=theme;app.dataset.mode=uiMode;app.dataset.lang=uiLang;app.dataset.workspace='v2';document.documentElement.lang=uiLang;
 app.innerHTML='<aside class="ws-rail" aria-label="Navigation"><button class="ws-brand" data-nav="chat" title="SYNERA">'+logo()+'</button>'+ib('panel','ws-collapse','Tampilkan atau perkecil sidebar')+'<div class="ws-nav">'+['chat','project','team','skills'].map(wsNav).join('')+'</div><div class="ws-rail-bottom">'+ib('menu','ws-tools','Menu lainnya')+wsNav('settings')+'</div></aside><header class="ws-topbar"><div class="ws-title"><b>SYNERA</b><span> / </span><span>'+e(navItems.find(x=>x[0]===currentPage)?.[1]||'Workspace')+'</span></div><div class="top-actions"><span class="live-chip"><span class="status-dot"></span>'+team.filter(t=>t.connected).length+' terhubung</span>'+prefButtons()+bellButton()+ib('panel','ws-toggle','Workspace')+'</div></header><main id="main" class="main"></main><dialog id="dialog"></dialog><div id="toast" class="toast" hidden></div>';
 renderPage();refreshWorkspace(true);
}
function wsLatest(){return (messages.get(room)||[]).slice().reverse().find(m=>m.browser)||null}
function wsBrowserData(m){const a=m?.browser||{};return {room,member:a.member||m?.name||'',url:a.url||'',cardId:m?.historyId||a.id||'',status:a.status||''}}
function wsSelect(tab,auto=false){if(!room)return;const w=wsState();if(auto&&(!wsAuto||w.pin))return;w.open=true;w.tab=tab;wsMax=false;wsLastRender='';if(currentPage==='chat'){wsApplyLayout();refreshWorkspace(true)}}
function wsEvent(key,who,stage,detail,jobId='',status=''){
 if(!key)return;let rows=wsEvents.get(key);if(!rows){rows=[];wsEvents.set(key,rows)}
 const title=String(detail||stage||'').trim();if(!title)return;
 const recent=rows.slice(-12).find(r=>r.who===who&&r.title===title&&r.status===status&&r.jobId===jobId&&Date.now()-r.at<5000);if(recent)return;
 rows.push({who:String(who||'SYNERA'),title:title.slice(0,500),stage,status,jobId,at:Date.now()});if(rows.length>100)rows.splice(0,rows.length-100);
}
api.onChatTyping?.(v=>{
 if(!v?.thread||!v.name||!team.some(t=>t.name===v.name)||(!groups.some(g=>g.id===v.thread)&&!team.some(t=>t.dmRoom===v.thread)))return;
 const s=v.stage||'ready',key=v.thread+'|'+v.name+'|'+(v.jobId||''),prev=wsActiveRuns.get(key);
 if(s==='done'){if(!prev)return;wsActiveRuns.delete(key);wsEvent(v.thread,v.name,s,v.statusText||'Aktivitas selesai',v.jobId||'','done');return;}
 const label=v.statusText||({queued:'Menunggu giliran',media:'Membuat media',downloading:'Mengunduh hasil',ready:'Memproses permintaan'}[s]||s);
 if(prev?.stage===s&&prev?.label===label)return;
 wsActiveRuns.set(key,{stage:s,label});wsEvent(v.thread,v.name,s,label,v.jobId||'',s==='queued'?'queued':'running');
});
api.onChatReply?.(v=>{const k=v.thread,r=v.reply||{};if(!k||(!groups.some(g=>g.id===k)&&!team.some(t=>t.dmRoom===k)))return;if(r.browser){const b=r.browser,w=wsState(k),card=b.id||r.id||b.url,fresh=!w.seen.has('b:'+card);w.seen.add('b:'+card);w.browser=b;wsEvent(k,r.name||b.member,'browser',b.step||b.title||b.url||'Browser',card,b.status==='Selesai'?'done':b.status==='Menunggu bantuan'||b.status==='Terhalang'?'blocked':b.status==='Diambil alih pemilik'?'queued':'running');if(fresh&&k===room&&currentPage==='chat'){w.selectedBrowser=null;wsSelect('browser',true)}}else{if(!r.name&&!r.text&&!r.error)return;wsEvent(k,r.name,'reply',r.ok===false?'Balasan gagal atau belum terverifikasi':'Balasan diterima',r.jobId||r.id||'',r.ok===false?'failed':'done');if(r.files?.length&&k===room&&currentPage==='chat'&&!(wsState().open&&wsState().tab==='browser'))wsSelect('files',true)}});
api.onTerminalOutput?.(v=>{const k=v.room;if(!k)return;wsTerminal.set(k,((wsTerminal.get(k)||'')+String(v.text||'')).slice(-150000));const w=wsState(k);if(!w.seen.has('terminal-live')){w.seen.add('terminal-live');if(k===room&&currentPage==='chat'&&!(w.open&&w.tab==='browser'))wsSelect('terminal',true)}});
api.onWorkStatus?.(v=>{const k=v.room,j=v.job;if(!k||!j)return;const w=wsState(k),changed=j.changed||[],sig=JSON.stringify(changed);if(changed.length&&w.changed!==sig){w.changed=sig;w.fileRows=null;if(k===room&&currentPage==='chat'&&!(w.open&&w.tab==='browser'))wsSelect('files',true)}if(j.status!=='running')w.seen.delete('terminal-live')});
function wsRows(rows){return rows.length?'<div class="ws-timeline">'+rows.map(r=>'<div class="ws-step"><span class="ws-step-mark '+e(r.status||'')+'">'+icon(r.status==='done'?'checkcircle':r.status==='failed'||r.status==='blocked'?'shield':r.stage==='browser'?'globe':'activity','sm')+'</span><div><strong>'+e(r.title)+'</strong><small>'+e(r.who||'SYNERA')+' · '+e(new Date(r.at||Date.now()).toLocaleTimeString(uiLang==='zh'?'zh-CN':uiLang==='en'?'en-US':'id-ID'))+'</small></div></div>').join('')+'</div>':'<p class="ws-empty">'+wt('Aktivitas nyata akan muncul saat AI bekerja.','Actual activity will appear as AI works.','AI 工作时，实际活动将显示在这里。')+'</p>'}
function wsTimeline(compact=false){
 const all=wsEvents.get(room)||[],logs=(job?.log||[]).slice(-35).map(l=>({who:l.who,title:String(l.text||'').slice(0,450),at:l.at,status:'',stage:'work'})),rows=[...all,...logs].sort((a,b)=>(a.at||0)-(b.at||0)).slice(compact?-8:-70);
 if(!rows.length)return '';if(!compact)return wsRows(rows);
 const active=Boolean((typingByRoom.get(room)||[]).length||job?.running||[...wsActiveRuns.keys()].some(k=>k.startsWith(room+'|')));
 return '<details class="ws-activity-summary" '+(active?'open':'')+'><summary>'+icon(active?'activity':'history','sm')+'<span>'+e(active?wt('AI sedang bekerja','AI is working','AI 正在工作'):wt('Riwayat aktivitas sesi','Session activity','会话活动'))+'</span><small>'+rows.length+' event</small></summary>'+wsRows(rows)+'</details>';
}
function browserCardMarkup(m){const b=m.browser||{},d=wsBrowserData(m);return '<div class="ws-browser-message"><span class="ws-file-icon">'+icon('globe')+'</span><div><b>'+e(b.title||b.url||'Browser')+'</b><small>'+e(b.step||b.status||'')+'</small></div>'+button(wt('Lihat','View','查看'),'ws-browser-card','panel','quiet','data-card="'+e(d.cardId)+'"')+'</div>'}
function chatPage(){
 const t=document.createElement('template');t.innerHTML=baseChatPage();const layout=t.content.querySelector('.chat-layout');if(!layout)return t.innerHTML;
 const w=wsState(),conv=layout.querySelector('.conversations'),context=layout.querySelector('.context');
 if(conv){conv.querySelector('.conv-label button')?.remove();conv.querySelector('.conv-bottom')?.remove()}
 if(context){const cache=document.createElement('template');cache.className='ws-info-cache';cache.innerHTML=context.innerHTML;context.replaceWith(cache)}
 const host=document.createElement('aside');host.className='ws-workspace';host.id='ws-workspace';host.innerHTML='<div class="ws-workhead"><b>Workspace</b><div>'+ib('panel','ws-pin','Kunci / buka kunci tab')+ib('monitor','ws-max','Perbesar workspace')+ib('close','ws-close','Tutup workspace')+'</div></div><div id="ws-tabs" class="ws-tabs"></div><div id="ws-content" class="ws-content"></div>';
 const grip=document.createElement('div');grip.className='ws-grip';grip.id='ws-grip';grip.tabIndex=0;grip.setAttribute('role','separator');grip.setAttribute('aria-orientation','vertical');grip.setAttribute('aria-label','Ubah lebar workspace');grip.setAttribute('aria-valuemin','30');grip.setAttribute('aria-valuemax','65');grip.setAttribute('aria-valuenow',String(wsWidth));layout.append(grip,host);
 layout.querySelector('[data-act=toggle-context]')?.remove();
 layout.classList.remove('hide-context');layout.classList.toggle('ws-left-collapsed',wsCollapsed);layout.classList.toggle('ws-open',w.open);layout.classList.toggle('ws-left-overlay',wsLeftOverlay&&window.innerWidth<=1100&&w.open);layout.classList.toggle('ws-max',wsMax&&w.open);layout.style.setProperty('--ws-width',wsWidth+'%');return t.innerHTML;
}
function teamPage(){const t=document.createElement('template');t.innerHTML=baseTeamPage();for(const card of t.content.querySelectorAll('.agent-card')){card.querySelector('.agent-foot [data-act=delete-agent]')?.remove();for(const panel of [...card.querySelectorAll('.quota-panel')].slice(1)){const detail=document.createElement('details');detail.className='ws-agent-details';const label=document.createElement('summary');label.textContent=panel.querySelector('.quota-title span')?.textContent||'Pengaturan';detail.append(label);panel.before(detail);detail.append(panel)}}return t.innerHTML;}
function wsApplyLayout(){const l=$('.chat-layout'),w=wsState();if(!l)return;l.classList.toggle('ws-left-collapsed',wsCollapsed);l.classList.toggle('ws-open',w.open);l.classList.toggle('ws-left-overlay',wsLeftOverlay&&window.innerWidth<=1100&&w.open);l.classList.toggle('ws-max',wsMax&&w.open);l.style.setProperty('--ws-width',wsWidth+'%');$('#ws-grip')?.setAttribute('aria-valuenow',String(wsWidth));syncNativeDm();wsSyncNative()}
function wsFileList(w){
 const changed=(job?.changed||[]).map(f=>typeof f==='string'?f:f.path||f.file||'').filter(Boolean),attachments=(messages.get(room)||[]).flatMap(m=>m.files||[]).slice(-18).reverse();
 return '<div class="ws-files"><div class="ws-section-head"><b>'+wt('File proyek','Project files','项目文件')+'</b>'+button(wt('Jelajahi','Browse','浏览'),'ws-files-root','folder','quiet')+'</div>'+
 (changed.length?'<p class="ws-label">'+wt('Perubahan terdeteksi','Detected changes','检测到的更改')+'</p>'+changed.map(f=>button(f,'ws-read-file','file','ws-file-row','data-path="'+e(f)+'"')).join(''):'')+
 (w.fileDir?'<p class="ws-path">'+e(w.fileDir)+'</p>':'')+
 (w.fileRows?w.fileRows.map(f=>button(f.name,f.isDir?'ws-browse':'ws-read-file',f.isDir?'folder':'file','ws-file-row','data-path="'+e(f.path)+'"')).join(''):'')+
 (attachments.length?'<p class="ws-label">'+wt('Lampiran & hasil','Attachments & results','附件与结果')+'</p>'+engine.mediaHtml(attachments):'')+
 (w.loading?'<p class="ws-empty">'+wt('Memuat…','Loading…','加载中…')+'</p>':'')+(w.err?'<p class="ws-error">'+e(w.err)+'</p>':'')+
 (w.file?'<div class="ws-section-head"><b class="ellipsis">'+e(w.file.path)+'</b>'+button(wt('Edit','Edit','编辑'),'edit-file','file','quiet','data-path="'+e(w.file.path)+'"')+'</div><pre class="ws-code">'+e(w.file.content)+'</pre>':'')+
 (!projectPath&&!attachments.length?'<p class="ws-empty">'+wt('Pilih folder proyek untuk melihat file.','Choose a project folder to view files.','选择项目文件夹以查看文件。')+'</p>':'')+'</div>';
}
async function wsLoad(path,dir){if(!dir&&projectPath&&!/^(?:[a-z]:[\\/]|\\\\|\/)/i.test(path))path=projectPath.replace(/[\\/]+$/,'')+'\\'+path;const key=room,w=wsState(key);w.loading=true;w.err='';refreshWorkspace(true);try{if(dir){const r=ok(await api.listFiles(path,key));w.fileRows=r.entries||[];w.fileDir=path;w.file=null}else{const r=ok(await api.readFile(path,key));w.file={path,content:String(r.content??'').slice(0,300000)}}}catch(err){w.err=String(err.message||err)}finally{w.loading=false;if(key===room)refreshWorkspace(true)}}
function wsBrowserMarkup(w){
 const m=w.selectedBrowser||wsLatest(),b=m?.browser||w.browser;if(!b)return '<div class="ws-empty ws-center">'+icon('globe','lg')+'<b>'+wt('Browser belum digunakan','No browser activity yet','尚无浏览器活动')+'</b><p>'+wt('Saat AI membuka halaman, tampilan sesi yang sama muncul di sini.','When AI opens a page, the same session preview appears here.','AI 打开页面时，同一会话预览会显示在这里。')+'</p></div>';
 const d=wsBrowserData(m||{browser:b}),taken=b.status==='Diambil alih pemilik',attrs='data-member="'+e(d.member)+'" data-url="'+e(d.url)+'" data-card="'+e(d.cardId)+'" data-status="'+e(d.status)+'"';
 const safe=/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(String(b.preview||''));
 return '<div class="ws-browserbar">'+icon('globe','sm')+'<span class="ellipsis" title="'+e(b.url||'')+'">'+e(b.address||b.url||'about:blank')+'</span>'+button(wt('Jendela','Window','窗口'),'ws-window','external','quiet',attrs)+'</div><div class="ws-browser-meta"><span>'+e(b.status||'')+'</span><small>'+e(b.step||b.title||'')+'</small></div><div id="ws-browser-host" class="ws-browser-host">'+(safe?'<img class="ws-browser-image" src="'+e(b.preview)+'" alt="Pratinjau sesi browser agent">':'<div class="ws-empty ws-center">'+wt('Menunggu tangkapan browser sebenarnya…','Waiting for an actual browser capture…','等待实际浏览器截图…')+'</div>')+'</div><div class="ws-browser-foot"><small>'+wt('Pratinjau sesi agent · diperbarui oleh engine','Agent session preview · updated by engine','Agent 会话预览 · 由引擎更新')+'</small>'+button(taken||w.dock?wt('Kembalikan','Hand back','交还'):wt('Ambil alih','Take over','接管'),taken||w.dock?'ws-handback':'ws-takeover',taken||w.dock?'check':'monitor','',attrs)+'</div>';
}
function refreshWorkspace(force=false){
 if(currentPage!=='chat'||!$('#ws-content')){wsSyncNative();return}const w=wsState(),l=$('.chat-layout');if(!l)return;if(w.selectedBrowser){const id=wsBrowserData(w.selectedBrowser).cardId;w.selectedBrowser=(messages.get(room)||[]).find(m=>m.browser&&wsBrowserData(m).cardId===id)||w.selectedBrowser;}
 const timeline=$('.ws-activity-summary'),active=Boolean((typingByRoom.get(room)||[]).length||job?.running),stream=$('.messages');
 if(stream){const next=wsTimeline(true);if(next){const temp=document.createElement('template');temp.innerHTML=next;const el=temp.content.firstElementChild;if(timeline){const open=timeline.open;if(timeline.innerHTML!==el.innerHTML){timeline.innerHTML=el.innerHTML;timeline.open=open||active}}else{const bottom=nearBottom(stream);stream.append(el);if(bottom)stream.scrollTop=stream.scrollHeight}}}
 if(!w.open){wsSyncNative();return}
 const latest=wsLatest();if(latest&&!w.selectedBrowser)w.browser=latest.browser;
 const b=w.selectedBrowser?.browser||w.browser||latest?.browser;
 const key=JSON.stringify([room,w.tab,w.pin,w.loading,w.err,w.fileDir,w.fileRows,w.file?.path,w.file?.content,w.dock,w.tab==='browser'?b:null,w.tab==='activity'?[wsEvents.get(room),job?.log]:null,w.tab==='terminal'?wsTerminal.get(room)||state?.terminal:null,w.tab==='files'?[job?.changed,(messages.get(room)||[]).map(m=>m.files?.map(f=>f.id))]:null,w.tab==='info'?[projectName,projectStatus,projectPct,dmContextStates.get(room),roster().map(t=>[t.name,t.status])]:null]);
 if(!force&&key===wsLastRender&&$('#ws-tabs')?.children.length){wsSyncNative();return}wsLastRender=key;
 $('#ws-tabs').innerHTML=[['browser','Browser','globe'],['files',wt('File','Files','文件'),'folder'],['terminal','Terminal','activity'],['activity',wt('Aktivitas','Activity','活动'),'history'],['info','Info','team']].map(([id,label,i])=>'<button class="ws-tab '+(w.tab===id?'on':'')+'" data-act="ws-tab" data-tab="'+id+'" aria-pressed="'+(w.tab===id)+'">'+icon(i,'sm')+e(label)+'</button>').join('');
 const c=$('#ws-content');
 if(w.tab==='browser')c.innerHTML=wsBrowserMarkup(w);
 else if(w.tab==='files')c.innerHTML=wsFileList(w);
 else if(w.tab==='terminal')c.innerHTML='<div class="ws-section-head"><b>Terminal</b>'+button(wt('Hentikan','Stop','停止'),'activity-stop','stop','quiet')+'</div><pre class="ws-terminal">'+e(wsTerminal.get(room)||state?.terminal||wt('Belum ada output terminal.','No terminal output yet.','尚无终端输出。'))+'</pre>';
 else if(w.tab==='activity')c.innerHTML=wsTimeline(false)||'<p class="ws-empty">'+wt('Belum ada aktivitas.','No activity yet.','暂无活动。')+'</p>';
 else c.innerHTML='<div class="ws-info">'+($('.ws-info-cache')?.innerHTML||'')+'<div class="ws-section-head"><b>Workspace</b><button data-act="ws-auto" class="btn quiet">'+(wsAuto?'Auto-open: ON':'Auto-open: OFF')+'</button></div></div>';
 if(w.tab==='terminal'){const o=$('.ws-terminal');if(o)o.scrollTop=o.scrollHeight}
 const pin=$('[data-act=ws-pin]');if(pin){pin.classList.toggle('on',w.pin);pin.setAttribute('aria-pressed',String(w.pin))}translateUi(c);wsSyncNative();
}
async function wsSyncNative(){
 if(wsNativeBusy)return;const w=wsState(),host=$('#ws-browser-host');let desired=null;
 if(currentPage==='chat'&&w.open&&w.tab==='browser'&&w.dock&&host&&!$('#dialog')?.open&&!document.hidden){const r=host.getBoundingClientRect(),s=window.devicePixelRatio||1;if(r.width>=120&&r.height>=100)desired={...w.dock,rect:{x:Math.max(0,Math.round(r.left*s)),y:Math.max(0,Math.round(r.top*s)),width:Math.round(r.width*s),height:Math.round(r.height*s)}}}
 const key=JSON.stringify(desired);if(key===wsNativeKey){if(desired&&wsNativeApplied)host?.classList.add('ws-docked');return}wsNativeBusy=true;
 try{if(wsNativeApplied&&(!desired||desired.room!==wsNativeApplied.room||desired.member!==wsNativeApplied.member)){await api.dockBrowser({...wsNativeApplied,rect:null});wsNativeApplied=null}
 if(desired){const r=await api.dockBrowser(desired);if(r?.ok){wsNativeApplied=desired;host?.classList.add('ws-docked')}else{w.dock=null;wsNativeApplied=null;notify((r?.error||'Browser dock unavailable')+' — gunakan Jendela atau Kembalikan.')}}wsNativeKey=key}
 catch(err){w.dock=null;notify(String(err.message||err))}finally{wsNativeBusy=false}
}
function wsTools(){modal(wt('Alat workspace','Workspace tools','工作区工具'),'<div class="ws-tool-list">'+[['dashboard','Ringkasan'],['canvas','Design Studio'],['terminal','Aktivitas']].map(([id,label])=>'<button class="btn" data-act="ws-go-tool" data-page="'+id+'">'+e(label)+'</button>').join('')+'</div>',button('Tutup','close-modal'))}
async function wsAct(name,el){const w=wsState();switch(name){
 case 'ws-collapse':if(window.innerWidth<=1100&&w.open){wsLeftOverlay=!wsLeftOverlay;wsApplyLayout();return}wsCollapsed=!wsCollapsed;localStorage.setItem('synera-layout-left',wsCollapsed?'collapsed':'expanded');wsApplyLayout();return;
 case 'ws-toggle':if(currentPage!=='chat'){go('chat');wsState().open=true}else w.open=!w.open;wsMax=false;wsApplyLayout();refreshWorkspace(true);return;
 case 'ws-close':w.open=false;wsMax=false;wsApplyLayout();return;
 case 'ws-max':wsMax=!wsMax;wsApplyLayout();return;
 case 'ws-pin':w.pin=!w.pin;refreshWorkspace(true);return;
 case 'ws-auto':wsAuto=!wsAuto;localStorage.setItem('synera-layout-auto',String(wsAuto));refreshWorkspace(true);return;
 case 'ws-tab':w.tab=el.dataset.tab;wsLastRender='';refreshWorkspace(true);return;
 case 'ws-tools':wsTools();return;
 case 'ws-go-tool':closeModal();go(el.dataset.page);return;
 case 'ws-browser-card':{const m=(messages.get(room)||[]).find(m=>m.browser&&wsBrowserData(m).cardId===el.dataset.card);w.selectedBrowser=m||null;wsSelect('browser');return}
 case 'ws-takeover':case 'ws-handback':case 'ws-window':{const d={room,member:el.dataset.member,url:el.dataset.url,cardId:el.dataset.card,status:el.dataset.status};if(name==='ws-takeover'){const r=await api.takeDockBrowser(d);if(!r?.ok)throw Error(r?.error||'Browser tidak tersedia');w.dock=d;wsNativeKey='';w.selectedBrowser=null}else{w.dock=null;await wsSyncNative();if(name==='ws-handback')ok(await api.handBackSyneraBrowser(d));else ok(await api.openSyneraBrowser(d))}refreshWorkspace(true);return}
 case 'ws-files-root':if(!projectPath)throw Error('Pilih folder proyek dahulu');await wsLoad(projectPath,true);return;
 case 'ws-browse':await wsLoad(el.dataset.path,true);return;
 case 'ws-read-file':await wsLoad(el.dataset.path,false);return;
}}
document.addEventListener('click',ev=>{const el=ev.target.closest('#app [data-act^="ws-"]');if(!el)return;ev.preventDefault();ev.stopImmediatePropagation();wsAct(el.dataset.act,el).catch(err=>notify(err.message||String(err)))},true);
let wsDragging=false,wsLeftOverlay=false;
document.addEventListener('pointerdown',ev=>{if(ev.target.id!=='ws-grip')return;wsDragging=true;ev.target.setPointerCapture(ev.pointerId);ev.preventDefault()});
document.addEventListener('pointermove',ev=>{if(!wsDragging)return;const l=$('.chat-layout');if(!l)return;const r=l.getBoundingClientRect();wsWidth=Math.max(30,Math.min(65,Math.round((r.right-ev.clientX)/r.width*100)));wsApplyLayout()});
document.addEventListener('pointerup',()=>{if(wsDragging){wsDragging=false;localStorage.setItem('synera-layout-width',String(wsWidth));wsSyncNative()}});
document.addEventListener('pointercancel',()=>{wsDragging=false});
document.addEventListener('keydown',ev=>{if(ev.target.id==='ws-grip'&&['ArrowLeft','ArrowRight'].includes(ev.key)){ev.preventDefault();wsWidth=Math.max(30,Math.min(65,wsWidth+(ev.key==='ArrowLeft'?2:-2)));localStorage.setItem('synera-layout-width',String(wsWidth));wsApplyLayout()}});
setInterval(()=>refreshWorkspace(),350);
window.addEventListener('resize',()=>{wsApplyLayout();wsSyncNative()});document.addEventListener('visibilitychange',wsSyncNative);
syncState();shell();previousKey=signature();setInterval(()=>{updateView();syncNativeDm()},500);refreshUpdate();setInterval(refreshUpdate,30*60*1000);window.syneraUI={go,updateView};
