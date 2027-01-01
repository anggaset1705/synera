/* Critical startup scripts, followed by non-blocking background work. */
(function(){
'use strict';
const t0=performance.now(),boot=document.getElementById('boot'),label=document.getElementById('boot-status'),bar=document.getElementById('boot-bar');
let lang='id';try{lang=localStorage.getItem('synera-lang')||'id';}catch{}
const marks={},stamp=k=>marks[k]=Math.round(performance.now()-t0);
const say=(id,eng,p,zh)=>{if(!boot)return;label.textContent=lang==='zh'?(zh??eng):lang==='en'?eng:id;bar.style.transform='scaleX('+p+')';boot.setAttribute('aria-valuenow',String(Math.round(p*100)));};
const report=v=>{try{window.__TAURI__?.core?.invoke('engine',{channel:'dev:renderer-report',args:[v]}).catch(()=>{});}catch{}};
let shellReady=false;const idleQueue=[];
const idle=fn=>{if(!shellReady){idleQueue.push(fn);return;}const run=()=>Promise.resolve().then(fn).catch(e=>report({type:'boot-background-error',message:String(e.message||e)}));if('requestIdleCallback'in window)requestIdleCallback(run,{timeout:1500});else setTimeout(run,100);};
const load=src=>new Promise((resolve,reject)=>{const s=document.createElement('script');s.src=src;s.async=false;s.onload=resolve;s.onerror=()=>reject(Error('Script unavailable: '+src));document.body.append(s);});
const all=JSON.parse(document.getElementById('boot-files').textContent);
const design=['design-code-panel.js','design-studio.js'];
let designPromise=null,previewPromise=null;
window.syneraBoot={idle,loadDesign(){if(window.SYNERA_DS&&window.SYNERA_DSCODE)return Promise.resolve();if(!designPromise)designPromise=design.reduce((p,f)=>p.then(()=>load(f)),Promise.resolve()).then(()=>{if(!window.SYNERA_DS||!window.SYNERA_DSCODE)throw Error('Design Studio initialization failed');}).catch(e=>{designPromise=null;throw e});return designPromise;},loadPreview(){if(typeof window.wsOpenAttachment==="function")return Promise.resolve();if(!previewPromise)previewPromise=load("workspace-file-preview.js").then(()=>{if(typeof window.wsOpenAttachment!=="function")throw Error("Preview initialization failed");}).catch(e=>{previewPromise=null;throw e});return previewPromise;},marks};
const painted=new Promise(r=>{requestAnimationFrame(r);setTimeout(r,80);});
(async()=>{
 say('Menyiapkan ruang kerja...','Preparing your workspace...',.12,'正在准备你的工作区...');
 await painted;stamp('paint');
 const core=all.filter(f=>!design.includes(f)&&f!=="workspace-file-preview.js");
 let n=0;await Promise.all(core.map(f=>load(f).then(()=>{n++;if(boot)bar.style.transform='scaleX('+(.12+.65*n/core.length)+')';})));
 stamp('scripts');
 if(!window.syneraEngine||!window.syneraUI||!document.querySelector('#app #main'))throw Error('Workspace shell initialization failed');
 say('Siap','Ready',1);
 if(boot)boot.remove();
 stamp('ready');report({type:'boot',...marks});shellReady=true;
 for(const task of idleQueue.splice(0))idle(task);
 // Design Studio scripts load only when its route is requested.
 idle(()=>window.__TAURI__?.core?.invoke('engine',{channel:'skill:index-warm',args:[]}));
 Promise.resolve(window.syneraEngine.historyReady).then(ok=>{stamp('history');report({type:'boot-history',ms:marks.history,ok:ok!==false});},e=>report({type:'boot-history',ok:false,message:String(e.message||e)}));
 Promise.resolve(window.kantor?.automationGet?.()).then(r=>{stamp('engine');report({type:'boot-engine',ms:marks.engine,ok:r?.ok===true});},e=>report({type:'boot-engine',ok:false,message:String(e.message||e)}));
})().catch(err=>{
 report({type:'boot-failed',message:String(err.message||err)});
 say('Gagal memuat SYNERA. Tutup dan buka kembali.','Unable to load SYNERA. Close and reopen.',0,'无法加载 SYNERA。请关闭并重新打开。');
 if(boot){boot.setAttribute('role','alert');const retry=document.createElement('button');retry.type='button';retry.textContent=lang==='zh'?'重试':lang==='en'?'Retry':'Coba lagi';retry.onclick=()=>location.reload();boot.append(retry);}
});
})();
