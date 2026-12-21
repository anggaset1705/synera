'use strict';
const assert=require('node:assert/strict'),vm=require('node:vm');
const {createAdapter}=require('./adapters'),{config}=require('./chat-transport');
(async()=>{
 for(const service of ['muse','gemini','chatgpt','claude']){
  const a=createAdapter(service),cfg=config(a),handlers={};let doc,composer,button,scope,selected,clicks=0,blocked=0;
  const users=[];
  class El{
   constructor(tag,text='',attrs={}){this.tagName=tag;this.innerText=text;this.textContent=text;this.attrs=attrs;this.isContentEditable=tag==='DIV';this.isConnected=true;this.nodeType=1;this.disabled=false;this.classList={contains:()=>false};}
   getAttribute(k){return this.attrs[k]??null;}getBoundingClientRect(){return {width:100,height:30};}closest(){return null;}getRootNode(){return doc;}contains(e){return e===this;}querySelectorAll(){return [];}querySelector(){return null;}cloneNode(){return new El(this.tagName,this.innerText,this.attrs);}
   matches(s){return s===cfg.send[0];}dispatchEvent(){}focus(){}addEventListener(){}
  }
  class Textarea extends El{constructor(){super('TEXTAREA');this._value='';}get value(){return this._value;}set value(v){this._value=v;}}
  const mount=()=>{if(composer)composer.isConnected=false;composer=service==='muse'?new Textarea():new El('DIV');button=new El('BUTTON','',{'aria-label':'Send'});scope=new El('FORM');scope.contains=e=>e===composer||e===button;composer.closest=s=>s==='form'?scope:null;button.click=()=>{clicks++;users.push(new El('DIV',get()));set('');};};
  const get=()=>typeof composer.value==='string'?composer.value:composer.innerText;
  const set=t=>{if(typeof composer.value==='string')composer.value=t;else{composer.innerText=t;composer.textContent=t;}};
  const win={addEventListener(n,fn){handlers[n]=fn;},removeEventListener(n){delete handlers[n];},getSelection:()=>({removeAllRanges(){},addRange(){}})};win.top=win;win.self=win;
  doc={querySelectorAll(s){if(s==='*')return composer?[composer,button,...users]:[];if(s===cfg.composer[0])return composer?[composer]:[];if(s===cfg.send[0])return button?[button]:[];if(s===cfg.user[0])return users;return [];},createRange(){return {selectNodeContents:e=>{selected=e;}};},execCommand(cmd,__,v){assert.equal(selected,composer);set(cmd==='delete'?'':v);return true;}};
  const host={muse:'muse.ai',gemini:'gemini.google.com',chatgpt:'chatgpt.com',claude:'claude.ai'}[service],location={hostname:host,origin:'https://'+host,pathname:'/initial'};
  const context=vm.createContext({document:doc,window:win,location,getComputedStyle:()=>({display:'block',visibility:'visible'}),Date,Node:{DOCUMENT_POSITION_FOLLOWING:4},HTMLTextAreaElement:Textarea,InputEvent:class{}});
  const session={evaluate:async x=>JSON.parse(JSON.stringify(vm.runInContext(x,context)))},token='a'.repeat(32);
  assert((await session.evaluate(a.nativeQueueScript(token,true))).ready);assert.equal(clicks,0);
  mount();assert((await a.pollNativeQueue(session,token)).ready);
  // Replace editor and SPA route after installation, without running probe again.
  mount();location.pathname='/new-route';set('Buat file qa.txt berisi OK');
  const event=(trusted,type='click',shift=false)=>({type,isTrusted:trusted,key:'Enter',shiftKey:shift,composedPath:()=>[type==='click'?button:composer],preventDefault(){blocked++;},stopImmediatePropagation(){}});
  handlers.click(event(false));assert.equal((await a.pollNativeQueue(session,token)).pending,null);
  handlers.keydown(event(true,'keydown',true));assert.equal(blocked,0);
  handlers.keydown(event(true,'keydown'));let p=(await a.pollNativeQueue(session,token)).pending;
  assert.equal(p.text,'Buat file qa.txt berisi OK');assert.equal(p.pageKey,location.origin+location.pathname);assert.equal(clicks,0);assert.equal(blocked,1);
  handlers.click(event(true));assert.equal((await a.pollNativeQueue(session,token)).pending.id,p.id);assert.equal(clicks,0);
  await a.ackNativeQueue(session,p);assert.equal((await a.pollNativeQueue(session,token)).pending,null);
  await session.evaluate(a.nativeQueueScript('b'.repeat(32),false));handlers.click(event(true));assert.equal((await a.pollNativeQueue(session,'b'.repeat(32))).pending,null);
  const route=location.origin+location.pathname;
  set('Pesan pribadi');assert.equal(await a.clearAutomationDraft(session,{pageKey:route,text:get()}),false);assert.equal(get(),'Pesan pribadi');
  const draft='[Grup SYNERA: kamu Aldo (DevOps).]';set(draft);
  assert.equal(await a.clearAutomationDraft(session,{pageKey:route+'-wrong',text:draft}),false);
  assert.equal(await a.clearAutomationDraft(session,{pageKey:route,text:draft+'changed'}),false);
  assert.equal(await a.clearAutomationDraft(session,{pageKey:route,text:draft}),true);assert.equal(get(),'');assert.equal(clicks,0);
  console.log('PASS '+service+' document-start listener, SPA remount, genuine click/Enter only, queue dedup, no folder auto send, disabled native regular chat');
 }
})().catch(e=>{console.error(e);process.exitCode=1});