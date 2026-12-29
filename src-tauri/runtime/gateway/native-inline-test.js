'use strict';
const assert=require('node:assert/strict'),vm=require('node:vm');
const {createAdapter}=require('./adapters'),{config}=require('./chat-transport');
(async()=>{
 for(const service of ['muse','gemini','chatgpt','claude']){
  const adapter=createAdapter(service),cfg=config(adapter);
  let doc,composer,button,selected=null,clicks=0,prevented=0,stopped=0;
  const users=[],handlers={};
  class El{
   constructor(tag,text='',attrs={}){this.tagName=tag;this.innerText=text;this.textContent=text;this.attrs=attrs;this.isContentEditable=tag==='DIV';this.isConnected=true;this.nodeType=1;this.disabled=false;this.classList={contains:()=>false};}
   getAttribute(k){return this.attrs[k]??null;}getBoundingClientRect(){return {width:100,height:30};}closest(){return null;}getRootNode(){return doc;}contains(e){return e===this;}querySelectorAll(){return [];}querySelector(){return null;}cloneNode(){return new El(this.tagName,this.innerText,this.attrs);}
   matches(s){return s===cfg.send[0];}dispatchEvent(){}focus(){}
  }
  class Textarea extends El{constructor(){super('TEXTAREA');this._value='';}get value(){return this._value;}set value(v){this._value=v;}}
  composer=service==='muse'?new Textarea():new El('DIV');
  const get=()=>typeof composer.value==='string'?composer.value:composer.innerText;
  const set=t=>{if(typeof composer.value==='string')composer.value=t;else{composer.innerText=t;composer.textContent=t;}};
  button=new El('BUTTON','',{'aria-label':'Send'});
  button.click=()=>{clicks++;users.push(new El('DIV',get()));set('');};
  const scope=new El('FORM');scope.contains=e=>e===composer||e===button;composer.closest=s=>s==='form'?scope:null;
  doc={querySelectorAll(s){if(s==='*')return [composer,button,...users];if(s===cfg.composer[0])return [composer];if(s===cfg.send[0]||s==='button,[role="button"]')return [button];if(s===cfg.user[0])return users;return [];},addEventListener(n,fn){handlers[n]=fn;},removeEventListener(n){delete handlers[n];},createRange(){return {selectNodeContents:e=>{selected=e;}};},execCommand(_,__,v){assert.equal(selected,composer);set(v);return true;}};
  const location={origin:{muse:'https://muse.ai',gemini:'https://gemini.google.com',chatgpt:'https://chatgpt.com',claude:'https://claude.ai'}[service],pathname:'/chat/example'};
  const timers=[],context=vm.createContext({document:doc,window:{getSelection:()=>({removeAllRanges(){},addRange(){}})},location,getComputedStyle:()=>({display:'block',visibility:'visible'}),Date,Node:{DOCUMENT_POSITION_FOLLOWING:4},HTMLTextAreaElement:Textarea,InputEvent:class{},setTimeout:fn=>timers.push(fn)});
  const session={evaluate:async expr=>JSON.parse(JSON.stringify(vm.runInContext(expr,context)))},token='b'.repeat(32),marker='SYNERA-KONTEKS-0123456789ab',binding={marker,footer:'[Proyek SYNERA: Test | Folder PC: C:\\project]'};
  let r=await adapter.watchNativeInput(session,token,binding);assert(r.ready);assert.equal(clicks,0);assert.equal(get(),'');assert.equal(timers.length,0);
  const event=(trusted,type='click',shift=false)=>({type,isTrusted:trusted,key:'Enter',shiftKey:shift,composedPath:()=>[type==='click'?button:composer],preventDefault(){prevented++;},stopImmediatePropagation(){stopped++;}});
  set('Sekarang proyek apa?');handlers.click(event(false));assert.equal(clicks,0);assert.equal(timers.length,0);assert.equal(get(),'Sekarang proyek apa?');
  handlers.keydown(event(true,'keydown',true));assert.equal(timers.length,0);
  handlers.click(event(true));assert.equal(get(),'Sekarang proyek apa?');assert.equal(prevented,0);assert.equal(stopped,0);assert.equal(clicks,0);assert.equal(timers.length,0); // Tahap 4: kiriman user tidak diubah/dicegat
  button.click();assert.equal(clicks,1);assert.equal(users.length,1);assert.equal(users[0].innerText,'Sekarang proyek apa?');r=await adapter.watchNativeInput(session,token,binding);assert.equal(r.events.length,1);assert.equal(r.events[0].text,'Sekarang proyek apa?');assert.equal(r.events[0].marker,null);
  await adapter.watchNativeInput(session,token,null);assert.equal(clicks,1);
  set('Buat file test.txt');handlers.keydown(event(true,'keydown'));assert.equal(get(),'Buat file test.txt');assert.equal(timers.length,0);button.click();r=await adapter.watchNativeInput(session,token,null);assert.equal(clicks,2);assert.equal(r.events[0].text,'Buat file test.txt');assert.equal(r.events[0].marker,null);
  console.log('PASS '+service+': selection silent; trusted send goes out exactly as typed, no context footer; next chat unchanged');
 }
})().catch(e=>{console.error(e);process.exitCode=1});
