'use strict';
const assert=require('assert');
const {createAdapter}=require('./adapters');
const {isNewReply}=require('./chat-transport');
const adapter=createAdapter('chatgpt');
function state(text='',opts={}) {return {text, count:1, userCount:0, userText:'', composer:true, composerText:'', generating:false, images:[],...opts};}
function fake(seq) {
  let i=0;
  return {evaluate:async expr=>{
    // Validate compiled injected JavaScript, including escaping of prompts.
    new Function('return '+expr);
    const item=seq[Math.min(i++,seq.length-1)];
    if(item instanceof Error) throw item;
    return {...item};
  }};
}
function clock(){let t=0;return {now:()=>t,delay:async ms=>{t+=ms;},timeoutMs:100,pollMs:10,stableNeeded:2};}
(async()=>{
  assert.equal(isNewReply(state('lama'),state('lama'),'baru'),false);
  assert.equal(isNewReply(state('OK',{count:2}),state('OK'),'jawab OK'),true);
  assert.equal(isNewReply(state('pesan saya',{count:2,userText:'pesan saya'}),state('lama'),'pesan saya'),false);
  assert.equal(isNewReply(state('You:\n\npesan',{count:2}),state('lama'),'pesan'),false);
  let r=await adapter.waitForReply(fake([state('lama')]),{baseline:state('lama'),prompt:'baru',...clock()});
  assert.equal(r.ok,false);assert.equal(r.timeout,true);assert.equal(r.text,'');
  r=await adapter.waitForReply(fake([state('parsial',{count:2,generating:true})]),{baseline:state('lama'),prompt:'baru',...clock()});
  assert.equal(r.ok,false);assert.equal(r.partial,true);
  r=await adapter.waitForReply(fake([state('parsial',{count:2,generating:true}),state('selesai',{count:2})]),{baseline:state('lama'),prompt:'baru',...clock()});
  assert.equal(r.ok,true);assert.equal(r.text,'selesai');
  r=await adapter.waitForReply(fake([state('OK',{count:2})]),{baseline:state('OK'),prompt:'jawab OK',...clock()});
  assert.equal(r.ok,true);
  r=await adapter.waitForReply(fake([state('',{stopped:true})]),{baseline:state('lama'),...clock()});
  assert.equal(r.stopped,true);
  const noComposer=await adapter.sendMessage(fake([state('',{composer:false})]),'halo',{delay:async()=>{}}).then(()=>null,e=>e);
  assert.equal(noComposer.code,'COMPOSER_NOT_FOUND');
  const busy=await adapter.sendMessage(fake([state('',{generating:true})]),'halo',{delay:async()=>{}}).then(()=>null,e=>e);
  assert.equal(busy.code,'GENERATING');
  const draft=await adapter.sendMessage(fake([state(''),{ok:false,code:'UNSENT_DRAFT'}]),'halo',{delay:async()=>{}}).then(()=>null,e=>e);
  assert.equal(draft.code,'UNSENT_DRAFT');
  const missing=await adapter.sendMessage(fake([state(''),{ok:true},{ok:false,code:'SEND_BUTTON_NOT_FOUND'}]),'halo',{delay:async()=>{}}).then(()=>null,e=>e);
  assert.equal(missing.code,'SEND_BUTTON_NOT_FOUND');
  const uncertain=await adapter.sendMessage(fake([state(''),{ok:true},{ok:true},state('',{composerText:'halo'})]),'halo',{delay:async()=>{}}).then(()=>null,e=>e);
  assert.equal(uncertain.code,'SEND_UNCONFIRMED');
  const accepted=await adapter.sendMessage(fake([state('lama'),{ok:true},{ok:true},state('lama',{generating:true})]),'halo\n"quote"',{delay:async()=>{}});
  assert.equal(accepted.before.text,'lama');assert.equal(accepted.prompt,'halo\n"quote"');
  // A Muse video acknowledgement is not a completed media response.
  const muse=createAdapter('muse'),videoPrompt='buatkan video anak kecil mancing 10 detik saja';
  const ack=state('Siap bos, video lagi gue buat.',{count:2,userText:videoPrompt});
  const video={url:'',kind:'video',name:'hasil.mp4',viewer:'muse-video',viewerLabel:'Open animated video hasil.mp4'};
  const ready=state('Jadi bos.',{count:3,userText:videoPrompt,media:[video]});
  r=await muse.waitForReply(fake([...Array(7).fill(ack),ready,ready,ready]),{baseline:state('lama'),prompt:videoPrompt,...clock(),timeoutMs:160});
  assert.equal(r.ok,true);assert.equal(r.media[0].kind,'video');assert.equal(r.mediaMissing,false);
  r=await muse.waitForReply(fake([ack]),{baseline:state('lama'),prompt:videoPrompt,...clock()});
  assert.equal(r.ok,true);assert.equal(r.timeout,true);assert.equal(r.mediaMissing,true);assert.equal(r.media.length,0);
  // Automation sends retry transient composer states (Claude rejected
  // follow-up prompt, ChatGPT composer not ready) but never a manual draft.
  const retried=await adapter.sendMessage(fake([state(''),{ok:false,code:'COMPOSER_REJECTED'},state(''),{ok:true},{ok:true},state('',{generating:true})]),'KANTOR AI TOOL BRIDGE prompt',{delay:async()=>{},automation:true});
  assert.equal(retried.prompt,'KANTOR AI TOOL BRIDGE prompt');
  const notReady=await adapter.sendMessage(fake([state('',{composer:false}),state(''),{ok:true},{ok:true},state('',{generating:true})]),'KANTOR AI TOOL BRIDGE prompt',{delay:async()=>{},automation:true});
  assert.equal(notReady.prompt,'KANTOR AI TOOL BRIDGE prompt');
  const manualDraft=await adapter.sendMessage(fake([state('',{composerText:'draf manual bos'}),{ok:false,code:'UNSENT_DRAFT'}]),'KANTOR AI TOOL BRIDGE prompt',{delay:async()=>{},automation:true}).then(()=>null,e=>e);
  assert.equal(manualDraft.code,'UNSENT_DRAFT');
  const ordinaryNoRetry=await adapter.sendMessage(fake([state(''),{ok:false,code:'COMPOSER_REJECTED'}]),'halo',{delay:async()=>{}}).then(()=>null,e=>e);
  assert.equal(ordinaryNoRetry.code,'COMPOSER_REJECTED');
  console.log('PASS — 17 transport scenarios including delayed Muse video + automation composer retry');
})().catch(err=>{console.error(err);process.exitCode=1;});
