'use strict';
const fs=require('fs'),path=require('path'),os=require('os'),cp=require('child_process'),assert=require('node:assert/strict'),{pathToFileURL}=require('url');
const src=process.argv[2],transport=fs.readFileSync(path.join(src,'src-tauri/runtime/gateway/chat-transport.js'),'utf8');
const probe=transport.slice(transport.indexOf('function browserProbe('),transport.indexOf('\nfunction config(adapter)'));
assert(probe.startsWith('function browserProbe'));
const transportModule=require(path.join(src,'src-tauri/runtime/gateway/chat-transport')), {createAdapter}=require(path.join(src,'src-tauri/runtime/gateway/adapters')), {labels,structural}=require(path.join(src,'src-tauri/runtime/gateway/provider-locales'));let cfg=transportModule.config(createAdapter('gemini'));
const root=fs.mkdtempSync(path.join(os.tmpdir(),'synera-gemini-card-'));
const html=path.join(root,'fixture.html'),profile=path.join(root,'profile');
fs.writeFileSync(html,'<!doctype html><style>input-area-v2,rich-textarea,gem-attachment{display:block}input-area-v2{width:600px;padding:10px}gem-attachment{width:112px;height:112px}img{width:100px;height:100px}</style><main><user-query><gem-attachment class="gem-attachment-tile"><span class="gem-attachment-extension-label">TXT</span><span class="gem-attachment-text">history</span></gem-attachment></user-query><input-area-v2><div id="tray"></div><rich-textarea><div contenteditable="true" class="ql-editor" style="height:32px;width:500px"></div></rich-textarea><button aria-label="Upload &amp; tools">+</button><button aria-label="Send message">Send</button><input type="file" accept=".txt,.pdf"></input></input-area-v2></main>');
const chrome=cp.spawn('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',['--headless=new','--remote-debugging-port=0','--remote-debugging-address=127.0.0.1','--user-data-dir='+profile,'--no-first-run','--disable-extensions','--disable-background-networking','--disable-sync','--disable-default-apps','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1','about:blank'],{stdio:'ignore',windowsHide:true});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));let ws,id=0,waiting=new Map();
const cmd=(method,params={})=>new Promise((resolve,reject)=>{const key=++id;waiting.set(key,{resolve,reject});ws.send(JSON.stringify({id:key,method,params}));setTimeout(()=>{if(waiting.delete(key))reject(Error('Timeout '+method))},5000).unref()});
async function ev(expression){const r=await cmd('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value}
const doc=(stem,ext)=>'<gem-attachment class="gem-attachment-tile"><span class="gem-attachment-extension-label">'+ext+'</span><span class="gem-attachment-text">'+stem+'</span></gem-attachment>';
const img='<div class="file-preview"><img src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"><button aria-label="Remove attachment">x</button></div>';
async function check(label,markup,names,confirmed,pending=true){await ev('document.querySelector("#tray").innerHTML='+JSON.stringify(markup));const r=await ev('('+probe+')('+JSON.stringify(cfg)+',"attachment-status",'+JSON.stringify(names)+')');assert.equal(r.confirmed,confirmed,label+' '+JSON.stringify(r));assert.equal(r.pending,pending,label);console.log('PASS '+label)}
(async()=>{
 let target;for(let i=0;i<60;i++){try{const port=fs.readFileSync(path.join(profile,'DevToolsActivePort'),'utf8').split(/\r?\n/)[0];target=(await(await fetch('http://127.0.0.1:'+port+'/json/list')).json()).find(t=>t.type==='page');if(target)break}catch{}await sleep(200)}assert(target,'Browser fixture unavailable');
 ws=new WebSocket(target.webSocketDebuggerUrl);await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true})});
 ws.addEventListener('message',m=>{const r=JSON.parse(m.data),p=waiting.get(r.id);if(p){waiting.delete(r.id);r.error?p.reject(Error(r.error.message)):p.resolve(r.result)}});
 await cmd('Page.navigate',{url:pathToFileURL(html).href});await sleep(500);
 let total=0;
 const assertCase=(ok,label)=>{assert(ok,label);total++;};
 const run=(action,p='')=>ev('('+probe+')('+JSON.stringify(cfg)+','+JSON.stringify(action)+','+JSON.stringify(p)+')');
 const htmlFor=(provider,l)=>{
   const comp=provider==='gemini'?'<rich-textarea><div contenteditable="true" role="textbox" class="ql-editor" id="editor" style="height:40px;width:350px"></div></rich-textarea>':provider==='muse'?'<textarea id="editor"></textarea>':provider==='chatgpt'?'<div contenteditable="true" id="prompt-textarea" role="textbox" style="height:40px;width:350px"></div>':'<div class="ProseMirror" contenteditable="true" role="textbox" id="editor" style="height:40px;width:350px"></div>';
   const ctl='<div id="tray"></div>'+comp+'<button id="send">Send</button><button id="attach">+</button><input id="localfile" type="file" accept=".txt" multiple>';
   return '<main><div data-message-author-role="user"><button id="history">History</button></div><div role="search"><textarea id="search"></textarea></div>'+(provider==='gemini'?'<input-area-v2 style="display:block">'+ctl+'</input-area-v2>':'<form id="form">'+ctl+'</form>')+'<button id="outside">Other</button><input id="outsidefile" type="file" accept=".txt"></main>';
 };
 for(const provider of ['muse','gemini','chatgpt','claude']){
  cfg=transportModule.config(createAdapter(provider));
  for(const [locale,l] of Object.entries(labels)){
   await ev('document.body.innerHTML='+JSON.stringify(htmlFor(provider,l))+';document.documentElement.lang='+JSON.stringify(locale)+';window.counts={send:0,stop:0,other:0,attach:0};');
   const setup={send:l.send[0],attach:l.upload[0],search:l.search[0]};
   await ev('('+function(setup){
    const get=id=>document.getElementById(id),b=get('send'),ed=get('editor')||get('prompt-textarea');
    b.type='button';b.setAttribute('aria-label',setup.send);b.onclick=()=>counts.send++;
    get('attach').type='button';get('attach').setAttribute('aria-label',setup.attach);get('attach').onclick=()=>counts.attach++;
    get('outside').setAttribute('aria-label',setup.send);get('outside').onclick=()=>counts.other++;
    get('history').setAttribute('aria-label',setup.send);get('history').onclick=()=>counts.other++;
    get('search').setAttribute('placeholder',setup.search);
    if('value'in ed)ed.value='QA localized';else ed.innerText='QA localized';
   }.toString()+')('+JSON.stringify(setup)+')');
   const pre=await run('probe');assertCase(pre.composer&&pre.composerText==='QA localized',provider+' '+locale+' composer');
   assertCase((await run('send','QA localized')).ok,provider+' '+locale+' send');
   assertCase(await ev('counts.send===1&&counts.other===0'),provider+' '+locale+' wrong click');
   assertCase(await run('open-attachment-menu')===true&&await ev('counts.attach===1'),provider+' '+locale+' upload control');
   // Attachment input resolved within composer, never a different page form.
   assertCase(await ev('('+probe+')('+JSON.stringify(cfg)+',"file-input",[{name:"qa.txt",kind:"file"}])?.id')==='localfile',provider+' '+locale+' file input');
   await ev('document.getElementById("tray").innerHTML='+JSON.stringify('<div data-testid="attachment-chip"><span>qa.txt</span><button type="button" aria-label="'+l.remove[0]+'">x</button></div>'));
   const attach=await run('attachment-status',['qa.txt']);
   // Gemini document verification specifically requires its actual gem tile.
   if(provider==='gemini'){assertCase(attach.pending&&!attach.confirmed,provider+' '+locale+' reject unverified card');await ev('document.getElementById("tray").innerHTML='+JSON.stringify(doc('qa','TXT')));}
   const verified=await run('attachment-status',['qa.txt']);assertCase(verified.pending&&verified.confirmed,provider+' '+locale+' attachment card');
   await ev('document.getElementById("tray").innerHTML="<div role=progressbar>...</div>";');
   assertCase((await run('attachment-status',['qa.txt'])).loading,provider+' '+locale+' upload pending');
   await ev('(()=>{document.getElementById("tray").innerHTML="";const stop=document.createElement("button");stop.type="button";stop.id="stop";stop.setAttribute("aria-label",'+JSON.stringify(l.stop[0])+');stop.onclick=()=>counts.stop++;document.getElementById("send").parentElement.append(stop);})()');
   const active=await run('probe');assertCase(active.generating,provider+' '+locale+' stop detects activity');
   assertCase((await run('send','QA localized')).code==='GENERATING',provider+' '+locale+' no send during activity');
   assertCase((await run('stop-turn',{pageKey:active.pageKey,userCount:active.userCount,userText:active.userText})).ok&&await ev('counts.stop===1'),provider+' '+locale+' exact stop');
   await ev('(()=>{document.getElementById("stop").remove();const b=document.getElementById("send");const d=b.cloneNode(true);d.id="duplicate";d.onclick=()=>counts.other++;b.parentElement.append(d);})()');
   assertCase((await run('send','QA localized')).code==='SEND_BUTTON_NOT_FOUND',provider+' '+locale+' reject duplicate');
   await ev('(()=>{document.getElementById("duplicate").remove();const modal=document.createElement("div");modal.setAttribute("aria-modal","true");modal.innerHTML="<button id=agree>OK</button>";document.body.append(modal);document.getElementById("agree").onclick=()=>counts.other++;})()');
   assertCase((await run('send','QA localized')).code==='PROVIDER_ACTION_REQUIRED',provider+' '+locale+' modal no send');
   assertCase(await ev('counts.other===0'),provider+' '+locale+' no unrelated action');
   await ev('document.querySelector("[aria-modal]").remove();');
   // Structural recognition with an entirely unlisted label.
   const marker=provider==='muse'?['data-testid','hatch-composer-send-button']:provider==='gemini'?['class','send-button']:['data-testid','send-button'];
   await ev('document.getElementById("send").setAttribute("aria-label","UNKNOWN_LOCALE_987");document.getElementById("send").setAttribute('+JSON.stringify(marker[0])+','+JSON.stringify(marker[1])+');');
   assertCase((await run('send','QA localized')).ok,provider+' '+locale+' structural fallback');
  }
  console.log('PASS '+provider+' 10 locale fixtures and structural fallback');
 }
 // quota only actual provider UI, not quoted message.
 cfg=transportModule.config(createAdapter('gemini'));
 await ev('document.body.innerHTML='+JSON.stringify(htmlFor('gemini',labels.de))+';document.getElementById("history").parentElement.innerText="Nachrichtenlimit erreicht";');
 assertCase(!(await run('probe')).quotaLimited,'quoted quota must not block');
 await ev('const a=document.createElement("div");a.setAttribute("role","alert");a.innerText="Nachrichtenlimit erreicht";document.body.append(a);');
 assertCase((await run('probe')).quotaLimited,'German quota alert');
 // Actual production download-control functions, evaluated against synthetic images.
 const att=fs.readFileSync(path.join(src,'src-tauri/runtime/gateway/attachments.js'),'utf8');
 const inline=att.slice(att.indexOf('async function openGeminiInlineDownload('),att.indexOf('\nfunction closeGeminiInlineDownload('));
 const museDownload=att.slice(att.indexOf('function clickMuseViewerDownload('),att.indexOf('\nfunction closeMuseViewer('));
 for(const [locale,l] of Object.entries(labels)){
   const url=await ev('('+function(l){
     document.body.innerHTML='<generated-image style="display:block;position:relative;width:240px;height:180px"><img style="width:240px;height:180px"><button style="position:absolute;right:5px;top:5px" id="menu">...</button></generated-image>';
     window.downloadClicks=0;const canvas=document.createElement('canvas');canvas.width=240;canvas.height=180;const ctx=canvas.getContext('2d');ctx.fillStyle='navy';ctx.fillRect(0,0,240,180);
     const url=canvas.toDataURL();const img=document.querySelector('generated-image img');img.src=url;
     const menu=document.getElementById('menu');menu.setAttribute('aria-label',l.more[0]);menu.onclick=()=>{const b=document.createElement('button');b.setAttribute('role','menuitem');b.innerText=l.download[0];b.onclick=()=>downloadClicks++;document.body.append(b)};
     return img.decode().then(()=>url);
   }.toString()+')('+JSON.stringify(l)+')');
   const ok=await ev('('+inline+')('+JSON.stringify(url)+')');
   assertCase(ok&&await ev('downloadClicks===1'),locale+' Gemini localized image download');
   assertCase(await ev('('+inline+')("data:image/png;base64,wrong")')===false,locale+' wrong image rejected');
   await ev('('+function(l){
     document.body.innerHTML='<button id=old>Old</button>';const old=document.getElementById('old');old.innerText=l.download[0];old.onclick=()=>downloadClicks+=100;window.__kantorViewerProbe={controls:new Set([old])};
     const next=document.createElement('button');next.innerText=l.download[0];next.onclick=()=>downloadClicks++;document.body.append(next);window.downloadClicks=0;
   }.toString()+')('+JSON.stringify(l)+')');
   assertCase(await ev('('+museDownload+')()')===true&&await ev('downloadClicks===1'),locale+' Muse new viewer download');
 }
 cfg=transportModule.config(createAdapter('gemini'));
 for(const locale of ['ja','es']){
   await ev('document.body.innerHTML='+JSON.stringify(htmlFor('gemini',labels[locale]))+';window.uploadClicks=0;');
   const [trigger,item]=locale==='ja'?['アップロードとツール','ファイルをアップロード. ドキュメント、データ、コードファイル']:['Subidas y herramientas','Subir archivos. Documentos, datos, archivos de código'];
   await ev('('+function(trigger,item){
      const b=document.getElementById('attach');b.type='button';b.setAttribute('aria-label',trigger);b.onclick=()=>{const p=document.createElement('div');p.setAttribute('role','menu');const m=document.createElement('button');m.setAttribute('role','menuitem');m.setAttribute('aria-label',item);m.innerText=item;m.onclick=()=>uploadClicks++;p.append(m);document.body.append(p);};
   }.toString()+')('+JSON.stringify(trigger)+','+JSON.stringify(item)+')');
   assertCase(await run('open-attachment-menu')===true,locale+' observed native menu trigger');
   assertCase(await run('open-attachment-menu')===true&&await ev('uploadClicks===1'),locale+' observed native menu item');
   await ev('delete window.__syneraAttachmentMenu;uploadClicks=0;');
   assertCase(await run('open-attachment-menu')===false&&await ev('uploadClicks===0'),locale+' previously open menu is not eligible');
 }
 console.log('PASS localized Gemini and Muse download control fixtures');
 console.log('PASS '+total+' independent assertions');
})().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{try{ws?.close()}catch{};chrome.kill();await sleep(600);try{fs.rmSync(root,{recursive:true,force:true,maxRetries:3})}catch{}});
