'use strict';
// Read-only quota extraction. Values are accepted only beside known provider limit labels.
const METRICS={
 muse:[
  {key:'weekly',label:'Mingguan',match:'(?:free plan|paket gratis|weekly limit|batas mingguan|\\bpro plan\\b|\\bplus plan\\b)'},
  {key:'additional',label:'Token tambahan',match:'(?:additional tokens|token tambahan)'}
 ],
 chatgpt:[
  {key:'session',label:'5 jam',match:'(?:\\b5[ -]?hour(?:s)?(?: limit)?\\b|limit per 5 hours|batas per 5 jam|batas 5 jam|5 jam)'},
  {key:'weekly',label:'Mingguan',match:'(?:weekly limit|batas mingguan|weekly plan limit)'},
  {key:'monthly',label:'Bulanan',match:'(?:monthly usage limit|monthly limit|batas penggunaan bulanan|batas bulanan)'}
 ],
 gemini:[
  {key:'session',label:'Saat ini',match:'(?:current usage|penggunaan saat ini|penggunaan sekarang)'},
  {key:'weekly',label:'Mingguan',match:'(?:weekly limit|batas mingguan)'}
 ],
 claude:[
  {key:'session',label:'Sesi saat ini',match:'(?:current session|sesi saat ini|session limit|batas sesi)'},
  {key:'weekly',label:'Mingguan',match:'(?:all models|semua model|weekly limit|batas mingguan|weekly usage)'},
  {key:'sonnet',label:'Sonnet',match:'(?:sonnet only|sonnet saja|sonnet limit)'}
 ]
};
const CONTEXT={
 muse:'(?:\\busage\\b|penggunaan)',
 chatgpt:'(?:plan limits|batas paket|usage limits|batas penggunaan|5[ -]?hour limit|batas per 5 jam)',
 gemini:'(?:usage limits|batas penggunaan|batas pemakaian)',
 claude:'(?:plan usage limits|usage limits|weekly limits|batas penggunaan|current session|sesi saat ini)'
};
function parseUsageText(service,raw){
 const defs=METRICS[service]||[],lines=String(raw||'').replace(/\u00a0/g,' ').split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
 const all=lines.join('\n');if(!defs.length||!new RegExp(CONTEXT[service],'i').test(all))return [];
 // Labels must begin a visible row; longer labels are permitted on the same line.
 const start=(line,d)=>!/^weekly limit resets\b/i.test(line)&&new RegExp('^'+d.match+'(?:\\b|\\s|$)','i').test(line);
 const percent=/(\d{1,3}(?:[.,]\d+)?)\s*%\s*(used|remaining|left|tersisa|terpakai|digunakan|pemakaian|sisa)\b/i;
 const inverted=/(?:used|remaining|left|tersisa|terpakai|digunakan|pemakaian|sisa)\s*:?\s*(\d{1,3}(?:[.,]\d+)?)\s*%/i;
 const rows=[];
 for(const d of defs){
  for(let i=0;i<lines.length;i++){
   if(!start(lines[i],d))continue;
   // Never borrow another metric's value. The reset text, token count and percentage can be before/after the bar.
   let section=[lines[i]];
   for(let j=i+1;j<Math.min(i+8,lines.length);j++){
    if(defs.some(other=>start(lines[j],other))||/^(?:upgrade|extra usage|usage settings|get \d+x|tingkatkan|learn more|view plan|lihat paket|see plans|manage subscription|subscribe)\b/i.test(lines[j]))break;
    section.push(lines[j]);
   }
   const chunk=section.join('\n');
   let m=chunk.match(percent),n=m?Number(m[1].replace(',','.')):NaN,kind=m?.[2]||'';
   if(!m){const rev=chunk.match(inverted);if(rev){n=Number(rev[1].replace(',','.'));kind=rev[0].replace(rev[1],'').replace(/[%:\s]/g,'');}}
   if(!Number.isFinite(n)||n<0||n>100)continue;
   const remaining=/^(remaining|left|tersisa|sisa)$/i.test(kind)?n:100-n;
   let reset=section.map(x=>x.match(/(?:weekly limit resets[^\n]*|resets?\s+(?:at|on|in)\b[^\n]*|resets?\s+(?:[A-Z][a-z]{2,8}\s+\d{1,2})[^\n]*|resets?\s+(?:[A-Z][a-z]{2,8}\s+\d{1,2})[^\n]*|resets?\s+(?:[A-Z][a-z]{2,8}\s+\d{1,2})[^\n]*|reset(?:s)?\s+(?:at|on|in)\b[^\n]*|direset\b[^\n]*|reset\s+(?:pada|dalam|jam)\b[^\n]*|never expires|tidak pernah kedaluwarsa)/i)?.[0]).find(Boolean)||'';
   // If the percent occurs on the same line, do not include it as part of reset text.
   reset=reset.replace(/\s+\d{1,3}(?:[.,]\d+)?\s*%\s*(?:used|remaining|left|tersisa|terpakai|digunakan).*$/i,'').slice(0,100);
   let detail='';if(d.key==='additional')detail=chunk.match(/\b[\d.,]+\s*[KMBT]?\s*(?:tokens? left|token tersisa|tokens? remaining)\b/i)?.[0]||'';
   rows.push({key:d.key,label:d.label,remaining:Math.round(remaining*10)/10,reset,detail:detail.slice(0,80)});break;
  }
 }
 return rows;
}
// Passing function source to the browser keeps all unrelated page text out of IPC.
function usageReadScript(service){
 const body=function(service,parseUsageText){
    const visible=e=>e.getClientRects().length>0&&getComputedStyle(e).visibility!=='hidden';
  let raw=document.body?.innerText||'';
  if(service==='muse'){
   const d=[...document.querySelectorAll('[role=dialog],[aria-modal=true]')].find(e=>visible(e)&&/(?:^|\n)\s*(?:usage|penggunaan)\s*(?:\n|$)/i.test(e.innerText||''));
   if(!d)return {rows:[]};raw=d.innerText||'';
  }
  const lines=raw.split(/\r?\n/).map(s=>s.trim()),has=re=>lines.some(s=>re.test(s));
  const page=service==='muse'?has(/^(?:usage|penggunaan)$/i):/(?:\/|#)(?:settings\/)?usage(?:[-_]limits)?(?:\/|$|[?#])/i.test(location.pathname+location.hash);
  if(!page)return {rows:[]};
  const rows=parseUsageText(service,raw);
  const note=service==='chatgpt'&&/chat conversations are not included|percakapan chat tidak termasuk/i.test(raw)?'Kuota paket; percakapan chat biasa tidak termasuk.':'';
  return {rows,note};
 };
 return '(()=>{const METRICS='+JSON.stringify(METRICS)+',CONTEXT='+JSON.stringify(CONTEXT)+';const parseUsageText='+parseUsageText.toString()+';return ('+body.toString()+')('+JSON.stringify(service)+',parseUsageText)})()';
}
function controlScript(kind,click){
 return '('+function(kind,click){
  const groups={
   usage:/^(?:usage(?: limits)?|penggunaan|batas penggunaan|batas pemakaian)$/i,
   settings:/^(?:settings|pengaturan|setelan)$/i,
   general:/^(?:general|umum)$/i,
   profile:/^(?:open (?:user |account |profile )?menu|open profile|profile menu|account menu|user menu|profile|profil|account|akun|show account menu|menu akun|buka menu profil|buka menu akun)$/i,
   more:/^(?:more|more options|lainnya|opsi lainnya)$/i
  };
  const vis=e=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>0&&getComputedStyle(e).visibility!=='hidden'&&!e.disabled;};
  const norm=v=>String(v||'').replace(/\s+/g,' ').trim();
  const found=[];
  for(const e of document.querySelectorAll('button,a,[role="button"],[role="menuitem"],[role="tab"],[role="link"]')){
   if(!vis(e))continue;
   const txt=norm(e.innerText),aria=norm(e.getAttribute('aria-label')),title=norm(e.getAttribute('title')),test=norm(e.getAttribute('data-testid'));
   const exact=[aria,txt,title].some(x=>groups[kind]?.test(x));
   const known=kind==='profile'&&/^(?:(?:account|profile|user)[-_]?(?:menu|button|trigger)(?:[-_]button)?|user-menu-trigger)$/i.test(test);
   const href=e.tagName==='A'?e.getAttribute('href')||'':'';
   const linkMatch=kind==='usage'&&(/(?:\/(?:settings\/)?usage(?:[-_]limits)?(?:[/?#]|$)|#settings\/usage)/i.test(href))&&(!/^https?:\/\//i.test(href)||new URL(href,location.href).origin===location.origin);
   if(exact||known||linkMatch)found.push({e,score:(exact?3:linkMatch?2:1)+(e.getAttribute('role')==='menuitem'||e.closest('[role=menu]')?5:0)});
  }
  // Some Muse menu entries use a plain text span inside a custom click target.
  // Only select an exact Settings/Usage leaf within a visible menu.
  if(kind==='settings'||kind==='usage'||kind==='general'){
   for(const leaf of document.querySelectorAll('[role="menu"] *')){
    if(!vis(leaf)||!groups[kind].test(norm(leaf.textContent))||Array.from(leaf.children).some(c=>groups[kind].test(norm(c.textContent))))continue;
    const e=leaf.closest('[role="menuitem"],button,a,[tabindex],[data-radix-collection-item]')||leaf;
    if(vis(e))found.push({e,score:20});
   }
  }
  found.sort((a,b)=>b.score-a.score);
  if(found.length===0)return false;
  if(click){const e=found[0].e;if(e.getAttribute('aria-haspopup')==='menu'&&e.getAttribute('aria-expanded')!=='true'){e.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true,button:0,buttons:1,pointerType:'mouse',isPrimary:true}));}else e.click();}
  return true;
 }.toString()+')('+JSON.stringify(kind)+','+JSON.stringify(!!click)+')';
}
const ROUTES={
 muse:['https://muse.ai/thread/new','https://muse.ai/'],
 chatgpt:['https://chatgpt.com/settings/usage','https://chatgpt.com/#settings/Usage','https://chatgpt.com/'],
 gemini:['https://gemini.google.com/usage','https://gemini.google.com/app'],
 claude:['https://claude.ai/settings/usage','https://claude.ai/']
};
const ALLOWED={muse:['muse.ai','www.muse.ai'],chatgpt:['chatgpt.com','www.chatgpt.com'],gemini:['gemini.google.com'],claude:['claude.ai','www.claude.ai']};
const allowedUrl=(service,url)=>{try{const u=new URL(url);return u.protocol==='https:'&&ALLOWED[service]?.includes(u.hostname);}catch{return false;}};
const wait=ms=>new Promise(r=>setTimeout(r,ms));
// Native mouse interaction adapted from the Muse CLI project's MIT-licensed
// read-only quota flow. Coordinates are derived from one visible known control.
async function museQuotaClick(wc,kind){
 const expression='('+function(kind){
  const vis=e=>e.getClientRects().length>0&&getComputedStyle(e).visibility!=='hidden'&&!e.disabled;
  const labels=/^(?:settings|pengaturan|設定|设置)$/i,exact=e=>labels.test((e.textContent||'').trim());
  let a=[];
  if(kind==='dock')a=[...document.querySelectorAll('[data-testid="hatch-dock-more"]')].filter(vis);
  if(kind==='menu'){
   a=[...document.querySelectorAll('[role=menuitem]')].filter(e=>vis(e)&&(exact(e)||[...e.querySelectorAll('span,div')].some(exact)));
   if(!a.length)a=[...document.querySelectorAll('[role=menu] button,[role=menu] span')].filter(e=>vis(e)&&exact(e));
  }
  if(a.length!==1)return null;const r=a[0].getBoundingClientRect();return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)};
 }.toString()+')('+JSON.stringify(kind)+')';
 for(let i=0;i<12;i++){
  const point=await wc.executeJavaScript(expression).catch(()=>null);
  if(point&&typeof wc.cdp==='function'){
   await wc.cdp('Input.dispatchMouseEvent',{type:'mouseMoved',...point});
   await wc.cdp('Input.dispatchMouseEvent',{type:'mousePressed',...point,button:'left',clickCount:1});
   await wc.cdp('Input.dispatchMouseEvent',{type:'mouseReleased',...point,button:'left',clickCount:1});
   return true;
  }
  await wait(300);
 }
 return false;
}
async function readQuota(service,win,{deadlineMs=45000,onStep=()=>{}}={}){
 const until=Date.now()+deadlineMs,wc=win.webContents;
 const safe=()=>!win.isDestroyed()&&allowedUrl(service,wc.getURL());
 const scan=async()=>{if(!safe())return {rows:[]};try{return await wc.executeJavaScript(usageReadScript(service));}catch{return {rows:[]};}};
 const click=async kind=>{if(!safe())return false;try{return !!await wc.executeJavaScript(controlScript(kind,true));}catch{return false;}};
 const check=async ms=>{const end=Math.min(until,Date.now()+ms);do{const result=await scan();if(result?.rows?.length){if(Date.now()+300<until){await wait(300);const next=await scan();if(next?.rows?.length>=result.rows.length)return next;}return result;}if(Date.now()>=end)break;await wait(350);}while(true);return null;};
 for(const route of ROUTES[service]||[]){
  if(Date.now()>until||win.isDestroyed())break;
  try{await Promise.race([win.loadURL(route).catch(()=>{}),wait(Math.min(8000,Math.max(100,until-Date.now()))) ]);}catch{}
  if(Date.now()>until)break;
  onStep('route',route);
    let found=await check(3000);if(found)return {status:'ok',...found};
  if(service==='muse'&&safe()&&typeof wc.cdp==='function'){
   const dock=await museQuotaClick(wc,'dock');onStep('muse-dock',String(dock));
   if(dock){await wait(500);const menu=await museQuotaClick(wc,'menu');onStep('muse-menu',String(menu));if(menu){found=await check(8500);if(found)return {status:'ok',...found};}}
  }
  // Known, read-only navigation controls; not generic buttons or account actions.
  for(const kind of (service==='muse'?['settings','settings','general','usage']:service==='gemini'?['usage','settings','usage','more','usage']:service==='claude'?['usage','settings','usage','profile','settings','usage']:['usage','settings','usage','profile','settings','usage'])){
   if(Date.now()>until||!safe())break;
   if(await click(kind)){onStep('click',kind);await wait(450);found=await check(service==='muse'?2200:1800);if(found)return {status:'ok',...found};}
  }
 }
 return {status:'unavailable',rows:[]};
}
module.exports={parseUsageText,usageReadScript,controlScript,readQuota,allowedUrl,ROUTES};
