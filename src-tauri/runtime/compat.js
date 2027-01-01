'use strict';
// Local-only compatibility bridge. No Electron, no TCP listener, no remote IPC.
const {EventEmitter}=require('events'),path=require('path'),fs=require('fs'),os=require('os'),crypto=require('crypto'),readline=require('readline');
const root=process.env.SYNERA_DATA;if(!root)throw Error('SYNERA_DATA missing');
fs.mkdirSync(root,{recursive:true});
const send=v=>process.stdout.write(JSON.stringify(v)+'\n');
const downloadPending=new Map();const pending=new Map(),handlers=new Map(),windows=new Set(),sessions=new Map();
function native(method,params={}){return new Promise((resolve,reject)=>{
 const id=crypto.randomUUID(),timer=setTimeout(()=>{pending.delete(id);reject(Error('Native operation timeout: '+method));},180000);
 pending.set(id,{resolve,reject,timer});send({type:'native',id,method,params});
});}
const app=new EventEmitter();app.commandLine={hasSwitch:()=>true};app.getPath=k=>({userData:root,sessionData:root,appData:root,home:os.homedir(),downloads:path.join(os.homedir(),'Downloads'),temp:os.tmpdir()}[k]||root);app.setPath=()=>{};app.getVersion=()=> require('./version.json').version;app.whenReady=()=>Promise.resolve();app.quit=()=>{};
const ipcMain={handle:(name,fn)=>handlers.set(name,fn)};
let mainSender=null;
function error(code,message){return Object.assign(Error(message),{code});}
class Session extends EventEmitter {
 constructor(partition){super();this.partition=partition;this.profile=partition.replace(/^persist:/,'').replace(/[^a-z0-9-]/gi,'-').toLowerCase();}
 setPermissionRequestHandler(){}setPermissionCheckHandler(){}
 async clearProfile(){return native('delete-profile',{profile:this.profile});}
}
const session={fromPartition:p=>{if(!sessions.has(p))sessions.set(p,new Session(p));return sessions.get(p)}};
class WC extends EventEmitter {
 constructor(win,sess){super();this.win=win;this.id=win.id;this.session=sess;this.url='about:blank';this.debugger=new EventEmitter();let attached=false;Object.assign(this.debugger,{isAttached:()=>attached,attach:()=>{attached=true},detach:()=>{attached=false},sendCommand:(method,params={})=>this.cdp(method,params)});this.mainFrame={framesInSubtree:[]};}
 isDestroyed(){return this.win.destroyed}
 getURL(){return this.url}
 setWindowOpenHandler(){}
 send(event,data){if(this.win.main)send({type:'event',event,data})}
 async cdp(method,params={}){await this.win.ready;if(this.win.destroyed)throw Error('Browser closed');return native('cdp',{id:this.win.id,method,params})}
 async executeJavaScript(expression){const data=await this.cdp('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true,userGesture:true});if(data.exceptionDetails)throw Error(data.exceptionDetails.exception?.description||data.exceptionDetails.text||'JavaScript error');this.url=await native('url',{id:this.win.id}).catch(()=>this.url);return data.result?.value;}
 async loadURL(url){return this.win.loadURL(url)}
 async nativeDownload(service,media,destination,limit,clickExpr,timeoutMs){
  // Unprompted downloads are denied in the host. Arm one exact account
  // window and one destination only while a verified control is invoked.
  if(!clickExpr&&media.url?.startsWith('https:'))throw error('NATIVE_DOWNLOAD_UNAVAILABLE','Gunakan sumber media yang dapat diambil dari halaman.');
  let expression=clickExpr;
  if(!expression&&/^sandbox:\/mnt\/data\//i.test(media.url||'')){
   expression='(()=>{const turns=[...document.querySelectorAll("[data-turn-response=answer],[data-message-author-role=assistant]")];const a=turns.at(-1)&&[...turns.at(-1).querySelectorAll("a")].find(a=>a.href==='+JSON.stringify(media.url)+'&&a.getBoundingClientRect().width>0);if(!a)return false;a.click();return true})()';
  }
  if(!expression)throw error('DOWNLOAD_LINK','Kontrol unduh tidak tersedia.');
  const token=crypto.randomUUID();let timer;
  const result=new Promise((resolve,reject)=>{timer=setTimeout(()=>{downloadPending.delete(token);reject(error('DOWNLOAD_TIMEOUT','Unduhan belum selesai.'));},timeoutMs);downloadPending.set(token,{resolve,reject});});
  result.catch(()=>{});
  try{await native('download-arm',{id:this.win.id,service,token,path:destination,limit,expected:'',opaqueImage:service==='gemini'&&media.kind==='image'&&media.geminiOpaqueImage===true&&!!clickExpr,source:String(media.url||'')});if(!await (typeof expression==='function'?expression():this.executeJavaScript(expression)))throw error('DOWNLOAD_LINK','Kontrol unduh tidak ditemukan.');await result;return {quality:clickExpr?'original':'display'};}
  finally{clearTimeout(timer);downloadPending.delete(token);await native('download-disarm',{id:this.win.id,token}).catch(()=>{});}
 }
 async artifactFrame(){
  const tree=await this.cdp('Page.getFrameTree');const found=[];
  const walk=t=>{if(!t)return;try{if(new URL(t.frame.url).hostname.endsWith('.frame.claudeusercontent.com'))found.push(t.frame);}catch{}for(const c of t.childFrames||[])walk(c);};
  walk(tree.frameTree);if(found.length!==1)return null;
  try{
   const world=await this.cdp('Page.createIsolatedWorld',{frameId:found[0].id,worldName:'synera-artifact'});
   return {url:found[0].url,executeJavaScript:async expression=>{const r=await this.cdp('Runtime.evaluate',{expression,contextId:world.executionContextId,returnByValue:true,awaitPromise:true,userGesture:true});if(r.exceptionDetails)throw Error('Artifact frame evaluation failed');return r.result?.value;}};
  }catch{return null}
 }
 async capturePage(bounds){const options={format:'png',fromSurface:true,captureBeyondViewport:false};if(bounds)options.clip={...bounds,scale:1};const r=await this.cdp('Page.captureScreenshot',options);const png=Buffer.from(r.data||'','base64');return {isEmpty:()=>!png.length,toPNG:()=>png};}
 downloadURL(){throw error('NATIVE_DOWNLOAD_UNAVAILABLE','Unduhan native belum diaktifkan pada build pengembangan.')}
}
class BrowserWindow extends EventEmitter{
 constructor(opts={}){super();this.opts=opts;this.main=!!opts.webPreferences?.preload;this.id=this.main?'main':'agent-'+crypto.randomUUID();this.destroyed=false;this.visible=!!opts.show;this.ready=Promise.resolve();this.created=false;
 this.webContents=new WC(this,opts.webPreferences?.session||session.fromPartition(opts.webPreferences?.partition||'main'));windows.add(this);
 if(this.main){mainSender=this.webContents;this.visible=true;}
 }
 async loadURL(url){
  if(this.destroyed)throw Error('Browser closed');
  if(this.main)throw Error('Main navigation forbidden');
  const previously=this.webContents.url;
  if(!this.created){this.created=true;this.ready=native('create',{id:this.id,profile:this.webContents.session.profile,url,title:this.opts.title,width:this.opts.width,height:this.opts.height,visible:this.visible,authPopup:!!this.opts.authPopup,dockable:!!this.opts.dockable});}
  else{await this.ready;this.ready=native('navigate',{id:this.id,url});}
  await this.ready;
  const started=Date.now();let observed=previously;
  for(let i=0;i<60;i++){
    try{
      const st=await this.webContents.cdp('Runtime.evaluate',{expression:'({href:location.href,state:document.readyState})',returnByValue:true});
      const v=st.result?.value;
      if(v?.href&&v.href!=='about:blank'){
        observed=v.href;this.webContents.url=observed;
        const ready=v.state==='complete'||v.state==='interactive';
        if(ready&&(observed!==previously||observed===url||Date.now()-started>3500)){await new Promise(r=>setTimeout(r,350));break;}
      }
    }catch{}
    await new Promise(r=>setTimeout(r,250));
  }
  this.webContents.url=await native('url',{id:this.id}).catch(()=>observed);
  if(this.webContents.url==='about:blank')throw Error('Halaman layanan belum selesai dimuat.');
  return true;
 }
 loadFile(){return Promise.resolve()}
 isDestroyed(){return this.destroyed} isVisible(){return this.visible}
 removeMenu(){}setMenuBarVisibility(){}setContentSize(){}
 setSkipTaskbar(){}
 async focus(){if(this.main)return native('focus-main',{}).catch(()=>{});if(this.created&&this.visible){await this.ready;if(this.visible&&!this.destroyed)await native('show',{id:this.id});}}
 async show(){this.visible=true;if(!this.main&&this.created){await this.ready;if(this.visible&&!this.destroyed)await native('show',{id:this.id});}}
 async hide(){this.visible=false;if(!this.main&&this.created){await this.ready;if(!this.visible&&!this.destroyed)await native('hide',{id:this.id});}} async setTitle(title){this.opts.title=title;if(!this.main&&this.created){await this.ready;if(!this.destroyed)await native('title',{id:this.id,title});}}
 async destroyAndWait(){if(this.destroyed)return true;await this.ready;if(!this.main&&this.created)await native('destroy',{id:this.id});this.destroyed=true;windows.delete(this);this.emit('closed');return true;}
 destroy(){if(this.destroyed)return;this.destroyed=true;windows.delete(this);if(!this.main&&this.created)this.ready.catch(()=>{}).then(()=>native('destroy',{id:this.id})).catch(()=>{});this.emit('closed');}
 static getAllWindows(){return [...windows]}
}
const dialog={
 async showOpenDialog(_win,opts){const props=opts.properties||[];const filePaths=await native('dialog',{kind:props.includes('openDirectory')?'folder':props.includes('multiSelections')?'multi':'file',title:opts.title});return {canceled:!filePaths.length,filePaths};},
 async showSaveDialog(_win,opts){const list=await native('dialog',{kind:'save',title:opts.title,name:path.basename(opts.defaultPath||'attachment')});return {canceled:!list.length,filePath:list[0]};}
};
const shell={openExternal:url=>native('external',{url})};
const rl=readline.createInterface({input:process.stdin,crlfDelay:Infinity});
const handbackHandlers=new Set();
function onBrowserHandback(fn){handbackHandlers.add(fn);}
let shutdown=false;
function stop(){if(shutdown)return;shutdown=true;app.emit('before-quit');setTimeout(()=>process.exit(0),350).unref();}
rl.on('close',stop);
rl.on('line',async line=>{
 let v;try{v=JSON.parse(line)}catch{return}
 if(v.type==='native-reply'){const p=pending.get(v.id);if(!p)return;pending.delete(v.id);clearTimeout(p.timer);v.ok?p.resolve(v.value):p.reject(Error(v.error));return;}
 if(v.type==='browser-event'){for(const w of windows)if(w.id===v.id){w.webContents.debugger.emit('message',null,v.method,v.params);break;}return;}
 if(v.type==='browser-handback'){for(const fn of handbackHandlers)try{fn(v.id)}catch{}return;}
 if(v.type==='window-hidden'){for(const w of windows)if(w.id===v.id){w.visible=false;break;}return;}
 if(v.type==='download-event'){const d=downloadPending.get(v.token);if(d){v.ok?d.resolve(v):d.reject(error('DOWNLOAD_FAILED','Unduhan tidak selesai atau melebihi batas.'));}return;}
 if(v.type==='shutdown'){stop();return;}
 if(v.type!=='invoke')return;
 try{const fn=handlers.get(v.channel);if(!fn||!mainSender)throw Error('Unknown or unavailable engine operation');const value=await fn({sender:mainSender},...(Array.isArray(v.args)?v.args:[]));send({type:'reply',id:v.id,ok:true,value:value??null});}
 catch(e){send({type:'reply',id:v.id,ok:false,error:String(e.message||e)});}
});
module.exports={app,BrowserWindow,ipcMain,dialog,shell,session,native,onBrowserHandback};
