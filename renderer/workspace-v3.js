'use strict';
// Production presentation layer for the approved SYNERA V2 design.
// The existing Tauri/Node engine remains authoritative; no fixture, mock timer or invented output.
const V3PAGES=[['chat','Percakapan','chat'],['dashboard','Ringkasan','home'],['project','Proyek','folder'],['team','Anggota','users'],['canvas','Design Studio','design'],['skills','Skill','skill'],['terminal','Aktivitas','activity'],['settings','Setelan','settings']];
const v3I=n=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(v3Paths[n]||v3Paths.file)+'</svg>';
const v3Ib=(i,a,t)=>'<button type="button" class="iconbtn" data-act="'+e(a)+'" title="'+e(t)+'" aria-label="'+e(t)+'">'+v3I(i)+'</button>';
const v3B=(s,a,i='',cls='',attrs='')=>'<button type="button" class="btn '+e(cls)+'" data-act="'+e(a)+'" '+attrs+'>'+(i?v3I(i):'')+'<span>'+e(s)+'</span></button>';
const v3Tag=(s,good=false)=>'<span class="tag '+(good?'ok':'')+'">'+e(s)+'</span>';
const v3Head=(t,d,a='')=>'<div class="head"><div><h1>'+e(t)+'</h1><p>'+e(d)+'</p></div><div class="actions">'+a+'</div></div>';
const v3Section=(t,c,a='')=>'<section class="section"><div class="sectionhead"><h2>'+e(t)+'</h2>'+a+'</div>'+c+'</section>';
const v3Valid=k=>Boolean(k&&(groups.some(g=>g.id===k)||team.some(t=>t.dmRoom===k)));
let v3CompletedRevision=0;
const v3Runs=new Map(),v3Completed=new Map(),v3Work=new Map(),v3Seen=new Set(),v3DetailOpen=new Set();
let v3SkillsOpen=false,v3SkillPage=0,v3SkillsLoaded=false,v3SkillInstallOpen=false;
const V3_SKILL_PAGE_SIZE=50;
function v3Duration(seconds){const n=Math.max(0,Math.floor(Number(seconds)||0));if(n<60)return n+'s';const h=Math.floor(n/3600),m=Math.floor(n/60)%60,sec=n%60;return (h?h+'h ':'')+(m||h?m+'m ':'')+sec+'s';}
let v3SidebarKey='',v3SkillFilter='',v3ActivityFilter='',v3ActivityMember='',v3NavSearch='',v3LastLive='';
wsCollapsed=localStorage.getItem('synera-layout-left-v3')==='collapsed';
function v3StatusLabel(stage,raw,name=''){
 let s=String(raw||'').trim();
 if(stage==='waking'||stage==='reconnecting')return trText(s)||wt('Mengaktifkan koneksi…','Reconnecting…','正在重新连接…');
 if(stage==='provider-work')return trText(s)||wt('Sedang bekerja…','Working…','工作中…');if(stage==='sending')return wt('Menunggu konfirmasi pengiriman…','Waiting for send confirmation…','等待发送确认…');
 if(['ready','generating'].includes(stage)||/sedang mengetik/i.test(s))return name?name+' '+wt('sedang mengetik…','is typing…','正在输入…'):wt('Sedang mengetik…','Typing…','输入中…');
 if(name&&s.toLowerCase().startsWith(name.toLowerCase()+' '))s=s.slice(name.length).trim();
 if(!s||/^(ready|generating|sedang mengetik|sedang mengetik…|sedang mengetik\.\.\.)$/i.test(s)){
  return ({queued:wt('Menunggu giliran…','Waiting in queue…','排队等待中…'),media:wt('Membuat media…','Generating media…','正在生成媒体…'),downloading:wt('Mengunduh hasil…','Downloading result…','正在下载结果…'),work:wt('Menyiapkan pekerjaan…','Preparing work…','正在准备工作…')})[stage]||wt('Menyiapkan jawaban…','Preparing response…','正在准备回复…');
 }
 const toolStatus=s.match(/^(?:alat lokal|hasil alat)\s+([a-z0-9_-]+)(?:\s+(.*))?$/i);
 if(toolStatus){const raw=v3ToolLabel(toolStatus[1])[0],label=name?name+' '+wt('sedang ','is ','正在 ')+raw.replace(/^./,c=>c.toLowerCase()):raw;return label+(toolStatus[2]?' · '+toolStatus[2].slice(0,110):'')}
 return v3WorkPhrase(s,name)||trText(s.slice(0,180));
}
// Plain words for what a member is doing right now.
function v3WorkPhrase(s,name){
 const P=[[/^Design Studio:\s*(?:queued|planned)/i,'menunggu giliran mendesain…','is waiting for a turn to design…'],[/^Design Studio:\s*paused/i,'menjeda desain','paused the design'],[/^Design Studio:\s*(?:planning|menyusun)/i,'sedang menyusun rencana desain…','is planning the design…'],[/^Design Studio:\s*(?:review|check|memeriksa)/i,'sedang memeriksa desain…','is reviewing the design…'],[/^Design Studio:/i,'sedang mendesain…','is designing…'],
  [/^mesin SYNERA berjalan/i,'sedang mengerjakan tugas…','is working on the task…'],[/^memeriksa hasil tim/i,'sedang memeriksa hasil tim…','is checking the team results…'],[/^menyiapkan pembagian tugas/i,'sedang menyusun rencana kerja…','is planning the work…'],[/^menilai bukti pekerjaan/i,'sedang menilai hasil pekerjaan…','is judging the results…'],[/^bagian selesai/i,'sudah selesai, menunggu anggota lain…','is done, waiting for the others…'],[/^pengawas mengingatkan/i,'masih bekerja…','is still working…'],[/^terhalang/i,'terhalang, sedang dicarikan jalan…','is blocked, looking for a way forward…']];
 for(const [re,id,en] of P)if(re.test(s))return (name?name+' ':'')+wt(id,en);
 return '';
}
function v3ToolLabel(tool){
 const t=String(tool||'').toLowerCase();
 if(/browser/.test(t))return [wt('Menggunakan browser','Using browser','使用浏览器'),'globe','browser'];
 if(/list|tree|find_files|search_files/.test(t))return [wt('Memeriksa folder','Inspecting folder','检查文件夹'),'folder','files'];
 if(/read|open_file/.test(t))return [wt('Membaca file','Reading file','读取文件'),'file','files'];
 if(/write|edit|patch|create_file/.test(t))return [wt('Memperbarui file','Updating file','更新文件'),'code','files'];
 if(/shell|command|script|terminal|exec|preview/.test(t))return [wt('Menjalankan perintah','Running command','运行命令'),'terminal','terminal'];
 if(/test|check|screenshot|review/.test(t))return [wt('Melakukan pemeriksaan','Running verification','运行验证'),'shield','activity'];
 if(/design/.test(t))return [wt('Memperbarui desain','Updating design','更新设计'),'design','activity'];
 if(/git/.test(t))return [wt('Memeriksa Git','Checking Git','检查 Git'),'code','activity'];
 return [wt('Menjalankan alat','Running tool','运行工具')+' · '+String(tool||'').slice(0,80),'skill','activity'];
}
function v3Run(k,name,id,kind='chat'){
 const key=k+'|'+name+'|'+String(id||'');
 if(!v3Runs.has(key)){
  v3Runs.set(key,{key,room:k,name,id:String(id||''),kind,start:Date.now(),last:Date.now(),status:'running',label:wt('Menyiapkan jawaban…','Preparing response…','正在准备回复…'),steps:[],partial:''});
  if(v3Runs.size>200){for(const [a,r] of v3Runs){if(r.status!=='running'){v3Runs.delete(a);if(v3Runs.size<=150)break}}}
 }
 return v3Runs.get(key);
}
function v3Typing(v){
 if(!v3Valid(v?.thread)||!v.name||!team.some(t=>t.name===v.name))return;
 const k=v.thread,id=String(v.jobId||''),stage=String(v.stage||'ready'),key=k+'|'+v.name+'|'+id;
 let r=v3Runs.get(key);
 if(stage==='done'){if(r&&r.kind==='chat'){r.status='waiting-result';r.last=Date.now();v3RefreshLive()}else if(r){r.status='ended';r.last=Date.now();v3RefreshLive()}return}
 if(v3Seen.has(key))return;
 r=v3Run(k,v.name,id,stage==='work'?'work':'chat');r.last=Date.now();r.status=stage==='queued'?'queued':'running';
 r.label=v3StatusLabel(stage,v.statusText,v.name);r.stage=stage;r.rawStatus=v.statusText;
 // Generic provider statuses are intentionally not retained as "thinking history".
 if(stage==='media'||stage==='downloading')r.media=true;
 v3RefreshLive();
}
function v3WorkStatus(v){
 if(!v3Valid(v?.room)||!v.job?.id)return;
 const j=v.job,k=v.room,key=k+'|'+j.id;let w=v3Work.get(key);
 if(!w&&j.status==='running'){w={room:k,id:j.id,start:Date.now(),last:Date.now(),status:'running',steps:[],label:wt('Menjalankan pekerjaan proyek…','Running project task…','正在运行项目任务…')};v3Work.set(key,w);wsState(k).dismissed=false}
 if(!w)return;
 w.status=j.status;w.last=Date.now();w.label=String(j.note||'').slice(0,180)||w.label;
 if(['completed','blocked','cancelled','paused'].includes(j.status)){w.end=Date.now();for(const r of v3Runs.values())if(r.room===k&&r.kind==='work'){r.status='ended';r.last=Date.now()}}
 if(v3Work.size>100){for(const [x,vv] of v3Work){if(vv.status!=='running'){v3Work.delete(x);if(v3Work.size<80)break}}}
 v3RefreshLive();
}
function v3Tool(v){
 if(!v3Valid(v?.room)||!v.jobId||!v.name||!team.some(t=>t.name===v.name)||!['start','result'].includes(v.phase))return;
 const key=v.room+'|'+v.jobId;let w=v3Work.get(key);
 if(!w){w={room:v.room,id:v.jobId,start:Date.now(),last:Date.now(),status:'running',steps:[],label:''};v3Work.set(key,w)}
 const [label,ico,tab]=v3ToolLabel(v.tool),detail=String(v.path||'').slice(0,240);
 const r=v3Run(v.room,v.name,'work-'+v.name,'work');r.last=Date.now();r.status='running';r.label=label+(detail?' · '+detail:'');
 let step=w.steps.find(s=>s.id===v.toolId&&s.name===v.name);
 if(!step){step={id:String(v.toolId||''),name:v.name,label,ico,tab,tool:String(v.tool||''),detail,at:Date.now(),status:'running'};w.steps.push(step);r.steps.push(step)}
 if(v.phase==='result'){step.status=v.ok===false?'failed':'done';step.end=Date.now();if(detail)step.detail=detail}
 if(w.steps.length>100)w.steps.splice(0,w.steps.length-100);
 if(r.steps.length>50)r.steps.splice(0,r.steps.length-50);
 w.last=Date.now();w.label=label;wsEvent(v.room,v.name,v.tool,label+(detail?' · '+detail:''),String(v.jobId),step.status);
 const s=wsState(v.room),selected=v.room===room&&currentPage==='chat';
 if(selected&&wsAuto&&!s.pin&&!s.dismissed){
  if(tab==='terminal'&&v.phase==='start')wsSelect('terminal',true);
 }
 v3RefreshLive();
}
function v3Partial(v){
 if(!v3Valid(v?.thread)||!v.name||!v.jobId||!team.some(t=>t.name===v.name))return;
 const key=v.thread+'|'+v.name+'|'+v.jobId;if(v3Seen.has(key))return;
 const r=v3Runs.get(key);if(!r||r.kind!=='chat'||!['running','waiting-result'].includes(r.status))return;
 r.partial=String(v.text||'').slice(0,180000);r.last=Date.now();v3RefreshLive();
}
function v3Reply(v){
 const k=v?.thread,a=v?.reply;if(!v3Valid(k)||!a||a.browser||a.kind==='browser-progress')return;
 if(a.kind==='work-log'){
  if(a.workJobId&&['completed','blocked','cancelled','paused'].includes(a.workStatus)){
   const w=v3Work.get(k+'|'+a.workJobId);if(w?.steps.length&&a.id)v3Completed.set(a.id,{steps:w.steps.slice(),seconds:Math.max(1,Math.round(((w.end||Date.now())-w.start)/1000)),status:a.workStatus});
  }return;
 }
 const key=k+'|'+String(a.name||'')+'|'+String(a.jobId||a.id||'');let r=v3Runs.get(key);
 if(!r&&!a.jobId)r=[...v3Runs.values()].reverse().find(x=>x.room===k&&x.name===a.name&&x.kind==='chat'&&['running','queued','waiting-result'].includes(x.status));
 if(r){r.status='ended';r.partial='';r.last=Date.now();v3Seen.add(r.key);if(r.steps.length&&a.id)v3Completed.set(a.id,{steps:r.steps.slice(),seconds:Math.max(1,Math.round((Date.now()-r.start)/1000)),status:a.ok===false?'failed':'completed'})}
 v3Seen.add(key);if(v3Seen.size>4000)v3Seen.delete(v3Seen.values().next().value);
 if(v3Completed.size>250)v3Completed.delete(v3Completed.keys().next().value);v3CompletedRevision++;
 v3RefreshLive();
}
api.onWorkTool?.(v3Tool);
api.onChatPartial?.(v3Partial);
function v3StepMarkup(s){
 const ico=s.status==='done'?'check':s.status==='failed'?'shield':s.ico||'activity';
 return '<div class="step v-tool"><span class="v-tool-icon">'+(s.status==='running'?'<i class="spinner"></i>':v3I(ico))+'</span><div><b>'+e(s.label||'')+'</b>'+(s.detail?'<small>'+e(s.detail)+'</small>':'')+(s.name?'<small>'+e(s.name)+'</small>':'')+'</div>'+(s.status==='failed'?'<small class="v3-failed">'+wt('Gagal','Failed','失败')+'</small>':'')+'</div>';
}
function v3Summary(record,key){
 if(!record?.steps?.length)return '';
 const state=record.status==='completed'?wt('Aktivitas selesai','Activity completed','活动已完成'):record.status==='paused'?wt('Pekerjaan dijeda','Work paused','工作已暂停'):record.status==='cancelled'?wt('Pekerjaan dihentikan','Work cancelled','工作已取消'):wt('Aktivitas perlu diperiksa','Activity needs review','活动需要审查');
 return '<details class="reason v-reason" data-v3-detail="'+e(key)+'" '+(v3DetailOpen.has(key)?'open':'')+'><summary>'+v3I('clock')+'<span>'+e(state)+' · '+v3Duration(record.seconds)+'</span><span class="chev">'+v3I('chev')+'</span></summary><div class="steps">'+record.steps.map(v3StepMarkup).join('')+'</div></details>';
}
function v3Avatar(t,small=false){
 const color=/^#[0-9a-fA-F]{3,8}$/.test(String(t?.color||''))?t.color:'#60766b';
 const photo=validPhoto(t?.photo)?'<img class="avatar-photo" src="'+e(t.photo)+'" alt="">':e(String(t?.name||'S').slice(0,1).toUpperCase());
 return '<span class="avatar '+(small?'tiny':'')+'" style="background:'+e(color)+'">'+photo+'</span>';
}
function v3AgentAvatar(t){return t?.id?'<button type="button" class="v3-avatar-btn" data-act="account-info" data-id="'+e(t.id)+'" title="'+e(t.name)+'">'+v3Avatar(t)+'</button>':v3Avatar(t)}
// Engine messages are never chat bubbles: see system-notice.js for the levels.
const v3NoticeView=m=>window.SYNERA_NOTICE.view(m,{lang:uiLang,members:team.map(t=>t.name),translate:trText});
function v3NoticeAction(v,m){
 const t=team.find(x=>x.name===v.member);
 if(v.action==='folder')return v3B(wt('Pilih folder','Choose folder','选择文件夹'),'v3-notice-folder','folder','quiet');
 if(!t||!v.action)return '';
 const label=v.action==='login'?wt('Login ','Sign in ','登录 ')+t.name:v.action==='draft'?wt('Buka draf ','Open draft of ','打开草稿：')+t.name:wt('Buka chat ','Open chat of ','打开聊天：')+t.name;
 return v3B(label,v.action==='login'?'open-account':'v3-notice-chat','globe','quiet','data-id="'+e(t.id)+'" data-task="'+(m.workJobId||m.kind==='work-log'?'1':'')+'"');
}
function v3NoticeMarkup(m){
 const v=v3NoticeView(m);if(!v)return null;if(v.level==='progress')return '';
 const ico=v.level==='done'?'check':v.level==='answer'?'activity':'shield',key='notice:'+(m.historyId||'');
 return '<div class="v3-notice '+v.level+'" data-msg="'+e(m.historyId||'')+'" role="status">'+v3I(ico)+'<div class="v3-notice-body"><p data-user-content>'+e(v.text)+'</p>'+(v.detail?'<details data-v3-detail="'+e(key)+'" '+(v3DetailOpen.has(key)?'open':'')+'><summary>'+wt('Lihat rincian','Show details','显示详情')+'</summary><p data-user-content>'+e(v.detail)+'</p></details>':'')+'</div>'+v3NoticeAction(v,m)+'<small class="v3-time">'+e(m.time||'')+'</small></div>';
}
// Shown only while no member line is visible, so running work is never silent.
function v3ProgressLine(){
 const list=messages.get(room)||[];
 for(let i=list.length-1;i>=0&&i>list.length-12;i--){
  const m=list[i];if(m.sender==='me')break;const v=v3NoticeView(m);if(!v)continue;
  if(v.level!=='progress'||!m.ts||Date.now()-m.ts>(job?.status==='running'?900000:90000))break;
  return '<div class="v3-progress" data-live="system-progress"><span class="spinner"></span><span data-user-content>'+e(v.text)+'</span></div>';
 }
 if(job?.status!=='running')return '';
 return '<div class="v3-progress" data-live="system-progress"><span class="spinner"></span><span>'+wt('Sedang memeriksa dan menyiapkan hasil…','Checking and preparing the result…','正在检查并准备结果…')+'</span></div>';
}
// Pictures of a saved artboard: says what it shows, in the app language.
function v3ShotText(s){
 const b=String(s.board||'').slice(0,120),lead={progress:wt('Progres desain','Design progress','设计进度'),done:wt('Hasil desain','Design result','设计结果'),revision:wt('Hasil revisi desain','Revised design','修订后的设计'),agent:wt('Progres desain','Design progress','设计进度'),owner:wt('Desain dari Design Studio','Design from Design Studio','来自 Design Studio 的设计')}[s.reason]||wt('Desain','Design','设计');
 return lead+': '+b+(s.note?'\n'+s.note:'');
}
// Shown only when the agent proved that it opened the picture.
function v3VisionBadge(v){
 if(!v||!(v.boards>0))return '';
 return '<p class="v3-seen">'+v3SeenIcon+e(wt('Sudah melihat gambar desain, revisi ','Looked at the design picture, revision ','已查看设计图片，修订 ')+Number(v.revision||0))+(v.findings?' · '+Number(v.findings)+' '+e(wt('temuan','findings','条发现')):'')+'</p>';
}
const v3SeenIcon='<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
function messageMarkup(m){
 const notice=v3NoticeMarkup(m);if(notice!==null)return notice;
 const self=m.sender==='me',t=self?{name:wt('Anda','You','你'),color:'#667285'}:getAgent(m.sender)||team.find(x=>x.name===m.name)||{name:m.name||'SYNERA',color:'#60766b',role:m.kind==='error'?wt('Sistem','System','系统'):''};
 const geminiChrome=!self&&String(t.provider||t.service||'').toLowerCase()==='gemini'&&(m.files||[]).some(f=>f.kind==='image')&&String(m.text||'').trim()&&String(m.text).split(/\r?\n/).filter(x=>x.trim()).every(x=>/^(?:(?:Gemini said:?|You can also:|Gemini berkata:?|Anda juga dapat:|Your image is ready[.!]?|Edit|Download|Unduh|Image created|Gambar dibuat|Gambar Anda siap[.!]?)\s*)+$/i.test(x.trim()));const display=geminiChrome?'':m.designShot?v3ShotText(m.designShot):self?m.text||'':window.SYNERA_NOTICE.report(m.text||'',{lang:uiLang,members:team.map(x=>x.name)});
 const content=engine.richText(display)+(m.image?'<img class="chat-img" src="'+e(m.image)+'" alt="Gambar" loading="lazy" decoding="async">':'')+engine.mediaHtml(m.files)+(m.warnings||[]).map(w=>'<p class="screen-note">'+e(w)+'</p>').join('')+(self?'':v3VisionBadge(m.designVision));
 if(self)return '<article class="msg self userline" data-msg="'+e(m.historyId||'')+'"><div class="userbubble"><div class="reply" data-user-content>'+content+'</div><small class="v3-time">'+(m.taskMode?e(m.taskMode==='read-only'?wt('Tugas file: hanya baca','File task: read only','文件任务：只读'):wt('Tugas file: boleh mengubah','File task: may edit','文件任务：可编辑'))+' · ':'')+e(m.time||'')+'</small></div></article>';
 const key=String(m.replyId||m.historyId||''),record=v3Completed.get(key),err=m.kind==='error';
 return '<article class="msg answer '+(err?'v3-error-answer':'')+'" data-msg="'+e(m.historyId||'')+'">'+v3AgentAvatar(t)+'<div class="answerbody"><div class="byline">'+(t.id?'<button type="button" class="profile-name" data-act="account-info" data-id="'+e(t.id)+'">'+e(t.name)+'</button>':'<b>'+e(t.name)+'</b>')+(t.role?'<small>'+e(t.role)+'</small>':'')+'<small class="v3-time">'+e(m.time||'')+'</small></div>'+(m.browser?'':v3Summary(record,'reply:'+key))+'<div class="reply" '+(m.browser?'':'data-user-content')+'>'+(m.browser?browserCardMarkup(m):content)+'</div>'+(m.browser?'':display?'<div class="answeractions">'+v3Ib('copy','v3-copy','Salin jawaban').replace('data-act="v3-copy"','data-act="v3-copy" data-message="'+e(m.historyId||'')+'"')+'</div>':'')+'</div></article>';
}
function v3LiveMarkup(){
 const now=Date.now(),out=[],received=chatProjection?.jobIds||new Set(),active=[...v3Runs.values()].filter(r=>r.room===room&&!received.has(r.id)&&['running','queued','waiting-result'].includes(r.status)&&now-r.last<(r.status==='waiting-result'?15000:130000));
 // Existing engine state is authoritative on startup/reconnect; one status per member.
 const snapshot=engine.snapshot?.(),raw=snapshot?.typingState?.[room]||[];
 for(const m of raw){if(!m.name||received.has(m.jobId)||active.some(r=>r.name===m.name))continue;active.push({key:room+'|fallback|'+m.name,name:m.name,start:m.at||now,last:m.at||now,label:v3StatusLabel(m.stage,m.statusText,m.name),status:m.stage==='queued'?'queued':'running',steps:[],partial:''})}
 const seen=new Set();
 for(const r of active.reverse()){
  if(seen.has(r.name))continue;seen.add(r.name);
  const t=team.find(x=>x.name===r.name)||{name:r.name,color:'#60766b',role:''},dt=Math.max(0,Math.floor((now-r.start)/1000)),detailKey='active:'+r.key;
  const currentLabel=r.stage?v3StatusLabel(r.stage,r.rawStatus,r.name):trText(r.label);const simple=/sedang mengetik|is typing/i.test(currentLabel||'');const summary='<span class="spinner"></span><span>'+e(currentLabel||wt('Menyiapkan jawaban…','Preparing response…','正在准备回复…'))+'</span>'+(simple?'':'<small class="v3-elapsed" data-start="'+Number(r.start||now)+'">'+v3Duration(dt)+'</small>');
  out.push('<article class="answer v3-live-answer" data-live="'+e(r.key)+'">'+v3AgentAvatar(t)+'<div class="answerbody"><div class="byline"><b>'+e(t.name)+'</b><small>'+e(t.role||'')+'</small></div>'+(r.steps?.length?'<details class="reason v-reason v3-live-reason" data-v3-detail="'+e(detailKey)+'" '+(v3DetailOpen.has(detailKey)?'open':'')+'><summary>'+summary+'<span class="chev">'+v3I('chev')+'</span></summary><div class="steps">'+r.steps.slice(-12).map(v3StepMarkup).join('')+'</div></details>':'<div class="typinglabel">'+summary+'</div>')+(r.partial?'<div class="reply v-stream" data-user-content>'+engine.richText(r.partial)+'<span class="v-caret"></span></div>':'')+'</div></article>');
 }
 return out.join('')||v3ProgressLine();
}
// Virtual history: estimated heights plus measured rows, viewport and overscan.
// Full conversation data stays in the model; only the visible range gets DOM.
const v3VirtualRooms=new Map(),v3ComposerState=new Map(),v3ArchivePageSize=40;
let v3VirtualFrame=0,v3VirtualTarget=null,v3VirtualObserver=null,v3VirtualObserved=null;
const v3Estimate=112,v3Overscan=900,v3MaxRows=80;
function v3RoomVirtual(key,list){
 let v=v3VirtualRooms.get(key);
 if(!v){v={source:null,list:[],heights:new Map(),prefix:[0],keys:[],width:0};v3VirtualRooms.set(key,v);if(v3VirtualRooms.size>12)v3VirtualRooms.delete(v3VirtualRooms.keys().next().value);}
 if(v.source!==list){v.source=list;v.list=list.filter(m=>!window.SYNERA_NOTICE?.isSystem(m)||v3NoticeView(m)?.level!=='progress');v.keys=v.list.map((m,i)=>m.historyId||'index-'+i);const valid=new Set(v.keys);for(const id of v.heights.keys())if(!valid.has(id))v.heights.delete(id);v3Prefix(v);}
 return v;
}
function v3Prefix(v){const p=[0];for(const k of v.keys)p.push(p.at(-1)+(v.heights.get(k)??v3Estimate));v.prefix=p;}
function v3Find(p,y){let a=0,b=p.length-1;while(a<b){const m=(a+b+1)>>1;if(p[m]<=y)a=m;else b=m-1;}return Math.min(a,Math.max(0,p.length-2));}
function v3Offset(stream,host){return host?host.getBoundingClientRect().top-stream.getBoundingClientRect().top+stream.scrollTop:60;}
function v3Range(v,top,view,bottom){
 const n=v.keys.length,total=v.prefix[n]||0;if(!n)return [0,0];
 const y=bottom?Math.max(0,total-view):Math.max(0,top),start=v3Find(v.prefix,Math.max(0,y-v3Overscan));
 let end=Math.min(n,v3Find(v.prefix,y+view+v3Overscan)+1);
 // Zero-height system notices cannot create an unbounded mounted range.
 if(end-start>v3MaxRows){if(bottom)return [Math.max(0,n-v3MaxRows),n];end=start+v3MaxRows;}
 return bottom?[Math.max(start,n-v3MaxRows),n]:[start,end];
}
function v3VirtualContent(v,list,start,end){list=v.list;
 return '<div id="v3-virtual-top" class="v3-virtual-spacer" aria-hidden="true" style="height:'+v.prefix[start]+'px"></div>'+
 list.slice(start,end).map((m,i)=>'<div class="v3-virtual-row" data-vrow="'+e(v.keys[start+i])+'" data-vindex="'+(start+i)+'">'+messageMarkup(m)+'</div>').join('')+
 '<div id="v3-virtual-bottom" class="v3-virtual-spacer" aria-hidden="true" style="height:'+Math.max(0,v.prefix[list.length]-v.prefix[end])+'px"></div>';
}
function v3VirtualMarkup(list){
 const v=v3RoomVirtual(room,list),stream=$('.messages'),same=stream?.dataset.room===room,st=scrollByRoom.get(room);
 const top=same?stream.scrollTop-v3Offset(stream,stream.querySelector('.v3-virtual-list')):(st?.top||0)-60,view=same?stream.clientHeight:Math.max(300,window.innerHeight-250),bottom=same?nearBottom(stream):!st||st.bottom;
 const [start,end]=v3Range(v,top,view,bottom);
 return '<div class="v3-virtual-list" data-total="'+list.length+'" data-start="'+start+'" data-end="'+end+'">'+v3VirtualContent(v,list,start,end)+'</div>';
}
function v3ScrollAnchor(stream){
 const host=stream.querySelector('.v3-virtual-list');if(!host)return null;
 const v=v3VirtualRooms.get(stream.dataset.room);if(!v?.keys.length)return null;
 const y=stream.scrollTop-v3Offset(stream,host);if(y<0)return null;const i=v3Find(v.prefix,y);
 return {id:v.keys[i],index:i,delta:y-v.prefix[i]};
}
function v3RestoreAnchor(stream,st){
 const v=v3VirtualRooms.get(stream.dataset.room),host=stream.querySelector('.v3-virtual-list');
 if(!v||!host||!st.anchor)return st.top;
 let i=v.keys.indexOf(st.anchor.id);if(i<0)i=Math.min(st.anchor.index,v.keys.length-1);
 return i<0?st.top:v3Offset(stream,host)+v.prefix[i]+Math.min(st.anchor.delta,Math.max(0,v.prefix[i+1]-v.prefix[i]));
}
function v3ObserveVirtual(stream,host){
 if(v3VirtualObserved!==host){v3VirtualObserver?.disconnect();v3VirtualObserved=host;v3VirtualObserver=new ResizeObserver(()=>{if(host.isConnected)v3ScheduleVirtual(stream);});}
 v3VirtualObserver.disconnect();v3VirtualObserver.observe(stream);for(const row of host.querySelectorAll('.v3-virtual-row'))v3VirtualObserver.observe(row);
}
function v3PauseOutsideViewport(stream){const bounds=stream.getBoundingClientRect();for(const video of stream.querySelectorAll('video')){const rect=video.getBoundingClientRect();if(!video.paused&&(rect.bottom<=bounds.top||rect.top>=bounds.bottom))video.pause();}}
function v3RefreshVirtual(stream){
 if(!stream?.isConnected||currentPage!=='chat'||stream.dataset.room!==room||document.hidden)return;
 const host=stream.querySelector('.v3-virtual-list');if(!host)return;
 const list=messages.get(room)||[],v=v3RoomVirtual(room,list),bottom=nearBottom(stream),anchor=v3ScrollAnchor(stream),offset=v3Offset(stream,host),width=host.clientWidth;
 let dirty=false;
 if(v.width&&Math.abs(v.width-width)>16){v.heights.clear();dirty=true;}v.width=width;
 for(const row of host.querySelectorAll('.v3-virtual-row')){const h=Math.max(0,row.getBoundingClientRect().height),key=row.dataset.vrow;if(Math.abs((v.heights.get(key)??v3Estimate)-h)>.5){v.heights.set(key,h);dirty=true;}}
 if(dirty)v3Prefix(v);
 const top=bottom?stream.scrollHeight:anchor?v.prefix[Math.max(0,v.keys.indexOf(anchor.id))]+anchor.delta:stream.scrollTop-offset;
 const [start,end]=v3Range(v,top,stream.clientHeight,bottom);
 if(dirty||+host.dataset.start!==start||+host.dataset.end!==end||+host.dataset.total!==list.length){
  const t=document.createElement('template');t.innerHTML=v3VirtualContent(v,list,start,end);translateUi(t.content);
  v3PatchChildren(host,t.content);host.dataset.start=start;host.dataset.end=end;host.dataset.total=list.length;
  if(bottom)stream.scrollTop=stream.scrollHeight;else if(anchor)stream.scrollTop=v3RestoreAnchor(stream,{top:stream.scrollTop,anchor});
  v3ObserveVirtual(stream,host);
 }else if(v3VirtualObserved!==host)v3ObserveVirtual(stream,host);
 v3PauseOutsideViewport(stream);updateJump();
}
function v3ScheduleVirtual(stream=$('.messages')){v3VirtualTarget=stream||null;if(!stream||v3VirtualFrame)return;v3VirtualFrame=requestAnimationFrame(()=>{v3VirtualFrame=0;const target=v3VirtualTarget;v3VirtualTarget=null;v3RefreshVirtual(target);});}
function v3SaveComposer(){const t=$('#message');if(t&&room)v3ComposerState.set(room,{start:t.selectionStart,end:t.selectionEnd,direction:t.selectionDirection,focused:document.activeElement===t});}
function v3RestoreComposer(){const t=$('#message'),s=v3ComposerState.get(room);if(t&&s){if(s.focused)t.focus({preventScroll:true});try{t.setSelectionRange(s.start,s.end,s.direction);}catch{}}}
let v3ArchiveIndex=0;
function v3OpenArchive(page=null){
 const list=messages.get(room)||[],pages=Math.max(1,Math.ceil(list.length/v3ArchivePageSize));
 v3ArchiveIndex=page===null?pages-1:Math.max(0,Math.min(pages-1,page));
 const html=list.slice(v3ArchiveIndex*v3ArchivePageSize,(v3ArchiveIndex+1)*v3ArchivePageSize).map(messageMarkup).join('')||'<p>Belum ada riwayat custom sebelumnya.</p>';
 const body='<div class="dm-archive">'+html+'</div><p class="screen-note">'+(v3ArchiveIndex+1)+' / '+pages+'</p>',foot=(engine.historyPageState(room).more?button(wt('Muat pesan lebih lama','Load older messages','加载更早的消息'),'v3-archive-older','left'):'')+button('Sebelumnya','v3-archive-prev','left','',v3ArchiveIndex===0?'disabled':'')+button('Berikutnya','v3-archive-next','right','',v3ArchiveIndex===pages-1?'disabled':'')+button('Tutup','close-modal');
 if($('#dialog')?.open){const d=$('#dialog');d.querySelector('.modal-body').innerHTML=body;d.querySelector('.modal-foot').innerHTML=foot;translateUi(d);}else modal('Riwayat SYNERA sebelumnya',body,foot);
}
// Reconcile keyed chat nodes without replacing the scroll container, composer,
// live message, or unchanged image/video nodes. All markup comes from chatPage.
function v3NodeKey(n){return n.nodeType===1?(n.getAttribute('data-vrow')||n.getAttribute('data-msg')||n.getAttribute('data-live')||n.id||''):''}
function v3Compatible(a,b){return a&&b&&a.nodeType===b.nodeType&&(a.nodeType!==1||a.tagName===b.tagName&&v3NodeKey(a)===v3NodeKey(b))}
function v3PatchNode(a,b){
 if(a.isEqualNode(b))return;
 if(a.nodeType!==1){if(a.nodeValue!==b.nodeValue)a.nodeValue=b.nodeValue;return}
 for(const attr of [...a.attributes])if(!b.hasAttribute(attr.name)&&!(a.tagName==='DETAILS'&&attr.name==='open'))a.removeAttribute(attr.name);
 for(const attr of [...b.attributes])if(a.getAttribute(attr.name)!==attr.value&&!(a.tagName==='DETAILS'&&attr.name==='open'))a.setAttribute(attr.name,attr.value);
 if(a.tagName==='IMG'||a.tagName==='VIDEO'||a.tagName==='INPUT')return;
 v3PatchChildren(a,b);
}
function v3PatchChildren(host,desired,skipLive=false){
 const old=[...host.childNodes],used=new Set(),keyed=new Map(old.filter(n=>v3NodeKey(n)).map(n=>[v3NodeKey(n),n]));let cursor=host.firstChild;
 for(const fresh of [...desired.childNodes]){const k=v3NodeKey(fresh);let n=k?keyed.get(k):cursor&&!used.has(cursor)&&v3Compatible(cursor,fresh)?cursor:null;
  if(!v3Compatible(n,fresh)||used.has(n)){n=fresh.cloneNode(true);host.insertBefore(n,cursor);}else{if(n!==cursor)host.insertBefore(n,cursor);if(!(skipLive&&k==='v3-live'))v3PatchNode(n,fresh);}
  used.add(n);cursor=n.nextSibling;
 }
 for(const n of old)if(!used.has(n)&&n.parentNode===host)n.remove();
}
function v3PatchChat(){
 const stream=$('.messages'),main=$('#main');if(nativeOpenRoom===room&&main){const host=$('#native-dm-host'),member=team.find(t=>t.dmRoom===room&&t.connected);if(host&&member&&host.dataset.account===member.id){v3SyncSidebar();syncNativeDm();refreshWorkspace(false);return true}}if(!stream||stream.dataset.room!==room||!main)return false;
 const savedAnchor=v3ScrollAnchor(stream);const t=document.createElement('template');t.innerHTML=chatPage();translateUi(t.content);const fresh=t.content.querySelector('.messages'),oldThread=stream.querySelector('.thread'),newThread=fresh?.querySelector('.thread');
 const before=$('.chat-layout'),after=t.content.querySelector('.chat-layout');if(!fresh||!oldThread||!newThread||!before||!after||before.className!==after.className)return false;
 const bottom=nearBottom(stream),top=stream.scrollTop;
 v3PatchChildren(oldThread,newThread,true);v3ScheduleVirtual(stream);
 for(const sel of ['.chat-head','.pill-row','.composer-hint','.composer-bottom']){const x=main.querySelector(sel),y=t.content.querySelector(sel);if(x&&y)v3PatchNode(x,y)}
 const box=main.querySelector('#message'),hint=t.content.querySelector('#message')?.getAttribute('placeholder');if(box&&hint&&box.placeholder!==hint)box.placeholder=hint;
 v3SyncSidebar();v3RefreshLive();refreshWorkspace(false);translateUi(stream);
 if(bottom)stream.scrollTop=stream.scrollHeight;else stream.scrollTop=savedAnchor?v3RestoreAnchor(stream,{top,anchor:savedAnchor}):top;updateJump();return true;
}
function v3RefreshLive(){
 if(currentPage!=='chat')return;const stream=$('.messages'),host=$('#v3-live');if(!stream||!host)return;
 const wasBottom=nearBottom(stream),next=v3LiveMarkup();
 // Keep the user's scroll position and expansion state during streaming.
 const t=document.createElement('template');t.innerHTML=next;translateUi(t.content);v3PatchChildren(host,t.content);if(wasBottom)stream.scrollTop=stream.scrollHeight;
 for(const el of host.querySelectorAll('.v3-elapsed'))el.textContent=v3Duration((Date.now()-Number(el.dataset.start))/1000);
}
function v3RoomRow(x,g=false){
 const id=g?x.id:x.dmRoom,active=room===id&&currentPage==='chat';
 return '<button type="button" class="room conv-row '+(active?'active':'')+'" data-room="'+e(id)+'" title="'+e(x.name)+'">'+(g?'<span class="avatar group tiny">'+v3I('users')+'</span>':v3Avatar(x,true))+'<span>'+e(x.name)+'<small>'+e(g?x.memberIds.length+' '+wt('anggota','members','成员')+' · '+x.project:x.role+' · '+x.provider)+'</small></span></button>';
}
function v3Sidebar(){
 return '<aside class="sidebar v3-sidebar" aria-label="'+wt('Navigasi','Navigation','导航')+'"><button class="brand v3-brand" data-nav="chat" title="SYNERA"><div class="mark v92-logo"><img src="synera-logo.webp" alt="Logo SYNERA"></div><div><b>SYNERA</b><small>AI WORKSPACE</small></div></button><nav class="nav">'+V3PAGES.map(([id,n,i])=>'<button type="button" data-nav="'+id+'" title="'+e(trText(n))+'" class="'+(currentPage===id?'active':'')+'">'+v3I(i)+'<span>'+e(trText(n))+'</span></button>').join('')+'</nav><div class="label v3-room-label"><span>'+wt('Ruang kerja','Workspaces','工作区')+'</span>'+v3Ib('plus','new-group','Buat grup')+'</div><div class="v3-side-search"><label class="search">'+v3I('search')+'<input id="conv-search" placeholder="'+wt('Cari percakapan','Find conversation','查找对话')+'" value="'+e(v3NavSearch)+'"></label></div><div class="rooms"><div id="group-rows">'+groups.map(g=>v3RoomRow(g,true)).join('')+'</div><div class="label">'+wt('Pesan pribadi','Direct messages','私信')+'</div><div id="dm-rows">'+team.map(t=>v3RoomRow(t)).join('')+'</div></div><div class="sidefoot"><span class="avatar owner tiny">A</span><div class="rowtext"><b style="font-size:12px">Workspace</b><small>'+wt('Pemilik','Owner','所有者')+'</small></div></div></aside>';
}
function v3SyncSidebar(){
 const app=$('#app'),side=$('.v3-sidebar');if(!app||!side)return;
 app.classList.toggle('collapsed',effectiveCollapsed());
 const key=JSON.stringify([room,currentPage,groups.map(g=>[g.id,g.name,g.project,g.memberIds]),team.map(t=>[t.id,t.name,t.role,t.provider,photoRevision(t),t.color,t.connected,t.status]),uiLang]);
 if(key===v3SidebarKey)return;
 if(document.activeElement?.id==='conv-search'){v3NavSearch=$('#conv-search')?.value||'';return}
 v3SidebarKey=key;const top=side.querySelector('.rooms')?.scrollTop||0,temp=document.createElement('template');temp.innerHTML=v3Sidebar();translateUi(temp.content);side.replaceWith(temp.content.firstElementChild);
 const next=$('.v3-sidebar .rooms');if(next)next.scrollTop=top;
 if(v3NavSearch)$$('.v3-sidebar .conv-row').forEach(row=>row.hidden=!row.textContent.toLowerCase().includes(v3NavSearch.toLowerCase()));
 const crumb=$('.v3-crumb');if(crumb)crumb.textContent=trText(V3PAGES.find(p=>p[0]===currentPage)?.[1]||'Workspace');
}
function shell(){
 const app=$('#app');app.dataset.theme=theme;app.dataset.mode=uiMode;app.dataset.lang=uiLang;app.dataset.workspace='v3';app.classList.toggle('collapsed',effectiveCollapsed());document.documentElement.lang=uiLang;v3SidebarKey='';
 app.innerHTML=v3Sidebar()+'<div class="main v3-shell"><header class="top">'+v3Ib('panel','ws-collapse',wt('Buka / tutup sidebar','Toggle sidebar','切换侧边栏'))+'<div class="crumb"><span>Workspace</span>'+v3I('chev')+'<strong class="v3-crumb">'+e(trText(V3PAGES.find(p=>p[0]===currentPage)?.[1]||'Workspace'))+'</strong></div><div class="spacer"></div><span class="status live-chip"><span class="status-dot"></span>'+team.filter(t=>t.connected).length+' '+wt('terhubung','connected','已连接')+'</span>'+prefButtons()+bellButton()+v3Ib('rightpanel','ws-toggle',wt('Buka workspace','Open workspace','打开工作区'))+'</header><main id="main" class="body v3-body"></main></div><dialog id="dialog" class="modal"></dialog><div id="toast" class="toast" hidden></div>';
 renderPage();refreshWorkspace(true);
}
function chatPage(){
 const t=document.createElement('template');t.innerHTML=v2ChatPage();const l=t.content.querySelector('.chat-layout');if(!l)return t.innerHTML;
 l.querySelector('.conversations')?.remove();
 const chat=l.querySelector('.chat-area');if(chat){chat.classList.add('chat');chat.querySelector('.chat-head')?.classList.add('chathead');chat.querySelector('.room-title')?.classList.add('rowtext');chat.querySelector('.message-footer')?.classList.add('composerwrap');chat.querySelector('.composer-bottom')?.classList.add('composerfooter');chat.querySelector('.composer-hint')?.classList.add('hint')}
 const send=l.querySelector('#compose-form button[type=submit]');if(send&&designTyping()&&!stopRooms.has(room)){send.insertAdjacentHTML('beforebegin','<button type="button" class="ico-button v3-stop-design" data-act="chat-stop" title="'+e(wt('Hentikan desain','Stop the design','停止设计'))+'" aria-label="'+e(wt('Hentikan desain','Stop the design','停止设计'))+'">'+icon('stop','sm')+'</button>');const box=l.querySelector('#message');if(box)box.placeholder=wt('Tulis masukan untuk agent yang sedang mendesain…','Write to the agents who are designing…','给正在设计的 Agent 写消息…');}else if(send&&((typingByRoom.get(room)||[]).length||stopRooms.has(room))){send.type='button';send.dataset.act='chat-stop';send.innerHTML=icon('stop','sm');send.title=wt('Hentikan','Stop','停止');send.setAttribute('aria-label',send.title);send.disabled=stopRooms.has(room);}
  const recover=l.querySelector('[data-act=reset-chat]');if(recover&&recoveryRooms.has(room)){recover.disabled=true;recover.setAttribute('aria-busy','true');recover.innerHTML=icon('refresh','sm')+' '+wt('Memulihkan…','Restoring…','正在恢复…');recover.classList.add('recover-busy');}
  const stream=l.querySelector('.messages');
 if(stream){
  stream.classList.add('chatstream');stream.querySelectorAll('.typing,.work-status').forEach(n=>n.remove());
  const thread=document.createElement('div');thread.className='thread';
  for(const node of [...stream.childNodes])thread.append(node);
  if(room&&engine.historyState(room)!=='ready'){const note=document.createElement('p');note.className='muted';note.setAttribute('role','status');note.textContent=engine.historyState(room)==='error'?wt('Riwayat belum siap. Pilih ruang kembali untuk mencoba lagi.','History unavailable. Reopen this room to retry.','历史不可用。重新打开此房间重试。'):wt('Memuat riwayat percakapan...','Loading conversation history...','正在加载对话历史...');thread.prepend(note);}
  if(room&&engine.historyPageState(room).more){const older=document.createElement('button');older.type='button';older.className='input';older.id='v3-load-older';older.dataset.act='v3-load-older';older.textContent=engine.historyPageState(room).error?wt('Coba lagi memuat pesan lama','Retry loading older messages','重试加载更早的消息'):wt('Muat 200 pesan sebelumnya','Load 200 earlier messages','加载之前 200 条消息');thread.prepend(older);}
  const date=thread.querySelector('.date-label');if(date)date.classList.add('date');
  const live=document.createElement('div');live.id='v3-live';live.innerHTML=v3LiveMarkup();thread.append(live);stream.append(thread);
 }
 const workspace=l.querySelector('.ws-workspace');if(workspace){workspace.classList.add('workspace');workspace.querySelector('.ws-workhead')?.classList.add('workhead');workspace.querySelector('.ws-tabs')?.classList.add('tabs');workspace.querySelector('.ws-content')?.classList.add('workcontent')}
 l.querySelector('.ws-grip')?.classList.add('grip');l.classList.add('v3-chat-layout');l.style.setProperty('--right',(browserFocus()?wsState().browserWidth||68:wsWidth)+'%');return t.innerHTML;
}
function wsApplyLayout(){
 const app=$('#app'),l=$('.chat-layout'),w=wsState();if(app)app.classList.toggle('collapsed',effectiveCollapsed());
 localStorage.setItem('synera-layout-left-v3',wsCollapsed?'collapsed':'expanded');
 if(!l){wsSyncNative();return}
 l.classList.toggle('ws-open',w.open);l.classList.toggle('ws-max',wsMax&&w.open);l.classList.toggle('ws-left-collapsed',wsCollapsed);l.style.setProperty('--ws-width',wsWidth+'%');l.style.setProperty('--right',(browserFocus()?wsState().browserWidth||68:wsWidth)+'%');
 $('#ws-grip')?.setAttribute('aria-valuenow',String(browserFocus()?w.browserWidth||68:wsWidth));syncNativeDm();wsSyncNative();
}
function designStudioPage(){return '<div class="page v3-page v3-studio-page">'+baseDesignStudioPage()+'</div>'}
function overviewPage(){
 const stats=[['users',wt('Anggota terhubung','Connected members','已连接成员'),team.filter(t=>t.connected).length+' / '+team.length,wt('Akun AI','AI accounts','AI 账号')],['activity',wt('Pekerjaan aktif','Active work','进行中的工作'),team.filter(t=>t.status==='Bekerja').length,wt('Anggota sedang bekerja','Members working','正在工作的成员')],['folder',wt('Tugas selesai','Completed tasks','已完成任务'),state.done+' / '+state.jobs,wt('Seluruh ruang','All rooms','全部房间')],['shield',wt('Validasi','Verification','验证'),state.checkOk+' / '+state.checkTotal,wt('Pemeriksaan lulus','Checks passed','检查已通过')]];
 return '<div class="page v3-page">'+v3Head(wt('Ringkasan workspace','Workspace overview','工作区概览'),wt('Pantau pekerjaan tim, proyek, dan hasil pemeriksaan dari satu tempat.','Monitor team work, projects and verification from one place.','在一个地方监控团队工作、项目和验证。'),v3B(wt('Buka percakapan','Open chat','打开聊天'),'open-chat','chat','primary'))+
 '<div class="grid g4">'+stats.map(([i,l,v,d])=>'<div class="card"><div class="row muted">'+v3I(i)+'<span style="font-size:12px">'+e(l)+'</span></div><div class="metric">'+e(v)+'</div><small>'+e(d)+'</small></div>').join('')+'</div><div class="section split"><div>'+
 '<section class="card"><div class="sectionhead"><h2>'+wt('Proyek aktif','Active project','当前项目')+'</h2>'+v3Tag(projectStatus,projectStatus==='Selesai')+'</div><h2>'+e(projectName)+'</h2><p class="muted" style="font-size:12px;margin-top:5px">'+e(projectPath||wt('Folder belum dipilih','No folder selected','未选择文件夹'))+'</p><p style="font-size:12px;margin-top:12px">'+e(job?.task||wt('Belum ada instruksi pekerjaan','No task instructions yet','尚无任务指令'))+'</p><div class="bar"><i style="width:'+Math.max(0,Math.min(100,Number(projectPct)||0))+'%"></i></div><div class="row"><small>'+(job?.mode==='isolated-files'?wt('Progres integrasi salinan','Copy integration progress','副本集成进度'):wt('Progres terverifikasi','Verified progress','已验证进度'))+' · '+e(projectPct)+'%</small><div class="spacer"></div>'+v3B(wt('Lihat proyek','View project','查看项目'),'open-project','arrow')+'</div></section>'+
 v3Section(wt('Pekerjaan terbaru','Recent work','最近工作'),'<section class="card">'+activityList()+'</section>',v3B(wt('Lihat aktivitas','View activity','查看活动'),'v3-activity','activity','quiet'))+'</div><section class="card"><div class="sectionhead"><h2>'+wt('Tim AI','AI team','AI 团队')+'</h2>'+v3B(wt('Kelola','Manage','管理'),'open-team','users','quiet')+'</div>'+team.map(t=>'<div class="row listrow">'+v3Avatar(t,true)+'<div class="rowtext"><b>'+e(t.name)+'</b><small>'+e(t.role)+' · '+e(t.provider)+'</small></div>'+v3Tag(t.connected?(t.status==='Bekerja'?wt('Bekerja','Working','工作中'):wt('Standby','Standby','待命')):wt('Belum login','Not signed in','未登录'),t.connected)+'</div>').join('')+(!team.length?'<p class="empty">'+wt('Belum ada anggota','No members yet','尚无成员')+'</p>':'')+'</section></div></div>';
}
function projectPage(){
 const t=document.createElement('template');t.innerHTML=baseProjectPage();const p=t.content.querySelector('.page');p?.classList.add('v3-page','v3-project-page');
 const place=p?.querySelector('.project-info .grow'),here=currentRoom();
 if(place&&here){const line=document.createElement('small');line.className='project-room';line.textContent=wt('Ruang: ','Room: ','房间：')+here.name;place.append(line);}
 const panel=p?.querySelector('.project-main > div:last-child');
 if(panel){
  const gate=document.createElement('section');gate.className='card v3-quality';gate.innerHTML='<div class="sectionhead"><h2>Quality gate</h2>'+v3Tag(wt('Bukti aktual','Actual evidence','实际证据'))+'</div>'+((job?.checks||[]).length?(job.checks).map(c=>'<div class="row listrow">'+v3I(c.ok?'check':'shield')+'<div class="rowtext"><b>'+e(c.name||c.label||wt('Pemeriksaan','Check','检查'))+'</b><small>'+e(c.detail||c.note||'')+'</small></div>'+v3Tag(c.ok?wt('Lulus','Passed','已通过'):wt('Perlu tindakan','Needs action','需要处理'),!!c.ok)+'</div>').join(''):'<p class="muted">'+wt('Belum ada hasil pemeriksaan.','No verification results yet.','尚无验证结果。')+'</p>');panel.prepend(gate);
 }return t.innerHTML;
}
function teamPage(){
 const t=document.createElement('template');t.innerHTML=v2TeamPage();const p=t.content.querySelector('.page');p?.classList.add('v3-page','v3-team-page');
 for(const card of t.content.querySelectorAll('.agent-card')){
  const id=card.querySelector('[data-act=edit-agent]')?.dataset.id,t=team.find(x=>x.id===id),foot=card.querySelector('.agent-foot');
  if(t&&foot){const b=document.createElement('button');b.className='btn quiet';b.type='button';b.dataset.room=t.dmRoom;b.innerHTML=v3I('chat')+'<span>'+wt('Percakapan','Chat','聊天')+'</span>';foot.prepend(b)}
 }return t.innerHTML;
}
function v3SkillBody(installed=skillState.skills||[]){
 const matching=installed.filter(sk=>[sk.name,sk.description,sk.source,sk.member].filter(Boolean).join(' ').toLowerCase().includes(v3SkillFilter.toLowerCase()));
 const pages=Math.max(1,Math.ceil(matching.length/V3_SKILL_PAGE_SIZE));v3SkillPage=Math.min(Math.max(0,v3SkillPage),pages-1);
 return v3SkillTable(matching.slice(v3SkillPage*V3_SKILL_PAGE_SIZE,(v3SkillPage+1)*V3_SKILL_PAGE_SIZE))+ (pages>1?'<div class="row v3-skill-pager">'+v3B(wt('Sebelumnya','Previous','上一个'),'v3-skill-prev','','quiet',v3SkillPage===0?'disabled':'')+'<small>'+ (v3SkillPage+1)+' / '+pages+' · '+matching.length+' '+wt('skill','skills','个技能')+'</small>'+v3B(wt('Berikutnya','Next','下一个'),'v3-skill-next','','quiet',v3SkillPage+1>=pages?'disabled':'')+'</div>':'');
}
function v3SkillTable(a,wait=false){
 const rows=(arr,awaiting=false)=>arr.map(sk=>'<tr class="v3-skill-row" data-search="'+e([sk.name,sk.description,sk.source,sk.member].filter(Boolean).join(' ').toLowerCase())+'"><td><b>'+e(sk.name)+'</b><small class="v3-skill-desc">'+e(sk.description||'')+'</small></td><td>'+e(sk.source||wt('Lokal','Local','本地'))+'<small>'+e(sk.files??0)+' file</small></td><td>'+v3Tag(awaiting?wt('Menunggu persetujuan','Pending approval','等待批准'):sk.enabled?wt('Aktif','Enabled','已启用'):wt('Nonaktif','Disabled','已禁用'),!awaiting&&sk.enabled)+'</td><td><div class="actions">'+(awaiting?v3B(wt('Setujui','Approve','批准'),'skill-approve','check','primary','data-id="'+e(sk.id)+'"')+v3B(wt('Tolak','Reject','拒绝'),'skill-reject','close','quiet','data-id="'+e(sk.id)+'"'):('<button type="button" class="toggle '+(sk.enabled?'on':'')+'" role="switch" aria-checked="'+!!sk.enabled+'" aria-label="'+e(sk.name)+'" data-act="skill-toggle" data-id="'+e(sk.id)+'" data-enabled="'+(sk.enabled?'1':'0')+'"></button>'+v3B(wt('Hapus','Remove','移除'),'skill-remove','close','quiet','data-id="'+e(sk.id)+'"')) )+'</div></td></tr>').join('');
 return '<div class="card tablewrap v3-skill-table"><table><thead><tr><th>Skill</th><th>'+wt('Sumber','Source','来源')+'</th><th>Status</th><th>'+wt('Aksi','Action','操作')+'</th></tr></thead><tbody>'+rows(a,wait)+'</tbody></table>'+(!a.length?'<p class="empty">'+wt('Belum ada skill.','No skills yet.','尚无技能。')+'</p>':'')+'</div>';
}
function v3PaintSkillBody(){const host=document.getElementById('v3-installed-body');if(host){host.innerHTML=v3SkillsOpen?v3SkillBody():'';translateUi(host);}}
function skillsPage(){
 if(!v3SkillsLoaded&&!skillBusy){v3SkillsLoaded=true;skillBusy=true;refreshSkills().then(ok=>{if(!ok)v3SkillsLoaded=false;}).finally(()=>skillBusy=false)}
 const installed=skillState.skills||[],pending=skillState.pending||[];
 return '<div class="page v3-page">'+v3Head('Skill library',wt('Kelola kemampuan anggota, sumber, dan aktivasi skill.','Manage member capabilities, sources and skill activation.','管理成员能力、来源和技能启用。'),v3B(wt('Tambah skill','Add skill','添加技能'),'skill-pick','plus','primary'))+'<div class="row v3-filter-row"><label class="search">'+v3I('search')+'<input id="v3-skill-filter" placeholder="'+wt('Cari skill terpasang…','Search installed skills…','搜索已安装技能…')+'" value="'+e(v3SkillFilter)+'"></label><span class="spacer"></span><small>'+installed.filter(x=>x.enabled).length+' / '+installed.length+' '+wt('skill aktif','skills enabled','个技能已启用')+'</small></div><details class="section card v3-skill-install v3-installed-skills" id="v3-installed-skills"'+(v3SkillsOpen?' open':'')+'><summary>'+wt('Skill terpasang','Installed Skills','已安装技能')+' <small class="v3-skill-count">'+installed.filter(x=>x.enabled).length+' / '+installed.length+' '+wt('aktif','enabled','活跃')+'</small></summary><div id="v3-installed-body">'+(v3SkillsOpen?v3SkillBody(installed):'')+'</div></details>'+(pending.length?v3Section(wt('Menunggu persetujuan','Pending approval','等待批准'),v3SkillTable(pending,true)):'')+'<details class="section card v3-skill-install" id="v3-skill-install"'+(v3SkillInstallOpen?' open':'')+'><summary>'+wt('Pasang skill dari GitHub atau tautan','Install from GitHub or link','从 GitHub 或链接安装')+'</summary><div class="field"><label>'+wt('Pencarian GitHub','GitHub search','GitHub 搜索')+'</label><div class="row"><input class="input" id="skill-query" placeholder="frontend design">'+v3B(wt('Cari','Search','搜索'),'skill-search','search')+'</div></div><div class="field"><label>URL</label><div class="row"><input id="skill-url" class="input" placeholder="https://...">'+v3B(wt('Pasang','Install','安装'),'skill-url','file')+'</div></div></details></div>';
}
function v3ActualActivity(){
  const fromJob=(job?.log||[]).map(l=>{const raw=String(l.text||''),v=localizedWorkLog(raw,l);return {name:String(l.who||'SYNERA'),title:v.text,detail:v.detail,raw,time:l.at,ico:'activity',status:''};});
  const fromEvent=(wsEvents.get(room)||[]).filter(r=>!['ready','generating','queued','done','reply'].includes(r.stage)).map(r=>{const v=r.stage==='browser'?{text:r.title,detail:''}:localizedWorkLog(r.title);return {name:r.who,title:v.text,detail:v.detail,time:r.at,ico:r.stage==='browser'?'globe':'activity',status:r.status};});
 const logged=new Set(fromJob.map(r=>String(r.raw||'').slice(0,1200)));
 // System messages hidden from the chat stay readable here.
 const fromNotice=(messages.get(room)||[]).map(m=>({m,v:v3NoticeView(m)})).filter(x=>x.v&&!logged.has(String(x.m.text||'').slice(0,1200))).map(({m,v})=>({name:v.member||'SYNERA',title:v.text,detail:v.detail&&v.detail!==v.text?v.detail:'',time:m.ts||0,clock:m.ts?'':m.time,ico:v.level==='attention'?'shield':v.level==='done'?'check':'activity',status:v.level}));
 return [...fromJob,...fromEvent,...fromNotice].sort((a,b)=>new Date(b.time).getTime()-new Date(a.time).getTime()).slice(0,300);
}
function activityPage(){
 const rows=v3ActualActivity(),check=(job?.checks||[]),n=rows.length;
 const cards=[['activity',wt('Aktivitas tercatat','Recorded activity','已记录活动'),n],['clock',wt('Pekerjaan berjalan','Running work','正在运行的工作'),job?.status==='running'?1:0],['shield',wt('Pemeriksaan perlu tindakan','Checks needing action','需要处理的检查'),check.filter(c=>c.ok===false).length]];
 return '<div class="page v3-page">'+v3Head(wt('Aktivitas','Activity','活动'),wt('Log pekerjaan dan hasil nyata, bukan simulasi.','Actual work logs and results, never simulated.','真实的工作日志和结果，绝非模拟。'),v3B('Terminal','v3-terminal','terminal'))+'<div class="grid g3">'+cards.map(([i,l,n])=>'<div class="card"><div class="row muted">'+v3I(i)+'<small>'+e(l)+'</small></div><div class="metric">'+n+'</div></div>').join('')+'</div><section class="section card"><div class="sectionhead"><h2>'+wt('Event pekerjaan','Work events','工作事件')+'</h2><div class="actions"><select id="v3-activity-member" class="input"><option value="">'+wt('Semua anggota','All members','全部成员')+'</option>'+[...new Set(rows.map(r=>r.name))].map(n=>'<option '+(v3ActivityMember===n?'selected':'')+' value="'+e(n)+'">'+e(n)+'</option>').join('')+'</select><input id="v3-activity-filter" class="input" value="'+e(v3ActivityFilter)+'" placeholder="'+wt('Cari aktivitas…','Search activity…','搜索活动…')+'"></div></div><div class="timeline">'+rows.map(r=>'<div class="event v3-activity-row" data-name="'+e(r.name)+'" data-search="'+e((r.name+' '+r.title+' '+(r.detail||'')).toLowerCase())+'"><div class="eventicon">'+v3I(r.ico)+'</div><div><b style="font-size:13px">'+e(r.title)+'</b><p>'+e(r.name)+'</p>'+(r.detail?'<details><summary>'+wt('Log asli','Original log','原始日志')+'</summary><pre data-user-content>'+e(r.detail)+'</pre></details>':'')+'</div><small>'+e(r.clock?r.clock:new Date(r.time||Date.now()).toLocaleTimeString(uiLang==='zh'?'zh-CN':uiLang==='en'?'en-US':'id-ID',{hour:'2-digit',minute:'2-digit'}))+'</small></div>').join('')+(!n?'<p class="empty">'+wt('Belum ada aktivitas di ruang ini.','No activity in this room yet.','本房间尚无活动。')+'</p>':'')+'</div></section><details class="section card v3-terminal-section"><summary>Terminal · '+e(projectName)+'</summary><div class="actions" style="margin:12px 0">'+v3B(wt('Bersihkan tampilan','Clear view','清除视图'),'activity-clear','close')+v3B(wt('Hentikan proses','Stop process','停止进程'),'activity-stop','stop')+'</div><pre class="ws-terminal">'+e(wsTerminal.get(room)||state?.terminal||wt('Belum ada output terminal.','No terminal output yet.','尚无终端输出。'))+'</pre></details></div>';
}
function settingsPage(){
 const toggle=(label,desc,on,act)=>'<div class="setting-row"><div><b>'+e(label)+'</b><p>'+e(desc)+'</p></div><button type="button" class="toggle '+(on?'on':'')+'" data-act="'+act+'" aria-label="'+e(label)+'" role="switch" aria-checked="'+!!on+'"></button></div>';
 return '<div class="page v3-page v3-settings">'+v3Head(wt('Setelan','Settings','设置'),wt('Preferensi aplikasi, workspace dan informasi sistem.','Application, workspace and system preferences.','应用、工作区和系统偏好。'))+
 v3Section(wt('Tampilan','Appearance','外观'),'<div class="card">'+toggle(wt('Mode gelap','Dark mode','深色模式'),wt('Gunakan tema gelap pada seluruh menu.','Use a dark theme across all pages.','在所有页面使用深色主题。'),uiMode==='dark','toggle-mode')+toggle(wt('Sidebar ringkas','Compact sidebar','紧凑侧边栏'),wt('Tampilkan ikon navigasi saja.','Show only navigation icons.','仅显示导航图标。'),wsCollapsed,'ws-collapse')+'<div class="setting-row"><div><b>'+wt('Bahasa','Language','语言')+'</b><p>'+wt('Bahasa antarmuka aplikasi.','Application interface language.','应用界面语言。')+'</p></div>'+v3B(uiLang.toUpperCase(),'toggle-lang','globe')+'</div></div>')+
 v3Section(wt('Otomatisasi','Automation','自动化'),'<div class="card">'+settingRow(wt('Pemberitahuan aktivitas','Activity notifications','活动通知'),wt('Tampilkan informasi pekerjaan dan hasil tugas.','Show work activity and results.','显示工作活动和结果。'),'notify')+settingRow(wt('Pembaruan kuota otomatis','Automatic quota refresh','自动刷新额度'),wt('Perbarui data kuota akun pada halaman anggota.','Refresh account usage on the team page.','在团队页面刷新账号用量。'),'quota')+toggle(wt('Workspace otomatis','Automatic workspace','自动工作区'),wt('Buka panel sesuai aktivitas nyata AI.','Open the appropriate panel for actual AI activity.','为实际 AI 活动打开相应面板。'),wsAuto,'v3-auto')+settingRow(wt('Turbo & persetujuan otomatis','Turbo & auto approval','Turbo 与自动批准'),wt('Otomatis menyetujui branch review lokal yang lolos pemeriksaan. Push, penerapan source, dan izin sensitif tetap manual.','Automatically approve eligible local review branches. Push, source delivery and sensitive approvals remain manual.','自动批准符合条件的本地审查分支。推送、源码交付和敏感批准仍需手动。'),'turbo')+settingRow(wt('Pemulihan tugas otomatis','Automatic task recovery','自动任务恢复'),wt('Lanjutkan checkpoint desain atau batas worker yang aman sekali; amati kembali balasan terkonfirmasi. Eksekusi tidak pasti tetap perlu inspeksi.','Continue a safe design or worker boundary once; observe confirmed replies again. Uncertain execution requires inspection.','恢复一次安全的设计或 worker 边界；再次观察已确认的回复。执行不确定时需要检查。'),'recovery')+settingRow(wt('Agent cadangan otomatis','Automatic agent failover','自动 Agent 故障转移'),wt('Untuk tugas terpadu grup baru tanpa sebutan agent: cadangkan peran coding setara lintas provider. Saat kuota habis, lanjutkan hanya file baru yang aman.','For new unmentioned group unified tasks: reserve matching coding roles across providers. On quota exhaustion, continue only with safe new files.','对于新的未提及 Agent 的群组统一任务：跨服务商预留匹配的编码角色。配额耗尽时，仅使用安全的新文件继续。'),'failover')+settingRow(wt('Pengawasan Master berbasis bukti','Evidence-based Master supervision','基于证据的 Master 监督'),wt('Untuk tugas terpadu grup baru: status agent, keputusan Master setelah QA, dan tidak mengulang worker karena revisi yang belum aman. Membutuhkan Master dan reviewer terpisah.','For new unified group tasks: agent status, Master verdict after QA, and no unsafe worker replay. Requires a distinct Master and reviewer.','对于新的统一群组任务：Agent 状态、QA 后 Master 裁决，且不进行不安全的 worker 重放。需要独立的 Master 和审查者。'),'master')+settingRow(wt('Pengawas tugas','Task supervisor','任务监督者'),wt('Pengingat untuk tugas chat yang masih aktif.','Reminders for ongoing chat tasks.','提醒进行中的聊天任务。'),'supervisor')+settingRow(wt('Gambar progres desain','Design progress pictures','设计进度图片'),wt('Agent mengirim gambar artboard ke chat saat mendesain, paling banyak empat per tugas.','Agents post pictures of their artboard to the chat while designing, at most four per task.','Agent 在设计时将画板图片发布到聊天，每个任务最多四张。'),'designShots')+settingRow(wt('Agent melihat gambar desain','Agents look at the design','Agent 查看设计'),wt('Agent dan Master menilai gambar artboard yang sebenarnya, lalu memperbaiki yang terlihat kurang. Setiap gambar diunggah ke akun layanan agent itu.','Agents and the Master judge the real picture of the artboard and fix what looks wrong. Each picture is uploaded to the service account of that agent.','Agent 和 Master 判断画板的真实图片，并修复看起来不对的地方。每张图片都会上传到该 Agent 的服务账号。'),'designVision')+settingRow(wt('Pindah konteks otomatis','Automatic context rotation','自动轮换上下文'),wt('Ringkasan serah-terima saat konteks penuh.','Handover summary when context is full.','上下文已满时生成交接摘要。'),'rotate')+settingRow(wt('Mode hemat','Saver mode','省电模式'),wt('Istirahatkan browser anggota standby yang aman.','Sleep safe idle member browsers.','让安全的空闲成员浏览器休眠。'),'sleep')+'</div>')+
 v3Section(wt('Akun dan keamanan','Accounts and security','账号与安全'),'<div class="card"><div class="setting-row"><div><b>'+wt('Profil anggota terisolasi','Isolated member profiles','隔离的成员资料')+'</b><p>'+wt('Sesi browser per akun dan login manual.','Per-account browser sessions and manual sign-in.','每个账号独立浏览器会话，手动登录。')+'</p></div>'+v3Tag(wt('Aktif','Active','已启用'),true)+'</div><div class="setting-row"><div><b>'+wt('Kelola akun dan izin','Manage accounts and permissions','管理账号和权限')+'</b><p>'+wt('Tambah, ubah, login dan kelola izin anggota.','Add, edit, sign in and manage permissions.','添加、编辑、登录并管理权限。')+'</p></div>'+v3B(wt('Anggota','Members','成员'),'open-team','users')+'</div><div class="setting-row"><div><b>'+wt('Data lokal','Local data','本地数据')+'</b><p>'+wt('Profil, histori, proyek dan skill tetap tersimpan di lokasi lama.','Profiles, history, projects and skills remain in their original location.','个人资料、历史、项目和技能保留在原位置。')+'</p></div>'+v3B(wt('Proyek','Projects','项目'),'open-project','folder')+'</div></div>')+
 v3Section(wt('Performa dan kesehatan','Performance and health','性能与健康'),'<div class="card"><pre id="synera-health-values" style="white-space:pre-wrap;margin:0;font:inherit" role="status">'+wt('Mengumpulkan sampel...','Collecting samples...','正在收集样本...')+'</pre></div>')+
 v3Section(wt('Tentang perangkat lunak','About software','关于软件'),'<div class="card"><div class="row"><span class="mark">S</span><div class="rowtext"><b>SYNERA · Workspace edition</b><small>'+e(window.SYNERA_VERSION||'unknown')+' · Windows x64</small></div></div><div class="row" style="margin-top:14px">'+v3B(wt('Cek pembaruan','Check for updates','检查更新'),'check-update','refresh')+'</div></div>')+'</div>';
}
function v3FilterRows(){
 // Installed rows are filtered before rendering; pending approvals stay visible.
 for(const el of $$('.v3-activity-row'))el.hidden=(!el.dataset.search.includes(v3ActivityFilter.toLowerCase())||(v3ActivityMember&&el.dataset.name!==v3ActivityMember));
}
function renderPage(){
 v3VirtualObserver?.disconnect();v3VirtualObserved=null;baseRenderPage();v3SyncSidebar();v3RestoreComposer();v3ScheduleVirtual();
 if(currentPage==='canvas'){const ds=$('#main .ds');if(ds)ds.classList.add('v3-design-studio')}
 if(currentPage==='chat'){const d=$('.messages');if(d){for(const n of d.querySelectorAll('.typing,.work-status'))n.remove()}v3RefreshLive();refreshWorkspace(true)}
 v3FilterRows();if(currentPage==='settings')window.SYNERA_HEALTH?.paintHealth();
}
document.addEventListener('toggle',ev=>{const el=ev.target;if(el?.id==='v3-installed-skills'&&el.isConnected){v3SkillsOpen=el.open;v3PaintSkillBody()}if(el?.id==='v3-skill-install'&&el.isConnected)v3SkillInstallOpen=el.open;if(el?.matches?.('details[data-v3-detail]')){if(el.open)v3DetailOpen.add(el.dataset.v3Detail);else v3DetailOpen.delete(el.dataset.v3Detail)}},true);
document.addEventListener('select',ev=>{if(ev.target?.id==='message'&&currentPage==='chat')v3SaveComposer();},true);
document.addEventListener('input',ev=>{const t=ev.target;if(t.id==='message'&&currentPage==='chat')v3SaveComposer();if(t.id==='conv-search')v3NavSearch=t.value;if(t.id==='v3-skill-filter'){v3SkillFilter=t.value;v3SkillPage=0;if(!v3SkillsOpen&&v3SkillFilter){const panel=document.getElementById('v3-installed-skills');if(panel)panel.open=true;}else v3PaintSkillBody()}if(t.id==='v3-activity-filter'){v3ActivityFilter=t.value;v3FilterRows()}});
document.addEventListener('change',ev=>{if(ev.target.id==='v3-activity-member'){v3ActivityMember=ev.target.value;v3FilterRows()}});
document.addEventListener('submit',ev=>{if(ev.target.id==='compose-form')wsState().dismissed=false},true);
document.addEventListener('keydown',ev=>{if(ev.target.id==='message'&&ev.key==='Enter'&&!ev.shiftKey)wsState().dismissed=false},true);
document.addEventListener('click',ev=>{
 const el=ev.target.closest('#app [data-act^="v3-"]');if(!el)return;ev.preventDefault();ev.stopImmediatePropagation();
 Promise.resolve().then(async()=>{
 if(el.dataset.act==='v3-skill-prev'||el.dataset.act==='v3-skill-next'){if(!el.disabled){v3SkillPage+=el.dataset.act==='v3-skill-next'?1:-1;v3PaintSkillBody();document.querySelector('.v3-skill-pager [data-act="'+el.dataset.act+'"]')?.focus();}return}
 if(el.dataset.act==='v3-load-older'){const key=room;el.disabled=true;await engine.loadOlderHistory(key);if(room===key)updateView(true);return}
 if(el.dataset.act==='v3-archive-older'){const key=room;el.disabled=true;await engine.loadOlderHistory(key);if(room===key){syncState();v3OpenArchive(0);}return}
 if(el.dataset.act==='v3-archive-prev'){v3OpenArchive(v3ArchiveIndex-1);return}if(el.dataset.act==='v3-archive-next'){v3OpenArchive(v3ArchiveIndex+1);return}
  if(el.dataset.act==='v3-copy'){const m=(messages.get(room)||[]).find(m=>m.historyId===el.dataset.message);if(m)await navigator.clipboard.writeText(m.text||'');return}
 if(el.dataset.act==='v3-notice-chat'){await engine.openMemberChat(el.dataset.id,room,el.dataset.task==='1');return}
 if(el.dataset.act==='v3-notice-folder'){go('project');return}
 if(el.dataset.act==='v3-activity'){go('terminal');return}
 if(el.dataset.act==='v3-terminal'){go('chat');wsState().dismissed=false;wsSelect('terminal');return}
 if(el.dataset.act==='v3-auto'){wsAuto=!wsAuto;localStorage.setItem('synera-layout-auto',String(wsAuto));renderPage();return}
 }).catch(err=>notify(String(err.message||err)));
},true);
// Native browser workspace with one live frame per browser card.
const browserFrames=new Map();
function browserFocus(){return currentPage==='chat'&&wsState().open&&wsState().tab==='browser'}
function effectiveCollapsed(){return browserFocus()?!wsState().focusExpanded:wsCollapsed}
function browserSafePreview(b){return /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(String(b?.preview||''))?b.preview:''}
function browserStatus(b){return b?.status==='Diambil alih pemilik'?wt('Dijeda · Anda memegang kendali','Paused · You are in control','已暂停 · 由你控制'):b?.status==='Selesai'?wt('Selesai','Completed','已完成'):b?.status==='Menunggu bantuan'?wt('Menunggu bantuan','Waiting for assistance','等待协助'):b?.status==='Terhalang'?wt('Terhalang','Blocked','已阻塞'):wt('Sedang bekerja','Working','工作中')}
function browserButtonLabel(b){return b?.status==='Selesai'?wt('Buka pratinjau','Open preview','打开预览'):wt('Buka browser','Open browser','打开浏览器')}
function browserStep(b){if(b?.status==='Selesai')return b.title||b.url||wt('Pekerjaan selesai','Work completed','工作已完成');if(b?.status==='Diambil alih pemilik')return wt('Kendali manual · AI dijeda','Manual control · AI paused','手动控制 · AI 已暂停');return b?.step||b?.title||b?.url||''}
function browserCardMarkup(m){const d=wsBrowserData(m),b=browserFrames.get(room+'|'+d.cardId)||m.browser||{},src=browserSafePreview(b);return '<div class="v9-browser-card" data-browser-card="'+e(d.cardId)+'"><div class="v9-card-head"><span class="v9-browser-icon">'+v3I('globe')+'</span><div><b>Browser</b><small class="v9-card-status">'+e(browserStatus(b)+' · '+browserStep(b)+(b.previewReason&&b.preview?' · '+b.previewReason:''))+'</small></div></div><button class="v9-thumb" data-act="ws-browser-card" data-card="'+e(d.cardId)+'" title="'+e(browserButtonLabel(b))+'"><img alt="Pratinjau browser" '+(src?'src="'+e(src)+'"':'hidden')+'><span class="v9-thumb-empty" '+(src?'hidden':'')+'>'+v3I('globe')+'<small>'+e(b.previewReason||wt('Menyiapkan pratinjau…','Preparing preview…','正在准备预览…'))+'</small></span></button><button class="v9-preview-button" data-act="ws-browser-card" data-card="'+e(d.cardId)+'">'+e(browserButtonLabel(b))+'</button></div>'}
function browserCurrent(w=wsState()){const m=w.selectedBrowser||wsLatest(),b=m?.browser||w.browser;if(!b)return null;const d=wsBrowserData(m||{browser:b});return {d,b:browserFrames.get(room+'|'+d.cardId)||b}}
function browserRefreshFrames(){if(currentPage!=='chat'||document.hidden)return;for(const card of $$('.v9-browser-card')){const id=card.dataset.browserCard,b=browserFrames.get(room+'|'+id)||(messages.get(room)||[]).find(m=>m.browser&&wsBrowserData(m).cardId===id)?.browser;if(!b)continue;const src=browserSafePreview(b),img=card.querySelector('img'),empty=card.querySelector('.v9-thumb-empty');if(src){if(img.getAttribute('src')!==src)img.src=src;img.hidden=false;empty.hidden=true}else{img.removeAttribute('src');img.hidden=true;empty.hidden=false;const label=empty.querySelector('small');if(label)label.textContent=b.previewReason||wt('Menyiapkan pratinjau…','Preparing preview…','正在准备预览…')}const status=card.querySelector('.v9-card-status');status.textContent=browserStatus(b)+' · '+browserStep(b)+(b.previewReason&&b.preview?' · '+b.previewReason:'');card.querySelector('.v9-preview-button').textContent=browserButtonLabel(b);card.querySelector('.v9-thumb').title=browserButtonLabel(b);}
 const w=wsState(),cur=browserCurrent(w),host=$('#ws-browser-host');if(!cur||!host)return;const src=browserSafePreview(cur.b),img=host.querySelector('img'),empty=host.querySelector('.v9-host-empty');if(img&&empty){if(src){if(img.getAttribute('src')!==src)img.src=src;img.hidden=false;empty.hidden=true}else{img.removeAttribute('src');img.hidden=true;empty.hidden=false;const label=empty.querySelector('p');if(label)label.textContent=cur.b.previewReason||wt('Menyiapkan pratinjau…','Preparing preview…','正在准备预览…')}}const status=$('.v9-browser-status');if(status)status.textContent=w.control?.takenOver?wt('Kendali manual · AI dijeda','Manual control · AI paused','手动控制 · AI 已暂停'):browserStatus(cur.b)+' · '+browserStep(cur.b);}
function wsBrowserMarkup(w){const cur=browserCurrent(w);if(!cur)return '<div class="ws-empty ws-center">'+v3I('globe')+'<b>'+wt('Browser belum digunakan','No browser activity yet','尚无浏览器活动')+'</b></div>';const {d,b}=cur,controlled=!!w.control?.takenOver,src=browserSafePreview(b),attrs='data-member="'+e(d.member)+'" data-url="'+e(d.url)+'" data-card="'+e(d.cardId)+'" data-status="'+e(d.status)+'"',tabs=controlled?w.control.tabs:[{id:'preview',title:b.title||'Browser',url:b.url}],active=controlled?w.control.tabId:'preview',disabled=controlled?'':'disabled';
 const btn=(ico,op,title)=>'<button class="iconbtn v9-navbtn" data-act="ws-browser-nav" data-op="'+op+'" title="'+e(title)+'" aria-label="'+e(title)+'" '+disabled+'>'+ico+'</button>';
 const tabHtml=tabs.map(t=>'<div class="v9-tab '+(t.id===active?'active':'')+'"><button data-act="ws-browser-switch" data-tabid="'+e(t.id)+'" '+disabled+' title="'+e(t.title||t.url||'Tab baru')+'">'+v3I('globe')+'<span>'+e(t.title||t.url||'Tab baru')+'</span></button>'+(controlled&&tabs.length>1?'<button data-act="ws-browser-close-tab" data-tabid="'+e(t.id)+'" title="Tutup tab">'+v3I('close')+'</button>':'')+'</div>').join('');
 const url=controlled?(w.control.tabs.find(t=>t.id===active)?.url||w.control.url||''):b.url||'';
 return '<div class="v9-browser-head"><div><b>'+e(controlled?wt('Anda memegang kendali','You are in control','由你控制'):b.title||wt('Browser agent','Agent browser','Agent 浏览器'))+'</b><small class="v9-browser-status">'+e(controlled?wt('Kendali manual · AI dijeda','Manual control · AI paused','手动控制 · AI 已暂停'):browserStatus(b)+' · '+browserStep(b))+'</small></div>'+v3B(controlled?wt('Selesai','Done','已完成'):wt('Kontrol browser','Control browser','控制浏览器'),controlled?'ws-handback':'ws-takeover',controlled?'check':'monitor','primary',attrs)+'</div><div class="v9-tabstrip">'+tabHtml+'<button class="iconbtn" data-act="ws-browser-new" title="Tab baru" '+disabled+'>'+v3I('plus')+'</button></div><div class="v9-browser-toolbar">'+btn('←','back','Kembali')+btn('→','forward','Maju')+btn('↻','reload','Muat ulang')+btn('×','stop','Hentikan pemuatan')+'<input id="ws-address" type="text" aria-label="Alamat browser" placeholder="Telusuri atau ketik URL" value="'+e(url)+'" '+(controlled?'':'readonly')+'>'+btn('↵','navigate','Buka alamat')+'</div><div id="ws-browser-host" class="ws-browser-host'+(controlled?' v91-control':'')+'"><img class="ws-browser-image" alt="Pratinjau browser" '+(src?'src="'+e(src)+'"':'hidden')+'><div class="v9-host-empty ws-empty ws-center" '+(src?'hidden':'')+'>'+v3I('globe')+'<p>'+e(controlled?wt('Menyiapkan browser interaktif…','Preparing interactive browser…','正在准备交互式浏览器…'):wt('Menunggu pratinjau aktual…','Waiting for actual preview…','等待实际预览…'))+'</p></div></div><div class="ws-browser-foot"><small>'+e(controlled?wt('Kendali manual · AI dijeda','Manual control · AI paused','手动控制 · AI 已暂停'):wt('Pratinjau aktual sesi agent','Actual agent session preview','实际 Agent 会话预览'))+'</small></div>'
}
async function browserOwnerAction(name,el){const key=room,w=wsState(key),cur=browserCurrent(w);if(!cur)throw Error('Sesi browser tidak tersedia.');if(w.controlBusy){if(name==='ws-handback'){w.releaseQueued=true;if(el){el.textContent=wt('Mengembalikan…','Returning…','正在返回…');el.disabled=true}}return;}w.controlBusy=true;if(name==='ws-handback'){w.releasePending=true;if(el){el.textContent=wt('Mengembalikan…','Returning…','正在返回…');el.disabled=true}}try{if(name==='ws-takeover'){const d=cur.d,r=ok(await api.takeDockBrowser(d));if(!r.takenOver||!r.tabId)throw Error('Kontrol belum terverifikasi.');w.control=r;w.dock={...d,tabId:r.tabId};wsNativeKey='';}else{const d=w.dock||cur.d;await api.handBackSyneraBrowser(d).then(ok);w.dock=null;w.control=null;wsNativeApplied=null;wsNativeKey='';}if(room===key){wsLastRender='';refreshWorkspace(true);wsSyncNative();}}finally{w.controlBusy=false;w.releasePending=false;if(room===key){refreshWorkspace(true);wsSyncNative()}}}
async function browserNavAction(name,el){const key=room,w=wsState(key);if(!w.control?.takenOver||w.controlBusy)return;w.controlBusy=true;try{const d=w.dock||browserCurrent(w)?.d;if(!d)throw Error('Browser belum dikendalikan.');const op=name==='ws-browser-new'?'new':name==='ws-browser-switch'?'switch':name==='ws-browser-close-tab'?'close':el.dataset.op;const addr=$('#ws-address')?.value||'';const r=ok(await api.controlBrowser({...d,op,url:addr,tabId:el.dataset.tabid||d.tabId}));w.control=r;w.dock={...d,tabId:r.tabId};if(['new','switch','close'].includes(op)){wsNativeApplied=null;wsNativeKey=''}if(room===key){wsLastRender='';refreshWorkspace(true);wsSyncNative();}}finally{w.controlBusy=false;if(w.releaseQueued){w.releaseQueued=false;if(room===key)void browserOwnerAction('ws-handback',$('[data-act=ws-handback]')).catch(err=>notify(err.message))}}}
api.onChatReply?.(v=>{if(v?.reply?.browser){const b=v.reply.browser,k=v.thread+'|'+(v.reply.id||b.id);const prev=browserFrames.get(k);if(Number.isFinite(prev?.revision)&&Number.isFinite(b.revision)&&b.revision<prev.revision)return;browserFrames.set(k,b);if(browserFrames.size>40)browserFrames.delete(browserFrames.keys().next().value);if(v.thread===room){browserRefreshFrames();if(!document.querySelector('[data-browser-card="'+CSS.escape(v.reply.id||b.id)+'"]'))requestAnimationFrame(()=>{updateView();browserRefreshFrames()})}}});
document.addEventListener('keydown',ev=>{const w=wsState();if(!browserFocus()||!w.control?.takenOver)return;if(ev.target.id==='ws-address'&&ev.key==='Enter'){ev.preventDefault();browserNavAction('ws-browser-nav',{dataset:{op:'navigate'}}).catch(err=>notify(err.message));return}if(!ev.ctrlKey)return;const k=ev.key.toLowerCase();if(!['t','w','l','r'].includes(k))return;ev.preventDefault();if(k==='l'){$('#ws-address')?.focus();$('#ws-address')?.select();return}const n=k==='t'?'ws-browser-new':k==='w'?'ws-browser-close-tab':'ws-browser-nav';browserNavAction(n,{dataset:{op:'reload',tabid:w.control.tabId}}).catch(err=>notify(err.message))},true);
setInterval(async()=>{const key=room,w=wsState(key);if(!browserFocus()||!w.control?.takenOver||w.controlBusy||w.statePoll||!w.dock)return;w.statePoll=true;const beforeControl=w.control;try{const r=await api.controlBrowser({...w.dock,op:'state'});if(r?.ok&&r.takenOver&&room===key&&w.control===beforeControl&&!w.controlBusy){const before=JSON.stringify(w.control);w.control=r;if(before!==JSON.stringify(r)&&document.activeElement?.id!=='ws-address')refreshWorkspace(true)}}catch{}finally{w.statePoll=false}},1200);
// Initialize only after the existing engine and all production adapters are loaded.
syncState();shell();previousKey=signature();let lastUiPoll=0;setInterval(()=>{if(document.hidden)return;const now=Date.now(),active=job?.status==='running'||(typingByRoom.get(room)||[]).length>0;const interval=active?500:1200;if(now-lastUiPoll>=interval){lastUiPoll=now;updateView();}syncNativeDm();},500);
document.addEventListener('visibilitychange',()=>{if(document.hidden){for(const video of $$('video'))video.pause();}else{lastUiPoll=0;updateView();v3ScheduleVirtual();syncNativeDm();}});window.syneraBoot.idle(refreshUpdate);setInterval(refreshUpdate,30*60*1000);window.syneraUI={go,updateView};
