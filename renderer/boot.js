/* Opening screen. Stages follow real events (files loaded, local engine
 * answered, saved chats read); nothing here is a fake timer. */
(function(){
'use strict';
const t0=performance.now(),boot=document.getElementById('boot'),label=document.getElementById('boot-status'),bar=document.getElementById('boot-bar');
let lang='id';try{lang=localStorage.getItem('synera-lang')||'id';}catch{}
const say=(id,eng,p,zh)=>{if(!boot)return;const next=lang==='zh'?zh:lang==='en'?eng:id;if(label.textContent!==next){label.classList.remove('in');void label.offsetWidth;label.textContent=next;label.classList.add('in');}bar.style.transform='scaleX('+p+')';boot.setAttribute('aria-valuenow',String(Math.round(p*100)));};
const mark={},stamp=k=>{mark[k]=Math.round(performance.now()-t0)};
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const within=(p,ms)=>Promise.race([Promise.resolve(p).then(()=>true,()=>true),wait(ms).then(()=>false)]);
const files=JSON.parse(document.getElementById('boot-files').textContent);
const load=src=>new Promise(done=>{const s=document.createElement('script');s.src=src;s.async=false;s.onload=()=>done(true);s.onerror=()=>done(false);document.body.append(s);});
// Paint the opening screen before the large scripts start. A hidden window
// gets no animation frames, so a timer keeps the start going.
const painted=new Promise(r=>{requestAnimationFrame(()=>requestAnimationFrame(r));setTimeout(r,150);});
(async()=>{
 say('Menyiapkan ruang kerja…','Preparing your workspace…',.12,"正在准备工作区…");
 await painted;stamp('paint');
 let n=0;const all=files.map(f=>load(f).then(ok=>{n++;if(boot)bar.style.transform='scaleX('+(.12+.38*n/files.length)+')';return ok;}));
 await Promise.all(all);stamp('scripts');
 say('Menghubungkan mesin SYNERA…','Connecting the SYNERA engine…',.58,"正在连接 SYNERA 引擎…");
 const answered=await within(window.kantor?.automationGet?.(),12000);stamp('engine');
 if(!answered)say('Mesin lokal belum menjawab. Membuka aplikasi…','The local engine has not answered yet. Opening the app…',.7,"本地引擎尚未响应，正在打开应用…");
 const count=window.syneraEngine?.snapshot?.().members.length||0;
 if(answered)say(count?'Menyiapkan '+count+' akun…':'Menyiapkan akun…',count?'Preparing '+count+(count===1?' account…':' accounts…'):'Preparing accounts…',.8,count?'正在准备 '+count+' 个账号…':'正在准备账号…');
 await within(window.syneraEngine?.historyReady,4000);stamp('history');
 try{window.syneraUI?.updateView(true);}catch{}
 // Short enough not to hold anyone up, long enough not to flash.
 await wait(Math.max(0,850-(performance.now()-t0)));
 say('Siap','Ready',1,"就绪");await wait(170);stamp('ready');
 if(boot){boot.classList.add('leave');await wait(330);boot.remove();}
 try{window.__TAURI__?.core?.invoke('engine',{channel:'dev:renderer-report',args:[{type:'boot',...mark}]}).catch(()=>{});}catch{}
})();
})();
