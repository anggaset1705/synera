'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http'),{spawn}=require('node:child_process');
const {createAdapter}=require('./adapters');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'synera-edge-fixture-'));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const providers={
 muse:{editor:'<textarea aria-label="Message" placeholder="Message"></textarea>',button:'data-testid="hatch-composer-send-button"',user:'<div data-message-author="user"></div>'},
 gemini:{editor:'<rich-textarea><div contenteditable="true" role="textbox" aria-label="Enter a prompt for Gemini"></div></rich-textarea>',button:'class="send-button"',user:'<user-query></user-query>'},
 chatgpt:{editor:'<div id="prompt-textarea" contenteditable="true"></div>',button:'data-testid="send-button"',user:'<div data-message-author-role="user"></div>'},
 claude:{editor:'<div contenteditable="true" role="textbox"></div>',button:'data-testid="send-button"',user:'<div data-testid="user-message"></div>'}
};
const fixture=service=>{const p=providers[service];return '<!DOCTYPE html><meta charset="utf-8"><style>textarea,[contenteditable]{display:block;white-space:pre-wrap;width:400px;min-height:55px;border:1px solid grey}button{width:80px;height:40px}#turns>*{display:block;white-space:pre-wrap;min-height:20px}form{margin:12px}</style><main><div id="turns"></div><form>'+p.editor+'<div id="uploads"></div><button type="submit" aria-label="Send" '+p.button+'>Send</button></form></main><script>window.count=0;window.sent=[];const editor=()=>document.querySelector("textarea,[contenteditable=true]");const val=()=>editor().value??editor().innerText;function send(){const t=val().trim();if(!t)return;const node=document.createElement("template");node.innerHTML='+JSON.stringify(p.user)+';const b=node.content.firstChild;b.textContent=t;document.getElementById("turns").append(b);count++;sent.push(t);if(editor().tagName==="TEXTAREA")editor().value="";else editor().textContent="";document.getElementById("uploads").replaceChildren();};document.querySelector("form").addEventListener("submit",e=>{e.preventDefault();send()});document.addEventListener("keydown",e=>{if(e.key==="Enter"&&!e.shiftKey&&e.target===editor()){e.preventDefault();send()}});</script>';};
const server=http.createServer((req,res)=>{const service=req.url.split('/')[1];if(!providers[service]){res.writeHead(404);return res.end();}res.setHeader('Content-Type','text/html');res.end(fixture(service));});
let edge,sock;
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
 edge=spawn('C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',['--headless=new','--disable-gpu','--disable-background-networking','--no-first-run','--no-default-browser-check','--disable-component-update','--remote-debugging-port=0','--user-data-dir='+tmp,'about:blank'],{windowsHide:true,stdio:'ignore'});
 const portFile=path.join(tmp,'DevToolsActivePort');for(let i=0;i<100&&!fs.existsSync(portFile);i++)await sleep(100);assert(fs.existsSync(portFile),'Edge DevTools not started');
 const port=fs.readFileSync(portFile,'utf8').trim().split(/\r?\n/)[0];
 const pages=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json(),page=pages.find(x=>x.type==='page');assert(page);
 sock=new WebSocket(page.webSocketDebuggerUrl);await new Promise((res,rej)=>{sock.addEventListener('open',res,{once:true});sock.addEventListener('error',rej,{once:true});});
 let seq=0;const pending=new Map();
 sock.addEventListener('message',e=>{const d=JSON.parse(e.data);const p=pending.get(d.id);if(p){clearTimeout(p.timer);pending.delete(d.id);d.error?p.reject(Error(d.error.message)):p.resolve(d.result);}});
 const cdp=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;const timer=setTimeout(()=>{pending.delete(id);reject(Error('timeout '+method));},7000);pending.set(id,{resolve,reject,timer});sock.send(JSON.stringify({id,method,params}));});
 const evaluate=async expression=>{const v=await cdp('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(v.exceptionDetails)throw Error(JSON.stringify(v.exceptionDetails));return v.result.value;};
 const session={evaluate};
 await cdp('Page.enable');
 let prior;
 for(const service of Object.keys(providers)){
  const a=createAdapter(service),token=service.padEnd(32,'a'),root='C:\\SYNERA-QA\\'+service;
  if(prior)await cdp('Page.removeScriptToEvaluateOnNewDocument',{identifier:prior});
  // ONLY the test fixture uses localhost instead of a real provider hostname.
  const boot=a.nativeQueueScript(token,true).replace('location.hostname!==host',"location.hostname!=='127.0.0.1'");
  prior=(await cdp('Page.addScriptToEvaluateOnNewDocument',{source:boot})).identifier;
  await cdp('Page.navigate',{url:origin+'/'+service+'/thread'});for(let i=0;i<60;i++){if(await evaluate('location.href==='+JSON.stringify(origin+'/'+service+'/thread')+'&&document.readyState==="complete"'))break;await sleep(50);}
  const poll=()=>a.pollNativeQueue(session,token);
  assert((await poll()).installed);assert((await poll()).ready);
  assert.equal(await evaluate('document.querySelectorAll("textarea,[contenteditable=true]").length'),1);
  const type=async text=>{await evaluate('document.querySelector("textarea,[contenteditable=true]").focus()');await cdp('Input.insertText',{text});};
  const click=async()=>{const p=await evaluate('(()=>{const r=document.querySelector("button").getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()');await cdp('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...p});await cdp('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...p});};
  const enter=async()=>{await cdp('Input.dispatchKeyEvent',{type:'rawKeyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});await cdp('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});};
  for(const [i,send] of [click,enter].entries()){
   const text='Folder proyek apa? '+(i+1);await type(text);
   if(i===1){await evaluate('document.getElementById("uploads").innerHTML=\'<button type="button" aria-label="Remove attachment">file.txt</button>\'');}
   await send();const q=(await poll()).pending;assert(q,service+' did not capture real '+(i?'Enter':'click'));
   assert.equal(q.text,text);assert.equal(await evaluate('count'),i,'provider sent before gateway');
   const enhanced=text+'\n\n[Proyek SYNERA: '+service+' | Folder PC: '+root+']';
   await a.sendMessage(session,enhanced,{nativeRequest:q,strictUserTurn:true,nativeAttachment:!!q.attachment,sendPollMs:20,confirmPollMs:20,confirmTimeoutMs:3000,delay:sleep});
   await a.ackNativeQueue(session,q);
   assert.equal(await evaluate('count'),i+1);assert.equal((await evaluate('sent'))[i].replace(/\s+/g,' ').trim(),enhanced.replace(/\s+/g,' ').trim());
   assert.equal((await poll()).pending,null);
   if(service==='muse'&&i===0){
    await evaluate(`document.getElementById('turns').insertAdjacentHTML('beforeend','<div data-message-author-role="assistant" style="min-height:50px"><div aria-busy="true" style="height:30px">Old document preview</div></div>');true`);
    const flags=await a.readReply(session);assert(flags.mediaPending);assert.notEqual(flags.diagnostic.send,'none');assert(!flags.generating);
   }
  }
  const disabled=a.nativeQueueScript('b'.repeat(32),false).replace('location.hostname!==host',"location.hostname!=='127.0.0.1'");
  await evaluate(disabled);await type('Chat biasa tanpa folder');await click();assert.equal(await evaluate('count'),3);assert.equal((await evaluate('sent'))[2],'Chat biasa tanpa folder');
  console.log('PASS '+service+' browser fixture: one editor, trusted click, trusted Enter + native attachment, one verified context message each, ordinary chat without folder.');
 }
 await cdp('Browser.close').catch(()=>{});
})().catch(e=>{console.error(e.stack);process.exitCode=1}).finally(async()=>{try{sock?.close();}catch{}server.close();if(edge&&!edge.killed){try{edge.kill();}catch{}}await sleep(500);try{fs.rmSync(tmp,{recursive:true,force:true});}catch{}});
