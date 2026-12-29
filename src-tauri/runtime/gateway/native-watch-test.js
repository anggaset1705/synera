'use strict';
const assert=require('node:assert/strict'),vm=require('node:vm');
const {createAdapter}=require('./adapters'),{config}=require('./chat-transport');
(async()=>{
 for(const service of ['muse','gemini','chatgpt','claude']){
  const adapter=createAdapter(service),cfg=config(adapter);
  class El{
   constructor(tag,text='',attrs={}){this.tagName=tag;this.innerText=text;this.textContent=text;this.attrs=attrs;this.isContentEditable=tag==='DIV';this.isConnected=true;this.nodeType=1;this.disabled=false;this.classList={contains:()=>false};}
   getAttribute(k){return this.attrs[k]??null;}getBoundingClientRect(){return {width:100,height:30};}closest(){return null;}getRootNode(){return doc;}contains(e){return e===this;}querySelectorAll(){return [];}querySelector(){return null;}cloneNode(){return new El(this.tagName,this.innerText,this.attrs);}
   matches(s){return s===cfg.send[0];}
  }
  const composer=new El('TEXTAREA');composer.value='';const button=new El('BUTTON','',{ 'aria-label':'Send'}),scope=new El('FORM');scope.contains=x=>x===composer||x===button;composer.closest=s=>s==='form'?scope:null;
  const user=[];const handlers={};const doc={querySelectorAll(s){if(s==='*')return [composer,button,...user];if(s===cfg.composer[0])return [composer];if(s===cfg.send[0]||s==='button,[role="button"]')return [button];if(s===cfg.user[0])return user;return [];},addEventListener(n,fn){handlers[n]=fn;},removeEventListener(n){delete handlers[n];}};
  const location={origin:{muse:'https://muse.ai',gemini:'https://gemini.google.com',chatgpt:'https://chatgpt.com',claude:'https://claude.ai'}[service],pathname:'/chat/example'};
  const context=vm.createContext({document:doc,window:{},location,getComputedStyle:()=>({display:'block',visibility:'visible'}),Date,Node:{DOCUMENT_POSITION_FOLLOWING:4}});
  const session={evaluate:async expr=>JSON.parse(JSON.stringify(vm.runInContext(expr,context)))},token='a'.repeat(32);
  let r=await adapter.watchNativeInput(session,token);assert(r.ready);
  // Button called by native automation (untrusted synthetic event) cannot trigger work.
  composer.value='@proyek Buat file synthetic.txt';
  handlers.click({type:'click',isTrusted:false,composedPath:()=>[button]});composer.value='';user.push(new El('DIV','@proyek Buat file synthetic.txt'));
  r=await adapter.watchNativeInput(session,token);assert.equal(r.events.length,0);
  // A trusted send click followed by the exact newly visible user turn.
  composer.value='@proyek Buat file synera.txt';handlers.click({type:'click',isTrusted:true,composedPath:()=>[button]});
  // Until actual message appears this does not route.
  r=await adapter.watchNativeInput(session,token);assert.equal(r.events.length,0);
  composer.value='';user.push(new El('DIV','@proyek Buat file synera.txt'));r=await adapter.watchNativeInput(session,token);assert.equal(r.events.length,1);assert.equal(r.events[0].text,'@proyek Buat file synera.txt');
  r=await adapter.watchNativeInput(session,token);assert.equal(r.events.length,0);
  composer.value='@proyek Buat file via-enter.txt';handlers.keydown({type:'keydown',key:'Enter',shiftKey:true,isTrusted:true,composedPath:()=>[composer]});r=await adapter.watchNativeInput(session,token);assert.equal(r.events.length,0);
  handlers.keydown({type:'keydown',key:'Enter',isTrusted:true,composedPath:()=>[composer]});composer.value='';user.push(new El('DIV','@proyek Buat file via-enter.txt'));r=await adapter.watchNativeInput(session,token);assert.equal(r.events.length,1);
  console.log('PASS actual '+service+' probe: trusted click/Enter + exact new user turn; synthetic, shift-enter, unsent ignored');
 }
})().catch(e=>{console.error(e);process.exitCode=1});
