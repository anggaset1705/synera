'use strict';
// v0.14.4 report: a file task failed twice with COMPOSER_CHANGED and an empty
// provider field. The provider may clear or re-mount its editor after the text
// was verified. The page-side code runs for real here, for all four services.
const assert=require('node:assert/strict'),vm=require('node:vm');
const {createAdapter}=require('./adapters'),{config}=require('./chat-transport');
const TASK='SYNERA LOCAL AGENT / Roland / DevOps\n'+'Baris protokol. '.repeat(1700)+'\nRead docs/plan.md and count the tasks. Change nothing.';
function page(service){
 const a=createAdapter(service),cfg=config(a),users=[],s={clicks:0,fills:0,files:[],present:true,stop:false};let doc,composer,button,scope,selected,append=false;
 class El{
  constructor(tag,text='',attrs={}){this.tagName=tag;this.innerText=text;this.textContent=text;this.attrs=attrs;this.isContentEditable=tag==='DIV';this.isConnected=true;this.nodeType=1;this.disabled=false;this.classList={contains:()=>false};}
  getAttribute(k){return this.attrs[k]??null;}getBoundingClientRect(){return {width:100,height:30};}closest(){return null;}getRootNode(){return doc;}contains(e){return e===this;}querySelectorAll(){return [];}querySelector(){return null;}cloneNode(){return new El(this.tagName,this.innerText,this.attrs);}
  matches(x){return x===cfg.send[0];}dispatchEvent(){}focus(){}addEventListener(){}
 }
 class Textarea extends El{constructor(){super('TEXTAREA');this._value='';}get value(){return this._value;}set value(v){this._value=v;if(v)s.fills++;}}
 s.get=()=>typeof composer.value==='string'?composer.value:composer.innerText;
 s.set=x=>{if(typeof composer.value==='string')composer._value=x;else{composer.innerText=x;composer.textContent=x;}};
 s.mount=()=>{composer=service==='muse'?new Textarea():new El('DIV');button=new El('BUTTON','',{'aria-label':'Send'});scope=new El('FORM');scope.contains=e=>e===composer||e===button;composer.closest=x=>x==='form'?scope:null;button.click=()=>{s.clicks++;users.push(new El('DIV',s.get()));s.set('');};};
 s.addUser=x=>users.push(new El('DIV',x));
 const win={addEventListener(){},removeEventListener(){},getSelection:()=>({removeAllRanges(){},addRange(){}})};win.top=win;win.self=win;
 doc={querySelectorAll(x){const c=s.present?composer:null;if(x==='*')return c?[c,button,...users]:[...users];if(x===cfg.composer[0])return c?[c]:[];if(x===cfg.send[0]||x.startsWith('button'))return c?[button]:[];if(x===cfg.user[0])return users;return [];},createRange(){return {selectNodeContents:e=>{selected=e;append=false;}};},execCommand(cmd,_,v){assert.equal(selected,composer);if(!append&&cmd!=='delete')s.fills++;const part=cmd==='insertLineBreak'?String.fromCharCode(10):v;s.set(cmd==='delete'?'':(append?s.get():'')+part);append=true;return true;}};
 const host={muse:'muse.ai',gemini:'gemini.google.com',chatgpt:'chatgpt.com',claude:'claude.ai'}[service];s.location={hostname:host,origin:'https://'+host,pathname:'/app'};
 const context=vm.createContext({document:doc,window:win,location:s.location,getComputedStyle:()=>({display:'block',visibility:'visible'}),Date,Node:{DOCUMENT_POSITION_FOLLOWING:4},HTMLTextAreaElement:Textarea,InputEvent:class{}});
 s.mount();s.german=()=>{button.attrs['aria-label']='Nachricht senden';button.matches=()=>false;};s.adapter=a;s.journal=[];s.verified=0;
 s.session={transportState:{},evaluate:async x=>{const action=/,"(fill|send|probe)",(?:"|\{)/.exec(x.slice(-TASK.length-400))?.[1];s.before?.(action);const r=JSON.parse(JSON.stringify(vm.runInContext(x,context)));s.after?.(action,r);return r;}};
 s.send=(opts={})=>a.sendMessage(s.session,TASK,{delay:async()=>{},automation:true,stagedFill:false,sendButtonTimeoutMs:5000,beforeClick:()=>s.journal.push('begin'),afterNoClick:()=>s.journal.push('complete'),verifyBeforeFill:()=>{s.verified++;},verifyConfirmed:cur=>cur.userCount===1,...opts});
 return s;
}
(async()=>{
 for(const service of ['gemini','muse','chatgpt','claude']){
  // 1. Provider clears the field twice after the verified fill.
  let s=page(service),wipes=2;
  s.after=(action,r)=>{if(action==='fill'&&r.ok&&wipes-->0)s.set('');};
  let r=await s.send();
  assert.equal(s.clicks,1,service+' clicks once');assert.equal(r.confirmedState.userText.replace(/\s+/g,' '),TASK.replace(/\s+/g,' '));
  assert.deepEqual(s.journal,['begin'],'one journal entry, never closed as unsent');assert.equal(s.verified,3,'room checked before every fill');
  // 2. The editor element is replaced and briefly absent.
  s=page(service);let gone=0;
  s.after=(action,x)=>{if(action==='fill'&&x.ok&&!gone){gone=1;s.present=false;}};
  s.before=action=>{if(action==='send'&&gone&&++gone===4){const old=s.get();s.mount();s.set(old);s.present=true;}};
  await s.send();assert.equal(s.clicks,1);assert.equal(s.fills>=1,true);
  // 3. Always cleared: bounded, no click, honest and safe to retry.
  s=page(service);s.after=(action,x)=>{if(action==='fill'&&x.ok)s.set('');};
  let e=await s.send().then(()=>null,x=>x);
  assert.equal(e.code,'COMPOSER_CHANGED');assert.equal(e.change.state,'empty');assert.match(e.message,/Tidak ada yang terkirim/);assert.equal(s.clicks,0);assert.deepEqual(s.journal,['begin','complete']);assert.equal(s.verified,4);
  // 4. Emptied because a turn really went out: never fill again.
  s=page(service);s.after=(action,x)=>{if(action==='fill'&&x.ok){s.set('');s.addUser(TASK);}};
  e=await s.send().then(()=>null,x=>x);assert.equal(e.code,'CONTEXT_MISMATCH');assert.equal(s.clicks,0);assert.equal(s.verified,1,service+' no refill after a possible send');assert.equal(s.get(),'');
  // 5. The owner types while SYNERA waits: their text is kept.
  s=page(service);s.after=(action,x)=>{if(action==='fill'&&x.ok)s.set('catatan pribadi bos');};
  e=await s.send().then(()=>null,x=>x);assert.equal(e.change.state,'edited');assert.equal(s.get(),'catatan pribadi bos');assert.equal(s.clicks,0);
  // 5b. Same, but typed during the quiet check of an emptied field.
  s=page(service);let typed=false;s.after=(action,x)=>{if(action==='fill'&&x.ok)s.set('');if(action==='probe'&&s.verified&&!typed){typed=true;s.set('draf bos');}};
  e=await s.send().then(()=>null,x=>x);assert.equal(s.get(),'draf bos');assert.equal(s.clicks,0);assert.equal(s.verified,1);
  // 6. Provider length limit is named, not retried.
  s=page(service);s.after=(action,x)=>{if(action==='fill'&&x.ok)s.set(TASK.slice(0,9000));};
  e=await s.send().then(()=>null,x=>x);assert.equal(e.change.state,'truncated');assert.match(e.message,/Batas panjang akun belum terverifikasi/);assert.equal(s.clicks,0);assert.equal(s.verified,1);
  // A provider contenteditable can briefly expose only the first
  // part of the inserted payload; wait for the exact original, never refill it.
  {
   s=page(service);let probes=0,shortened=false;
   s.after=(action,x)=>{if(action==='fill'&&x.ok&&!shortened){shortened=true;s.set(TASK.slice(0,9000));}if(action==='probe'&&shortened&&probes<6&&++probes===6)s.set(TASK);};
   await s.send();assert.equal(probes,6);assert.equal(s.clicks,1);assert.equal(s.verified,1);assert.deepEqual(s.journal,['begin']);
   s=page(service);shortened=false;
   s.after=(action,x)=>{if(action==='fill'&&x.ok&&!shortened){shortened=true;s.set(TASK.slice(0,9000));}else if(action==='probe'&&shortened)s.set('owner draft');};
   e=await s.send().then(()=>null,x=>x);assert.equal(e.code,'COMPOSER_CHANGED');assert.equal(s.clicks,0);assert.equal(s.get(),'owner draft');
   s=page(service);shortened=false;
   s.after=(action,x)=>{if(action==='fill'&&x.ok&&!shortened){shortened=true;s.set(TASK.slice(0,9000));}else if(action==='probe'&&shortened)s.addUser(TASK);};
   e=await s.send().then(()=>null,x=>x);assert(['COMPOSER_CHANGED','CONTEXT_MISMATCH'].includes(e.code));assert.equal(s.clicks,0);
  }
  if(service==='gemini'){
   s=page(service);
   // Fixture label changes without changing the production selector list.
   s.german();
   await s.send();assert.equal(s.clicks,1);
  }
  // 7. Page moved to another chat: no refill.
  s=page(service);s.after=(action,x)=>{if(action==='fill'&&x.ok){s.set('');s.location.pathname='/app/other';}};
  e=await s.send().then(()=>null,x=>x);assert.equal(['COMPOSER_CHANGED','CONTEXT_MISMATCH'].includes(e.code),true);assert.equal(s.clicks,0);assert.equal(s.get(),'');
  // 8. Owner stop during recovery.
  s=page(service);const cancel={requested:false};s.after=(action,x)=>{if(action==='fill'&&x.ok){s.set('');cancel.requested=true;}};
  e=await s.send({cancel}).then(()=>null,x=>x);assert.equal(e.code,'STOPPED');assert.equal(s.clicks,0);
  // 9. Invisible editor markers are not an edit.
  s=page(service);s.after=(action,x)=>{if(action==='fill'&&x.ok)s.set('\ufeff'+s.get()+'\u200b');};
  if(service==='muse'){e=await s.send().then(()=>null,x=>x);assert.equal(e.code,'COMPOSER_CHANGED');assert.equal(s.clicks,0);}else{await s.send();assert.equal(s.clicks,1);}
  // 10. An older personal draft still blocks and is preserved.
  s=page(service);s.set('draf lama');e=await s.send().then(()=>null,x=>x);assert.equal(e.code,'UNSENT_DRAFT');assert.equal(s.get(),'draf lama');assert.equal(s.clicks,0);
  console.log('PASS '+service+' emptied/re-mounted composer recovery without duplicate send');
 }
})().catch(e=>{console.error(e);process.exit(1);});
