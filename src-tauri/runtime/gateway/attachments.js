'use strict';
const fs = require('fs');
const path = require('path');
const { randomUUID } = require('crypto');
const { pathToFileURL } = require('url');
const {isArtifactURL,downloadClaudeArtifact}=require('./claude-artifact');
const MAX_FILE = 50 * 1024 * 1024, MAX_FILES = 5, MAX_TOTAL = 150 * 1024 * 1024;
const pause = ms => new Promise(r=>setTimeout(r,ms));
const err = (code,message)=>Object.assign(new Error(message),{code});
const safeName = name => {
  let value=String(name||'lampiran').split(/[\\/]/).pop().replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').replace(/[. ]+$/,'').slice(0,140)||'lampiran';
  if(/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(value))value='_'+value;
  return value;
};
function previewType(name) {
  const ext=path.extname(name).toLowerCase();
  if(['.png','.jpg','.jpeg','.webp','.gif','.bmp','.avif'].includes(ext)) return 'image';
  if(['.mp4','.webm','.mov','.m4v','.ogv'].includes(ext)) return 'video';
  return 'file';
}
// Read the file signature, not the URL/filename. Never upscale or transcode.
async function inspectImage(filePath){
  let handle;
  try{
    handle=await fs.promises.open(filePath,'r');
    const b=Buffer.alloc(512*1024);
    const {bytesRead}=await handle.read(b,0,b.length,0);
    const d=b.subarray(0,bytesRead);
    const ascii=(p,n)=>d.toString('ascii',p,p+n);
    if(d.length>=24&&d.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'))&&ascii(12,4)==='IHDR')return{ext:'.png',width:d.readUInt32BE(16),height:d.readUInt32BE(20)};
    if(d.length>=30&&ascii(0,4)==='RIFF'&&ascii(8,4)==='WEBP'){
      const chunk=ascii(12,4);
      if(chunk==='VP8X')return{ext:'.webp',width:1+d.readUIntLE(24,3),height:1+d.readUIntLE(27,3)};
      if(chunk==='VP8L'&&d[20]===0x2f){const bits=d.readUInt32LE(21);return{ext:'.webp',width:1+(bits&0x3fff),height:1+((bits>>>14)&0x3fff)};}
      if(chunk==='VP8 '&&d[23]===0x9d&&d[24]===1&&d[25]===0x2a)return{ext:'.webp',width:d.readUInt16LE(26)&0x3fff,height:d.readUInt16LE(28)&0x3fff};
      return{ext:'.webp'};
    }
    if(d.length>=10&&/^GIF8[79]a$/.test(ascii(0,6)))return{ext:'.gif',width:d.readUInt16LE(6),height:d.readUInt16LE(8)};
    if(d.length>=26&&ascii(0,2)==='BM')return{ext:'.bmp',width:Math.abs(d.readInt32LE(18)),height:Math.abs(d.readInt32LE(22))};
    if(d.length>=4&&d[0]===0xff&&d[1]===0xd8){
      for(let p=2;p+8<d.length;){
        if(d[p++]!==0xff)break;
        while(d[p]===0xff)p++;
        const marker=d[p++];
        if(marker===0xd9||marker===0xda)break;
        if(marker===0x01||marker>=0xd0&&marker<=0xd7)continue;
        if(p+2>d.length)break;
        const len=d.readUInt16BE(p);
        if(len<2||p+len>d.length)break;
        if([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker)&&len>=7)return{ext:'.jpg',width:d.readUInt16BE(p+5),height:d.readUInt16BE(p+3)};
        p+=len;
      }
      return{ext:'.jpg'};
    }
    if(d.length>=24&&ascii(4,4)==='ftyp'&&/avif|avis/.test(ascii(8,24))){
      const p=d.indexOf(Buffer.from('ispe'));if(p>=0&&p+16<=d.length)return{ext:'.avif',width:d.readUInt32BE(p+8),height:d.readUInt32BE(p+12)};
      return{ext:'.avif'};
    }
    return null;
  }finally{if(handle)await handle.close();}
}
class AttachmentStore {
  constructor(root) { this.root=root; this.items=new Map(); this.index=path.join(root,'attachment-index.json');this.commitTail=Promise.resolve();this.indexLost=false;
    try {
      const loaded=require('./safe-json').loadJson(this.index,{check:Array.isArray});this.indexLost=loaded.state==='lost';const list=loaded.value;
      for(const x of Array.isArray(list)?list:[]){try{
        if(!/^[0-9a-f-]{36}$/i.test(x?.id||'')||typeof x.name!=='string'||safeName(x.name)!==x.name)continue;
        const artifact=x.artifact&&isArtifactURL(x.artifact.url)&&/^[a-z0-9-]{1,100}$/.test(x.artifact.memberId||'')?x.artifact:null;
        if(x.kind==='artifact'&&artifact){this.items.set(x.id,{id:x.id,name:x.name,size:0,kind:'artifact',artifact});continue;}
        const dir=path.join(root,x.id),file=path.join(dir,x.name);
        const canonical=fs.realpathSync(file),expected=path.resolve(file);
        if(path.relative(expected,canonical)!==''||!fs.statSync(canonical).isFile())continue;
        const size=fs.statSync(canonical).size;if(size<=0||size>MAX_FILE)continue;
        const kind=['image','video','file'].includes(x.kind)?x.kind:previewType(x.name);
        this.items.set(x.id,{id:x.id,name:x.name,path:canonical,dir,size,kind,width:Number(x.width)||null,height:Number(x.height)||null,quality:x.quality||null,artifact});}catch(_){}
      }
    }catch(_){}
  }
  // Serialize complete index revisions. New originals are fsynced before
  // publication; rollback only our own new records on failed index commits.
  async persist(){
    if(this.indexLost)throw err('ATTACHMENT_INDEX_LOST','Indeks lampiran rusak; pulihkan salinan sebelum menambah file.');
    const rows=[...this.items.values()].map(({id,name,size,kind,width,height,quality,artifact})=>({id,name,size,kind,width,height,quality,artifact}));
    await require('./safe-json').saveJsonAsync(this.index,rows);
  }
  mutate(fn){
    const next=this.commitTail.catch(()=>{}).then(fn);this.commitTail=next;return next;
  }
  async commitBatch(items){
    if(!items.length)return [];
    return this.mutate(async()=>{if(new Set(items.map(i=>i.id)).size!==items.length||items.some(i=>this.items.has(i.id)))throw err('FILE_ID','Duplicate attachment ID');for(const item of items)this.items.set(item.id,item);
      try{await this.persist();}catch(e){for(const item of items)this.items.delete(item.id);throw e;}return items.map(i=>this.public(i));});
  }
  async commit(item){return (await this.commitBatch([item]))[0];}
  async discard(items){
    const ids=new Set(items.map(x=>x.id));
    await this.mutate(async()=>{const removed=[];for(const id of ids){if(this.items.has(id)){removed.push(this.items.get(id));this.items.delete(id);}}
      if(removed.length)try{await this.persist();}catch(e){for(const x of removed)this.items.set(x.id,x);throw e;}
    });
    // Only private, newly reserved directories owned by this import are removed.
    for(const i of items)if(i.dir&&path.resolve(i.dir)===path.resolve(this.root,i.id))await fs.promises.rm(i.dir,{recursive:true,force:true}).catch(()=>{});
  }
  public(item) { return {id:item.id,name:item.name,size:item.size,kind:item.kind,preview:['image','video'].includes(item.kind)?pathToFileURL(item.path).href:null,width:item.width||null,height:item.height||null,quality:item.quality||null,artifact:!!item.artifact}; }
  artifact(id){const item=this.items.get(id);if(!item?.artifact)throw err('ARTIFACT_UNKNOWN','Artifact tidak ditemukan.');return item.artifact;}
  async reserve(name) {
    const id=randomUUID(), dir=path.join(this.root,id);
    await fs.promises.mkdir(dir,{recursive:true});
    return {id,name:safeName(name),dir,path:path.join(dir,safeName(name))};
  }
  async finish(item,received=null,{deferCommit=false}={}) {
    const s=await fs.promises.stat(item.path);
    if(!s.isFile()||s.size<=0||s.size>MAX_FILE) throw err('FILE_SIZE','Lampiran kosong atau lebih dari 50 MB.');
    item.size=s.size;
    const info=await inspectImage(item.path).catch(()=>null);
    if(received?.kind==='image'&&!info)throw err('MEDIA_FORMAT','Unduhan bukan file gambar yang valid.');
    if(received&&info){
      const originalName=safeName(received.suggestedName||item.name);
      const stem=(path.basename(originalName,path.extname(originalName))||'gambar').slice(0,120);
      const proper=safeName(stem+info.ext),next=path.join(item.dir,proper);
      if(next!==item.path){await fs.promises.rename(item.path,next);item.path=next;item.name=proper;}
      item.quality=received.quality||'display';
    }
    if(received?.kind==='video'&&received.verifiedVideo){
      const stem=(path.basename(item.name,path.extname(item.name))||'video').slice(0,120);
      const proper=safeName(stem+received.videoExt),next=path.join(item.dir,proper);
      if(next!==item.path){await fs.promises.rename(item.path,next);item.path=next;item.name=proper;}
      item.quality=received.quality||'display';item.width=received.width||null;item.height=received.height||null;
    }
    item.kind=info?'image':previewType(item.name);
    if(info){item.width=info.width||null;item.height=info.height||null;}
    const handle=await fs.promises.open(item.path,'r+');try{await handle.sync();}finally{await handle.close();}
    return deferCommit?item:this.commit(item);
  }
  async import(paths) {
    if(!Array.isArray(paths)||!paths.length||paths.length>MAX_FILES) throw err('FILE_COUNT','Pilih 1–5 lampiran.');
    const records=[]; let total=0;
    try {
      for(const p of paths) {
        if(typeof p!=='string'||!path.isAbsolute(p)) throw err('FILE_PATH','Lokasi lampiran tidak valid.');
        const s=await fs.promises.stat(p);
        if(!s.isFile()||!s.size||s.size>MAX_FILE||(total+=s.size)>MAX_TOTAL) throw err('FILE_SIZE','File kosong, lebih dari 50 MB, atau total lebih dari 150 MB.');
        const item=await this.reserve(path.basename(p));records.push(item);
        await fs.promises.copyFile(p,item.path,fs.constants.COPYFILE_EXCL);
        await this.finish(item,null,{deferCommit:true});
      }
      return await this.commitBatch(records);
    } catch(e) { await this.discard(records);throw e; }
  }
  resolve(ids) {
    if(!Array.isArray(ids)||ids.length>MAX_FILES||new Set(ids).size!==ids.length) throw err('FILE_COUNT','Maksimal 5 lampiran berbeda.');
    const items=ids.map(id=>this.items.get(id));
    for(const i of items){if(!i?.path)continue;try{const real=fs.realpathSync(i.path),st=fs.statSync(real);if(path.relative(path.resolve(i.path),real)!==''||!st.isFile()||st.size!==i.size)throw Error('changed');}catch{throw err('FILE_UNKNOWN','Lampiran berubah atau tidak ditemukan. Pilih kembali file.');}}
    if(items.some(i=>!i||!i.path)) throw err('FILE_UNKNOWN','Lampiran tidak ditemukan. Pilih kembali file.');
    if(items.reduce((n,i)=>n+i.size,0)>MAX_TOTAL) throw err('FILE_SIZE','Total lampiran lebih dari 150 MB.');
    return items;
  }
  async capture(session,media) {
    const files=[],warnings=[];
    let total=0;
    for(const m of (media||[]).slice(0,MAX_FILES)) {
      let item;
      try {
        if(!m||!['image','video','file'].includes(m.kind)||!session.downloadAttachment) throw err('CAPTURE_UNSUPPORTED','Media ini belum dapat diunduh.');
        item=await this.reserve(m.name||('lampiran-'+(files.length+1)+(m.kind==='image'?'.png':m.kind==='video'?'.mp4':'.bin')));
        if(m.viewer==='claude-artifact'&&session.service==='claude'&&isArtifactURL(m.url)&&/^[a-z0-9-]{1,100}$/.test(session.memberId||''))item.artifact={url:m.url,memberId:session.memberId};
        const original=await session.downloadAttachment(m,item.path,Math.min(MAX_FILE,MAX_TOTAL-total));
        const f=await this.finish(item,{kind:m.kind,...(original||{})}); total+=f.size; files.push(f);
        if(session.service==='gemini'&&f.kind==='image'&&f.quality!=='original')warnings.push('Gambar Gemini tersedia sebagai pratinjau. File asli belum berhasil diunduh; buka HP anggota untuk mencoba unduhan asli.');
      } catch(e) {
        if(item)await this.discard([item]);
        if(global.__kantorLog)global.__kantorLog('media capture failed kind='+String(m?.kind||'unknown')+' code='+String(e.code||'ERROR'));
        if(item?.artifact){const link={id:item.id,name:safeName(m.artifactTitle||'Claude Artifact'),size:0,kind:'artifact',artifact:item.artifact};files.push(await this.commit(link));warnings.push('Preview Artifact belum dapat diambil. Klik Buka untuk melihat desain di akun asli.');}
        else warnings.push('Lampiran '+safeName(m?.name||m?.kind)+' belum dapat diambil. Buka HP anggota untuk melihat hasil asli.');
      }
    }
    return {files,warnings};
  }
}
// Only allow actual provider media, never arbitrary external or local destinations.
const HOSTS={
 chatgpt:['chatgpt.com','openai.com','oaiusercontent.com','blob.core.windows.net'],
 gemini:['gemini.google.com','googleusercontent.com','gstatic.com','googleapis.com'],
 claude:['claude.ai','anthropic.com','claudeusercontent.com'],
 muse:['muse.ai','muse.com','museai.com']
};
function allowedMediaURL(service,url,pageURL){
  try{
    const u=new URL(url,pageURL), page=new URL(pageURL);
    const suffixes=HOSTS[service]||[];
    if(!suffixes.some(h=>page.hostname===h||page.hostname.endsWith('.'+h)))return false;
    if(u.protocol==='blob:') return u.origin===page.origin;
    if(u.protocol==='data:') return /^data:(image\/(?:png|jpeg|webp|gif|avif)|video\/(?:mp4|webm));base64,/i.test(url)&&url.length<MAX_FILE*1.4;
    if(u.protocol!=='https:'||u.username||u.password||u.port)return false;
    return suffixes.some(h=>u.hostname===h||u.hostname.endsWith('.'+h));
  }catch(_){return false;}
}
// Same-origin blob media is the actual provider file, not a screenshot.
// Transfer in bounded chunks to avoid serializing a whole large video.
async function downloadBlob(wc,url,destination,limit){
  const token=randomUUID(),q=JSON.stringify;
  const meta=await wc.executeJavaScript('(async()=>{const res=await fetch('+q(url)+');if(!res.ok)throw Error("blob fetch failed");const b=await res.blob();if(!b.size||b.size>'+Number(limit)+')throw Error("blob size");window.__kantorMediaBlob={id:'+q(token)+',blob:b};return {size:b.size,type:b.type};})()',true);
  let handle;
  try{
    if(!Number.isInteger(meta?.size)||meta.size<=0||meta.size>limit)throw err('FILE_SIZE','Lampiran melebihi batas.');
    handle=await fs.promises.open(destination,'w');
    for(let offset=0;offset<meta.size;offset+=256*1024){
      const expr='(async()=>{const o=window.__kantorMediaBlob;if(!o||o.id!=='+q(token)+')throw Error("blob expired");const b=new Uint8Array(await o.blob.slice('+offset+','+Math.min(meta.size,offset+256*1024)+').arrayBuffer());let s="";for(let i=0;i<b.length;i+=8192)s+=String.fromCharCode(...b.subarray(i,i+8192));return btoa(s);})()';
      const chunk=Buffer.from(await wc.executeJavaScript(expr,true),'base64');
      if(chunk.length!==Math.min(256*1024,meta.size-offset))throw err('DOWNLOAD_FAILED','Ukuran potongan lampiran tidak sesuai.');
      await handle.writeFile(chunk);
    }
    return{quality:'display'};
  }finally{
    if(handle)await handle.close();
    await wc.executeJavaScript('(()=>{if(window.__kantorMediaBlob?.id==='+q(token)+')delete window.__kantorMediaBlob;})()',true).catch(()=>{});
  }
}
function exactDownloadButton(img){
  let parent=img?.parentElement;
  for(let i=0;i<8&&parent;i++,parent=parent.parentElement){
    const visible=e=>e.getBoundingClientRect().width>0&&e.getBoundingClientRect().height>0&&getComputedStyle(e).visibility!=='hidden';
    const buttons=Array.from(parent.querySelectorAll('button,[role="button"],a[download]')).filter(b=>visible(b)&&!b.disabled&&/^(?:download full[- ]size(?: image)?|download original(?: image)?|download full resolution(?: image)?|unduh ukuran penuh|unduh gambar ukuran penuh|unduh gambar asli)(?:\s*[\d]+)?$/i.test((b.getAttribute('aria-label')||b.getAttribute('title')||b.innerText||'').trim()));
    const imgs=Array.from(parent.querySelectorAll('img')).filter(x=>x.naturalWidth>128&&x.naturalHeight>128&&x.getBoundingClientRect().width>64&&x.getBoundingClientRect().height>64);
    if(buttons.length===1&&imgs.length===1)return buttons[0];
  }
  return null;
}
function captureDownload(wc,service,media,destination,limit,clickExpr=null,timeoutMs=90000){
  if(typeof wc.nativeDownload==='function')return wc.nativeDownload(service,media,destination,limit,clickExpr,timeoutMs);
  const sandboxLink=service==='chatgpt'&&/^sandbox:\/mnt\/data\//i.test(media.url)&&allowedMediaURL(service,wc.getURL(),wc.getURL());
  if((!clickExpr&&!sandboxLink&&!allowedMediaURL(service,media.url,wc.getURL()))||limit<=0)return Promise.reject(err('MEDIA_URL','Tautan media tidak didukung.'));
  return new Promise((resolve,reject)=>{
    let item,done=false,timer,downloadName;
    const ses=wc.session;
    const finish=(error)=>{if(done)return;done=true;clearTimeout(timer);ses.removeListener('will-download',onDownload);error?reject(error):resolve({quality:clickExpr?'original':'display',suggestedName:downloadName});};
    const onDownload=(e,d,w)=>{
      if(w!==wc||item)return;
      const chain=d.getURLChain();
      if(clickExpr){
        // Only capture a provider-origin image download produced by the exact
        // clicked control, not unrelated document or external downloads.
        if(media.kind==='image'&&!/^image\//i.test(d.getMimeType?.()||'')&&!/\.(?:png|jpe?g|webp|gif|avif|bmp)$/i.test(d.getFilename()))return;
      }else if((!sandboxLink&&!chain.includes(media.url))||(sandboxLink&&safeName(d.getFilename()).toLowerCase()!==safeName(media.name).toLowerCase()))return;
      if(chain.some(url=>!allowedMediaURL(service,url,wc.getURL()))){d.cancel();finish(err('MEDIA_URL','Pengalihan media tidak didukung.'));return;}
      item=d;downloadName=d.getFilename();ses.removeListener('will-download',onDownload);
      if(d.getTotalBytes()>limit){d.cancel();finish(err('FILE_SIZE','Lampiran melebihi batas.'));return;}
      d.setSavePath(destination);
      d.on('updated',()=>{if(d.getReceivedBytes()>limit){d.cancel();finish(err('FILE_SIZE','Lampiran melebihi batas.'));}});
      d.once('done',(_e,state)=>finish(state==='completed'?null:err('DOWNLOAD_FAILED','Unduhan tidak selesai.')));
    };
    ses.on('will-download',onDownload);
    timer=setTimeout(()=>{try{item?.cancel();}catch(_){}finish(err('DOWNLOAD_TIMEOUT','Unduhan lampiran kedaluwarsa.'));},timeoutMs);
    try{
      if(clickExpr)wc.executeJavaScript(clickExpr,true).then(ok=>{if(!ok)finish(err('DOWNLOAD_LINK','Kontrol unduh tidak ditemukan.'));}).catch(finish);
      else if(sandboxLink){
        const expression='(()=>{const turns=[...document.querySelectorAll(\'[data-turn-response="answer"],[data-message-author-role="assistant"]\')];const last=turns.at(-1);const a=last&&[...last.querySelectorAll(\'a[href^="sandbox:"]\')].find(a=>a.href==='+JSON.stringify(media.url)+'&&a.getBoundingClientRect().width>0);if(!a)return false;a.click();return true;})()';
        wc.executeJavaScript(expression,true).then(ok=>{if(!ok)finish(err('DOWNLOAD_LINK','Tautan lampiran tidak ditemukan.'));}).catch(finish);
      }else wc.downloadURL(media.url);
    }catch(e){finish(e);}
  });
}
function openMuseViewer(url,viewerLabel){
  const cards=[...document.querySelectorAll('[data-testid="hatch-chat-attachment-presentation-image"] button[aria-label^="Open generated image" i]')];
  const matching=cards.filter(b=>{const img=b.querySelector('img');return url&&img&&(img.currentSrc||img.src)===url || viewerLabel&&b.getAttribute('aria-label')===viewerLabel;});
  const button=matching.at(-1),img=button?.querySelector('img');
  if(!button)return false;
  const visible=e=>e.getBoundingClientRect().width>0&&e.getBoundingClientRect().height>0&&getComputedStyle(e).visibility!=='hidden';
  window.__kantorViewerProbe={
    images:new Set([...document.querySelectorAll('img')].filter(visible).map(i=>i.currentSrc||i.src)),
    controls:new Set([...document.querySelectorAll('button,[role="button"],a[download]')].filter(visible)),
    url:location.href, width:img?.naturalWidth||0,height:img?.naturalHeight||0
  };
  button.click();return true;
}
function museViewerStatus(){
  const s=window.__kantorViewerProbe;if(!s)return null;
  const visible=e=>e.getBoundingClientRect().width>0&&e.getBoundingClientRect().height>0&&getComputedStyle(e).visibility!=='hidden';
  const label=b=>(b.getAttribute('aria-label')||b.getAttribute('title')||b.innerText||'').trim();
  const controls=[...document.querySelectorAll('button,[role="button"],a[download]')].filter(b=>visible(b)&&!s.controls.has(b)&&!b.disabled);
  const downloads=controls.filter(b=>/^(?:download(?: image| original| file| full size| full-size)?|save image|unduh(?: gambar| file| ukuran penuh)?|simpan gambar|Herunterladen|Bild herunterladen|Datei herunterladen|Télécharger|Descargar|Baixar|ダウンロード|다운로드|下载|下載|تنزيل)$/i.test(label(b)));
  // A newly opened viewer may load a bigger exact-aspect-ratio version. Do not
  // confuse the persistent Muse avatar or another pre-existing chat image.
  const candidates=[...document.querySelectorAll('img')].filter(i=>visible(i)&&!s.images.has(i.currentSrc||i.src)&&!i.closest('[aria-label="Muse avatar"],[class*="hatch-muse-charm"],[data-testid="hatch-chat-attachment-presentation-image"]')&&i.naturalWidth>Math.max(128,s.width-1)&&i.naturalHeight>Math.max(128,s.height-1)&&(!s.width||!s.height||Math.abs(i.naturalWidth/i.naturalHeight-s.width/s.height)<0.04))
    .sort((a,b)=>b.naturalWidth*b.naturalHeight-a.naturalWidth*a.naturalHeight);
  const best=candidates[0];
  return{download:downloads.length===1,image:best?{url:best.currentSrc||best.src,width:best.naturalWidth,height:best.naturalHeight}:null};
}
function clickMuseViewerDownload(){
  const s=window.__kantorViewerProbe;if(!s)return false;
  const buttons=[...document.querySelectorAll('button,[role="button"],a[download]')].filter(b=>!s.controls.has(b)&&!b.disabled&&b.getBoundingClientRect().width>0&&b.getBoundingClientRect().height>0&&/^(?:download(?: image| original| file| full size| full-size)?|save image|unduh(?: gambar| file| ukuran penuh)?|simpan gambar|Herunterladen|Bild herunterladen|Datei herunterladen|Télécharger|Descargar|Baixar|ダウンロード|다운로드|下载|下載|تنزيل)$/i.test((b.getAttribute('aria-label')||b.getAttribute('title')||b.innerText||'').trim()));
  if(buttons.length!==1)return false;buttons[0].click();return true;
}
function closeMuseViewer(){
  const s=window.__kantorViewerProbe;if(!s)return;
  const buttons=[...document.querySelectorAll('button,[role="button"]')].filter(b=>!s.controls.has(b)&&b.getBoundingClientRect().width>0&&b.getBoundingClientRect().height>0&&/^(?:close(?: image| preview| viewer)?|tutup(?: gambar| pratinjau)?|Schließen|Fermer|Cerrar|Fechar|閉じる|닫기|关闭|關閉|إغلاق)$/i.test((b.getAttribute('aria-label')||b.getAttribute('title')||b.innerText||'').trim()));
  if(buttons.length===1)buttons[0].click();
  else document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',code:'Escape',bubbles:true}));
  delete window.__kantorViewerProbe;
}
async function downloadSessionImage(wc,service,url,destination,limit){
  if(typeof wc.session.fetch!=='function')throw err('FETCH_UNAVAILABLE','Session fetch unavailable.');
  let current=url,res;
  for(let redirects=0;redirects<5;redirects++){
    if(!allowedMediaURL(service,current,wc.getURL())||!current.startsWith('https:'))throw err('MEDIA_URL','Pengalihan media tidak didukung.');
    res=await wc.session.fetch(current,{credentials:'include',redirect:'manual',signal:AbortSignal.timeout(30000)});
    if(res.status>=300&&res.status<400){
      const loc=res.headers.get('location');await res.body?.cancel().catch(()=>{});
      if(!loc)throw err('DOWNLOAD_FAILED','Pengalihan media tanpa lokasi.');
      current=new URL(loc,current).href;continue;
    }
    break;
  }
  if(!res?.ok||!res.body)throw err('DOWNLOAD_FAILED','Layanan menolak unduhan gambar.');
  const contentType=res.headers.get('content-type')||'';
  if(contentType&&!/^(?:image\/|application\/octet-stream)/i.test(contentType)){await res.body.cancel().catch(()=>{});throw err('MEDIA_FORMAT','Respons bukan gambar.');}
  const length=Number(res.headers.get('content-length')||0);
  if(length>limit){await res.body.cancel().catch(()=>{});throw err('FILE_SIZE','Lampiran melebihi batas.');}
  const reader=res.body.getReader();let handle,total=0;
  try{
    handle=await fs.promises.open(destination,'w');
    while(true){
      const item=await reader.read();if(item.done)break;
      total+=item.value.byteLength;if(total>limit)throw err('FILE_SIZE','Lampiran melebihi batas.');
      await handle.writeFile(Buffer.from(item.value));
    }
    if(!total)throw err('DOWNLOAD_FAILED','File kosong.');
    return{quality:'display'};
  }finally{await reader.cancel().catch(()=>{});if(handle)await handle.close();}
}
async function downloadDisplayed(wc,service,media,destination,limit){
  if(!media.url)throw err('MEDIA_URL','Gambar belum memiliki sumber unduhan.');
  if(!allowedMediaURL(service,media.url,wc.getURL())&&!(service==='chatgpt'&&/^sandbox:\/mnt\/data\//i.test(media.url)))throw err('MEDIA_URL','Tautan media tidak didukung.');
  if(media.url.startsWith('blob:')||(typeof wc.nativeDownload==='function'&&media.url.startsWith('https:')))return downloadBlob(wc,media.url,destination,limit);
  if(media.url.startsWith('data:')){
    const b=Buffer.from(media.url.split(',')[1],'base64');if(!b.length||b.length>limit)throw err('FILE_SIZE','Lampiran melebihi batas.');
    await fs.promises.writeFile(destination,b);return{quality:'display'};
  }
  if(media.kind==='image'&&media.url.startsWith('https:')){
    try{return await downloadSessionImage(wc,service,media.url,destination,limit);}catch(e){if(e.code==='FILE_SIZE')throw e;await fs.promises.rm(destination,{force:true}).catch(()=>{});}
  }
  return captureDownload(wc,service,media,destination,limit);
}
// Gemini can expose decoded pixels while refusing fetch(blob:). Transfer the
// exact generated image's decoded pixels as a lossless PNG, with explicit provenance.
async function downloadGeminiRendering(wc,media,destination,limit){
  if(media.kind!=='image'||!media.url?.startsWith('blob:')||!allowedMediaURL('gemini',media.url,wc.getURL()))
    throw err('MEDIA_URL','Sumber gambar Gemini tidak didukung.');
  const token=randomUUID(),q=JSON.stringify;
  const expression='(async()=>{const src='+q(media.url)+',lim='+Number(limit)+';const all=[...document.querySelectorAll("generated-image img")].filter(i=>(i.currentSrc||i.src)===src&&i.complete&&i.naturalWidth>128&&i.naturalHeight>128);const i=all.at(-1);if(!i)return {error:"missing"};const w=i.naturalWidth,h=i.naturalHeight;if(w*h>30000000)return {error:"size"};const c=document.createElement("canvas");c.width=w;c.height=h;const ctx=c.getContext("2d");if(!ctx)return {error:"canvas"};ctx.drawImage(i,0,0,w,h);const b=await new Promise(r=>c.toBlob(r,"image/png"));c.width=0;c.height=0;if(!b?.size)return {error:"canvas"};if(b.size>lim)return {error:"size"};window.__kantorGeminiPng={id:'+q(token)+',blob:b};return {size:b.size,width:w,height:h};})()';
  let handle;
  try{
    const rendered=await wc.executeJavaScript(expression,true);
    if(rendered?.error==='size'||rendered?.size>limit)throw err('FILE_SIZE','Gambar hasil tampilan melebihi batas.');
    if(!Number.isInteger(rendered?.size)||rendered.size<=0)throw err('DOWNLOAD_FAILED','Gambar Gemini tidak dapat disalin.');
    handle=await fs.promises.open(destination,'w');
    for(let offset=0;offset<rendered.size;offset+=256*1024){
      const end=Math.min(rendered.size,offset+256*1024);
      const expr='(async()=>{const o=window.__kantorGeminiPng;if(!o||o.id!=='+q(token)+')throw Error("image expired");const b=new Uint8Array(await o.blob.slice('+offset+','+end+').arrayBuffer());let s="";for(let i=0;i<b.length;i+=8192)s+=String.fromCharCode(...b.subarray(i,i+8192));return btoa(s);})()';
      const chunk=Buffer.from(await wc.executeJavaScript(expr,true),'base64');
      if(chunk.length!==end-offset)throw err('DOWNLOAD_FAILED','Ukuran potongan gambar tidak sesuai.');
      await handle.writeFile(chunk);
    }
    return {quality:'display-reencoded',suggestedName:'gemini-preview.png'};
  }finally{
    if(handle)await handle.close();
    await wc.executeJavaScript('(()=>{if(window.__kantorGeminiPng?.id==='+q(token)+')delete window.__kantorGeminiPng;})()',true).catch(()=>{});
  }
}
// Gemini also exposes the official Download action in the inline image card.
async function openGeminiInlineDownload(url){
  const visible=e=>e.getBoundingClientRect().width>0&&e.getBoundingClientRect().height>0&&getComputedStyle(e).visibility!=='hidden';
  const label=e=>(e.getAttribute('aria-label')||e.getAttribute('title')||e.innerText||'').trim();
  const images=[...document.querySelectorAll('generated-image img')].filter(i=>visible(i)&&(i.currentSrc||i.src)===url&&i.naturalWidth>128&&i.naturalHeight>128);
  if(images.length!==1)return false;
  const img=images[0],r=img.getBoundingClientRect();
  let menu=null;
  for(let p=img.parentElement,n=0;p&&n<8;p=p.parentElement,n++){
    const other=[...p.querySelectorAll('img')].filter(i=>visible(i)&&i.naturalWidth>128&&i.naturalHeight>128&&i!==img&&(i.currentSrc||i.src)!==url);
    if(other.length)break;
    const buttons=[...p.querySelectorAll('button,[role="button"]')].filter(b=>{
      const t=b.getBoundingClientRect();
      return visible(b)&&!b.disabled&&b.getAttribute('aria-disabled')!=='true'&&/^(?:More options|Opsi lainnya|Opsi lainnya untuk gambar|Weitere Optionen|Mehr Optionen|Plus d[\u0027\u2019]options|Más opciones|Mais opções|その他のオプション|더보기|추가 옵션|更多选项|更多選項|المزيد من الخيارات)$/i.test(label(b))&&t.left>=r.left-16&&t.right<=r.right+16&&t.top>=r.top-16&&t.bottom<=r.top+100;
    });
    if(buttons.length>1)return false;
    if(buttons.length===1){menu=buttons[0];break;}
  }
  if(!menu)return false;
  const before=new Set([...document.querySelectorAll('[role="menuitem"]')].filter(visible));
  if(before.length)return false;
  window.__kantorGeminiInline={menu,before};
  menu.click();
  for(let j=0;j<15;j++){
    await new Promise(r=>setTimeout(r,150));
    const items=[...document.querySelectorAll('[role="menuitem"]')].filter(e=>visible(e)&&!before.has(e)&&!e.disabled&&e.getAttribute('aria-disabled')!=='true'&&/^(?:Download|Unduh|Herunterladen|Télécharger|Descargar|Baixar|Descarregar|ダウンロード|다운로드|下载|下載|تنزيل)$/i.test(label(e)));
    if(items.length===1){items[0].click();return true;}
    if(items.length>1)return false;
  }
  return false;
}
function closeGeminiInlineDownload(){
  const s=window.__kantorGeminiInline;if(!s)return;
  if(s.menu?.isConnected&&s.menu.getAttribute('aria-expanded')==='true')s.menu.click();
  delete window.__kantorGeminiInline;
}
// Only the currently selected Gemini generated image, and the newly opened viewer.
// Its More options menu has the provider's official Download action.
async function openGeminiDownload(url){
  const visible=e=>e.getBoundingClientRect().width>0&&e.getBoundingClientRect().height>0&&getComputedStyle(e).visibility!=='hidden';
  const img=[...document.querySelectorAll('generated-image img')].filter(i=>(i.currentSrc||i.src)===url&&visible(i)).at(-1);
  const button=img?.closest('button.image-button');
  if(!button||button.disabled)return false;
  const previous=new Set([...document.querySelectorAll('button,[role="menuitem"]')].filter(visible));
  window.__kantorGeminiViewer={previous,close:null};
  button.click();
  for(let n=0;n<15;n++){
    await new Promise(r=>setTimeout(r,200));
    const close=[...document.querySelectorAll('button[aria-label="Close"],button[aria-label="Tutup"],button[aria-label="Schließen"],button[aria-label="Fermer"],button[aria-label="Cerrar"],button[aria-label="Fechar"],button[aria-label="閉じる"],button[aria-label="닫기"],button[aria-label="关闭"],button[aria-label="關閉"],button[aria-label="إغلاق"]')].filter(e=>visible(e)&&!previous.has(e));
    if(close.length!==1)continue;
    window.__kantorGeminiViewer.close=close[0];
    let menu;
    for(let p=close[0].parentElement,i=0;p&&i<6;i++,p=p.parentElement){
      const m=[...p.querySelectorAll('button[aria-label="More options"],button[aria-label="Opsi lainnya"],button[aria-label="Weitere Optionen"],button[aria-label="Mehr Optionen"],button[aria-label="Plus d’options"],button[aria-label="Más opciones"],button[aria-label="Mais opções"],button[aria-label="その他のオプション"],button[aria-label="더보기"],button[aria-label="추가 옵션"],button[aria-label="更多选项"],button[aria-label="更多選項"],button[aria-label="المزيد من الخيارات"]')].filter(e=>visible(e)&&!previous.has(e)&&!e.disabled);
      if(m.length===1){menu=m[0];break;}
    }
    if(!menu)continue;
    menu.click();
    for(let j=0;j<10;j++){
      await new Promise(r=>setTimeout(r,150));
      const items=[...document.querySelectorAll('[role="menuitem"]')].filter(e=>visible(e)&&!previous.has(e)&&!e.disabled&&/^(?:Download|Unduh|Herunterladen|Télécharger|Descargar|Baixar|Descarregar|ダウンロード|다운로드|下载|下載|تنزيل)$/i.test((e.getAttribute('aria-label')||e.innerText||'').trim()));
      if(items.length===1){items[0].click();return true;}
      if(items.length>1)return false;
    }
    return false;
  }
  return false;
}
function closeGeminiDownload(){
  const state=window.__kantorGeminiViewer;if(!state)return;
  // If the menu is still open, Escape closes only that newly opened menu.
  if([...document.querySelectorAll('[role="menuitem"]')].some(e=>!state.previous.has(e)&&e.getBoundingClientRect().width>0))
    document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',code:'Escape',bubbles:true}));
  const close=state.close;
  if(close?.isConnected&&close.getBoundingClientRect().width>0)close.click();
  delete window.__kantorGeminiViewer;
}
// Muse's generated video is lazy-loaded in the attachment viewer. Never
// take another (unrelated) inline video or an image poster as the result.
async function openMuseVideo(label){
  const visible=e=>e.getBoundingClientRect().width>0&&e.getBoundingClientRect().height>0&&getComputedStyle(e).visibility!=='hidden';
  const buttons=[...document.querySelectorAll('[data-testid="hatch-chat-attachment-presentation-video"] [role="button"][aria-label^="Open animated video" i],[data-testid="hatch-chat-attachment-presentation-video"] button[aria-label^="Open animated video" i]')].filter(b=>b.getAttribute('aria-label')===label);
  if(buttons.length!==1)return false;
  const b=buttons[0],name=label.replace(/^Open animated video\s+/i,'').trim();
  const old=new Set([...document.querySelectorAll('[role="dialog"],[aria-modal="true"]')].filter(visible));
  if(old.size)return false;
  window.__kantorMuseVideoViewer={name,label,old,dialog:null};
  b.scrollIntoView({block:'center'});
  await new Promise(r=>setTimeout(r,500));b.click();return true;
}
function museVideoViewerStatus(){
  const s=window.__kantorMuseVideoViewer;if(!s)return null;
  const visible=e=>e.getBoundingClientRect().width>0&&e.getBoundingClientRect().height>0&&getComputedStyle(e).visibility!=='hidden';
  const dialogs=[...document.querySelectorAll('[role="dialog"],[aria-modal="true"]')].filter(e=>visible(e)&&!s.old.has(e)&&(e.innerText||'').includes(s.name));
  const dialog=dialogs.find(d=>!dialogs.some(x=>x!==d&&d.contains(x)))||null;
  if(!dialog)return null;s.dialog=dialog;
  // Hidden WebViews can defer media loading. Request preload/play only for
  // this verified attachment dialog; never open the native provider window.
  const players=[...dialog.querySelectorAll('video')].filter(visible);
  if(document.hidden&&players.length===1&&players[0].readyState<2&&!s.preloadRequested){
    const player=players[0];s.preloadRequested=true;player.preload='auto';player.muted=true;
    try{player.play().catch(()=>{});}catch(_){}
  }
  const vids=[...dialog.querySelectorAll('video')].filter(v=>visible(v)&&v.videoWidth>0&&v.videoHeight>0&&Number.isFinite(v.duration)&&v.duration>0&&!!(v.currentSrc||v.src||v.querySelector('source')?.src));
  if(vids.length!==1)return null;
  const v=vids[0];return {url:v.currentSrc||v.src||v.querySelector('source')?.src,width:v.videoWidth,height:v.videoHeight,duration:v.duration};
}
function closeMuseVideo(){
  const s=window.__kantorMuseVideoViewer;if(!s)return;
  const dialog=s.dialog||[...document.querySelectorAll('[role="dialog"],[aria-modal="true"]')].find(e=>!s.old.has(e)&&(e.innerText||'').includes(s.name));
  const close=[...dialog?.querySelectorAll('button[aria-label="Close"],button[aria-label="Tutup"],button[aria-label="Schließen"],button[aria-label="Fermer"],button[aria-label="Cerrar"],button[aria-label="Fechar"],button[aria-label="閉じる"],button[aria-label="닫기"],button[aria-label="关闭"],button[aria-label="關閉"],button[aria-label="إغلاق"]')||[]].filter(e=>e.getBoundingClientRect().width>0);
  if(close.length===1)close[0].click();
  delete window.__kantorMuseVideoViewer;
}
async function verifyMuseVideoFile(destination,metadata,serviceResult){
  const h=await fs.promises.open(destination,'r');let b=Buffer.alloc(32),count=0;
  try{count=(await h.read(b,0,b.length,0)).bytesRead;}finally{await h.close();}
  const mp4=count>=12&&b.toString('ascii',4,8)==='ftyp',webm=count>=4&&b.subarray(0,4).equals(Buffer.from('1a45dfa3','hex')),ogg=count>=4&&b.toString('ascii',0,4)==='OggS';
  if(!mp4&&!webm&&!ogg)throw err('MEDIA_FORMAT','Unduhan Muse bukan file video yang valid.');
  return {...serviceResult,verifiedVideo:true,videoExt:mp4?'.mp4':webm?'.webm':'.ogv',width:metadata.width,height:metadata.height,duration:metadata.duration};
}
async function downloadMuseVideo(wc,media,destination,limit){
  let opened=false;
  try{
    if(typeof wc.cdp==='function')await wc.cdp('Page.setWebLifecycleState',{state:'active'}).catch(()=>{});
    opened=await wc.executeJavaScript('('+openMuseVideo.toString()+')('+JSON.stringify(media.viewerLabel||'')+')',true);
    if(!opened)throw err('DOWNLOAD_LINK','Kartu video Muse belum dapat dibuka.');
    let result=null;
    for(let i=0;i<100;i++){
      await pause(500);
      result=await wc.executeJavaScript('('+museVideoViewerStatus.toString()+')()',true);
      if(result?.url&&allowedMediaURL('muse',result.url,wc.getURL()))break;
    }
    if(!result?.url||!allowedMediaURL('muse',result.url,wc.getURL()))throw err('DOWNLOAD_TIMEOUT','Pemutar video Muse belum menyediakan sumber video.');
    const resolved={...media,url:result.url};
    let downloaded;
    try{downloaded=await downloadDisplayed(wc,'muse',resolved,destination,limit);}
    catch(e){if(e.code==='FILE_SIZE')throw e;await fs.promises.rm(destination,{force:true}).catch(()=>{});downloaded=await captureDownload(wc,'muse',resolved,destination,limit,null,35000);}
    return await verifyMuseVideoFile(destination,result,downloaded);
  }finally{if(opened)await wc.executeJavaScript('('+closeMuseVideo.toString()+')()',true).catch(()=>{});}
}
async function downloadAttachment(wc,service,media,destination,limit=MAX_FILE){
  if(!allowedMediaURL(service,wc.getURL(),wc.getURL())||limit<=0)throw err('MEDIA_URL','Halaman layanan tidak didukung.');
  if(service==='claude'&&media.viewer==='claude-artifact')return downloadClaudeArtifact(wc,media,destination,limit);
  if(service==='muse'&&media.kind==='video'&&media.viewer==='muse-video')return downloadMuseVideo(wc,media,destination,limit);
  if(media.kind==='image'&&(media.originalControl||service==='gemini')){
    const exp='(async()=>{const img=[...document.querySelectorAll("img")].find(i=>(i.currentSrc||i.src)==='+JSON.stringify(media.url)+');if(!img)return false;img.scrollIntoView({block:"nearest"});img.dispatchEvent(new MouseEvent("mouseover",{bubbles:true}));img.dispatchEvent(new MouseEvent("mouseenter",{bubbles:true}));await new Promise(r=>setTimeout(r,300));const b=('+exactDownloadButton.toString()+')(img);if(!b)return false;b.click();return true;})()';
    try{return await captureDownload(wc,service,media,destination,limit,exp,25000);}catch(e){if(e.code==='FILE_SIZE')throw e;await fs.promises.rm(destination,{force:true}).catch(()=>{});}
  }
  if(service==='gemini'&&media.kind==='image'&&media.url?.startsWith('blob:')){
    try{return await captureDownload(wc,service,{...media,geminiOpaqueImage:true},destination,limit,'('+openGeminiInlineDownload.toString()+')('+JSON.stringify(media.url)+')',30000);}
    catch(e){if(e.code==='FILE_SIZE')throw e;await fs.promises.rm(destination,{force:true}).catch(()=>{});}
    finally{await wc.executeJavaScript('('+closeGeminiInlineDownload.toString()+')()',true).catch(()=>{});}
    try{
      return await captureDownload(wc,service,media,destination,limit,'('+openGeminiDownload.toString()+')('+JSON.stringify(media.url)+')',25000);
    }catch(e){if(e.code==='FILE_SIZE')throw e;await fs.promises.rm(destination,{force:true}).catch(()=>{});}
    finally{await wc.executeJavaScript('('+closeGeminiDownload.toString()+')()',true).catch(()=>{});}
    try{return await downloadDisplayed(wc,service,media,destination,limit);}
    catch(e){if(e.code==='FILE_SIZE')throw e;await fs.promises.rm(destination,{force:true}).catch(()=>{});}
    return downloadGeminiRendering(wc,media,destination,limit);
  }
  if(media.kind==='image'&&service==='muse'&&media.viewer==='muse'){
    let opened=false;
    try{
      opened=await wc.executeJavaScript('('+openMuseViewer.toString()+')('+JSON.stringify(media.url)+','+JSON.stringify(media.viewerLabel||'')+')',true);
      if(opened){
        let best=null;
        for(let i=0;i<36;i++){
          await pause(500);
          const status=await wc.executeJavaScript('('+museViewerStatus.toString()+')()',true);
          if(status?.download){
            try{return await captureDownload(wc,service,media,destination,limit,'('+clickMuseViewerDownload.toString()+')()',25000);}
            catch(e){if(e.code==='FILE_SIZE')throw e;await fs.promises.rm(destination,{force:true}).catch(()=>{});break;}
          }
          if(status?.image)best=status.image;
        }
        if(best&&(!media.url||best.width*best.height>(media.width||0)*(media.height||0))){
          const result=await downloadDisplayed(wc,service,{...media,url:best.url},destination,limit);
          return{...result,quality:'display'};
        }
      }
    }catch(e){if(e.code==='FILE_SIZE')throw e;await fs.promises.rm(destination,{force:true}).catch(()=>{});}
    finally{if(opened)await wc.executeJavaScript('('+closeMuseViewer.toString()+')()',true).catch(()=>{});}
  }
  return downloadDisplayed(wc,service,media,destination,limit);
}
// Use only a real file input belonging to or uniquely associated with the current chat.
// CDP sends file paths to Chromium without loading video bytes into the renderer.
async function uploadViaInput(wc,files,findInput,checkUpload,openPicker,groups=[files]) {
  if(!files.length)return;
  if(wc.debugger.isAttached())throw err('UPLOAD_BUSY','Debugger browser sedang dipakai. Tutup DevTools anggota.');
  const base=await checkUpload();
  if(base.pending)throw err('UNSENT_ATTACHMENT','Ada lampiran/draf belum terkirim di HP; periksa dahulu.');
  if(!Array.isArray(groups)||groups.flat().length!==files.length||new Set(groups.flat()).size!==files.length||groups.flat().some(f=>!files.includes(f)))throw err('UPLOAD_PLAN','Rencana upload tidak valid.');
  let attached=false,objectId,chooserNode,listening=false;
  const onChooser=(_e,method,params)=>{if(method==='Page.fileChooserOpened'&&params.backendNodeId)chooserNode=params.backendNodeId;};
  const uploaded=[];
  try{
    wc.debugger.attach('1.3');attached=true;
    for(const batch of groups){
      objectId=null;chooserNode=null;
      async function locate(){
        const expression=await findInput(batch);
        const {result}=await wc.debugger.sendCommand('Runtime.evaluate',{expression,returnByValue:false});
        objectId=result?.subtype==='null'?null:result?.objectId;
        return objectId;
      }
      if(!await locate()){
        if(!listening){await wc.debugger.sendCommand('Page.enable');await wc.debugger.sendCommand('Page.setInterceptFileChooserDialog',{enabled:true});wc.debugger.on('message',onChooser);listening=true;}
        await openPicker();
        for(let n=0;n<12&&!objectId&&!chooserNode;n++){await pause(300);if(n===3&&!chooserNode){await openPicker();}if(!chooserNode)await locate();}
      }
      if(!objectId&&!chooserNode)throw err('UPLOAD_NOT_SUPPORTED','Kontrol upload untuk jenis file ini belum ditemukan. Periksa HP anggota.');
      await wc.debugger.sendCommand('DOM.setFileInputFiles',{...(chooserNode?{backendNodeId:chooserNode}:{objectId}),files:batch.map(f=>f.path)});
      uploaded.push(...batch);
      const names=uploaded.map(f=>f.name);
      let streak=0,verified=false,lastStatus=null;
      for(let n=0;n<120;n++){
        await pause(500);const state=await checkUpload(names);lastStatus=state;
        if(state.error)throw err('UPLOAD_REJECTED','Layanan menolak lampiran. Periksa jenis/ukuran file di HP.');
        if(state.confirmed&&!state.loading){if(++streak>=2){verified=true;break;}}else streak=0;
      }
      if(!verified)throw err('UPLOAD_UNCONFIRMED','Lampiran belum terverifikasi ('+uploaded.length+'/'+files.length+'; '+batch.map(f=>f.kind).join(',')+'; kartu '+(lastStatus?.count??'unknown')+'; loading '+!!lastStatus?.loading+'). Periksa HP sebelum mengirim lagi.');
      if(objectId){await wc.debugger.sendCommand('Runtime.releaseObject',{objectId}).catch(()=>{});objectId=null;}
    }
  }finally{
    if(attached){if(listening){wc.debugger.removeListener('message',onChooser);await wc.debugger.sendCommand('Page.setInterceptFileChooserDialog',{enabled:false}).catch(()=>{});}if(objectId)await wc.debugger.sendCommand('Runtime.releaseObject',{objectId}).catch(()=>{});try{wc.debugger.detach();}catch(_){}}
  }
}
module.exports={AttachmentStore,MAX_FILE,MAX_FILES,MAX_TOTAL,safeName,previewType,inspectImage,allowedMediaURL,downloadAttachment,uploadViaInput};
