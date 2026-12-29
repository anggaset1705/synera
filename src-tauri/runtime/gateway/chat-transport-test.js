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
  assert.equal(r.ok,false);assert.equal(r.timeout,true);assert.equal(r.providerWorkUnverified,true);assert.equal(r.images.length,0);
  // Real provider refusal observed on Raka: final reply, not a delayed caption.
  const denied=state('Bos, videonya tidak bisa dibuat lewat fitur pembuatan video Muse — fitur itu tidak tersedia untuk akun ini di wilayahnya, jadi tidak ada MP4 yang dihasilkan.',{count:3,userText:videoPrompt});
  r=await muse.waitForReply(fake([ack,denied,denied,denied]),{baseline:state('lama'),prompt:videoPrompt,...clock()});
  assert.equal(r.ok,true);assert.equal(r.timeout,false);assert.equal(r.mediaMissing,true);assert.match(r.text,/videonya tidak bisa dibuat/);
  const aldoDenied=state('Maaf, Bos — video MP4-nya tidak bisa dibuat karena fitur pembuatan video Muse tidak tersedia untuk akun ini di wilayah pengguna.',{count:3,userText:videoPrompt});
  r=await muse.waitForReply(fake([ack,aldoDenied,aldoDenied,aldoDenied]),{baseline:state('lama'),prompt:videoPrompt,...clock()});
  assert.equal(r.ok,true);assert.equal(r.timeout,false);assert.equal(r.mediaMissing,true);
  const gemini=createAdapter('gemini'),imgPrompt='Buatkan satu gambar poster QA';
  r=await gemini.waitForReply(fake([state('Sign in to create images.',{count:2,userText:imgPrompt})]),{baseline:state('lama'),prompt:imgPrompt,...clock()});
  assert.equal(r.ok,true);assert.equal(r.timeout,false);assert.equal(r.mediaMissing,true);
  // Gemini guest mode can chat, but image generation requires login.
  let guestCalls=0;const guest={evaluate:async()=>{guestCalls++;return state('',{mediaAuthRequired:true});}};
  await assert.rejects(()=>gemini.sendMessage(guest,imgPrompt,{delay:async()=>{}}),e=>e.code==='LOGIN_REQUIRED');
  assert.equal(guestCalls,1,'Guest image request must stop before touching the composer');
  const guestText=await gemini.sendMessage(fake([state('',{mediaAuthRequired:true}),{ok:true},{ok:true},state('',{generating:true})]),'halo',{delay:async()=>{}});
  assert.equal(guestText.prompt,'halo');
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
  const {mediaRequested,deferredReply,requestedKind}=require('./chat-transport');
  const typo='buarkan video masha dan beruang memancing 10 detik';
  const initial='Siap, bos. Videonya lagi saya buatkan — Masha dan Beruang memancing, durasi 10 detik. Nanti langsung saya kirim di sini begitu jadi.';
  assert.equal(mediaRequested(typo),true);assert.equal(requestedKind(typo),'video');assert.equal(deferredReply(initial),true);
  assert.equal(deferredReply('Selesai, bos. Video 10 detiknya sudah jadi.'),false);
  const pending=state(initial,{count:2,userCount:1,userText:typo,providerActivity:{state:'unknown'}});
  const work=state(initial,{...pending,providerActivity:{state:'active',label:'Checking reference image'}});
  const end=state('Selesai, bos. Video 10 detiknya sudah jadi.',{count:3,userCount:1,userText:typo,media:[video],turnTexts:[initial,'Selesai, bos. Video 10 detiknya sudah jadi.'],providerActivity:{state:'idle'}});
  const updates=[],partial=[];
  r=await muse.waitForReply(fake([...Array(8).fill(pending),work,work,end,end,end]),{baseline:state('lama'),prompt:typo,...clock(),timeoutMs:250,verifyReply:()=>true,onActivity:a=>updates.push(a.state),onPartial:p=>partial.push(p.text)});
  assert.equal(r.ok,true);assert.equal(r.media[0].kind,'video');assert.match(r.displayText,/Siap, bos/);assert.match(r.displayText,/Selesai, bos/);assert(updates.includes('waiting'));assert(updates.includes('active'));assert(partial.includes(initial));
  // A generic acknowledgement keeps all providers alive even for a non-media
  // prompt. No synthetic completion, no additional send and no foreign turn.
  for(const provider of ['muse','gemini','claude','chatgpt']){
   const a=createAdapter(provider),prompt='kerjakan sekarang',ack='Baik, sedang saya kerjakan. Nanti saya kirim setelah selesai.';
   const first=state(ack,{count:2,userCount:1,userText:prompt});
   const final=state('Sudah selesai. Ini hasilnya.',{count:3,userCount:1,userText:prompt,media:[{kind:'file',url:'https://example.invalid/result.txt'}]});
   r=await a.waitForReply(fake([...Array(7).fill(first),final,final,final]),{baseline:state('lama'),prompt,...clock(),timeoutMs:200,verifyReply:()=>true});
   assert.equal(r.ok,true,provider);assert.equal(r.media[0].kind,'file');assert.match(r.displayText,/Nanti saya kirim/);
   r=await a.waitForReply(fake([first]),{baseline:state('lama'),prompt,...clock(),verifyReply:()=>true});assert.equal(r.ok,false,provider);assert.equal(r.providerWorkUnverified,true);
  }
  const imageOnly=state('',{count:2,userCount:1,userText:typo,media:[{kind:'image',url:'blob:https://muse.ai/image'}],images:['blob:https://muse.ai/image']});
  r=await muse.waitForReply(fake([imageOnly]),{baseline:state('lama'),prompt:typo,...clock(),verifyReply:()=>true});assert.equal(r.ok,false,'poster does not satisfy video');
  const posterPrompt='buatkan poster';
  r=await gemini.waitForReply(fake([...Array(6).fill(state('Nanti saya kirim gambarnya.',{count:2,userCount:1,userText:posterPrompt})),state('',{count:3,userCount:1,userText:posterPrompt,media:[{kind:'image',url:'blob:https://gemini.google.com/img'}]}),state('',{count:3,userCount:1,userText:posterPrompt,media:[{kind:'image',url:'blob:https://gemini.google.com/img'}]}),state('',{count:3,userCount:1,userText:posterPrompt,media:[{kind:'image',url:'blob:https://gemini.google.com/img'}]})]),{baseline:state('lama'),prompt:posterPrompt,...clock(),timeoutMs:200,verifyReply:()=>true});
  assert.equal(r.ok,true);assert.equal(r.media[0].kind,'image');
  r=await muse.waitForReply(fake([end]),{baseline:state('lama'),prompt:typo,...clock(),verifyReply:()=>false});assert.equal(r.ok,false);
  const cleanChrome=require('./chat-transport').stripGeminiMediaChrome;
  assert.equal(cleanChrome('Gemini said  You can also:'),'');
  assert.equal(cleanChrome('Your image is ready.\nEdit'),'');
  assert.equal(cleanChrome('Gemini said\nPoster ini memakai nuansa emas.\nYou can also:'),'Poster ini memakai nuansa emas.');
  assert.equal(cleanChrome('Edit warna jika bos ingin versi lain.'),'Edit warna jika bos ingin versi lain.');
  const cleanMuse=require('./chat-transport').stripMuseMediaChrome;
  const actual=cleanMuse({text:'Video duration: 0:10\n0:10',turnTexts:[initial,'Selesai, bos. Video 10 detiknya sudah jadi.','Video duration: 0:10\n0:10','Video duration: 0:10\n0:10'],media:[video]});
  assert.equal(actual.text,'Selesai, bos. Video 10 detiknya sudah jadi.');assert.deepEqual(actual.turnTexts,[initial,actual.text]);
  const doneUnknown=state(actual.text,{...end,providerActivity:{state:'unknown'},turnTexts:actual.turnTexts});
  r=await muse.waitForReply(fake([work,work,doneUnknown,doneUnknown,doneUnknown]),{baseline:state('lama'),prompt:typo,...clock(),timeoutMs:200,verifyReply:()=>true});
  assert.equal(r.ok,true);assert.match(r.displayText,/Siap, bos/);assert.match(r.displayText,/Selesai, bos/);assert(!r.displayText.includes('Video duration:'));
  for(const p of ['Uji gambar SYNERA. Tuliskan tulisan besar yang terlihat pada gambar terlampir. Jika tidak dapat membaca, katakan tidak bisa.','Baca gambar dan gambar lainnya.','Analisis video terlampir.','Tuliskan teks yang terlihat pada gambar dan video.'])assert.equal(mediaRequested(p),false,p);
  for(const p of ['buatkan gambar poster','buarkan video masha dan beruang','gambarkan ilustrasi pohon','create a video'])assert.equal(mediaRequested(p),true,p);
  const readImage='Uji gambar SYNERA. Tuliskan tulisan besar yang terlihat pada gambar terlampir.';
  r=await gemini.waitForReply(fake([state('MELATI BIRU 483',{count:2,userCount:1,userText:readImage}),state('MELATI BIRU 483',{count:2,userCount:1,userText:readImage}),state('MELATI BIRU 483',{count:2,userCount:1,userText:readImage})]),{baseline:state('lama'),prompt:readImage,...clock(),verifyReply:()=>true});
  assert.equal(r.ok,true);assert.equal(r.text,'MELATI BIRU 483');assert.equal(r.mediaMissing,false);
  const modal=state('',{providerActionRequired:'gemini-video-rights-confirmation'});
  const gate=await gemini.sendMessage(fake([modal]),'Baca video terlampir',{delay:async()=>{}}).then(()=>null,e=>e);
  assert.equal(gate.code,'PROVIDER_ACTION_REQUIRED');
  const post=await gemini.sendMessage(fake([state(''),{ok:true},{ok:true},modal]),'Baca video terlampir',{delay:async()=>{}}).then(()=>null,e=>e);
  assert.equal(post.code,'PROVIDER_ACTION_REQUIRED');assert(post.before);assert.equal(post.prompt,'Baca video terlampir');
  console.log('PASS delayed acknowledgement + actual follow-up, all four adapters, typed media, context isolation');
  console.log('PASS — 22 transport scenarios including delayed Muse video, provider media refusal + automation composer retry');
})().catch(err=>{console.error(err);process.exitCode=1;});
