'use strict';
// Browser DOM transport. No provider APIs, credentials, or network interception.
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const err = (code, message) => Object.assign(new Error(message), { code });
const norm = value => String(value || '').replace(/\s+/g, ' ').trim();
const EXTRA = {
  muse: { composer: ['textarea[aria-label="Message" i]','textarea[placeholder="Message" i]'], reply: ['[data-message-author-role="assistant"]','[data-message-role="assistant"]','[data-role="assistant"]','[data-message-author="assistant"]','.assistant-message','[class*="--hatch-message-narrow-max-width"]'], user: ['[data-message-author="user"]','[class~="group/msg"][class~="ms-auto"]'], send: ['button[data-testid="hatch-composer-send-button"]','button[aria-label="Send" i]','button[title="Send" i]'] },
  chatgpt: { composer: ['#prompt-textarea','[role="textbox"][aria-label="Ask ChatGPT" i]', '[data-testid="composer-text-input"]', '[contenteditable="true"][role="textbox"]'], reply: ['[data-turn-response="answer"]', '[data-message-author-role="assistant"]', '[data-message-role="assistant"]', '[data-role="assistant"]', '[data-turn="assistant"]', '[data-author="assistant"]', '[data-testid*="assistant-message"]', '.assistant-message', 'main .markdown'], user: ['[data-turn-transcript] [class~="group/user-message"]','[data-message-author-role="user"]','[data-message-role="user"]','[data-role="user"]','[data-turn="user"]'], send: ['button[data-testid="send-button"]','button[data-testid="composer-submit-button"]','button[aria-label="Send prompt" i]','button[aria-label="Kirim perintah" i]'] },
  gemini: { composer: ['[role="textbox"][aria-label="Enter a prompt for Gemini" i]','rich-textarea .ql-editor[contenteditable="true"]','rich-textarea [contenteditable="true"]','[data-placeholder][role="textbox"][contenteditable="true"]'], reply: ['model-response','model-response message-content','[data-message-author-role="assistant"]','[data-message-role="assistant"]'], user: ['user-query','[data-message-author-role="user"]'], send: ['button.send-button','button[aria-label="Send message" i]','button[aria-label="Send" i]','button[aria-label="Kirim pesan" i]'] },
  claude: { reply: ['[data-testid="assistant-message"]','[data-is-streaming] .font-claude-response','.font-claude-response','.font-claude-message','[data-message-author-role="assistant"]'], user: ['[data-testid="user-message"]','[data-message-author-role="user"]'], send: ['button[data-testid="send-button"]','button[aria-label="Send message" i]'] },
};
function browserProbe(cfg, action, prompt) {
  // A document-start listener persists through SPA re-rendering. It resolves
  // the native composer at the instant a trusted submit occurs, not at polling time.
  if(action==='native-queue-install'){
    const host={muse:'muse.ai',gemini:'gemini.google.com',chatgpt:'chatgpt.com',claude:'claude.ai'}[cfg.id];
    if(location.hostname!==host||window.top!==window.self)return {ready:false};
    const old=window.__syneraNativeQueue;
    if(window.__syneraProjectInput)browserProbe(cfg,'project-input-mode',false);
    if(window.__syneraLocalWatch?.detach){window.__syneraLocalWatch.detach();window.__syneraLocalWatch=null;}
    if(old?.token===prompt.token&&old.enabled===prompt.enabled)return {ready:true};
    if(old?.detach)old.detach();
    const q={token:prompt.token,enabled:prompt.enabled===true?'all':(prompt.enabled==='context'?'context':false),pending:null,sequence:0,notice:null};
    const listener=event=>{
      if(!q.enabled||!event.isTrusted||q.bypass)return;
      const chain=event.composedPath?.()||[event.target];
      if(event.type==='click'){
        const b=chain.find(x=>x?.nodeType===1&&(x.tagName==='BUTTON'||x.getAttribute('role')==='button'));
        if(!b||!cfg.send.some(s=>{try{return b.matches(s);}catch{return false;}})&&!/^(?:send|send message|send prompt|kirim|kirim pesan|kirim perintah|submit)$/i.test((b.getAttribute('aria-label')||b.getAttribute('title')||'').trim()))return;
      }else if(event.type==='keydown'){
        if(event.key!=='Enter'||event.shiftKey||event.isComposing||event.ctrlKey||event.altKey||event.metaKey||!chain.some(x=>x?.nodeType===1&&(x.isContentEditable||x.tagName==='TEXTAREA')))return;
      }else if(event.type!=='submit')return;
      if(q.enabled==='context'){
        const els=cfg.composer.flatMap(sel=>{try{return Array.from(document.querySelectorAll(sel));}catch{return[];}});
        const comp=els.find(x=>x.getBoundingClientRect().width>0&&(x.tagName==='TEXTAREA'||x.isContentEditable));
        const text=String(comp?(typeof comp.value==='string'?comp.value:(comp.innerText||comp.textContent||'')):'').trim();
        const ctx=/(?:lokasi|path|folder|proyek|project)/i.test(text)&&/(?:sekarang|sedang|nama|lokasi|di mana|dimana|where|yang dipilih|which|aktif|status)/i.test(text)&&!/\b(?:buat(?:kan)?|bikin|tambah(?:kan)?|ubah|edit|perbaiki|ganti|tulis(?:kan)?|create|modify|write|fix|update|build|kerjakan|bangun|refactor|hapus|periksa|cek(?:kan)?|audit|inspect|baca|read|list|struktur|inventaris|jumlah file)\b/i.test(text);
        if(!ctx)return;
      }
      browserProbe(cfg,'native-queue-capture',{event,q});
    };
    window.addEventListener('keydown',listener,true);window.addEventListener('click',listener,true);window.addEventListener('submit',listener,true);
    q.detach=()=>{window.removeEventListener('keydown',listener,true);window.removeEventListener('click',listener,true);window.removeEventListener('submit',listener,true);};
    window.__syneraNativeQueue=q;
    return {ready:true};
  }
  if(action==='native-queue-poll'){
    const q=window.__syneraNativeQueue;
    if(!q||q.token!==prompt)return {installed:false,ready:false,pending:null};
    const pending=q.pending;return {installed:true,ready:cfg.composer.some(s=>{try{return Array.from(document.querySelectorAll(s)).some(e=>e.getBoundingClientRect().width>0&&!e.disabled&&!e.readOnly);}catch{return false;}}),pageKey:location.origin+location.pathname,pending};
  }
  if(action==='native-queue-ack'){
    const q=window.__syneraNativeQueue;
    if(q?.token===prompt.token&&q.pending?.id===prompt.id){q.pending=null;return true;}return false;
  }
  const roots = [document];
  for (let i = 0; i < roots.length && roots.length < 40; i++) {
    for (const el of roots[i].querySelectorAll('*')) {
      if (el.shadowRoot && roots.length < 40) roots.push(el.shadowRoot);
    }
  }
  const all = s => roots.flatMap(root => { try { return Array.from(root.querySelectorAll(s)); } catch (_) { return []; } });
  const visible = el => {
    const r = el.getBoundingClientRect(), style = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && style.display !== 'none' && style.visibility !== 'hidden' && !el.closest('[hidden],[aria-hidden="true"]');
  };
  const uniq = xs => [...new Set(xs)];
  function firstGroup(sels, filter = () => true) {
    for (const selector of sels) {
      const nodes = uniq(all(selector)).filter(filter);
      if (nodes.length) return { nodes, selector };
    }
    return { nodes: [], selector: '' };
  }
  const composer = firstGroup(cfg.composer, el => visible(el) && !el.disabled && !el.readOnly &&
    !el.closest('[role="dialog"],[role="search"],[aria-label*="search" i],[aria-label*="cari" i]') && !/search|cari/i.test(el.getAttribute('placeholder')||'') &&
    (el.tagName === 'TEXTAREA' || el.isContentEditable)).nodes[0];
  const value = el => el ? (typeof el.value === 'string' ? el.value : (el.innerText || el.textContent || '')) : '';
  const clean = t => String(t || '').replace(/\s+/g,' ').trim();
  const textOf = el => {
    if (!el) return '';
    const clone = el.cloneNode(true);
    // Elemen prompt pengguna yang bersarang/berdampingan di kontainer jawaban
    // (Gemini) tidak boleh ikut terbaca sebagai ekor jawaban terpotong.
    clone.querySelectorAll('button,[role="button"],script,style,user-query,[data-message-author-role="user"],[data-message-role="user"],.query-text,.user-query-text').forEach(n => n.remove());
    clone.querySelectorAll('p,div,li,h1,h2,h3,h4,h5,h6,tr,blockquote').forEach(n => n.appendChild(document.createTextNode('\n')));
    clone.querySelectorAll('pre').forEach(pre => {
      const c = pre.querySelector('code') || pre;
      const lang = (String(c.className || '').match(/language-([\w-]+)/) || [])[1] || '';
      const fence = String.fromCharCode(96,96,96);
      pre.replaceWith(document.createTextNode('\n' + fence + lang + '\n' + c.textContent.trim() + '\n' + fence + '\n'));
    });
    // InnerText on detached clone is not layout-aware; keep original line breaks from the original element when no code block.
    return (el.querySelector('pre') ? clone.textContent : (el.innerText || clone.textContent || '')).trim();
  };
  let composerScope = composer && (composer.closest('form') ||
    composer.closest('rich-textarea')?.parentElement?.parentElement?.parentElement ||
    composer.parentElement?.parentElement?.parentElement?.parentElement);
  // Muse's native composer may have a non-form wrapper. A broad fourth parent can
  // encompass past attachment cards and old Stop controls. Use the nearest small ancestor
  // that contains the genuine composer Send control, never the entire chat timeline.
  if(cfg.id==='muse'&&composer){
    let parent=composer.parentElement;
    for(let depth=0;parent&&depth<8;depth++,parent=parent.parentElement){
      const r=parent.getBoundingClientRect();
      if(r.height>Math.max(320,composer.getBoundingClientRect().height+180))break;
      const own=Array.from(parent.querySelectorAll('button,[role="button"]')).some(b=>visible(b)&&(/^(?:hatch-composer-send-button)$/.test(b.getAttribute('data-testid')||'')||/^(?:send|send message|kirim|kirim pesan)$/i.test((b.getAttribute('aria-label')||b.getAttribute('title')||'').trim())));
      if(own){composerScope=parent;break;}
    }
  }
  const inComposer = el => !!(composerScope && (composerScope.contains(el) || composerScope.contains(el.getRootNode()?.host)));
  const knownControl = el => /^(?:send|send message|send prompt|kirim|kirim pesan|kirim perintah|submit)(?:\s*\([^)]*\))?$/i.test((el.getAttribute('aria-label')||el.getAttribute('title')||'').trim()) ||
    /^(?:send-button|composer-submit-button|hatch-composer-send-button)$/.test(el.getAttribute('data-testid')||'') || el.classList.contains('send-button');
  const sendGroup = firstGroup(cfg.send, el => visible(el) && !el.disabled && el.getAttribute('aria-disabled') !== 'true' &&
    (el.tagName === 'BUTTON' || el.getAttribute('role') === 'button') &&
    (inComposer(el) || knownControl(el)) &&
    !/feedback|share|email|invite|report/i.test((el.getAttribute('aria-label')||'')+' '+(el.getAttribute('title')||'')) &&
    !(el.type === 'submit' && composer && composer.closest('form') && composer.closest('form') !== el.closest('form')));
  const stopGroup = firstGroup(cfg.stop, el => visible(el) && !el.disabled && el.getAttribute('aria-disabled') !== 'true' &&
    !/audio|playback|voice|speaking|membaca/i.test((el.getAttribute('aria-label')||'')+' '+(el.getAttribute('title')||'')) &&
    (inComposer(el)||/stop generating|stop response|stop generation|stop streaming|hentikan respons|hentikan pembuatan|hatch-composer-stop-button|(?:^|\s)stop-button(?:\s|$)/i.test((el.getAttribute('aria-label')||'')+' '+(el.getAttribute('data-testid')||''))));
  const pageKey=location.origin+location.pathname;
  const authRequired=!composer && (/\/(?:login|sign-in|signin|auth)(?:\/|$)/i.test(location.pathname)||all('input[type="password"]').some(visible));
  const ownedDraft=()=>!!window.__kantorDraft&&!!composer&&window.__kantorDraft.el===composer && window.__kantorDraft.phase==='filled' && window.__kantorDraft.pageKey===pageKey && clean(value(composer))===window.__kantorDraft.value;
  let replies = firstGroup(cfg.reply, visible);
  const users = firstGroup(cfg.user, visible);
  const lastUser=users.nodes.at(-1);
  if(action==='native-queue-capture'){
    const {event:e,q}=prompt;
    if(!composer||!composer.isConnected||authRequired||stopGroup.nodes.length||ownedDraft()||(e.type==='submit'&&q.pending&&window.__kantorDraft?.el===composer&&window.__kantorDraft.phase==='clicked'))return;
    const chain=e.composedPath?.()||[e.target];let submit=false;
    if(e.type==='keydown')submit=chain.some(x=>x===composer||x?.nodeType===1&&composer.contains(x));
    else if(e.type==='submit')submit=chain.some(x=>x===composer.closest('form'));
    else if(e.type==='click'){
      const b=chain.find(x=>x?.nodeType===1&&(x.tagName==='BUTTON'||x.getAttribute('role')==='button'));
      submit=!!b&&!b.disabled&&b.getAttribute('aria-disabled')!=='true'&&(inComposer(b)||sendGroup.nodes.includes(b))&&(knownControl(b)||cfg.send.some(s=>{try{return b.matches(s);}catch{return false;}}))&&!/feedback|share|email|invite|report/i.test((b.getAttribute('aria-label')||'')+' '+(b.getAttribute('title')||''));
    }
    const text=value(composer).trim();
    const attachment=attachmentStatus();
    if(!submit||!text||attachment.loading)return;
    // Preserve the original draft. An actual user send becomes a request
    // for the local gateway to enhance and verify exactly once.
    e.preventDefault();e.stopImmediatePropagation();
    if(q.pending)return;
    q.pending={id:q.token+'-'+(++q.sequence)+'-'+Date.now(),token:q.token,text,at:Date.now(),pageKey,attachment:attachment.pending};
    return;
  }
  if(action==='project-input-mode'){
    const active=prompt===true;
    const old=window.__syneraProjectInput;
    const manualDraft=!!composer&&!!clean(value(composer))&&!ownedDraft();
    const restore=state=>{
      for(const item of state?.styles||[]){
        if(!item.el)continue;
        for(const [key,v] of Object.entries(item.values))if(v.value)item.el.style.setProperty(key,v.value,v.priority);else item.el.style.removeProperty(key);
      }
      if(state?.el){if(state.tab===null)state.el.removeAttribute('tabindex');else state.el.setAttribute('tabindex',state.tab);state.el.removeAttribute('data-synera-project-input');}
      window.__syneraProjectInput=null;
    };
    if(old&&(!active||manualDraft||old.el!==composer))restore(old);
    if(window.__syneraLocalWatch?.detach){window.__syneraLocalWatch.detach();window.__syneraLocalWatch=null;}
    if(active&&composer&&!manualDraft&&!window.__syneraProjectInput){
      const state={el:composer,tab:composer.getAttribute('tabindex'),styles:[]};
      const style=(el,values)=>{if(!el)return;const saved={};for(const [key,v] of Object.entries(values)){saved[key]={value:el.style.getPropertyValue(key),priority:el.style.getPropertyPriority(key)};el.style.setProperty(key,v,'important');}state.styles.push({el,values:saved});};
      // Keep the actual editor live for provider transport, but collapse its
      // visual text field; the single visible SYNERA input owns project sends.
      // Native toolbar, model selector, attachment/download and reply UI remain.
      style(composer,{'pointer-events':'none','opacity':'0','height':'2px','min-height':'2px','max-height':'2px','padding-top':'0','padding-bottom':'0','overflow':'hidden','margin-top':'0','margin-bottom':'0'});
      const rect=composerScope?.getBoundingClientRect();
      if(composerScope&&composerScope!==composer&&rect&&rect.height<Math.max(220,window.innerHeight*.42)&&!replies.nodes.some(n=>composerScope.contains(n))&&!users.nodes.some(n=>composerScope.contains(n))){
        style(composerScope,{'box-shadow':'none','border-color':'transparent','background-color':'transparent','padding-top':'0','padding-bottom':'0'});
      }
      composer.setAttribute('tabindex','-1');composer.setAttribute('data-synera-project-input','true');
      window.__syneraProjectInput=state;
    }
    return {ready:!!composer&&!authRequired,pageKey,draft:manualDraft};
  }

  // Only user-originated composer events. This hook never clicks, fills,
  // prevents default, or sends messages; the provider keeps its native UI.
  if(action==='local-watch'){
    const token=String(typeof prompt==='string'?prompt:prompt?.token||'');if(!/^[a-f0-9]{32}$/.test(token))return {ready:false,events:[]};
    // Tahap 4 chat bersih: tidak ada binding/footer yang ditempel ke kiriman user.
    // Parser tetap melewati teks bermarker lama agar riwayat lama tidak salah baca.
    let watch=window.__syneraLocalWatch;
    if(!watch||watch.token!==token){
      if(watch?.detach)watch.detach();
      watch={token,events:[],capture:null};
      const listener=e=>{if(e.isTrusted&&watch.capture)watch.capture(e);};
      document.addEventListener('click',listener,true);document.addEventListener('keydown',listener,true);
      watch.detach=()=>{document.removeEventListener('click',listener,true);document.removeEventListener('keydown',listener,true);};
      window.__syneraLocalWatch=watch;
    }
    watch.capture=e=>{
      if(!composer||!composer.isConnected||authRequired||ownedDraft()||stopGroup.nodes.length)return;
      if((location.origin+location.pathname)!==pageKey)return;
      const chain=e.composedPath?.()||[e.target];let submit=false;
      if(e.type==='keydown')submit=e.key==='Enter'&&!e.isComposing&&!e.shiftKey&&!e.ctrlKey&&!e.altKey&&!e.metaKey&&chain.some(x=>x===composer||x?.nodeType===1&&composer.contains(x));
      else if(e.type==='click'){
        const b=chain.find(x=>x?.nodeType===1&&(x.tagName==='BUTTON'||x.getAttribute('role')==='button'));
        submit=!!b&&!b.disabled&&b.getAttribute('aria-disabled')!=='true'&&(inComposer(b)||knownControl(b))&&(knownControl(b)||cfg.send.some(s=>{try{return b.matches(s);}catch{return false;}}))&&!/feedback|share|email|invite|report/i.test((b.getAttribute('aria-label')||'')+' '+(b.getAttribute('title')||''));
      }
      const text=value(composer).trim();if(!submit||!text||text.length>8000||/SYNERA-(?:KONTEKS|HASIL)-/i.test(text)||text.includes('\n\n[Proyek SYNERA: '))return;
      // Baseline comes from before submission. No action unless provider
      // subsequently displays the exact newly submitted user message.
      const now=Date.now();if(watch.events.some(x=>x.text===text&&now-x.at<700))return;
      const transmitted=text,marker=null;
      watch.events.push({text,transmitted,marker,at:now,from:pageKey,beforeCount:users.nodes.length,beforeText:textOf(lastUser)});
      watch.events=watch.events.filter(x=>now-x.at<90000).slice(-8);
    };
    const now=Date.now(),currentCount=users.nodes.length,confirmed=[];
    const bubble=lastUser?.querySelector?.('.query-text,.user-query-text,[data-testid="user-message-content"]')||lastUser;
    const clone=bubble?.cloneNode(true);clone?.querySelectorAll('button,[role="button"],time,.sr-only,[aria-hidden="true"],script,style').forEach(n=>n.remove());
    const userText=clone?.textContent||textOf(bubble);
    const comparable=x=>clean(x).replace(/^(?:you said|anda berkata|kamu berkata)\s*(?::\s*)?/i,'').replace(/^(?:you|anda|kamu)\s*:\s*/i,'');
    watch.events=watch.events.filter(x=>{
      if(now-x.at>90000)return false;
      const fresh=pageKey!==x.from||currentCount>x.beforeCount||comparable(userText)!==comparable(x.beforeText);
      const plain=t=>clean(t).replace(/\s+/g,'');const combined=plain(comparable(userText))===plain(x.transmitted||x.text),original=plain(comparable(userText))===plain(x.text);
      if(fresh&&!clean(value(composer))&&(combined||original)){confirmed.push({text:x.text,marker:x.marker&&combined?x.marker:null,from:x.from,route:pageKey,at:x.at});return false;}
      return true;
    });
    return {ready:!!composer&&!authRequired,pageKey,events:confirmed};
  }
  const afterUser=el=>!lastUser||(!lastUser.contains(el)&&(lastUser.compareDocumentPosition(el)&Node.DOCUMENT_POSITION_FOLLOWING)!==0);
  // Text and generated media can be independent siblings of the newest
  // assistant turn. Never read the previous turn or a user-uploaded image.
  let currentReplies=lastUser?replies.nodes.filter(el=>afterUser(el)&&!el.contains(lastUser)):replies.nodes;
  if(cfg.id==='muse'&&lastUser&&!currentReplies.length){
    // A stale assistant selector may match only earlier turns. Look for a
    // real assistant element after the current user instead of taking stale text.
    const newest=firstGroup(cfg.reply,el=>visible(el)&&afterUser(el)&&!el.contains(lastUser));
    if(newest.nodes.length){replies=firstGroup([newest.selector],visible);currentReplies=newest.nodes;}
  }
  const last=currentReplies.at(-1);
  // ChatGPT unified UI: answer is a semantic turn container, with an sr-only
  // heading and content wrapper. Read the answer, not the heading/action bar.
  const answerContent = cfg.id === 'chatgpt' && last?.matches('[data-turn-response="answer"]')
    ? (last.querySelector('h4.sr-only + div') || last.querySelector('.group.flex.min-w-0.flex-col') || last)
    : last;
  let replyText = textOf(answerContent);
  // Claude's assistant-message wraps an accessibility heading, the actual
  // response body, and a separate action/timestamp toolbar. Keep all content
  // blocks in the body (including code/artifacts), never the outer row text.
  if(cfg.id==='claude'&&last?.matches('[data-testid="assistant-message"]')){
    const body=last.querySelector(':scope > h3.sr-only + div')||last;
    const blocks=Array.from(body.querySelectorAll('.standard-markdown')).filter(el=>visible(el)&&!el.parentElement?.closest('.standard-markdown')&&!el.closest('[data-testid="message-actions"],[data-testid="TurnStatus"],[role="toolbar"]'));
    if(blocks.length)replyText=blocks.map(textOf).filter(Boolean).join('\n\n');
    else{
      const clone=body.cloneNode(true);
      clone.querySelectorAll('.sr-only,[data-testid="message-actions"],[data-testid="TurnStatus"],[data-testid="frame-card-open"],[role="toolbar"],.cds-message-actions-outset,button,[role="button"],time,svg,[aria-hidden="true"],script,style').forEach(el=>el.remove());
      replyText=textOf(clone);
    }
    replyText=replyText.replace(/^[ \t]*[\uE000-\uF8FF\uFFFD□]+[ \t]*$/gm,'').replace(/\n{3,}/g,'\n\n').trim();
  }

  if (cfg.id === 'muse') {
    if (/^(You|Anda|Kamu)\s*:/i.test(replyText)) replyText = '';
    else if (last) {
      // Muse sometimes renders code as a separate sibling of the message bubble.
      const fence=String.fromCharCode(96,96,96);
      const blocks=all('span[class*="text-response"][class*="bg-fill-primary"]').filter(el =>
        visible(el) && !el.closest('[class*="--hatch-message-narrow-max-width"]') &&
        (last.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING));
      for(const block of blocks) {
        const raw=(block.innerText||'').trim();
        if(!raw || clean(replyText).includes(clean(raw))) continue;
        const first=raw.split('\n')[0].trim();
        const lang=/^[a-z]+$/i.test(first)?first:'';
        replyText+='\n\n'+fence+lang+'\n'+(lang?raw.slice(first.length+1):raw)+'\n'+fence;
      }
    }
  }
  if (cfg.id === 'gemini') replyText = replyText.replace(/^\s*(Gemini said|Gemini berkata)\s*:?\s*/i,'');
  const stopped = /^(you stopped this response|anda menghentikan respons)/i.test(replyText);
  // Upload controls are restricted to the chat composer or an unambiguous
  // file input on the provider's chat page. No paths originate from the page.
  if (action === 'file-input') {
    if (!composer || stopGroup.nodes.length) return null;
    const inputs=all('input[type="file"]').filter(i=>!i.disabled && !i.hasAttribute('webkitdirectory'));
    const scoped=inputs.filter(inComposer);
    const candidates=scoped.length?scoped:inputs;
    if(candidates.length===1)return candidates[0];
    const broad=candidates.filter(i=>!i.accept||i.accept==='*/*');
    return broad.length===1?broad[0]:null;
  }
  if(action==='open-attachment-menu'){
    if(!composer||!composerScope)return false;
    const label=b=>[b.getAttribute('aria-label'),b.getAttribute('title'),b.getAttribute('data-testid'),b.innerText].filter(Boolean).join(' ').trim();
    const buttons=all('button,[role="button"],[role="menuitem"]').filter(b=>visible(b)&&!b.disabled&&b.getAttribute('aria-disabled')!=='true');
    const menu=buttons.find(b=>/^(upload files?|upload from (?:device|computer)|add files?|unggah file|upload gambar|tambahkan file)(?:\s+.*)?$/i.test(label(b)) && (inComposer(b)||!!b.closest('[role="menu"],[role="dialog"],[role="menuitem"]')));
    if(menu){menu.click();return true;}
    const control=buttons.find(b=>inComposer(b)&&/attach files?|add (?:photos|files|attachments)|upload files?|attachment|composer-plus-btn|open upload menu|tambahkan lampiran|lampirkan file|unggah file|add images/i.test(label(b)));
    if(control){control.click();return true;}return false;
  }
  function attachmentStatus(names=[]){
    if(!composer||!composerScope)return {pending:false,confirmed:false,loading:false};
    const relevant=all('button,[role="button"],[title],[aria-label],[data-testid],[role="progressbar"]').filter(el=>inComposer(el)&&visible(el));
    const labels=relevant.map(e=>[(e.getAttribute('aria-label')||''),(e.getAttribute('title')||''),(e.getAttribute('data-testid')||'')].join(' '));
    const removes=labels.filter(s=>/remove (?:file|attachment|image|photo)|delete (?:file|attachment|image)|hapus (?:file|lampiran|gambar)|remove-file|remove-attachment/i.test(s)).length;
    const fileChips=labels.filter(s=>/attached-file|file-chip|attachment-preview|file-preview|attachment-chip/i.test(s)).length;
    const images=all('img').filter(el=>inComposer(el)&&visible(el)&&/^(blob:|data:image\/)/i.test(el.currentSrc||el.src)&&!!el.closest('[data-testid*="attachment" i],[class*="attachment" i],[class*="file-preview" i],[class*="file-chip" i]')).length;
    const scopedText=(composerScope.innerText||'')+'\n'+labels.join('\n');
    const loading=relevant.some(el=>el.getAttribute('role')==='progressbar'||/uploading|upload-in-progress|sedang mengunggah/i.test((el.getAttribute('aria-label')||'')+' '+(el.getAttribute('data-testid')||'')));
    const error=all('[role="alert"]').filter(visible).some(el=>/upload failed|file too large|unsupported file|failed to upload|gagal mengunggah|file terlalu besar|jenis file tidak didukung/i.test(el.innerText||''));
    const pending=!!(removes||fileChips||images||loading||all('input[type="file"]').some(i=>inComposer(i)&&i.files?.length));
    const namesFound=names.length>0&&names.every(n=>scopedText.toLowerCase().includes(String(n).toLowerCase()));
    const count=Math.max(removes,fileChips,images);
    return {pending,confirmed:!!(names.length&&(namesFound||count>=names.length)),loading,error};
  }
  if(action==='attachment-status')return attachmentStatus(Array.isArray(prompt)?prompt:[]);
  if (action === 'clear-context-draft') {
    if(!composer||authRequired||stopGroup.nodes.length||attachmentStatus().pending||pageKey!==prompt.pageKey||value(composer).trim()!==String(prompt.text||'').trim())return false;
    composer.focus();
    if(typeof composer.value==='string'){
      const proto=composer.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto,'value').set.call(composer,'');
      composer.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'deleteContentBackward',data:null}));
    }else{const range=document.createRange();range.selectNodeContents(composer);const sel=window.getSelection();sel.removeAllRanges();sel.addRange(range);document.execCommand('delete',false);}
    return !clean(value(composer));
  }
  if (action === 'clear-automation-draft') {
    if(!composer||authRequired||stopGroup.nodes.length||attachmentStatus().pending||pageKey!==prompt.pageKey||value(composer)!==prompt.text||!/^\[(?:Grup SYNERA: kamu |Hasil proyek SYNERA \| SYNERA-HASIL-[a-f0-9]+\])/.test(String(prompt.text)))return false;
    composer.focus();
    if(typeof composer.value==='string'){
      const proto=composer.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto,'value').set.call(composer,'');
      composer.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'deleteContentBackward',data:null}));
    }else{const range=document.createRange();range.selectNodeContents(composer);const sel=window.getSelection();sel.removeAllRanges();sel.addRange(range);document.execCommand('delete',false);}
    return !clean(value(composer));
  }
  if (action === 'clear-archived-group-draft') {
    // This action is called only after a local recovery archive was written.
    // Verify the exact unchanged draft and the empty chat before clearing it.
    if(!composer||authRequired||stopGroup.nodes.length||users.nodes.length||replies.nodes.length||attachmentStatus().pending||pageKey!==prompt.pageKey||value(composer)!==prompt.text)return false;
    composer.focus();
    if(typeof composer.value==='string'){
      const proto=composer.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto,'value').set.call(composer,'');
      composer.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'deleteContentBackward',data:null}));
    }else{
      const range=document.createRange();range.selectNodeContents(composer);const sel=window.getSelection();sel.removeAllRanges();sel.addRange(range);document.execCommand('delete',false);
    }
    return !clean(value(composer));
  }
  if (action === 'fill') {
    if (!composer) return { ok: false, code: 'COMPOSER_NOT_FOUND' };
    if (stopGroup.nodes.length) return { ok: false, code: 'GENERATING' };
    const existing = clean(value(composer));
    const request=typeof prompt==='object'&&prompt!==null?prompt:null;
    if(request?.groupGuard===true&&request.pageKey!==pageKey)return {ok:false,code:'CONTEXT_MISMATCH'};
    const queued=request?.id&&window.__syneraNativeQueue?.pending;
    const trusted=!!(queued&&queued.id===request.id&&queued.token===request.token&&queued.pageKey===pageKey&&clean(queued.text)===existing&&clean(request.original)===existing&&!attachmentStatus().loading&&queued.attachment===attachmentStatus().pending);
    if(request?.id&&!trusted)return {ok:false,code:'COMPOSER_CHANGED'};
    if(request)prompt=request.text;
    const owned=ownedDraft() && !attachmentStatus().pending;
    // A leftover draft that is recognizably SYNERA's own automation prompt
    // (bridge header) may be overwritten by the next automation send; a
    // manual owner draft never matches and is never cleared here.
    const automationDraft=!!(request?.automation&&existing&&(/^(?:SYNERA LOCAL AGENT|KANTOR AI TOOL BRIDGE|SYNERA TEAM COMMANDER|\[Grup SYNERA:|\[Hasil proyek SYNERA)/.test(existing)||(existing.includes('LOCAL EXECUTOR')&&existing.includes('tool_calls'))));
    if (existing && existing !== clean(prompt) && !owned && !trusted && !automationDraft) return { ok: false, code: 'UNSENT_DRAFT' };
    if(existing && window.__kantorDraft?.el===composer && window.__kantorDraft.phase==='clicked' && window.__kantorDraft.value===existing && !automationDraft) return {ok:false,code:'SEND_UNCONFIRMED'};
    const canOwn=!existing||owned||trusted||automationDraft;
    composer.focus();
    if (typeof composer.value === 'string') {
      const proto = composer.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto,'value').set;
      setter.call(composer,prompt);
      composer.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText',data:prompt}));
    } else if (existing !== clean(prompt)) {
      const selectAll=()=>{const range=document.createRange();range.selectNodeContents(composer);const selection=window.getSelection();selection.removeAllRanges();selection.addRange(range);};
      composer.focus();selectAll();
      document.execCommand('insertText', false, prompt);
      if(clean(value(composer))!==clean(prompt)){
        // ProseMirror-style editors (Claude) can reject a long insertText
        // when focus/selection was lost. Clear, refocus, insert in chunks.
        composer.focus();selectAll();document.execCommand('delete',false);
        composer.focus();
        const chunks=String(prompt).match(/[\s\S]{1,4000}/g)||[];
        for(const chunk of chunks)document.execCommand('insertText',false,chunk);
      }
      if(clean(value(composer))!==clean(prompt)){
        composer.focus();selectAll();
        document.execCommand('insertText', false, prompt);
      }
    }
    const ok=clean(value(composer))===clean(prompt);
    if(ok&&canOwn){
      const marker={el:composer,value:clean(prompt),phase:'filled',pageKey};
      window.__kantorDraft=marker;
      // Any later input event invalidates the ownership claim. Do not erase manual edits.
      composer.addEventListener('input',()=>{if(window.__kantorDraft===marker)window.__kantorDraft=null;},{once:true,capture:true});
    }
    return { ok, owned:ok&&canOwn, code: 'COMPOSER_REJECTED' };
  }
  if (action === 'send') {
    if(prompt?.groupGuard===true){if(prompt.pageKey!==pageKey)return {ok:false,code:'CONTEXT_MISMATCH'};prompt=prompt.text;}
    if (!composer || clean(value(composer)) !== clean(prompt)) return { ok:false, code:'COMPOSER_CHANGED' };
    if (stopGroup.nodes.length) return { ok:false, code:'GENERATING' };
    const button = sendGroup.nodes[0];
    if (!button) return { ok:false, code:'SEND_BUTTON_NOT_FOUND' };
    if(window.__kantorDraft?.el===composer&&window.__kantorDraft.value===clean(prompt))window.__kantorDraft.phase='clicked';
    const q=window.__syneraNativeQueue;if(q)q.bypass=true;
    try{button.click();}finally{if(q)q.bypass=false;}
    return { ok:true };
  }
  const media=[];
  const addMedia=(url,kind,name,extra={})=>{
    if(!url||!/^(?:https:|blob:|data:|sandbox:)/i.test(url)||media.some(m=>m.url===url)||media.length>=5)return;
    const defaultExt=kind==='image'?'.png':kind==='video'?'.mp4':'.bin';
    let urlName='';
    try{if(/^(https:|sandbox:)/i.test(url))urlName=decodeURIComponent(new URL(url).pathname.split('/').pop()||'');}catch(_){}
    const ext=/\.[a-z0-9]{1,8}$/i;
    let filename=String(name||'').trim();
    if(!ext.test(filename))filename=ext.test(urlName)?urlName:kind+'-'+(media.length+1)+defaultExt;
    media.push({url,kind,name:filename,...extra});
  };
  // Claude design/artifact links point to an account-private app, not an image URL.
  // Only accept exact Claude artifact routes from this verified latest assistant turn.
  if(cfg.id==='claude'&&last&&lastUser){
    const cards=[...last.querySelectorAll('[data-testid="frame-card-open"]')].filter(visible);
    const title=cards.length===1?(cards[0].getAttribute('aria-label')||'').replace(/^View\s+/i,'').trim():'';
    const links=[...last.querySelectorAll('a[href]')].filter(visible).map(a=>a.href);
    links.push(...(replyText.match(/https:\/\/claude\.ai\/(?:artifact|artifacts)\/[A-Za-z0-9_-]{8,100}/g)||[]));
    for(const u of [...new Set(links)]){
      if(!/^https:\/\/claude\.ai\/(?:artifact|artifacts)\/[A-Za-z0-9_-]{8,100}\/?$/.test(u)||media.length>=5)continue;
      addMedia(u,'image',(title||'Claude Artifact')+'.png',{viewer:'claude-artifact',artifactTitle:title||'Claude Artifact'});
    }
  }
  const mediaRoots=last?[last]:[];

  // Live provider markup (verified on user-owned accounts):
  // ChatGPT image-only turns use generated-image-gallery, NOT answer containers.
  // Muse generated image cards are siblings of its text bubble.
  if(cfg.id==='chatgpt'&&lastUser){
    for(const gallery of all('[data-testid="generated-image-gallery"]'))if(visible(gallery)&&afterUser(gallery))mediaRoots.push(gallery);
  }
  if(cfg.id==='muse'&&lastUser){
    for(const card of all('[data-testid="hatch-chat-attachment-presentation-image"]'))if(visible(card)&&afterUser(card)&&card.querySelector('button[aria-label^="Open generated image" i]'))mediaRoots.push(card);
    for(const card of all('[data-testid*="hatch-chat-attachment-presentation-video" i]'))if(visible(card)&&afterUser(card)&&(card.querySelector('video')||card.querySelector('[role="button"][aria-label^="Open animated video" i],button[aria-label^="Open animated video" i]')))mediaRoots.push(card);
  }
  const uniqueRoots=[...new Set(mediaRoots)];
  // Generated attachments may use lazy loading in a hidden Electron window.
  // Bring only the current response's own gallery/card into view, once per node.
  if(cfg.id==='muse'||cfg.id==='chatgpt'){
    if(!window.__kantorMediaScrolled)window.__kantorMediaScrolled=new WeakSet();
    for(const root of uniqueRoots){
      if(!root.matches('[data-testid="generated-image-gallery"],[data-testid="hatch-chat-attachment-presentation-image"],[data-testid*="hatch-chat-attachment-presentation-video" i]'))continue;
      if(!window.__kantorMediaScrolled.has(root)&&!root.querySelector('img[loading="eager"]')){
        window.__kantorMediaScrolled.add(root);try{root.scrollIntoView({block:'nearest',inline:'nearest'});}catch(_){}
      }
    }
  }
  const scoped=selector=>[...new Set(uniqueRoots.flatMap(root=>Array.from(root.querySelectorAll(selector))))];
  const controlsFor=(img)=>{
    // A full-size button must be associated with precisely this media card.
    let parent=img.parentElement;
    for(let i=0;i<8&&parent;i++,parent=parent.parentElement){
      const matches=Array.from(parent.querySelectorAll('button,[role="button"],a[download]')).filter(b=>visible(b)&&!b.disabled&&
        /^(?:download full[- ]size(?: image)?|download original(?: image)?|download full resolution(?: image)?|unduh ukuran penuh|unduh gambar ukuran penuh|unduh gambar asli)(?:\s*[\d]+)?$/i.test((b.getAttribute('aria-label')||b.getAttribute('title')||b.innerText||'').trim()));
      const imgs=Array.from(parent.querySelectorAll('img')).filter(x=>x.naturalWidth>128&&x.naturalHeight>128&&x.getBoundingClientRect().width>64&&x.getBoundingClientRect().height>64);
      if(matches.length===1&&imgs.length===1)return true;
    }
    return false;
  };
  for(const i of scoped('img')){
    if(!visible(i)||i.naturalWidth<=128||i.naturalHeight<=128||i.getBoundingClientRect().width<=64||i.getBoundingClientRect().height<=64||i.closest('[aria-label="Muse avatar"],[class*="hatch-muse-charm"],[class*="sparkle-image"],[data-testid="hatch-chat-attachment-presentation-video"]'))continue;
    const url=i.currentSrc||i.src;
    const museViewer=cfg.id==='muse'&&!!i.closest('[data-testid="hatch-chat-attachment-presentation-image"] button[aria-label^="Open generated image" i]');
    const chatgptGallery=cfg.id==='chatgpt'&&!!i.closest('[data-testid="generated-image-preview"]');
    const fullSize=controlsFor(i);
    const title=i.closest('button[title]')?.getAttribute('title')||i.getAttribute('alt');
    addMedia(url,'image',title,{width:i.naturalWidth,height:i.naturalHeight,originalControl:fullSize,viewer:museViewer?'muse':chatgptGallery?'chatgpt':null});
  }
  // A finished Muse attachment can expose its original viewer before the
  // lazy thumbnail has loaded. Treat the verified generated-image control
  // as a media result, not an unrelated avatar or an absent reply.
  if(cfg.id==='muse'&&lastUser){
    for(const card of uniqueRoots.filter(r=>r.matches('[data-testid="hatch-chat-attachment-presentation-image"]'))){
      const button=card.querySelector('button[aria-label^="Open generated image" i]');
      if(!button||!visible(button)||button.disabled||button.getAttribute('aria-disabled')==='true')continue;
      const img=button.querySelector('img'),url=img?.currentSrc||img?.src||'';
      const label=button.getAttribute('aria-label')||'';
      const existing=media.find(m=>m.url===url&&url);
      if(existing){existing.viewerLabel=label;continue;}
      if(media.length>=5||!label||media.some(m=>m.viewerLabel===label))continue;
      media.push({url:'',kind:'image',name:'image-'+(media.length+1)+'.png',width:0,height:0,viewer:'muse',viewerLabel:label,originalControl:false});
    }
  }
  for(const v of scoped('video'))if(visible(v))addMedia(v.currentSrc||v.src||v.querySelector('source')?.src,'video',v.getAttribute('title'));
  // Muse's video player is lazy: a named generated video card can exist
  // even before Chromium mounts the video element. Keep it scoped to the
  // latest user turn and retrieve its own media through the player.
  if(cfg.id==='muse'&&lastUser){
    for(const card of uniqueRoots.filter(r=>r.matches('[data-testid="hatch-chat-attachment-presentation-video"]'))){
      const button=card.querySelector('[role="button"][aria-label^="Open animated video" i],button[aria-label^="Open animated video" i]');
      if(!button||!visible(button)||button.getAttribute('aria-disabled')==='true')continue;
      const label=button.getAttribute('aria-label')||'';
      const name=label.replace(/^Open animated video\s+/i,'').trim();
      if(!/\.(?:mp4|webm|mov|m4v|ogv)$/i.test(name)||media.some(m=>m.viewerLabel===label))continue;
      const video=card.querySelector('video'),url=video?.currentSrc||video?.src||video?.querySelector('source')?.src||'';
      const existing=media.find(m=>m.kind==='video'&&url&&m.url===url);
      if(existing){Object.assign(existing,{viewer:'muse-video',viewerLabel:label,name});continue;}
      if(media.length<5)media.push({url,kind:'video',name,viewer:'muse-video',viewerLabel:label,width:video?.videoWidth||0,height:video?.videoHeight||0});
    }
  }
  for(const a of scoped('a[download],a[href^="sandbox:"]'))if(visible(a))addMedia(a.href,'file',a.getAttribute('download')||a.innerText);
  const unsupportedMedia=scoped('a[href^="sandbox:"]').some(a=>visible(a)&&!media.some(m=>m.url===a.href));
  const images=media.filter(m=>m.kind==='image'&&m.url).map(m=>m.url);
  if(images.length&&/^(?:Edit|Download|Unduh|Image created|Gambar dibuat)$/i.test(replyText.trim()))replyText='';
  const mediaPending=scoped('img,video,[aria-busy="true"],[role="progressbar"],[data-testid*="image-generat" i],[data-testid*="video-generat" i]').some(el=>{
    if(!visible(el))return false;
    if(el.tagName==='IMG')return !el.closest('[data-testid="hatch-chat-attachment-presentation-image"] button[aria-label^="Open generated image" i]')&&el.getBoundingClientRect().width>128&&el.getBoundingClientRect().height>128&&!el.complete;
    if(el.tagName==='VIDEO')return !el.closest('[data-testid="hatch-chat-attachment-presentation-video"] [aria-label^="Open animated video" i]')&&el.getBoundingClientRect().width>128&&!el.currentSrc&&!el.src;
    return true;
  })||uniqueRoots.some(root=>root.matches('[data-testid="generated-image-gallery"]')&&!root.querySelector('img')&&!root.querySelector('video'));
  const mediaTurn=uniqueRoots.at(-1);
  // Log only structural data, never page bodies or prompt/reply content.
  const diagnostic = {
    composer: !!composer, send: sendGroup.selector || 'none', reply: replies.selector || 'none',
    replyCount: replies.nodes.length, currentReplyCount:currentReplies.length, textPresent:!!replyText, userCount: users.nodes.length, mediaRoots:uniqueRoots.length, mediaCount:media.length, mediaPending, fullSizeControls:scoped('button,[role=button],a').filter(b=>/download|unduh/i.test((b.getAttribute('aria-label')||'')+' '+(b.getAttribute('title')||''))).map(b=>(b.getAttribute('aria-label')||b.getAttribute('title')||'').slice(0,70)).slice(0,8),
    stop: stopGroup.selector || 'none',
    candidates: [...new Set(all('[data-message-author-role],[data-message-role],[data-role],[data-turn],[data-turn-response],[data-testid]').map(n => {
      const a = ['data-message-author-role','data-message-role','data-role','data-turn','data-turn-response','data-testid'].map(k => n.getAttribute(k)).filter(Boolean).join(':');
      return a.replace(/[0-9a-f]{8,}/gi,'#').replace(/\d+/g,'#').slice(0,100);
    }).filter(v => /message|turn|assistant|composer|send|stop|response/i.test(v)))].slice(0,25),
  };
  return {
    text: stopped ? '' : replyText, count: replies.nodes.length,
    userCount: users.nodes.length, userText: textOf(users.nodes.at(-1)), userTextFull: (()=>{const bubble=lastUser?.querySelector?.('.query-text,.user-query-text,[data-testid="user-message-content"]')||lastUser;const copy=bubble?.cloneNode(true);copy?.querySelectorAll('button,[role="button"],time,.sr-only,[aria-hidden="true"],script,style').forEach(n=>n.remove());return copy?.textContent||textOf(bubble);})(), composerText: value(composer),
    composer: !!composer, quotaLimited: /you(?:'|’)ve reached[^.]{0,60}limit|usage limit reached|out of (free )?messages|message limit reached|limit will reset|kuota[^.]{0,30}(habis|tercapai)|batas penggunaan tercapai/i.test(document.body?.innerText||''), generating: !!stopGroup.nodes.length, stopped, images, media, mediaPending, unsupportedMedia, pendingAttachment:attachmentStatus().pending, ownedDraft:ownedDraft(),pageKey,authRequired, diagnostic,
    messageId: (last||mediaTurn) ? ((last||mediaTurn).getAttribute('data-message-id') || (last||mediaTurn).getAttribute('data-turn-id') || (cfg.id === 'chatgpt' ? (last||mediaTurn).closest('[data-turn-key]')?.getAttribute('data-turn-key') : '') || '') : ''
  };
}

function config(adapter) {
  const id = adapter.service.id, x = EXTRA[id];
  return { id,
    composer: [...new Set([...(x.composer || []),...adapter.sel.composer])],
    send: [...new Set([...(x.send || []),...adapter.sel.send])],
    reply: x.reply, user: x.user,
    stop: [...new Set([...adapter.sel.stop, 'button[data-testid="stop-button"]','button[aria-label="Stop generating" i]','button[aria-label="Hentikan pembuatan respons" i]'])]
  };
}
function evaluate(adapter, session, action, prompt = '') {
  return session.evaluate('(' + browserProbe.toString() + ')(' + JSON.stringify(config(adapter)) + ',' + JSON.stringify(action) + ',' + JSON.stringify(prompt) + ')');
}
function nativeQueueScript(adapter,token,enabled){return '('+browserProbe.toString()+')('+JSON.stringify(config(adapter))+',"native-queue-install",'+JSON.stringify({token,enabled})+')';}
async function pollNativeQueue(adapter,session,token){return evaluate(adapter,session,'native-queue-poll',token);}
async function ackNativeQueue(adapter,session,request){return evaluate(adapter,session,'native-queue-ack',{id:request.id,token:request.token});}
async function setProjectInputMode(adapter,session,active){return evaluate(adapter,session,'project-input-mode',active);}
async function watchNativeInput(adapter,session,token,binding){return evaluate(adapter,session,'local-watch',{token,binding});}
async function readReply(adapter, session) {
  return await evaluate(adapter, session, 'probe');
}
async function isLoggedIn(adapter, session) {
  try {
    if(adapter.service.id==='gemini'){
      return !!(await session.evaluate('('+(()=>{
        if(location.hostname!=='gemini.google.com'||/\/(?:login|signin|auth)(?:\/|$)/i.test(location.pathname))return false;
        const visible=e=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>0&&getComputedStyle(e).visibility!=='hidden'};
        const controls=[...document.querySelectorAll('button,a,[role=button]')].filter(visible);
        const label=e=>[(e.getAttribute('aria-label')||''),(e.getAttribute('title')||''),(e.innerText||'')].join(' ').trim();
        const signIn=controls.some(e=>/^(?:sign in|log in|masuk|login)$/i.test((e.innerText||'').trim())||e.href?.includes('accounts.google.com/ServiceLogin'));
        const profile=controls.some(e=>/google account|akun google|manage your google account/i.test(label(e)));
        const composer=[...document.querySelectorAll('rich-textarea [contenteditable=true], [role=textbox][contenteditable=true]')].some(visible);
        return !signIn&&(profile||composer);
      }).toString()+')()'));
    }
    if(adapter.service.id==='chatgpt'){
      // ChatGPT guest mode also shows a composer, so composer presence
      // alone falsely reports logged-in and the login window auto-hides
      // before the owner can sign in. Ask the session endpoint instead.
      return !!(await session.evaluate('('+(async()=>{
        if(location.hostname!=='chatgpt.com')return false;
        try{
          const r=await fetch('/api/auth/session',{credentials:'include'});
          if(r.ok){const j=await r.json().catch(()=>null);if(j&&j.user&&(j.user.email||j.user.id||j.user.name))return true;}
        }catch(_){}
        const visible=e=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>0};
        const controls=[...document.querySelectorAll('button,a')].filter(visible);
        const loginBtn=controls.some(e=>/^(?:log in|sign up|masuk|daftar)$/i.test((e.innerText||'').trim()));
        const profile=!!document.querySelector('[data-testid="profile-button"],[data-testid="accounts-profile-button"]');
        return profile&&!loginBtn;
      }).toString()+')()'));
    }
    if(adapter.service.id==='claude'){
      return !!(await session.evaluate('('+(()=>{
        if(location.hostname!=='claude.ai'||/\/(?:login|oauth|auth)(?:\/|$)/i.test(location.pathname))return false;
        const visible=e=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>0};
        const controls=[...document.querySelectorAll('button,a')].filter(visible);
        const loginBtn=controls.some(e=>/continue with google|continue with apple|continue with email/i.test(e.innerText||''));
        const composer=[...document.querySelectorAll('[contenteditable=true],textarea')].some(visible);
        return composer&&!loginBtn;
      }).toString()+')()'));
    }
    return !!(await readReply(adapter, session)).composer;
  }catch(_){return false;}
}
// Wait for an actual provider composer, not a generic search box. Do not reload
// a conversation, close a dialog, or log in automatically.
async function waitForReady(adapter,session,opts={}){
  const wait=opts.delay||delay,poll=opts.pollMs||1000,timeout=opts.timeoutMs??60000;
  let last=null,errors=0;
  for(let elapsed=0;elapsed<=timeout;elapsed+=poll){
    try{last=await readReply(adapter,session);errors=0;}catch(_){errors++;}
    if(last?.authRequired)throw err('LOGIN_REQUIRED','Sesi layanan meminta login. Buka HP anggota dan login manual.');
    if(last?.composer&&!last.generating&&!last.mediaPending)return last;
    if(elapsed<timeout)await wait(poll);
  }
  if(last?.generating||last?.mediaPending)throw err('GENERATING','Layanan masih menyelesaikan respons sebelumnya. Pesan berikutnya belum dikirim.');
  if(global.__kantorLog)global.__kantorLog('readiness '+adapter.service.id+' timeout composer='+!!last?.composer+' generating='+!!last?.generating+' diagnostic='+JSON.stringify(last?.diagnostic||{}));
  throw err('COMPOSER_NOT_FOUND',errors?'Halaman layanan belum stabil. Buka HP jika masalah berulang.':'Kolom chat belum siap setelah menunggu. Buka HP untuk memeriksa halaman atau login.');
}
function mediaRequested(text){
  const p=String(text||'');
  return /\b(?:buat(?:kan)?|bikin|hasilkan|generate|create|draw|render|ciptakan|gambar(?:kan)?)\b[\s\S]{0,80}\b(?:gambar|foto|ilustrasi|poster|video|image|picture|photo|illustration|animation)\b/i.test(p) ||
    /\b(?:image|video|gambar|foto)\s+(?:generation|generator|creation)\b/i.test(p);
}
function userTurnConfirmed(cur,before,prompt){
  if(!cur||!before)return false;
  const user=norm(cur.userText),p=norm(prompt);
  const fresh=cur.userCount>before.userCount||(cur.pageKey&&before.pageKey&&cur.pageKey!==before.pageKey);
  return !!(fresh&&p&&user&&(user===p||user.includes(p)));
}
function confirmedAfterClick(cur,before,prompt){
  if(!cur||cur.authRequired)return false;
  if(userTurnConfirmed(cur,before,prompt))return true;
  if(cur.generating&&!before.generating)return true;
  if(isNewReply(cur,before,prompt))return true;
  // A cleared composer alone may be caused by a navigation or rerender; do not
  // claim success without a new user turn, response, or generation indicator.
  return false;
}
async function clearAutomationDraft(adapter,session,saved){return evaluate(adapter,session,'clear-automation-draft',saved);}
async function clearContextDraft(adapter,session,saved){return evaluate(adapter,session,'clear-context-draft',saved);}
async function clearArchivedGroupDraft(adapter,session,saved){return evaluate(adapter,session,'clear-archived-group-draft',saved);}
async function sendMessage(adapter, session, text, opts = {}) {
  // Automation (project bridge) sends retry transient composer states:
  // Claude rejecting a follow-up prompt or ChatGPT's composer not being
  // ready yet must not kill a job whose file work already succeeded.
  // Never retry after a click (SEND_UNCONFIRMED), a context mismatch, a
  // login wall, or a manual owner draft.
  const attempts=opts.automation?(opts.automationAttempts||3):1;
  const shared={uploaded:false};
  let lastErr=null;
  for(let attempt=1;attempt<=attempts;attempt++){
   try{return await sendMessageOnce(adapter,session,text,opts,shared);}
   catch(e){
    lastErr=e;
    const transient=['COMPOSER_NOT_FOUND','COMPOSER_REJECTED','GENERATING','SEND_BUTTON_NOT_FOUND'].includes(e.code)
      ||(e.code==='UNSENT_DRAFT'&&(/^(?:SYNERA LOCAL AGENT|KANTOR AI TOOL BRIDGE|SYNERA TEAM COMMANDER)/.test(String(e.draftText||'').trim())||(String(e.draftText||'').includes('LOCAL EXECUTOR')&&String(e.draftText||'').includes('tool_calls'))));
    if(!transient||attempt===attempts)throw e;
    if(global.__kantorLog)global.__kantorLog('send retry '+adapter.service.id+' attempt='+attempt+' code='+e.code);
    await (opts.delay||delay)(2000*attempt);
   }
  }
  throw lastErr;
}
async function sendMessageOnce(adapter, session, text, opts = {}, shared={}) {
  const wait=opts.delay||delay,prompt=String(text||'').trim();
  if(!prompt)throw err('EMPTY_MESSAGE','Pesan kosong.');
  const before=opts.readyTimeoutMs!=null
    ?await waitForReady(adapter,session,{delay:wait,timeoutMs:opts.readyTimeoutMs})
    :await readReply(adapter,session);
  if(before.quotaLimited)throw err('QUOTA_LIMIT','Kuota layanan habis/terbatas untuk anggota ini. Anggota lain tetap jalan; tidak diulang tanpa henti.');
  if(before.generating)throw err('GENERATING','Anggota masih menghasilkan balasan. Tunggu sampai selesai.');
  if(!before.composer)throw err('COMPOSER_NOT_FOUND','Kolom chat tidak ditemukan. Buka HP dan periksa halaman/login anggota.');
  if(opts.verifyBeforeFill)await opts.verifyBeforeFill(before);
  const state=session.transportState;
  if(state&&!before.ownedDraft)state.draftPending=false;
  if(state?.uncertain){
    const old=state.uncertain;
    // A later verified reply, or a deliberate navigation to a different chat,
    // releases the previous uncertain send. Never automatically resend it.
    const finished=!before.generating&&!before.mediaPending&&isNewReply(before,old.before,old.prompt);
    const moved=old.before.pageKey&&before.pageKey&&old.before.pageKey!==before.pageKey&&!norm(before.composerText)&&!before.generating;
    if(finished||moved)state.uncertain=null;
    else throw err('SEND_UNCONFIRMED','Pengiriman sebelumnya masih belum terverifikasi. Periksa HP dan selesaikan atau pindah percakapan sebelum mengirim lagi.');
  }
  const attachments=opts.attachments||[];
  if(before.pendingAttachment&&!opts.nativeAttachment&&!shared.uploaded)throw err('UNSENT_ATTACHMENT','Ada lampiran belum terkirim di HP. Periksa sebelum mengirim lagi.');
  if(attachments.length&&!shared.uploaded){
    if(norm(before.composerText)&&!/^(?:SYNERA LOCAL AGENT|KANTOR AI TOOL BRIDGE|SYNERA TEAM COMMANDER)/.test(norm(before.composerText))&&!(norm(before.composerText).includes('LOCAL EXECUTOR')&&norm(before.composerText).includes('tool_calls')))throw Object.assign(err('UNSENT_DRAFT','Ada draf belum terkirim di HP. Periksa sebelum mengirim lagi.'),{draftText:before.composerText});
    if(!session.uploadAttachments)throw err('UPLOAD_NOT_SUPPORTED','Browser belum mendukung upload lampiran.');
    const expression='('+browserProbe.toString()+')('+JSON.stringify(config(adapter))+',"file-input","")';
    await session.uploadAttachments(attachments,()=>expression,
      names=>evaluate(adapter,session,'attachment-status',names||[]),
      ()=>evaluate(adapter,session,'open-attachment-menu'));
    shared.uploaded=true;
  }
  const filled=await evaluate(adapter,session,'fill',opts.nativeRequest?{text:prompt,original:opts.nativeRequest.text,id:opts.nativeRequest.id,token:opts.nativeRequest.token}:{text:prompt,automation:!!opts.automation,...(opts.verifyBeforeFill?{groupGuard:true,pageKey:before.pageKey}:{})});
  if(!filled.ok)throw Object.assign(err(filled.code,filled.code==='UNSENT_DRAFT'?'Ada draf lama di HP yang bukan milik pengiriman ini. Kosongkan hanya jika tidak diperlukan.':filled.code==='SEND_UNCONFIRMED'?'Draf ini berkaitan dengan pengiriman yang belum terverifikasi. Periksa HP dahulu.':'Kolom chat tidak menerima pesan. Buka HP untuk memeriksa.'),{draftText:before.composerText});
  if(state&&filled.owned)state.draftPending=true;
  let clicked=false,possiblyClicked=false;
  const sendPoll=opts.sendPollMs||500,sendTimeout=opts.sendButtonTimeoutMs??(opts.readyTimeoutMs!=null?30000:4500);
  for(let elapsed=0;elapsed<=sendTimeout;elapsed+=sendPoll){
    await wait(sendPoll);
    // If the script itself crashes during the operation, a click may already
    // have happened. In that case proceed only to observation, never click again.
    let result;
    try{result=await evaluate(adapter,session,'send',opts.verifyBeforeFill?{groupGuard:true,pageKey:before.pageKey,text:prompt}:prompt);}
    catch(_){possiblyClicked=true;break;}
    if(result.ok){clicked=true;break;}
    if(result.code!=='SEND_BUTTON_NOT_FOUND')throw err(result.code,'Pesan belum terkirim: '+result.code);
  }
  if(!clicked&&!possiblyClicked)throw err('SEND_BUTTON_NOT_FOUND','Tombol kirim belum aktif. Draf aplikasi dipertahankan untuk pemulihan aman.');
  if(state){state.draftPending=false;state.uncertain={before,prompt};}
  const confirmPoll=opts.confirmPollMs||500,confirmTimeout=opts.confirmTimeoutMs??(opts.readyTimeoutMs!=null?90000:12000);
  let cleared=false,last=null;
  for(let elapsed=0;elapsed<=confirmTimeout;elapsed+=confirmPoll){
    await wait(confirmPoll);
    try{last=await readReply(adapter,session);}catch(_){continue;}
    if(opts.strictUserTurn?(!last?.authRequired&&(last.userCount>before.userCount||last.pageKey!==before.pageKey)&&[last.userTextFull,last.userText].some(t=>norm(t).replace(/\s/g,'').includes(norm(prompt).replace(/\s/g,'')))):opts.confirmMarker?(!last?.authRequired&&String(last?.userText||'').includes(opts.confirmMarker)):confirmedAfterClick(last,before,prompt)){
      if(state)state.uncertain=null;
      return {before,prompt};
    }
    if(last.composer&&!norm(last.composerText))cleared=true;
  }
  // Nothing more than a composer clear is ambiguous: preserve the baseline to
  // allow manual reconciliation or late recovery on the next request.
  if(global.__kantorLog)global.__kantorLog('confirm '+adapter.service.id+' timeout composer='+!!last?.composer+' cleared='+cleared+' generating='+!!last?.generating+' diagnostic='+JSON.stringify(last?.diagnostic||{}));
  const failure=err('SEND_UNCONFIRMED','Pengiriman belum terverifikasi setelah menunggu. Jangan kirim ulang sebelum memastikan keadaan di HP.');
  failure.before=before;failure.prompt=prompt;failure.composerCleared=cleared;
  throw failure;
}
function isNewReply(cur, baseline, prompt) {
  if (!cur || (!cur.text && !(cur.images || []).length && !(cur.media || []).length && !cur.unsupportedMedia) || cur.stopped) return false;
  const t = norm(cur.text);
  if (t && (t === norm(prompt) || /^(You|Anda|Kamu)\s*:/i.test(cur.text))) return false;
  if (t && cur.userText && t === norm(cur.userText)) return false;
  const b = typeof baseline === 'string' ? {text:baseline} : baseline || {};
  if (cur.messageId && b.messageId && cur.messageId !== b.messageId) return true;
  if (Number.isInteger(cur.count) && Number.isInteger(b.count) && cur.count > b.count && (!cur.diagnostic?.reply || !b.diagnostic?.reply || cur.diagnostic.reply === b.diagnostic.reply)) return true;
  if (t !== norm(b.text)) return true;
  if ((cur.images || []).length && JSON.stringify(cur.images) !== JSON.stringify(b.images || [])) return true;
  if ((cur.media || []).length && JSON.stringify(cur.media) !== JSON.stringify(b.media || [])) return true;
  if(cur.unsupportedMedia&&!b.unsupportedMedia)return true;
  return false;
}

function stripPromptEcho(text,prompt){
  const t=String(text||''),p=String(prompt||'').trim();
  if(!t||p.length<20)return t;
  // Ekor jawaban yang merupakan awal prompt pengguna (utuh atau terpotong
  // dengan …) adalah gema kontainer, bukan isi jawaban anggota.
  const head=p.slice(0,40);
  const idx=t.lastIndexOf(head);
  if(idx<=0)return t;
  const tail=t.slice(idx).replace(/\u2026|\.\.\.$/,'').trim();
  return p.startsWith(tail)?t.slice(0,idx).trim():t;
}
async function waitForReply(adapter, session, opts = {}) {
  const wait = opts.delay || delay, now = opts.now || Date.now;
  const isMedia=opts.media??mediaRequested(opts.prompt);
  const museVideo=isMedia&&adapter.service.id==='muse'&&/\b(?:video|animation|animasi)\b/i.test(opts.prompt||'');
  const started = now(), timeout = opts.timeoutMs || (isMedia?20:10) * 60 * 1000, poll = opts.pollMs || 1500;
  let candidate = null, key = '', stable = 0, lastLog = -Infinity, diagnostic = null, quietSince=0, unverifiedIdleSince=null;
  while (now() - started < timeout) {
    let cur;
    try{cur=await readReply(adapter,session);}catch(_){await wait(poll);continue;}
    diagnostic = cur.diagnostic;
    if (global.__kantorLog && now() - lastLog >= 15000) {
      global.__kantorLog('transport ' + adapter.service.id + ' generating=' + !!cur.generating + ' ' + JSON.stringify(diagnostic || {}));
      lastLog = now();
    }
    if (cur.stopped && (!opts.baseline?.stopped || cur.count !== opts.baseline.count || cur.messageId !== opts.baseline.messageId)) return {ok:false, stopped:true, text:'', images:[], diagnostic};
    if (isNewReply(cur, opts.baseline, opts.prompt)&&(!museVideo||!cur.userText||norm(cur.userText).includes(norm(opts.prompt)))) {
      candidate = cur;
      const k = JSON.stringify([cur.text, cur.images, cur.media, cur.unsupportedMedia, cur.messageId,cur.count]);
      const active=cur.generating||cur.mediaPending;
      if(k===key&&!active)stable++;
      else {key=k;stable=0;quietSince=now();}
      const hasMedia=(cur.media||[]).length||(cur.images||[]).length||cur.unsupportedMedia;
      // A media request often first produces a short caption before its asset.
      // Give it a longer quiet period, but do not invent an attachment.
      const quietMs=opts.stableNeeded!=null?0:(isMedia?(hasMedia?12000:45000):0);
      const hasVideo=(cur.media||[]).some(m=>m.kind==='video');
      const videoRefused=/(?:tidak bisa|tidak dapat|gagal|cannot|can't|unable to)\s+(?:\w+\s+){0,3}(?:video|animasi)|(?:video|animasi)\s+(?:gagal dibuat|tidak dapat dibuat|failed)/i.test(cur.text||'');
      if(!active&&stable>=(opts.stableNeeded??4)&&now()-quietSince>=quietMs&&(!museVideo||hasVideo||videoRefused))return {...cur,text:stripPromptEcho(cur.text,opts.prompt),ok:true,timeout:false,mediaMissing:museVideo&&!hasVideo};
    } else { key = ''; stable = 0; candidate = null; quietSince=now(); }
    // Do not show typing for 10 minutes after a completed, confirmed text
    // turn with no readable response. Fail closed, never resend or use old text.
    if(adapter.service.id==='muse'&&!isMedia&&!cur.generating&&!cur.mediaPending&&!candidate&&cur.userCount>Number(opts.baseline?.userCount||0)){
      if(unverifiedIdleSince===null)unverifiedIdleSince=now();
      if(now()-unverifiedIdleSince>=(opts.unverifiedIdleMs??45000))return {ok:false,timeout:true,unverifiedIdle:true,text:'',images:[],diagnostic};
    }else unverifiedIdleSince=null;
    await wait(poll);
  }
  if(museVideo&&candidate?.text&&!(candidate.media||[]).some(m=>m.kind==='video'))return {...candidate,ok:true,timeout:true,mediaMissing:true,media:[],images:[]};
  return {ok:false, timeout:true, text:'', images:[], partial:!!candidate, diagnostic};
}
module.exports = {stripPromptEcho, clearAutomationDraft,clearContextDraft,clearArchivedGroupDraft, nativeQueueScript, pollNativeQueue, ackNativeQueue, setProjectInputMode, watchNativeInput, readReply, isLoggedIn, waitForReady, sendMessage, waitForReply, isNewReply, config, mediaRequested, confirmedAfterClick, userTurnConfirmed };
