'use strict';
const fs=require('fs');
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const isArtifactURL=u=>typeof u==='string'&&/^https:\/\/claude\.ai\/(?:artifact|artifacts)\/[A-Za-z0-9_-]{8,100}\/?$/.test(u);
const err=(code,msg)=>Object.assign(Error(msg),{code});
function artifactWindow(session,url,visible=false){
 if(!isArtifactURL(url))throw err('ARTIFACT_URL','Tautan Artifact tidak valid.');
 const {BrowserWindow}=require('electron');
 const w=new BrowserWindow({width:1440,height:1000,show:visible,skipTaskbar:!visible,title:'Claude Artifact',webPreferences:{session,contextIsolation:true,nodeIntegration:false,sandbox:true,backgroundThrottling:false,paintWhenInitiallyHidden:true}});
 w.setMenuBarVisibility(false);
 w.webContents.setWindowOpenHandler(()=>({action:'deny'}));
 // Never navigate this dedicated viewer away from the authenticated artifact.
 w.webContents.on('will-navigate',(e,next)=>{if(!isArtifactURL(next)||next.replace(/\/$/,'')!==url.replace(/\/$/,''))e.preventDefault()});
 return w;
}
async function waitLoaded(w,url){
 let timer;try{await Promise.race([w.loadURL(url),new Promise((_,rej)=>{timer=setTimeout(()=>rej(err('ARTIFACT_TIMEOUT','Artifact belum dapat dibuka.')),25000)})]);}finally{clearTimeout(timer)}
 const wc=w.webContents;
 for(let i=0;i<40;i++){
  const top=await wc.executeJavaScript("(()=>{const frames=[...document.querySelectorAll('iframe.ready')].filter(f=>{try{return new URL(f.src,location.href).hostname.endsWith('.frame.claudeusercontent.com')}catch{return false}});if(frames.length!==1)return null;const f=frames[0];const r=f.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,viewportW:innerWidth,viewportH:innerHeight}})()",true).catch(()=>null);
  const frame=typeof wc.artifactFrame==='function'?await wc.artifactFrame().catch(()=>null):wc.mainFrame.framesInSubtree.find(f=>{try{return new URL(f.url).hostname.endsWith('.frame.claudeusercontent.com')}catch{return false}});
  if(top&&top.width>80&&top.height>80&&!frame&&typeof wc.artifactFrame==='function')return {wc,top,frame:null}; if(top&&frame&&top.width>80&&top.height>80){
   let actual=await frame.executeJavaScript('!!document.body&&(document.body.innerText.trim().length>0||!!document.querySelector("iframe,canvas,img,svg"))').catch(()=>false);
   if(actual)return {wc,top,frame};
  }
  await delay(500);
 }
 throw err('ARTIFACT_NOT_READY','Artifact belum siap atau membutuhkan login.');
}
async function exportPNG(w,frame,destination,limit){
 const wc=w.webContents,ses=wc.session;
 let seen=false,item=null,timer,settle;
 const waitDownload=new Promise(resolve=>{settle=resolve});
 const listener=(_event,d,source)=>{
  if(global.__kantorLog)global.__kantorLog('claude export download event matched='+String(source?.id===wc.id)+' png='+String(/\.png$/i.test(d.getFilename())));if(source?.id!==wc.id)return;
  if(seen){d.cancel();return;}
  const name=d.getFilename(),size=d.getTotalBytes();
  if(!/\.png$/i.test(name)||(size>0&&size>limit)){d.cancel();settle(null);return;}
  seen=true;item=d;d.setSavePath(destination);
  d.on('updated',()=>{if(d.getReceivedBytes()>limit)d.cancel()});
  d.once('done',(_e,state)=>settle(state==='completed'?{quality:'claude-export',suggestedName:name}:null));
 };
 ses.on('will-download',listener);
 try{
  // One verified artboard only. Never select a different canvas just because
  // its download button exists, and never invoke share/publish actions.
  const opened=await frame.executeJavaScript("(()=>{const b=[...document.querySelectorAll('[data-testid^=\"mega-artboard-download-\"]')].filter(e=>e.getBoundingClientRect().width>0&&!e.disabled);if(b.length!==1)return false;b[0].click();return true})()",true).catch(()=>false);
  if(!opened)return null;
  let picked=false;
  for(let i=0;i<14&&!picked&&!seen;i++){
   await delay(350);
   picked=await frame.executeJavaScript("(()=>{const all=[...document.querySelectorAll('[role=\"menuitem\"]')].filter(e=>e.getBoundingClientRect().width>0&&e.getAttribute('aria-disabled')!=='true');const match=(n)=>all.filter(e=>new RegExp('^PNG\\\\s*'+n+'\\\\s*[×x](?:\\\\s|$)','i').test((e.innerText||e.getAttribute('aria-label')||'').trim()));const two=match('2'),one=match('1');const a=two.length===1?two:one.length===1?one:[];if(a.length!==1)return false;a[0].click();return true})()",true).catch(()=>false);
  }
  if(global.__kantorLog)global.__kantorLog('claude export opened='+opened+' picked='+picked+' seen='+seen);if(!picked&&!seen)return null;
  let done=false,result=null,confirmed=false;waitDownload.then(r=>{done=true;result=r});
  for(let i=0;i<90&&!done;i++){
   if(!confirmed&&!seen)confirmed=await wc.executeJavaScript("(function(){const v=e=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>0};const buttons=[...document.querySelectorAll('button,[role=\"button\"]')].filter(e=>v(e)&&!e.disabled&&/^Save file$/i.test((e.innerText||e.getAttribute('aria-label')||'').trim()));if(buttons.length!==1)return false;let p=buttons[0].parentElement;for(let i=0;i<9&&p;i++,p=p.parentElement){const t=p.innerText||'';if(!/Let this artifact download a file\\?/i.test(t))continue;if(!/\\.png(?:\\s|$)/i.test(t)||!/Only continue if you trust this artifact/i.test(t))return false;buttons[0].click();return true}return false})()",true).catch(()=>false);
   await Promise.race([waitDownload,delay(500)]);
  }
  if(global.__kantorLog)global.__kantorLog('claude PNG consent confirmed='+confirmed);
  if(global.__kantorLog)global.__kantorLog('claude export result='+!!result+' seen='+seen);if(!result){if(item&&!item.isDestroyed?.())try{item.cancel()}catch{};return null;}
  const buf=await fs.promises.readFile(destination);
  if(buf.length>limit||buf.length<24||!buf.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex')))return null;
  return result;
 }finally{clearTimeout(timer);ses.removeListener('will-download',listener);}
}
async function capturePreview(state,destination,limit){
 const {wc,top,frame}=state;
 // For a design, crop the one artboard iframe, not the editor or page chrome.
 // Only use a fully visible artboard; for general HTML artifacts use the
 // authenticated embedded preview (no provider account controls).
 let art=frame?await frame.executeJavaScript("(()=>{const a=[...document.querySelectorAll('iframe')].filter(e=>e.getBoundingClientRect().width>60&&e.getBoundingClientRect().height>60);if(a.length!==1)return null;const r=a[0].getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height}})()").catch(()=>null):null;
 let rect=top;
 if(art&&art.x>=0&&art.y>=0&&art.x+art.width<=top.width+1&&art.y+art.height<=top.height+1)rect={x:top.x+art.x,y:top.y+art.y,width:art.width,height:art.height};
 const bounds={x:Math.ceil(rect.x),y:Math.ceil(rect.y),width:Math.floor(rect.width)-2,height:Math.floor(rect.height)-2};
 if(bounds.x<0||bounds.y<0||bounds.width<64||bounds.height<64||bounds.x+bounds.width>top.viewportW||bounds.y+bounds.height>top.viewportH)throw err('ARTIFACT_PREVIEW','Preview tidak terlihat penuh.');
 const img=await wc.capturePage(bounds);if(img.isEmpty())throw err('ARTIFACT_PREVIEW','Preview kosong.');
 const buf=img.toPNG();if(!buf.length||buf.length>limit)throw err('FILE_SIZE','Preview melampaui batas lampiran.');
 await fs.promises.writeFile(destination,buf);return {quality:'claude-preview'};
}
async function downloadClaudeArtifact(wc,media,destination,limit){
 const current=new URL(wc.getURL());if(current.origin!=='https://claude.ai'||!isArtifactURL(media.url)||limit<=0)throw err('ARTIFACT_URL','Artifact tidak valid.');
 // Dedicated viewer shares only the originating member's isolated partition.
 const w=artifactWindow(wc.session,media.url);
 try{
  const state=await waitLoaded(w,media.url);
  const exported=state.frame?await exportPNG(w,state.frame,destination,limit).catch(()=>null):null;
  if(exported)return exported;
  await fs.promises.rm(destination,{force:true}).catch(()=>{});
  // Dismiss the export menu without touching the underlying source content.
  await state.frame?.executeJavaScript("document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))").catch(()=>{});
  await state.wc.executeJavaScript("(function(){const v=e=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>0};const a=[...document.querySelectorAll('button,[role=\"button\"]')].filter(e=>v(e)&&/^Cancel$/i.test((e.innerText||e.getAttribute('aria-label')||'').trim()));for(const b of a){let p=b.parentElement;for(let i=0;i<8&&p;i++,p=p.parentElement){if(/Let this artifact download a file\\?/i.test(p.innerText||'')){b.click();return true}}}return false})()",true).catch(()=>false);await delay(500);
  if(await state.wc.executeJavaScript("/Let this artifact download a file\\?/i.test(document.body.innerText||'')").catch(()=>true))throw err('ARTIFACT_PREVIEW','Konfirmasi unduhan masih terbuka.');
  return await capturePreview(state,destination,limit);
 }finally{if(!w.isDestroyed())w.destroy();}
}
module.exports={isArtifactURL,artifactWindow,downloadClaudeArtifact};
