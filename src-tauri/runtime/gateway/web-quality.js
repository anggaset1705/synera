'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),http=require('node:http'),cp=require('node:child_process');
const {safePath,hash}=require('./workspace');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const browserCandidates=process.platform==='win32'?[
 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'
]:['/usr/bin/google-chrome','/usr/bin/chromium','/usr/bin/chromium-browser'];
const mime={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.gif':'image/gif','.woff2':'font/woff2','.woff':'font/woff'};
async function browserPath(){for(const f of browserCandidates)try{if((await fs.stat(f)).isFile())return f}catch{}throw Error('Supported local Chrome/Edge browser unavailable.')}
async function cdp(url){
 const ws=new WebSocket(url);let id=0;const pending=new Map(),listeners=new Set();
 await new Promise((ok,no)=>{const t=setTimeout(()=>no(Error('Browser connection timeout')),5000);ws.addEventListener('open',()=>{clearTimeout(t);ok()},{once:true});ws.addEventListener('error',()=>{clearTimeout(t);no(Error('Browser connection failed'))},{once:true})});
 ws.addEventListener('message',e=>{let m;try{m=JSON.parse(e.data)}catch{return}if(m.method)for(const f of listeners)f(m);const x=pending.get(m.id);if(x){pending.delete(m.id);clearTimeout(x.timer);m.error?x.no(Error('Browser protocol error: '+m.error.message)):x.ok(m.result)}});
 const end=()=>{for(const x of pending.values()){clearTimeout(x.timer);x.no(Error('Browser disconnected'))}pending.clear()};ws.addEventListener('close',end);
 return {on(f){listeners.add(f)},call(method,params={},sessionId){return new Promise((ok,no)=>{const n=++id,timer=setTimeout(()=>{pending.delete(n);no(Error('Browser operation timeout: '+method))},12000);pending.set(n,{ok,no,timer});ws.send(JSON.stringify({id:n,method,params,...(sessionId?{sessionId}:{})}))})},close(){ws.close();end()}};
}
// Declarative owner steps; no provider-supplied JS expressions or shell.
async function exercise({call,checks,steps,url,frameId}){
 const {executionContextId}=await call('Page.createIsolatedWorld',{frameId,worldName:'synera-qa-world'});
 const evalIn=async(expression)=>{const r=await call('Runtime.evaluate',{expression,contextId:executionContextId,returnByValue:true});if(r.exceptionDetails)throw Error('Browser step evaluation failed');return r.result.value;};
 const target=s=>'(document.querySelector('+JSON.stringify(s)+'))';
 const visible=s=>'(()=>{const el='+target(s)+';if(!el)return false;const r=el.getBoundingClientRect(),c=getComputedStyle(el);return r.width>0&&r.height>0&&c.display!=="none"&&c.visibility!=="hidden"&&Number(c.opacity)>0})()';
 let halted=false;for(const [i,step] of steps.entries()){
  let ok=false;try{
   if(halted)throw Error('Prior step failed');
   if(await evalIn('location.href')!==url)throw Error('Navigation away from fixture');
   if(step.op==='click'||step.op==='fill'){
    const point=await evalIn('(()=>{const el='+target(step.selector)+';if(!el||el.disabled)return null;el.scrollIntoView({block:"center",inline:"center"});const r=el.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;const hit=document.elementFromPoint(x,y);return r.width>0&&r.height>0&&x>=0&&y>=0&&x<innerWidth&&y<innerHeight&&(hit===el||el.contains(hit))?{x,y}:null})()');
    if(!point)throw Error('Target not interactable');
    if(step.op==='fill'&&!await evalIn('(()=>{const el='+target(step.selector)+';return !!el&&(el.tagName==="TEXTAREA"||el.tagName==="INPUT"&&["text","search","email","tel","url"].includes(el.type))&&!el.readOnly})()'))throw Error('Only normal editable text fields allowed');
    await call('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...point});await call('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...point});
    if(step.op==='fill'){if(!await evalIn('(()=>{const el='+target(step.selector)+';if(document.activeElement!==el)return false;el.select();return true})()'))throw Error('Input not focused');await call('Input.insertText',{text:step.value});ok=await evalIn('('+target(step.selector)+'?.value === '+JSON.stringify(step.value)+')');}else ok=true;
   }else{
    const expression=step.op==='assert-visible'?visible(step.selector):step.op==='assert-text'?'('+target(step.selector)+'?.innerText?.trim() === '+JSON.stringify(step.value)+')':'('+target(step.selector)+'?.value === '+JSON.stringify(step.value)+')';
    for(let n=0;n<20;n++){if(await evalIn(expression)===true){ok=true;break}await wait(100)}
   }
   if(ok){await wait(50);ok=await evalIn('location.href')===url;}
  }catch{}if(!ok)halted=true;checks.push({name:'Interactive browser step '+(i+1)+' '+step.op,ok:ok===true,detail:ok?'Actual Chromium DOM/input check passed':halted?'Step failed or blocked by previous failure':'Not verified'});
 }
}
async function staticVisual({root,policy,evidenceDir,interactive=false}){
 const exe=await browserPath(),profile=await fs.mkdtemp(path.join(evidenceDir,'browser-')),checks=[],artifacts=[];let proc,client,server,exited=false;
 // Serve only static file types from the bounded candidate copy; no project JS,
 // external resources, forms, frames, SVG or remote pages.
 const csp="default-src 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; connect-src 'none'; worker-src 'none'; sandbox allow-same-origin"+(interactive?" allow-scripts; script-src 'self'":"");
 try{
  const entry=await safePath(root,policy.entry);if(!(await fs.lstat(entry)).isFile())throw Error('Preview entry missing.');
  server=http.createServer(async(req,res)=>{try{
   if(req.method!=='GET')throw Error('Method');const u=new URL(req.url,'http://localhost');if(u.search||u.hash)throw Error('Query');
   const rel=decodeURIComponent(u.pathname.slice(1));const ext=path.extname(rel).toLowerCase();if(interactive&&!rel.startsWith('qa-output/'))throw Error('Only generated preview files allowed');const type=mime[ext]||(interactive&&['.js','.mjs'].includes(ext)?'text/javascript; charset=utf-8':null);if(!type)throw Error('Type');
   const f=await safePath(root,rel),st=await fs.lstat(f);if(!st.isFile()||st.size>10*1024*1024)throw Error('File');
   res.writeHead(200,{'Content-Type':type,'Content-Security-Policy':csp,'X-Content-Type-Options':'nosniff','Cache-Control':'no-store','X-DNS-Prefetch-Control':'off'});res.end(await fs.readFile(f));
  }catch{res.writeHead(404,{'Content-Type':'text/plain','Content-Security-Policy':csp});res.end('Not available')}});
  await new Promise((ok,no)=>{server.once('error',no);server.listen(0,'127.0.0.1',ok)});
  const origin='http://127.0.0.1:'+server.address().port,url=origin+'/'+policy.entry.split('/').map(encodeURIComponent).join('/');
  proc=cp.spawn(exe,['--headless=new','--remote-debugging-port=0','--remote-debugging-address=127.0.0.1','--user-data-dir='+profile,'--no-first-run','--no-default-browser-check','--disable-extensions','--disable-background-networking','--disable-sync','--disable-component-update','--disable-default-apps','--force-webrtc-ip-handling-policy=disable_non_proxied_udp','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1','about:blank'],{windowsHide:true,stdio:'ignore'});
  proc.on('error',()=>{exited=true});proc.on('exit',()=>{exited=true});
  let port,endpoint;for(let i=0;i<80&&!exited;i++){try{[port,endpoint]=(await fs.readFile(path.join(profile,'DevToolsActivePort'),'utf8')).trim().split(/\r?\n/);if(/^\d+$/.test(port)&&endpoint.startsWith('/devtools/browser/'))break}catch{}await wait(125)}
  if(!port||!endpoint||exited)throw Error('Headless browser did not start.');
  client=await cdp('ws://127.0.0.1:'+port+endpoint);
  const {targetId}=await client.call('Target.createTarget',{url:'about:blank'}),{sessionId}=await client.call('Target.attachToTarget',{targetId,flatten:true});
  const call=(m,p)=>client.call(m,p,sessionId);
  await call('Page.enable');await call('Network.enable');
  let externalRequests=0,interceptionFailed=false,jsErrors=0; if(interactive)await call('Runtime.enable');
  client.on(m=>{if(interactive&&m.sessionId===sessionId&&m.method==='Runtime.exceptionThrown')jsErrors++;if(m.method==='Fetch.requestPaused'&&m.sessionId===sessionId){
   const u=String(m.params.request.url||''),allowed=u.startsWith(origin+'/')||u.startsWith('data:');
   if(!allowed)externalRequests++;
   call(allowed?'Fetch.continueRequest':'Fetch.failRequest',{requestId:m.params.requestId,...(allowed?{}:{errorReason:'BlockedByClient'})}).catch(()=>{interceptionFailed=true});
  }});
  await call('Fetch.enable',{patterns:[{urlPattern:'*',requestStage:'Request'}]});
  for(const v of policy.viewports){
   await call('Emulation.setDeviceMetricsOverride',{width:v.width,height:v.height,deviceScaleFactor:1,mobile:false});
   const nav=await call('Page.navigate',{url});if(nav.errorText)throw Error('Local preview navigation failed');
   let info;for(let i=0;i<60;i++){
    const result=await call('Runtime.evaluate',{expression:'({url:location.href,ready:document.readyState})',returnByValue:true});if(result.result.value?.url===url&&result.result.value.ready==='complete')break;if(i===59)throw Error('Preview load timeout');await wait(100)
   }
   if(interactive){await exercise({call,checks,steps:policy.steps,url,frameId:nav.frameId});const png=Buffer.from((await call('Page.captureScreenshot',{format:'png',captureBeyondViewport:false})).data,'base64');if(png.length<24||png.readUInt32BE(16)!==v.width||png.readUInt32BE(20)!==v.height)throw Error('Unexpected interaction screenshot dimensions');const name='interaction-'+v.width+'x'+v.height+'.png';await fs.writeFile(path.join(evidenceDir,name),png,{flag:'wx'});artifacts.push({file:name,sha256:hash(png),width:v.width,height:v.height});continue;}
   const expression='(async()=>{await document.fonts.ready;const selectors='+JSON.stringify(policy.selectors)+';return {width:innerWidth,scroll:document.documentElement.scrollWidth,body:!!document.body&&document.body.innerText.trim().length>0,broken:[...document.images].filter(i=>!i.complete||i.naturalWidth===0).length,selectors:selectors.map(s=>{const e=document.querySelector(s);if(!e)return false;const r=e.getBoundingClientRect(),c=getComputedStyle(e);return r.width>0&&r.height>0&&c.display!=="none"&&c.visibility!=="hidden"&&Number(c.opacity)>0}),load:performance.getEntriesByType("navigation")[0]?.loadEventEnd||0};})()';
   const r=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});info=r.result.value;if(!info||r.exceptionDetails)throw Error('Visual metrics unavailable');
   const tag=v.width+'x'+v.height;
   checks.push({name:'Visual layout '+tag,ok:info.width===v.width&&info.scroll<=v.width+1&&info.body&&info.broken===0&&info.selectors.every(Boolean),detail:'Actual Chromium static render: width '+info.width+', scroll '+info.scroll+', broken images '+info.broken+', visible selectors '+info.selectors.filter(Boolean).length+'/'+policy.selectors.length});
   if(policy.maxLoadMs!==undefined)checks.push({name:'Static navigation '+tag,ok:Number.isFinite(info.load)&&info.load>0&&info.load<=policy.maxLoadMs,detail:Math.round(info.load)+' ms / '+policy.maxLoadMs+' ms local threshold; not Core Web Vitals'});
   const png=Buffer.from((await call('Page.captureScreenshot',{format:'png',captureBeyondViewport:false})).data,'base64');
   if(png.length<24||png.readUInt32BE(16)!==v.width||png.readUInt32BE(20)!==v.height)throw Error('Unexpected screenshot dimensions');
   const name='preview-'+tag+'.png';await fs.writeFile(path.join(evidenceDir,name),png,{flag:'wx'});artifacts.push({file:name,sha256:hash(png),width:v.width,height:v.height});
  }
  if(interactive)checks.push({name:'Interactive uncaught JavaScript errors',ok:jsErrors===0,detail:jsErrors+' uncaught errors in browser session'});
  checks.push({name:interactive?'Interaction preview network boundary':'Preview network boundary',ok:externalRequests===0&&!interceptionFailed,detail:externalRequests+' external requests observed by CDP; only local fixture resources allowed'});
  return {checks,artifacts};
 }finally{
  if(client){try{await client.call('Browser.close')}catch{}client.close()}
  if(proc&&!exited){proc.kill();for(let i=0;i<20&&!exited;i++)await wait(100)}
  if(server)await new Promise(ok=>{server.close(ok);server.closeAllConnections?.()});
  await fs.rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:200}).catch(()=>{});
 }
}
const interactiveVisual=({root,policy,evidenceDir})=>staticVisual({root,policy:{entry:policy.entry,viewports:[policy.viewport],steps:policy.steps},evidenceDir,interactive:true});
module.exports={staticVisual,interactiveVisual};
