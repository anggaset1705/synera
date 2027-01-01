// Isolated persistent Electron sessions; no password storage by this manager.
const { BrowserWindow, session } = require('electron');
const {ConversationRegistry,ensureContext,recordContext}=require('./conversations');
const { uploadViaInput, downloadAttachment } = require('./attachments');
const {artifactWindow,isArtifactURL}=require('./claude-artifact');
const SERVICE_URLS = {
  muse:'https://muse.ai/', chatgpt:'https://chatgpt.com/',
  claude:'https://claude.ai/', gemini:'https://gemini.google.com/'
};
const CHAT_START={muse:'https://muse.ai/thread/new',gemini:'https://gemini.google.com/app',chatgpt:'https://chatgpt.com/',claude:'https://claude.ai/new'};
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const {inspectHealth,boundedRead}=require("./session-health");
const {conversationUrl,blank}=require("./conversations");
class ElectronBrowserManager {
  constructor(opts={}) { this.registry=new ConversationRegistry(opts.conversationFile);this.windows = new Map(); this.transportStates=new Map(); this.busy = new Set(); this.closing = false; this.artifactWindows=new Set();this.hasReceipt=opts.hasReceipt||(()=>false);this.idleSweep=false;this.isReserved=opts.isReserved||(()=>false);this.policy=opts.policy||null;this.retiring=new Map();this.retired=0;this.probes=0;this.healthWait=opts.healthWait; }
  async ensureBrowser(id, service, opts = {}) {
    if (!id || !SERVICE_URLS[service]) throw new Error('Identitas/layanan anggota tidak valid.');
    const scope=opts.scope||'login',key=id+'|'+scope;
    const provider=({muse:'Muse',gemini:'Gemini',chatgpt:'ChatGPT',claude:'Claude'})[service];
    const title=scope==='login'?(opts.action==='open'?'Buka ':'Login ')+provider:provider+' - '+(opts.label||'Percakapan');
    if(this.closing)throw Error("Browser manager closed");
    if(this.retiring.has(key))await this.retiring.get(key);
    let rec = this.windows.get(key),cold=false;
    if(rec?.retireFailed)throw Error("Previous browser close not verified; inspect original session.");
    if (rec && rec.service !== service) {
      throw Error("Account provider mismatch; use verified provider switch.");
    }
    if (!rec || rec.win.isDestroyed()) {
      cold=true;
      const partition = 'persist:member-' + id; // preserve existing session
      if(!this.transportStates.has(key)||this.transportStates.get(key).service!==service)this.transportStates.set(key,{service,uncertain:null});
      const mapped=scope==='login'?null:this.registry.get(key,service);
      const win = new BrowserWindow({
        width: 1280, height: 900, show: !!opts.visible, skipTaskbar: !opts.visible, focusable: true, authPopup:scope==="login"&&service==="claude",
        title,dockable:scope!=='login',
        webPreferences: { partition, backgroundThrottling: false, contextIsolation: true,
          nodeIntegration: false, sandbox: true, paintWhenInitiallyHidden:true },
      });
      win.setMenuBarVisibility(false);
      session.fromPartition(partition).setPermissionRequestHandler((_wc,_permission,callback) => callback(false));
      rec = { win, id, key, scope, service, lastUsed:Date.now(), ready:null,roomContext:scope==='login'?null:{key,service,registry:this.registry,restored:!!mapped,started:false,lastMark:mapped?.mark||null} };
      this.windows.set(key, rec);
      win.on('close', event => {
        if (!this.closing && !win.isDestroyed()) { event.preventDefault(); win.hide(); }
      });
      win.on('closed', () => {
        if (this.windows.get(key) === rec) this.windows.delete(key);
      });
      const receiptRoute=scope!=="login"&&opts.receiptRoute&&require("./conversations").conversationUrl(service,opts.receiptRoute)===opts.receiptRoute&&!this.registry.foreign(service,opts.receiptRoute,key)&&(!mapped||mapped.url===opts.receiptRoute)?opts.receiptRoute:null;rec.ready = win.loadURL(mapped?.url||receiptRoute||(scope==='login'?SERVICE_URLS[service]:CHAT_START[service])).catch(e => {
        if (!String(e.message || e).includes('ERR_ABORTED')) throw e;
      });
      // Avoid unhandled loader rejection; each caller receives the original exception.
      rec.ready.catch(() => {});
    }
    rec.lastUsed = Date.now();rec.opening=(rec.opening||0)+1;
    try{
    if(scope==='login'&&opts.visible)rec.loginVerified=false;
    if (opts.visible) { await rec.win.setTitle(title); await this.showWindow(id,scope); }
    if(await boundedRead(rec.ready.then(()=>true),30000)!==true)throw Error("Browser load not verified");
    if (rec.win.isDestroyed()) throw new Error('Browser anggota ditutup.');
    const wc = rec.win.webContents;
    // Login pages must remain accessible; do not require a composer to show HP.
    if (!opts.visible) {
      for (let i=0;i<15;i++) {
        if (wc.isDestroyed()) throw new Error('Browser anggota ditutup.');
        if (await wc.executeJavaScript("!!document.querySelector('textarea,[contenteditable=true]')").catch(() => false)) break;
        await sleep(500);
      }
    }
    return {
      memberId:id, service, cold, roomContext:rec.roomContext,transportState:this.transportStates.get(key),
      recoveryHidden:()=>!rec.win.isDestroyed()&&!rec.win.isVisible(),
      wake:async()=>{if(rec.win.isDestroyed())throw Error('Browser closed');if(!rec.win.isVisible())await wc.cdp('Page.setWebLifecycleState',{state:'active'}).catch(()=>{});},
      evaluate: expr => wc.executeJavaScript(expr,true),
      clickControl: async (x,y) => {
        if(!Number.isFinite(x)||!Number.isFinite(y))throw Error('Invalid control coordinates');
        for(const type of ['mousePressed','mouseReleased'])await wc.cdp('Input.dispatchMouseEvent',{type,x,y,button:'left',clickCount:1});
      },
      closeMenu: async()=>{for(const type of ['keyDown','keyUp'])await wc.cdp('Input.dispatchKeyEvent',{type,key:'Escape',code:'Escape',windowsVirtualKeyCode:27});},
      uploadAttachments: (files,find,check,open,groups) => uploadViaInput(wc,files,find,check,open,groups),
      downloadAttachment: (media,destination,limit)=>downloadAttachment(wc,service,media,destination,limit),
      page: { evaluate:expr => wc.executeJavaScript(expr,true), navigate:url => wc.loadURL(url),
        send:async method => {
          if (method !== 'Page.captureScreenshot') return {};
          const img = await wc.capturePage();
          return {data:img.toPNG().toString('base64')};
        }
      }
    };
    }finally{rec.opening--;rec.lastUsed=Date.now();}
  }
  async openArtifact(id,url){
    if(!/^[a-z0-9-]{1,100}$/.test(id)||!isArtifactURL(url))throw Error('Artifact tidak valid.');
    const partition=session.fromPartition('persist:member-'+id);
    const w=artifactWindow(partition,url,true);this.artifactWindows.add(w);w.on('closed',()=>this.artifactWindows.delete(w));
    try{await w.loadURL(url);return true;}catch(e){w.destroy();throw Error('Artifact belum bisa dibuka. Periksa sesi akun Claude.');}
  }
  markLoginVerified(id) {
    const rec=this.windows.get(id+'|login');
    if(rec&&!rec.win.isDestroyed()&&!rec.win.isVisible()){rec.loginVerified=true;rec.lastUsed=Date.now();}
  }
  async hideWindow(id,scope='login') {
    const rec=this.windows.get(id+'|'+scope);
    if (rec && !rec.win.isDestroyed()) { await rec.win.hide(); rec.win.setSkipTaskbar(true); }
    return true;
  }
  async showWindow(id,scope='login') {
    if(this.retiring.has(id+'|'+scope))await this.retiring.get(id+'|'+scope);
    const rec=this.windows.get(id+'|'+scope);
    if (rec && !rec.win.isDestroyed()) {
      rec.lastUsed=Date.now();rec.win.setSkipTaskbar(false); await rec.win.show(); await rec.win.focus();
      rec.lastUsed=Date.now();
    }
    return true;
  }
  markBusy(id,on) { if (on) this.busy.add(id); else this.busy.delete(id); for(const r of this.windows.values())if(r.id===id)r.lastUsed=Date.now(); }
  sleepBrowser(id,scope=null) {
    if(this.busy.has(id))return false;
    const entries=[...this.windows.entries()].filter(([,r])=>r.id===id&&(!scope||scope===r.scope));
    if(entries.some(([k,r])=>this.transportStates.get(k)?.uncertain||this.transportStates.get(k)?.draftPending||this.registry.get(k,r.service)?.pending||this.hasReceipt(k)))return false;
    for(const [k,r] of entries){if(!r.win.isDestroyed())r.win.destroy();this.windows.delete(k);}return true;
  }
  async forceRemove(id) {
    // Owner-confirmed account removal: drafts/unconfirmed transport are
    // deliberately discarded, never a permanent deletion blocker.
    this.busy.delete(id);
    for (const [key,r] of [...this.windows.entries()]) if (r.id===id) {
      if (!r.win.isDestroyed()) r.win.destroy();
      this.windows.delete(key);
    }
    for (const key of [...this.transportStates.keys()]) if (key.startsWith(id+'|')) this.transportStates.delete(key);
    for (const key of [...this.registry.records.keys()]) if (key.startsWith(id+'|')) this.registry.clear(key);
    const ses=session.fromPartition('persist:member-'+id);
    if (ses.clearStorageData) await ses.clearStorageData().catch(()=>{});
    if (ses.clearCache) await ses.clearCache().catch(()=>{});
    if (ses.clearProfile) await ses.clearProfile();
    return true;
  }
  reset(id,scope,service){
    if(this.busy.has(id))return false;const key=id+'|'+scope;const r=this.windows.get(key);
    if(r&&!r.win.isDestroyed())r.win.destroy();this.windows.delete(key);this.transportStates.delete(key);this.registry.clear(key);return true;
  }
  protectedRecord(key,r){
    return this.closing||this.windows.get(key)!==r||r.win.isDestroyed()||this.busy.has(r.id)||this.isReserved(r.id,key)||r.win.isVisible()||!!r.opening||!!r.retireFailed||this.retiring.has(key)||!!this.registry.get(key,r.service)?.pending||this.hasReceipt(key)||!!this.transportStates.get(key)?.uncertain||!!this.transportStates.get(key)?.draftPending;
  }
  safeRoute(key,r,state){
    if(r.scope==='login')return r.loginVerified===true;
    const mapped=this.registry.get(key,r.service),url=conversationUrl(r.service,state.pageKey);
    if(mapped)return url===mapped.url&&!this.registry.foreign(r.service,url,key);
    return !r.roomContext?.started&&blank(state)&&state.pageKey===CHAT_START[r.service];
  }
  async verifyIdle(key,r,eligible){
    if(r.probing||!eligible())return false;r.probing=true;this.probes++;
    const adapter=require('./adapters').createAdapter(r.service),session={evaluate:expr=>r.win.webContents.executeJavaScript(expr,true)};
    const work=(async()=>{const first=await adapter.readReply(session);if(!first||!eligible()||!this.safeRoute(key,r,first))return false;
     const health=await inspectHealth(adapter,session,r.service,{first,...(this.healthWait?{wait:this.healthWait}:{})});
     // Both observations must be stable, the exact route must still belong
     // to this scope, and none of the owner/queue protections may change.
     return health.idleVerified&&eligible()&&this.safeRoute(key,r,first);
    })().catch(()=>false).finally(()=>{r.probing=false;});
    return (await boundedRead(work,2500))===true;
  }
  async retireVerified(key,r,eligible){
    if(!eligible())return false;
    const closing=Promise.resolve().then(async()=>{
     try{if(r.win.destroyAndWait)await r.win.destroyAndWait();else r.win.destroy();
      if(!r.win.isDestroyed())throw Error("Close not confirmed");
      if(this.windows.get(key)===r)this.windows.delete(key);
      const transport=this.transportStates.get(key);
      if(!transport?.uncertain&&!transport?.draftPending&&!this.hasReceipt(key)&&!this.registry.get(key,r.service)?.pending)this.transportStates.delete(key);
      this.retired++;return true;
     }catch{r.retireFailed=true;return false;}
    });
    this.retiring.set(key,closing);
    try{return await closing;}finally{if(this.retiring.get(key)===closing)this.retiring.delete(key);}
  }
  async verifiedSleep(id){
    const entries=[...this.windows].filter(([,r])=>r.id===id);
    if(this.busy.has(id)||this.isReserved(id))return false;
    // Never close visible, unverified, active, or draft-bearing windows,
    // even when the owner requests Sleep rather than Hide.
    const candidates=[];
    for(const [key,r] of entries){const stamp=r.lastUsed,eligible=()=>!this.protectedRecord(key,r)&&r.lastUsed===stamp;
      if(!await this.verifyIdle(key,r,eligible))return false;candidates.push({key,r,eligible});}
    if(candidates.some(x=>!x.eligible()))return false;
    for(const x of candidates)if(!await this.retireVerified(x.key,x.r,x.eligible))return false;
    return true;
  }
  resourceCounts(){
    let visible=0,opening=0,protectedCount=0;
    for(const [key,r] of this.windows){if(r.win.isVisible())visible++;if(r.opening)opening++;if(this.protectedRecord(key,r))protectedCount++;}
    return {views:this.windows.size,visible,hidden:this.windows.size-visible,opening,protected:protectedCount,transportStates:this.transportStates.size,artifactViews:this.artifactWindows.size,retiring:this.retiring.size,retired:this.retired,probes:this.probes};
  }
  async sleepIdle(maxIdleMs) {

    if(this.idleSweep||this.closing)return;this.idleSweep=true;
    try{
      const policy=this.policy?.()||{},budget=policy.probeBudget??Infinity;
      const eligible=(key,r)=>!this.protectedRecord(key,r)&&Date.now()-r.lastUsed>(r.scope==='login'?Math.min(maxIdleMs,120000):maxIdleMs)&&(!r.scope||r.scope!=='login'||r.loginVerified===true);
      const candidates=[...this.windows].filter(([k,r])=>eligible(k,r)&&!r.probing).sort((a,b)=>(a[1].lastIdleProbe??0)-(b[1].lastIdleProbe??0));
      for(const [key,r] of candidates.slice(0,budget)){
        const stamp=r.lastUsed;r.lastIdleProbe=Date.now();
        const unchanged=()=>eligible(key,r)&&r.lastUsed===stamp;
        if(await this.verifyIdle(key,r,unchanged)&&unchanged())await this.retireVerified(key,r,unchanged);
      }
    }finally{this.idleSweep=false;}
  }
  touch(id) { for(const r of this.windows.values())if(r.id===id)r.lastUsed=Date.now(); }
  status() {
    const byId=new Map();for(const r of this.windows.values()){if(r.win.isDestroyed())continue;const prev=byId.get(r.id);byId.set(r.id,{id:r.id,service:r.service,awake:true,visible:!!prev?.visible||r.win.isVisible(),busy:this.busy.has(r.id)});}return [...byId.values()];
  }
  shutdown() {
    this.closing=true;
    for (const rec of this.windows.values()) if (!rec.win.isDestroyed()) rec.win.destroy();
    for(const w of this.artifactWindows)if(!w.isDestroyed())w.destroy();this.artifactWindows.clear();
    this.windows.clear(); this.busy.clear(); this.transportStates.clear();
  }
}
module.exports = { ElectronBrowserManager, SERVICE_URLS };
