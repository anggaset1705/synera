'use strict';
// Browser DOM transport. No provider APIs, credentials, or network interception.
const {flat:localeLabels,structural}=require('./provider-locales');
const {randomUUID}=require('node:crypto');
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const err = (code, message) => Object.assign(new Error(message), { code });
const norm = value => String(value || '').replace(/\s+/g, ' ').trim();
const EXTRA = {
  muse: { composer: ['textarea[aria-label="Message" i]','textarea[placeholder="Message" i]'], reply: ['[data-message-author-role="assistant"]','[data-message-role="assistant"]','[data-role="assistant"]','[data-message-author="assistant"]','.assistant-message','[class*="--hatch-message-narrow-max-width"]'], user: ['[data-message-author="user"]','[class~="group/msg"][class~="ms-auto"]'], send: ['button[data-testid="hatch-composer-send-button"]','button[aria-label="Send" i]','button[title="Send" i]'] },
  chatgpt: { composer: ['#prompt-textarea','[role="textbox"][aria-label="Ask ChatGPT" i]', '[data-testid="composer-text-input"]', '[contenteditable="true"][role="textbox"]'], reply: ['[data-turn-response="answer"]', '[data-message-author-role="assistant"]', '[data-message-role="assistant"]', '[data-role="assistant"]', '[data-turn="assistant"]', '[data-author="assistant"]', '[data-testid*="assistant-message"]', '.assistant-message', 'main .markdown'], user: ['[data-turn-transcript] [class~="group/user-message"]','[data-message-author-role="user"]','[data-message-role="user"]','[data-role="user"]','[data-turn="user"]'], send: ['button[data-testid="send-button"]','button[data-testid="composer-submit-button"]','button[aria-label="Send prompt" i]','button[aria-label="Kirim perintah" i]'] },
  gemini: { composer: ['[role="textbox"][aria-label="Enter a prompt for Gemini" i]','rich-textarea .ql-editor[contenteditable="true"]','rich-textarea [contenteditable="true"]','[data-placeholder][role="textbox"][contenteditable="true"]'], reply: ['model-response','model-response message-content','[data-message-author-role="assistant"]','[data-message-role="assistant"]'], user: ['user-query','[data-message-author-role="user"]'], send: ['button.send-button','button[data-testid="send-button"]','button[aria-label="Send message" i]','button[aria-label="Send" i]','button[aria-label="Kirim pesan" i]','button[aria-label="Nachricht senden" i]','button[aria-label="Senden" i]','button[aria-label="Envoyer le message" i]','button[aria-label="Enviar mensaje" i]'] },
  claude: { reply: ['[data-testid="assistant-message"]','[data-is-streaming] .font-claude-response','.font-claude-response','.font-claude-message','[data-message-author-role="assistant"]'], user: ['[data-testid="user-message"]','[data-message-author-role="user"]'], send: ['button[data-testid="send-button"]','button[aria-label="Send message" i]'] },
};
function browserProbe(cfg, action, prompt) {
  const normalized=s=>String(s||'').normalize('NFKC').replace(/[\u200e\u200f\u061c]/g,'').replace(/\s+/g,' ').trim().toLowerCase();
  const matchesLabel=(el,key)=>[el.getAttribute('aria-label'),el.getAttribute('title'),el.innerText].some(v=>v&&((cfg.labels||{})[key]||[]).some(t=>normalized(t)===normalized(v)));
  const structuralMatch=(el,key)=>((cfg.controls||{})[key]||[]).some(s=>{try{return el.matches(s)}catch{return false}});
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
        if(!b||!structuralMatch(b,'send')&&!matchesLabel(b,'send')&&b.type!=='submit')return;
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
    !el.closest('[role="dialog"],[role="search"],user-query,model-response,[data-message-author-role],[data-message-role]')&&!matchesLabel(el,'search')&&!((cfg.labels||{}).search||[]).some(t=>normalized(t)===normalized(el.getAttribute('placeholder'))) && !/search|cari/i.test(el.getAttribute('placeholder')||'') &&
    (el.tagName === 'TEXTAREA' || el.isContentEditable)).nodes[0];
  const value=el=>{
    if(!el)return '';
    if(typeof el.value==='string')return el.value;
    const visibleText=typeof el.innerText==='string'?el.innerText:String(el.textContent||'');
    // Quill/ProseMirror can represent an empty editor as one placeholder BR.
    // Do not trim whitespace from a real draft.
    if(el.isContentEditable&&(visibleText===''||visibleText==='\n')&&!el.textContent&&/^(?:<br\s*\/?>|<(?:p|div)><br\s*\/?><\/(?:p|div)>)$/i.test(String(el.innerHTML||'')))return '';
    return visibleText;
  };
  // Rich editors may add invisible markers around the same text; they are not edits.
  const clean = t => String(t || '').replace(/[\u200b\u2060\ufeff]/g,'').replace(/\s+/g,' ').trim();
  // Composer comparison is deliberately different from reply matching.
  // Normalize only platform line endings and known outer editor markers.
  // Never flatten indentation, spaces, tabs, internal zero-width characters,
  // Unicode normalization, or blank lines.
  const canonical=t=>String(t??'').replace(/\r\n?/g,'\n');
  const observed=(el,want)=>{
    const raw=canonical(value(el)),expected=canonical(want);
    if(!el?.isContentEditable||raw===expected)return raw;
    let t=raw;
    if(!/^[\u200b\u2060\ufeff]/.test(expected))t=t.replace(/^[\u200b\u2060\ufeff]+/,'');
    if(!/[\u200b\u2060\ufeff]$/.test(expected))t=t.replace(/[\u200b\u2060\ufeff]+$/,'');
    return t;
  };
  const exact=(el,want)=>!!el&&observed(el,want)===canonical(want);
  const markOwned=(el,text)=>{
    const marker={el,value:canonical(text),phase:'filled',pageKey};
    window.__kantorDraft=marker;
    el.addEventListener('input',()=>{if(window.__kantorDraft===marker)window.__kantorDraft=null;},{once:true,capture:true});
  };
  // Gemini renders the full user payload as a sequence of query-text-line
  // paragraphs. Outer query-text includes extra UI/accessibility labels.
  // Scope to one actual latest user-query; never match a substring or a line alone.
  function geminiUserLines(root){
    if(!root||root.tagName!=='USER-QUERY')return null;
    const boxes=[...root.querySelectorAll('.query-text')];
    if(boxes.length!==1)return '';
    const box=boxes[0],lines=[...box.querySelectorAll('p.query-text-line')];
    if(!lines.length||lines.some(el=>el.closest('.query-text')!==box||el.closest('user-query')!==root))return '';
    if(lines.some(el=>el.querySelector('p.query-text-line,button,[role="button"],script,style')))return '';
    return lines.map(el=>String(el.textContent||'')).join('\n');
  }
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
    return (el.querySelector('pre')||cfg.id==='gemini'&&el.querySelector('generated-image') ? clone.textContent : (el.innerText || clone.textContent || '')).trim();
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
      const own=Array.from(parent.querySelectorAll('button,[role="button"]')).some(b=>visible(b)&&(structuralMatch(b,'send')||matchesLabel(b,'send')));
      if(own){composerScope=parent;break;}
    }
  }
  // Verified Gemini input-area-v2 owns the editor, upload control, and
  // attachment tray. Its Send button can be absent in a blank composer.
  if(cfg.id==='gemini'&&composer){
    const area=composer.closest('input-area-v2');
    if(area&&!area.querySelector('user-query,model-response'))composerScope=area;
  }
  const inComposer = el => !!(composerScope && (composerScope.contains(el) || composerScope.contains(el.getRootNode()?.host)));
  // Never fall back to a Send or Stop from an unrelated card or form.
  const enabledControl=el=>visible(el)&&!el.disabled&&el.getAttribute('aria-disabled')!=='true'&&(el.tagName==='BUTTON'||el.getAttribute('role')==='button')&&!el.closest('user-query,model-response,[data-message-role],[data-message-author-role],.assistant-message,[role="dialog"]');
  const knownControl=el=>structuralMatch(el,'send')||matchesLabel(el,'send');
  const exactFormSubmit=el=>cfg.id==='claude'&&el.type==='submit'&&composer?.closest('form')&&el.closest('form')===composer.closest('form');
  const scopedControls=all('button,[role="button"]').filter(el=>enabledControl(el)&&inComposer(el));
  const pick=(key,extra=()=>false)=>{
    const nodes=uniq(scopedControls.filter(el=>structuralMatch(el,key)||matchesLabel(el,key)||extra(el)));
    return {nodes,selector:nodes.length?'scoped-'+key:'',ambiguous:nodes.length>1};
  };
  const sendGroup=pick('send',exactFormSubmit);
  const stopGroup=pick('stop');stopGroup.nodes=stopGroup.nodes.filter(el=>!/(?:audio|playback|voice|speaking|membaca|wiedergabe|vorlesen|lecture audio|reproducci[oó]n|再生|音声|오디오|播放|الصوت)/i.test((el.getAttribute('aria-label')||'')+' '+(el.getAttribute('title')||'')));
  const pageKey=location.origin+location.pathname;
  // Do not accept a provider's legal/rights confirmation on the owner's behalf.
  // This exact visible modal blocks automated upload/send and requires owner action.
  const providerActionRequired=cfg.id==='gemini'&&all('mat-dialog-container,[role="dialog"],[aria-modal="true"],dialog[open]').some(d=>{
    if(!visible(d))return false;
    const text=String(d.innerText||'');
    const buttons=[...d.querySelectorAll('button,[role="button"]')].filter(visible).map(b=>String(b.getAttribute('aria-label')||b.innerText||'').trim());
    return /(?:A reminder about creating videos|Pengingat tentang (?:pembuatan|membuat) video)/i.test(text)&&buttons.some(t=>/^(?:Agree|Setuju)$/i.test(t))&&buttons.some(t=>/^(?:Cancel|Batal)$/i.test(t));
  })?'gemini-video-rights-confirmation':all('[aria-modal="true"],dialog[open],mat-dialog-container').some(visible)?'provider-modal':null;
  const authRequired=all('input[type="password"]').some(visible)||/\/(?:login|sign-in|signin|auth|oauth)(?:\/|$)/i.test(location.pathname)||(!composer&&all('button,a').some(e=>visible(e)&&matchesLabel(e,'login')));
   // Gemini guest chat has a functioning composer but cannot generate images.
   // Require a visible sign-in control plus the provider's media-specific banner.
   const mediaAuthRequired=cfg.id==='gemini'&&all('button,a,[role="button"]').some(e=>visible(e)&&/^(?:sign in|masuk)$/i.test((e.getAttribute('aria-label')||e.innerText||'').trim()))&&/(?:sign in to create images|masuk untuk membuat gambar|login untuk membuat gambar)/i.test(document.body?.innerText||'');
  const ownedDraft=()=>!!window.__kantorDraft&&!!composer&&window.__kantorDraft.el===composer && window.__kantorDraft.phase==='filled' && window.__kantorDraft.pageKey===pageKey && exact(composer,window.__kantorDraft.value);
  let replies = firstGroup(cfg.reply, visible);
  const users = firstGroup(cfg.user, visible);
  const lastUser=users.nodes.at(-1);
  if(action==='native-queue-capture'){
    const {event:e,q}=prompt;
    if(!composer||!composer.isConnected||authRequired||providerActionRequired||stopGroup.nodes.length||ownedDraft()||(e.type==='submit'&&q.pending&&window.__kantorDraft?.el===composer&&window.__kantorDraft.phase==='clicked'))return;
    const chain=e.composedPath?.()||[e.target];let submit=false;
    if(e.type==='keydown')submit=chain.some(x=>x===composer||x?.nodeType===1&&composer.contains(x));
    else if(e.type==='submit')submit=chain.some(x=>x===composer.closest('form'));
    else if(e.type==='click'){
      const b=chain.find(x=>x?.nodeType===1&&(x.tagName==='BUTTON'||x.getAttribute('role')==='button'));
      submit=!!b&&!b.disabled&&b.getAttribute('aria-disabled')!=='true'&&(inComposer(b)||sendGroup.nodes.includes(b))&&(sendGroup.nodes.length===1&&sendGroup.nodes[0]===b)&&!/feedback|share|email|invite|report/i.test((b.getAttribute('aria-label')||'')+' '+(b.getAttribute('title')||''));
    }
    const text=value(composer);
    const attachment=attachmentStatus();
    if(!submit||!text.trim()||attachment.loading)return;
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
        submit=!!b&&!b.disabled&&b.getAttribute('aria-disabled')!=='true'&&(inComposer(b)||(cfg.id!=='gemini'&&knownControl(b)))&&(sendGroup.nodes.length===1&&sendGroup.nodes[0]===b)&&!/feedback|share|email|invite|report/i.test((b.getAttribute('aria-label')||'')+' '+(b.getAttribute('title')||''));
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
  if(cfg.id==='gemini'&&last){
    const bodies=[...last.querySelectorAll('message-content')].filter(el=>!el.closest('model-thoughts,[class*="thoughts-container"],[class*="thinking-container"]'));
    if(bodies.length){
      const text=bodies.map(el=>textOf(el)).filter(Boolean).join('\n\n');
      replyText=text;
    }
  }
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
    if (!composer || authRequired || stopGroup.nodes.length||providerActionRequired) return null;
    const specs=Array.isArray(prompt)?prompt:[];
    const accepts=(i,f)=>{
     const rules=String(i.accept||'').toLowerCase().split(',').map(x=>x.trim()).filter(Boolean);
     if(!rules.length||rules.includes('*/*'))return true;
     const name=String(f.name||'').toLowerCase(),ext=name.includes('.')?'.'+name.split('.').pop():'';
     const mime=f.kind==='image'?'image/'+({'.jpg':'jpeg','.jpeg':'jpeg'}[ext]||ext.slice(1)):f.kind==='video'?'video/'+({'.mov':'quicktime','.m4v':'mp4'}[ext]||ext.slice(1)):({'.txt':'text/plain','.pdf':'application/pdf','.json':'application/json','.csv':'text/csv','.zip':'application/zip'}[ext]||'');
     return rules.some(x=>x===ext||x===mime||x.endsWith('/*')&&mime.startsWith(x.slice(0,-1)));
    };
    const inputs=all('input[type="file"]').filter(i=>!i.disabled&&!i.hasAttribute('webkitdirectory')&&(!specs.length||(specs.length===1||i.multiple)&&specs.every(f=>accepts(i,f))));
    const scoped=inputs.filter(inComposer);
    const candidates=scoped;
    if(candidates.length===1)return candidates[0];
    // The Gemini composer has a second document input outside the active
    // input area. Prefer a unique closest shared composer ancestor, never
    // choose an arbitrary duplicate on the page.
    if(cfg.id==='gemini'&&candidates.length>1){
     const active=candidates.filter(i=>inComposer(i)&&i.parentElement?.matches('uploader')&&i.closest('.hidden-uploader'));
     if(active.length===1)return active[0];
     let parent=composer;for(let depth=0;parent&&depth<10;depth++,parent=parent.parentElement){
      const local=candidates.filter(i=>parent.contains(i));
      if(local.length===1)return local[0];if(local.length>1)break;
     }
    }
    const broad=candidates.filter(i=>!i.accept||i.accept==='*/*');
    return broad.length===1?broad[0]:null;
  }
  if(action==='open-attachment-menu'){
    if(!composer||!composerScope||authRequired||providerActionRequired)return false;
    const label=b=>[b.getAttribute('aria-label'),b.getAttribute('title'),b.getAttribute('data-testid'),b.innerText].filter(Boolean).join(' ').trim();
    const buttons=all('button,[role="button"],[role="menuitem"]').filter(b=>visible(b)&&!b.disabled&&b.getAttribute('aria-disabled')!=='true');
    const menuItems=buttons.filter(b=>!!b.closest('[role="menu"],[role="menuitem"]'));
    const ownMenu=window.__syneraAttachmentMenu;
    if(ownMenu?.scope===composerScope&&ownMenu.pageKey===pageKey){
      const menuCandidates=menuItems.filter(b=>!ownMenu.before.has(b)&&matchesLabel(b,'upload'));
      if(menuCandidates.length===1){delete window.__syneraAttachmentMenu;menuCandidates[0].click();return true;}
      if(menuCandidates.length>1)return false;
    }
    if(menuItems.length)return false;
    const controls=buttons.filter(b=>inComposer(b)&&(matchesLabel(b,'upload')||/^(?:composer-plus-btn|composer-attachment-button|hatch-composer-attachment-button)$/.test(b.getAttribute('data-testid')||'')));
    if(controls.length===1){window.__syneraAttachmentMenu={scope:composerScope,pageKey,before:new Set(menuItems)};controls[0].click();return true;}return false;
  }
  function attachmentStatus(names=[]){
    if(!composer||!composerScope)return {pending:false,confirmed:false,loading:false};
    const relevant=all('button,[role="button"],[title],[aria-label],[data-testid],[role="progressbar"],[aria-busy="true"]').filter(el=>inComposer(el)&&visible(el));
    const labels=relevant.map(e=>[(e.getAttribute('aria-label')||''),(e.getAttribute('title')||''),(e.getAttribute('data-testid')||'')].join(' '));
    const removes=relevant.filter(e=>(e.tagName==='BUTTON'||e.getAttribute('role')==='button')&&(matchesLabel(e,'remove')||/^(?:remove-file|remove-attachment)$/.test(e.getAttribute('data-testid')||''))).length;
    const fileChips=labels.filter(s=>/attached-file|file-chip|attachment-preview|file-preview|attachment-chip/i.test(s)).length;
    const images=all('img').filter(el=>inComposer(el)&&visible(el)&&/^(blob:|data:image\/)/i.test(el.currentSrc||el.src)&&!!el.closest('[data-testid*="attachment" i],[class*="attachment" i],[class*="file-preview" i],[class*="file-chip" i]')).length;
    const scopedText=(composerScope.innerText||'')+'\n'+labels.join('\n');
    const loading=relevant.some(el=>el.getAttribute('role')==='progressbar'||el.getAttribute('aria-busy')==='true'||/uploading|upload-in-progress|sedang mengunggah|wird hochgeladen|téléversement|cargando archivos|アップロード中|업로드 중|正在上传|正在上傳|جارٍ التحميل/i.test((el.getAttribute('aria-label')||'')+' '+(el.getAttribute('data-testid')||'')));
    const error=all('[role="alert"]').filter(visible).some(el=>/upload failed|file too large|unsupported file|failed to upload|gagal mengunggah|file terlalu besar|jenis file tidak didukung|datei zu groß|dateityp nicht unterstützt|hochladen fehlgeschlagen|fichier trop volumineux|archivo demasiado grande|ファイルが大きすぎます|파일이 너무 큽니다|文件过大|檔案過大|الملف كبير جدًا/i.test(el.innerText||''));
    const gemTiles=cfg.id==='gemini'?all('gem-attachment.gem-attachment-tile').filter(el=>inComposer(el)&&visible(el)):[];
    const gemDocs=gemTiles.map(el=>({
      el,
      stem:String(el.querySelector('.gem-attachment-text')?.innerText||'').trim().toLowerCase(),
      ext:String(el.querySelector('.gem-attachment-extension-label')?.innerText||'').trim().toLowerCase().replace(/^\./,'')
    })).filter(x=>x.stem&&x.ext);
    const pending=!!(removes||fileChips||images||gemTiles.length||loading||all('input[type="file"]').some(i=>inComposer(i)&&i.files?.length));
    const namesFound=names.length>0&&new Set(names.map(n=>String(n).toLowerCase())).size===names.length&&names.every(n=>scopedText.toLowerCase().includes(String(n).toLowerCase()));
    const count=Math.max(removes,images,gemTiles.length);
    const media=/\.(?:png|jpe?g|webp|gif|bmp|heic|heif|avif|mp4|mov|m4v|webm|avi|mkv|mpeg|mpg|3gp)$/i;
    if(cfg.id==='gemini'&&gemTiles.length){
      const wanted=names.map(n=>String(n).toLowerCase());
      const available=gemDocs.slice(),documents=wanted.filter(n=>!media.test(n));
      const exactDocs=documents.every(n=>{
        const dot=n.lastIndexOf('.'),stem=dot>0?n.slice(0,dot):n,ext=dot>0?n.slice(dot+1):'';
        const at=available.findIndex(x=>x.ext===ext&&(x.stem===stem||x.stem===n));
        if(at<0)return false;
        available.splice(at,1);return true;
      });
      const visualTiles=gemTiles.filter(el=>!gemDocs.some(d=>d.el===el));
      const mediaPreviews=all('img,video').filter(el=>inComposer(el)&&visible(el)&&!gemDocs.some(d=>d.el.contains(el))&&/^(?:blob:|data:(?:image|video)\/)/i.test(el.currentSrc||el.src||el.querySelector('source')?.src||''));
      const mediaCount=Math.max(visualTiles.length,mediaPreviews.length);
      const total=gemDocs.length+mediaCount;
      const confirmed=!!(wanted.length&&total===wanted.length&&exactDocs&&gemDocs.length===documents.length&&mediaCount===wanted.length-documents.length);
      return {pending,confirmed,loading,error,count:total,namesFound:exactDocs&&documents.length>0};
    }
    const geminiDocument=cfg.id==='gemini'&&names.some(n=>!media.test(String(n)));
    return {pending,confirmed:!!(names.length&&!geminiDocument&&((namesFound&&pending)||count===names.length)),loading,error,count,namesFound};
  }
  if(action==='stop-turn'){
    // Match the current accepted user turn again inside the click operation.
    if(!prompt||pageKey!==prompt.pageKey||users.nodes.length!==prompt.userCount||textOf(users.nodes.at(-1))!==prompt.userText||authRequired)return {ok:false,code:'CONTEXT_MISMATCH'};
    if(stopGroup.nodes.length!==1)return {ok:false,code:'STOP_CONTROL_UNAVAILABLE'};
    const el=stopGroup.nodes[0],label=(el.getAttribute('aria-label')||el.getAttribute('title')||'').trim(),test=el.getAttribute('data-testid')||'';
    if(!structuralMatch(el,'stop')&&!matchesLabel(el,'stop'))return {ok:false,code:'STOP_CONTROL_UNAVAILABLE'};
    el.click();return {ok:true};
  }
  if(action==='attachment-status')return attachmentStatus(Array.isArray(prompt)?prompt:[]);
  if (action === 'clear-context-draft') {
    if(!composer||authRequired||providerActionRequired||stopGroup.nodes.length||attachmentStatus().pending||pageKey!==prompt.pageKey||value(composer).trim()!==String(prompt.text||'').trim())return false;
    composer.focus();
    if(typeof composer.value==='string'){
      const proto=composer.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto,'value').set.call(composer,'');
      composer.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'deleteContentBackward',data:null}));
    }else{const range=document.createRange();range.selectNodeContents(composer);const sel=window.getSelection();sel.removeAllRanges();sel.addRange(range);document.execCommand('delete',false);}
    return !clean(value(composer));
  }
  if (action === 'clear-automation-draft') {
    if(!composer||authRequired||providerActionRequired||stopGroup.nodes.length||attachmentStatus().pending||pageKey!==prompt.pageKey||value(composer)!==prompt.text||!/^\[(?:Grup SYNERA: kamu |Hasil proyek SYNERA \| SYNERA-HASIL-[a-f0-9]+\])/.test(String(prompt.text)))return false;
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
  // A staged fill is a page-local lease over one composer and one user-turn
  // baseline. Each append is a separate DOM operation after two observations.
  // On ambiguity preserve the visible text; never erase/retry a partial draft.
  const insertText=(el,text,append=false)=>{
    el.focus();
    if(typeof el.value==='string'){
      const proto=el.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto,'value').set.call(el,text);
      el.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText',data:text}));
    }else{
      const range=document.createRange();range.selectNodeContents(el);if(append)range.collapse(false);
      const selection=window.getSelection();selection.removeAllRanges();selection.addRange(range);
      // Chromium insertText with embedded blank lines can generate extra
      // block separators. Use actual plain-text editing commands, never HTML.
      // Stop if the editor or selection changes during any native command.
      const pieces=canonical(text).split('\n');
      for(let i=0;i<pieces.length;i++){
        const valid=()=>el.isConnected&&(!selection.anchorNode||el.contains(selection.anchorNode));
        if(i&&(!valid()||!document.execCommand('insertLineBreak',false,null)))break;
        if(pieces[i]&&(!valid()||!document.execCommand('insertText',false,pieces[i])))break;
      }
    }
  };
  const clearStage=lease=>{
    if(!lease)return;
    for(const type of ['beforeinput','input','paste','cut','drop','keydown'])lease.el.removeEventListener?.(type,lease.owner,true);
    if(window.__syneraFillLease===lease)window.__syneraFillLease=null;
  };
  const nextOffset=(text,offset)=>{
    let end=Math.min(text.length,offset+4000);
    // Bound native editing calls per turn as well as UTF-16 size. This is
    // a transport chunk size, never a limit on a skill or complete message.
    let lines=0;for(let i=offset;i<end;i++)if(text[i]==='\n'&&++lines===64){end=i+1;break;}
    // Do not split surrogate pairs, CRLF, or end a chunk on a newline
    // unless that is the actual end. Editors may represent a trailing line
    // as a placeholder; retain it for the next chunk where feasible.
    if(end<text.length&&/[\ud800-\udbff]/.test(text[end-1]))end--;
    if(end<text.length&&text[end-1]==='\r'&&text[end]==='\n')end--;
    if(end<text.length){let j=end;while(j>offset+1&&/[\r\n]/.test(text[j-1]))j--;if(j>offset+1)end=j;}
    return end;
  };
  const writePart=lease=>{
    const end=nextOffset(lease.text,lease.offset),part=lease.text.slice(lease.offset,end);
    lease.mutating=true;
    try{insertText(lease.el,part,lease.offset>0);lease.offset=end;lease.stable=0;}
    finally{lease.mutating=false;}
  };
  if(action==='fill-stage'){
    const l=window.__syneraFillLease;
    if(!l||l.id!==prompt?.id)return {ok:false,code:'COMPOSER_CHANGED'};
    const fail=code=>{clearStage(l);return {ok:false,code};};
    if(prompt.step==='abandon')return fail('STOPPED');
    if(authRequired)return fail('LOGIN_REQUIRED');
    if(providerActionRequired)return fail('PROVIDER_ACTION_REQUIRED');
    if(!composer||composer!==l.el||!composer.isConnected||l.invalid||pageKey!==l.pageKey||users.nodes.length!==l.userCount||stopGroup.nodes.length||attachmentStatus().pending!==l.attached)return fail('COMPOSER_CHANGED');
    const expected=l.text.slice(0,l.offset),got=observed(composer,expected);
    if(got!==canonical(expected)){
      l.stable=0;
      if(canonical(expected).startsWith(got))return {ok:false,staged:true,pending:true,offset:l.offset};
      return fail('COMPOSER_CHANGED');
    }
    if(prompt.step==='observe'){l.stable++;return {ok:false,staged:true,stable:l.stable,offset:l.offset};}
    if(prompt.step!=='advance'||l.stable<2)return fail('COMPOSER_CHANGED');
    if(l.offset===l.text.length){
      const text=l.text;clearStage(l);markOwned(composer,text);
      return {ok:true,owned:true};
    }
    writePart(l);return {ok:false,staged:true,offset:l.offset};
  }
  if (action === 'fill') {
    if(authRequired)return {ok:false,code:'LOGIN_REQUIRED'};
    if(providerActionRequired)return {ok:false,code:'PROVIDER_ACTION_REQUIRED'};
    if (!composer) return { ok: false, code: 'COMPOSER_NOT_FOUND' };
    if (stopGroup.nodes.length) return { ok: false, code: 'GENERATING' };
    const request=typeof prompt==='object'&&prompt!==null?prompt:null;
    if(request?.groupGuard===true&&(request.pageKey!==pageKey||(Number.isInteger(request.userCount)&&request.userCount!==users.nodes.length)))return {ok:false,code:'CONTEXT_MISMATCH'};
    const existing=value(composer);
    if(request&&typeof request.expected==='string'&&!exact(composer,request.expected))return {ok:false,code:'COMPOSER_CHANGED'};
    const queued=request?.id&&window.__syneraNativeQueue?.pending;
    const trusted=!!(queued&&queued.id===request.id&&queued.token===request.token&&queued.pageKey===pageKey&&exact(composer,queued.text)&&exact(composer,request.original)&&!attachmentStatus().loading&&queued.attachment===attachmentStatus().pending);
    if(request?.id&&!trusted)return {ok:false,code:'COMPOSER_CHANGED'};
    const text=String(request?request.text:prompt);
    const owned=ownedDraft()&&!attachmentStatus().pending;
    // A recognizable header is not proof of ownership. An owner can type
    // the same header; only an actual current marker or trusted request counts.
    if(existing&&window.__kantorDraft?.el===composer&&window.__kantorDraft.phase==='clicked'&&exact(composer,window.__kantorDraft.value))return {ok:false,code:'SEND_UNCONFIRMED'};
    if(existing&&!owned&&!trusted)return {ok:false,code:'UNSENT_DRAFT'};
    clearStage(window.__syneraFillLease);
    if(request?.stageId&&!existing&&!trusted){
      const lease={id:request.stageId,el:composer,pageKey,userCount:users.nodes.length,attached:attachmentStatus().pending,text,offset:0,stable:0,mutating:false,invalid:false};
      lease.owner=e=>{if(!lease.mutating&&e.isTrusted)lease.invalid=true;};
      for(const type of ['beforeinput','input','paste','cut','drop','keydown'])composer.addEventListener(type,lease.owner,true);
      window.__syneraFillLease=lease;
      if(composer.isContentEditable&&(text.length>8000||(text.match(/\n/g)||[]).length>64))writePart(lease);
      else{
        lease.mutating=true;try{insertText(composer,text);lease.offset=text.length;}finally{lease.mutating=false;}
        if(exact(composer,text)){clearStage(lease);markOwned(composer,text);return {ok:true,owned:true};}
      }
      return {ok:false,staged:true,offset:lease.offset};
    }
    if(!exact(composer,text))insertText(composer,text);
    if(exact(composer,text)){markOwned(composer,text);return {ok:true,owned:true};}
    // A single insertion may settle asynchronously. Never clear or replace
    // it blindly. The host may observe but must not retry a partial insert.
    return {ok:false,code:'COMPOSER_CHANGED',change:{state:!value(composer)?'empty':canonical(text).startsWith(observed(composer,text))?'truncated':'edited',expected:canonical(text).length,actual:observed(composer,text).length,userCount:users.nodes.length}};
  }
  if (action === 'send') {if(authRequired)return {ok:false,code:'LOGIN_REQUIRED'};if(providerActionRequired)return {ok:false,code:'PROVIDER_ACTION_REQUIRED'};
    if(prompt?.groupGuard===true){if(prompt.pageKey!==pageKey||(Number.isInteger(prompt.userCount)&&prompt.userCount!==users.nodes.length))return {ok:false,code:'CONTEXT_MISMATCH'};if(typeof prompt.expectedAttachment==='boolean'){const a=attachmentStatus();if(a.pending!==prompt.expectedAttachment||a.loading)return {ok:false,code:'UNSENT_ATTACHMENT'};}prompt=prompt.text;}
    if (!composer || !exact(composer,prompt)){
      // Nothing was clicked. Sizes only, never text: they tell a cleared field
      // from a provider length limit, a file conversion or an owner edit.
      const now=composer?observed(composer,prompt):'',want=canonical(prompt),attached=attachmentStatus();
      return { ok:false, code:'COMPOSER_CHANGED', change:{state:!composer?'missing':!now?(attached.pending?'attachment':'empty'):want.startsWith(now)?'truncated':'edited',expected:want.length,actual:now.length,userCount:users.nodes.length}};
    }
    if (stopGroup.nodes.length) return { ok:false, code:'GENERATING' };
    const button = sendGroup.nodes.length===1?sendGroup.nodes[0]:null;
    if (!button) return { ok:false, code:'SEND_BUTTON_NOT_FOUND' };
    if(window.__kantorDraft?.el===composer&&window.__kantorDraft.value===canonical(prompt))window.__kantorDraft.phase='clicked';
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
  const mediaRoots=currentReplies.length?currentReplies:[...(last?[last]:[])];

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
  if(cfg.id==='gemini'&&images.length){
  // Exact UI labels only, and only if an actual image belongs to this turn.
  // Keep real prose intact, even if it contains the word Edit or Download.
  const chrome=/^(?:(?:Gemini said:?|You can also:|Gemini berkata:?|Anda juga dapat:|Your image is ready[.!]?|Edit|Download|Unduh|Image created|Gambar dibuat|Gambar Anda siap[.!]?)\s*)+$/i;
  const lines=replyText.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
  if(lines.length&&lines.every(x=>chrome.test(x)))replyText='';
  else if(last?.querySelector('generated-image')&&!last.querySelector('message-content')){
    const copy=last.cloneNode(true);
    copy.querySelectorAll('generated-image,button,[role="button"],[role="toolbar"],[aria-hidden="true"],.sr-only,script,style').forEach(n=>n.remove());
    const cleanText=textOf(copy);
    replyText=chrome.test(cleanText.trim())?'':cleanText;
  }
}
  const mediaPending=scoped('img,video,[aria-busy="true"],[role="progressbar"],[data-testid*="image-generat" i],[data-testid*="video-generat" i]').some(el=>{
    if(!visible(el))return false;
    if(el.tagName==='IMG')return !el.closest('[data-testid="hatch-chat-attachment-presentation-image"] button[aria-label^="Open generated image" i]')&&el.getBoundingClientRect().width>128&&el.getBoundingClientRect().height>128&&!el.complete;
    if(el.tagName==='VIDEO')return !el.closest('[data-testid="hatch-chat-attachment-presentation-video"] [aria-label^="Open animated video" i]')&&el.getBoundingClientRect().width>128&&!el.currentSrc&&!el.src;
    return true;
  })||uniqueRoots.some(root=>root.matches('[data-testid="generated-image-gallery"]')&&!root.querySelector('img')&&!root.querySelector('video'));
  const mediaTurn=uniqueRoots.at(-1);let museActivityStructure;
  const providerActivity=(()=>{
    if(cfg.id!=='muse')return null;
    const status=all('span.text-body-status').filter(el=>visible(el)&&el.parentElement?.classList.contains('max-w-full')&&el.parentElement?.parentElement?.classList.contains('items-center')&&!el.closest('[data-message-role],[data-message-author-role],[data-message-author]'));
        // Muse also exposes the same work state in the top chat pill when the
    // profile pane is closed. Accept unambiguous visible status spans outside
    // message content, not status words in chat messages or old activity rows.
    const pill=all('span.text-body-status').filter(el=>visible(el)&&!el.closest('[data-message-role],[data-message-author-role],[data-message-author],button,[role="button"],[role="list"],[role="listitem"]')&&el.getBoundingClientRect().top<160);
    const labels=[...new Set([...status,...pill].map(el=>String(el.innerText||'').trim()).filter(Boolean))];
    const localizedActivity=x=>/^(?:arbeitet|denkt nach|erstellt|verarbeitet|sucht|liest|schreibt|generiert|réfléchit|travaille|génère|analyse|procesando|pensando|generando|creando|trabalhando|gerando|考え中|生成中|作成中|処理中|검색 중|생성 중|처리 중|正在思考|正在生成|正在处理|正在處理|جارٍ التفكير|جارٍ الإنشاء|قيد المعالجة)/iu.test(x);
    const localizedWait=x=>/^(?:wartet|pausiert|en attente|esperando|aguardando|待機中|대기 중|等待中|正在等待|قيد الانتظار)/iu.test(x);
    const activeLabels=labels.filter(x=>localizedActivity(x)||localizedWait(x)||/^(?:checking|searching|reading|opening|running|browsing|working|thinking|analyzing|writing|editing|building|testing|executing|processing|creating|generating|using|looking|fetching|reviewing|inspecting|updating|preparing|loading|downloading|uploading|memeriksa|mencari|membaca|membuka|menjalankan|bekerja|berpikir|menganalisis|menulis|mengedit|menguji|memproses|membuat|menggunakan|meninjau|menyiapkan|mengunduh|waiting|menunggu|paused|dijeda)\b/i.test(x));
    museActivityStructure={profileMatches:status.length,pillMatches:pill.length,labelCount:labels.length,activeLabelCount:activeLabels.length,hasConnectedLabel:labels.some(x=>/^(?:connected|terhubung|idle|standby|ready|siap|verbunden|bereit|connecté|prêt|conectado|listo|pronto|接続済み|準備完了|연결됨|준비 완료|已连接|已連線|准备就绪|متصل|جاهز)$/i.test(x)),visibleStatusSpans:all('span.text-body-status').filter(el=>visible(el)).length};
    if(activeLabels.length===1) return {state:(localizedWait(activeLabels[0])||/^(?:waiting|menunggu|paused|dijeda)\b/i.test(activeLabels[0]))?'waiting':'active',source:'muse-profile',label:activeLabels[0].slice(0,160)};
    if(status.length!==1)return {state:'unknown',source:'muse-profile'};
    const label=String(status[0].innerText||'').trim().slice(0,160);
    if(/^(?:connected|terhubung|idle|standby|ready|siap|verbunden|bereit|connecté|prêt|conectado|listo|pronto|接続済み|準備完了|연결됨|준비 완료|已连接|已連線|准备就绪|متصل|جاهز)$/i.test(label))return {state:'idle',source:'muse-profile'};
    if(/^(?:sleeping|asleep|offline|disconnected|tidur|terputus|tidak terhubung|getrennt|déconnecté|desconectado|オフライン|오프라인|离线|離線|غير متصل)$/i.test(label))return {state:'dormant',source:'muse-profile',label};
    if(/^(?:stopped|cancelled|canceled|dihentikan|dibatalkan)$/i.test(label))return {state:'stopped',source:'muse-profile'};
    if(/^(?:checking|searching|reading|opening|running|browsing|working|thinking|analyzing|writing|editing|building|testing|executing|processing|creating|generating|using|looking|fetching|reviewing|inspecting|updating|preparing|loading|downloading|uploading|memeriksa|mencari|membaca|membuka|menjalankan|bekerja|berpikir|menganalisis|menulis|mengedit|menguji|memproses|membuat|menggunakan|meninjau|menyiapkan|mengunduh)\b/i.test(label))return {state:'active',source:'muse-profile',label};
    if(/^(?:waiting|menunggu|paused|dijeda)\b/i.test(label))return {state:'waiting',source:'muse-profile',label};
    return {state:'unknown',source:'muse-profile'};
  })();
  // Log only structural data, never page bodies or prompt/reply content.
  const diagnostic = {museActivity:museActivityStructure,
    composer: !!composer, send: sendGroup.selector || 'none', reply: replies.selector || 'none',
    replyCount: replies.nodes.length, currentReplyCount:currentReplies.length, textPresent:!!replyText, userCount: users.nodes.length, mediaRoots:uniqueRoots.length, mediaCount:media.length, mediaPending, fullSizeControls:scoped('button,[role=button],a').filter(b=>/download|unduh/i.test((b.getAttribute('aria-label')||'')+' '+(b.getAttribute('title')||''))).map(b=>(b.getAttribute('aria-label')||b.getAttribute('title')||'').slice(0,70)).slice(0,8),
    stop: stopGroup.selector || 'none',
    museAfterUser:cfg.id==='muse'&&lastUser?all('[class~="group/msg"],[data-message-role],[data-message-author],[data-message-author-role],[class*="--hatch-message-narrow-max-width"]').filter(el=>visible(el)&&afterUser(el)&&!el.contains(lastUser)).slice(-12).map(el=>({role:el.getAttribute('data-message-role')||el.getAttribute('data-message-author')||el.getAttribute('data-message-author-role')||'',cls:String(el.className||'').slice(0,160),chars:(el.innerText||'').length})):undefined,
    candidates: [...new Set(all('[data-message-author-role],[data-message-role],[data-role],[data-turn],[data-turn-response],[data-testid]').map(n => {
      const a = ['data-message-author-role','data-message-role','data-role','data-turn','data-turn-response','data-testid'].map(k => n.getAttribute(k)).filter(Boolean).join(':');
      return a.replace(/[0-9a-f]{8,}/gi,'#').replace(/\d+/g,'#').slice(0,100);
    }).filter(v => /message|turn|assistant|composer|send|stop|response/i.test(v)))].slice(0,25),
  };
  return {
    text: stopped ? '' : replyText, turnTexts:cfg.id==='muse'?currentReplies.map(textOf).filter(Boolean):[], count: replies.nodes.length,
    userCount: users.nodes.length, userTextCanonical: cfg.id==='gemini'?geminiUserLines(lastUser):null, userText: textOf(users.nodes.at(-1)), userTextVariants:(()=>{if(!lastUser)return [];const selector='.query-text,.user-query-text,[data-testid="user-message-content"],[data-message-role="user"],[data-message-author-role="user"],p,[class~="whitespace-pre-wrap"]';return [...lastUser.querySelectorAll(selector)].filter(el=>!el.closest('button,[role="button"],[aria-hidden="true"]')).slice(0,20).map(el=>{const cp=el.cloneNode(true);cp.querySelectorAll('button,[role="button"],time,.sr-only,[aria-hidden="true"],script,style').forEach(n=>n.remove());return String(cp.textContent||'');}).filter(Boolean);})(), userTextFull: (()=>{const bubble=lastUser?.querySelector?.('.query-text,.user-query-text,[data-testid="user-message-content"]')||lastUser;const copy=bubble?.cloneNode(true);copy?.querySelectorAll('button,[role="button"],time,.sr-only,[aria-hidden="true"],script,style').forEach(n=>n.remove());return copy?.textContent||textOf(bubble);})(), composerText: value(composer),
    composer: !!composer, quotaLimited: all('[role="alert"],[role="status"],[data-testid="usage-limit"],[data-testid="rate-limit"]').filter(e=>visible(e)&&!e.closest('user-query,model-response,[data-message-author-role],[data-message-role]')).some(e=>/you(?:'|’)ve reached[^.]{0,60}limit|usage limit reached|out of (free )?messages|message limit reached|limit will reset|kuota[^.]{0,30}(habis|tercapai)|batas penggunaan tercapai|(?:nutzungs|nachrichten)limit erreicht|limit für nachrichten erreicht|limite d’utilisation atteinte|limite de mensajes alcanzado|limite de uso atingido|利用上限に達|メッセージの上限|사용 한도에 도달|已达到使用上限|已達到使用上限|تم بلوغ حد الاستخدام/i.test(e.innerText||'')), generating: !!stopGroup.nodes.length, providerActivity, stopped, images, media, mediaPending, unsupportedMedia, pendingAttachment:attachmentStatus().pending, ownedDraft:ownedDraft(),pageKey,authRequired,mediaAuthRequired,providerActionRequired, diagnostic,
    messageId: (last||mediaTurn) ? ((last||mediaTurn).getAttribute('data-message-id') || (last||mediaTurn).getAttribute('data-turn-id') || (cfg.id === 'chatgpt' ? (last||mediaTurn).closest('[data-turn-key]')?.getAttribute('data-turn-key') : '') || '') : ''
  };
}

function config(adapter) {
  const id = adapter.service.id, x = EXTRA[id];
  return { id,labels:localeLabels,controls:structural[id]||{},
    composer: [...new Set([...(x.composer || []),...adapter.sel.composer])],
    send: [...new Set([...(x.send || []),...adapter.sel.send])],
    reply: x.reply, user: x.user,
    stop: [...new Set([...adapter.sel.stop, 'button[data-testid="stop-button"]','button[aria-label="Stop generating" i]','button[aria-label="Hentikan pembuatan respons" i]',...(id==='gemini'?['button.stop-button','button[aria-label="Antwort stoppen" i]','button[aria-label="Generierung stoppen" i]','button[aria-label="Antwort anhalten" i]','button[aria-label="Stoppen" i]']:[])])]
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
function stripGeminiMediaChrome(text){
 let t=String(text||'').trim();
 const labels=/^(?:(?:Gemini said:?|You can also:|Gemini berkata:?|Anda juga dapat:|Your image is ready[.!]?|Edit|Download|Unduh|Image created|Gambar dibuat|Gambar Anda siap[.!]?)\s*)+$/i;
 if(labels.test(t))return '';
 return t.split(/\r?\n/).filter(line=>!labels.test(line.trim())).join('\n').trim();
}
function stripMuseMediaChrome(r){
 if(!(r.media||[]).length&&!(r.images||[]).length)return r;
 const chrome=/^(?:(?:Video duration|Durasi video|Duration|Durasi)\s*:\s*)?\d{1,2}:\d{2}(?::\d{2})?$/i;
 const clean=t=>String(t||'').split(/\r?\n/).filter(line=>!chrome.test(line.trim())).join('\n').trim();
 const latest=clean(r.text),turns=[...new Set((r.turnTexts||[]).map(clean).filter(Boolean))];
 r.turnTexts=turns;r.text=latest||turns.at(-1)||'';
 return r;
}
async function readReply(adapter, session) {
  const r=await evaluate(adapter,session,'probe');
  if(adapter.service.id==='gemini'&&((r.images||[]).length||(r.media||[]).some(m=>m.kind==='image')))r.text=stripGeminiMediaChrome(r.text);if(adapter.service.id==='muse')stripMuseMediaChrome(r);
  return r;
}
async function isLoggedIn(adapter, session) {
  try {
    if(adapter.service.id==='gemini'){
      return !!(await session.evaluate('('+(()=>{
        if(location.hostname!=='gemini.google.com'||/\/(?:login|signin|auth)(?:\/|$)/i.test(location.pathname))return false;
        const visible=e=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>0&&getComputedStyle(e).visibility!=='hidden'};
        const controls=[...document.querySelectorAll('button,a,[role=button]')].filter(visible);
        const label=e=>[(e.getAttribute('aria-label')||''),(e.getAttribute('title')||''),(e.innerText||'')].join(' ').trim();
        const signIn=controls.some(e=>/^(?:sign in|log in|masuk|login|anmelden|einloggen|se connecter|iniciar sesión|entrar|ログイン|サインイン|로그인|登录|登入|تسجيل الدخول)$/i.test((e.innerText||e.getAttribute('aria-label')||'').trim())||e.href?.includes('accounts.google.com/ServiceLogin'));
        const profile=controls.some(e=>/google account|akun google|manage your google account|google-konto|compte google|cuenta de google|conta do google|google アカウント|google 계정|google 帐号|google 帳戶|حساب google/i.test(label(e)));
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
        const loginBtn=controls.some(e=>/^(?:log in|sign up|masuk|daftar|anmelden|registrieren|se connecter|iniciar sesión|entrar|ログイン|로그인|登录|登入|تسجيل الدخول)$/i.test((e.innerText||e.getAttribute('aria-label')||'').trim()));
        const profile=!!document.querySelector('[data-testid="profile-button"],[data-testid="accounts-profile-button"]');
        return profile&&!loginBtn;
      }).toString()+')()'));
    }
    if(adapter.service.id==='claude'){
      return !!(await session.evaluate('('+(()=>{
        if(location.hostname!=='claude.ai'||/\/(?:login|oauth|auth)(?:\/|$)/i.test(location.pathname))return false;
        const visible=e=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>0};
        const controls=[...document.querySelectorAll('button,a')].filter(visible);
        const loginBtn=controls.some(e=>/continue with google|continue with apple|continue with email|mit google fortfahren|mit apple fortfahren|continuer avec google|continuar con google|continuar com google|google で続行|google로 계속|使用 google 继续|使用 google 繼續|المتابعة باستخدام google/i.test(e.innerText||''));
        const composer=[...document.querySelectorAll('[contenteditable=true],textarea')].some(visible);
        return composer&&!loginBtn;
      }).toString()+')()'));
    }
    return !!(await readReply(adapter, session)).composer;
  }catch(_){return false;}
}
// Wait for an actual provider composer, not a generic search box. Do not reload
// a conversation, close a dialog, or log in automatically.
const providerActionError=()=>err('PROVIDER_ACTION_REQUIRED','Provider menampilkan dialog yang memerlukan tindakan pemilik. Buka HP anggota, baca pemberitahuan dan tentukan pilihan sendiri. SYNERA tidak menyetujui atau mengirim ulang otomatis.');
async function waitForReady(adapter,session,opts={}){
  const wait=opts.delay||delay,poll=opts.pollMs||1000,timeout=opts.timeoutMs??60000;
  let last=null,errors=0;
  for(let elapsed=0;elapsed<=timeout;elapsed+=poll){
    try{last=await readReply(adapter,session);errors=0;}catch(_){errors++;}
    if(last?.providerActionRequired)throw providerActionError();if(last?.authRequired)throw err('LOGIN_REQUIRED','Sesi layanan meminta login. Buka HP anggota dan login manual.');
    if(last?.quotaLimited)throw err('QUOTA_LIMIT','Kuota layanan anggota terbatas.');
    if(last?.composer&&!last.generating&&!last.mediaPending&&!providerBusy(last)&&last.providerActivity?.state!=='dormant')return last;
    if(elapsed<timeout)await wait(poll);
  }
  if(last?.providerActivity?.state==='dormant')throw err('PROVIDER_DORMANT','Provider masih tidak aktif; pesan belum dikirim.');
  if(last?.generating||last?.mediaPending||providerBusy(last))throw err('GENERATING','Layanan masih menyelesaikan respons sebelumnya. Pesan berikutnya belum dikirim.');
  if(global.__kantorLog)global.__kantorLog('readiness '+adapter.service.id+' timeout composer='+!!last?.composer+' generating='+!!last?.generating+' diagnostic='+JSON.stringify(last?.diagnostic||{}));
  throw err('COMPOSER_NOT_FOUND',errors?'Halaman layanan belum stabil. Buka HP jika masalah berulang.':'Kolom chat belum siap setelah menunggu. Buka HP untuk memeriksa halaman atau login.');
}
function providerBusy(cur){return ['active','waiting'].includes(cur?.providerActivity?.state)}
function mediaRequested(text){
  const p=String(text||'');
  return /\b(?:buat(?:kan)?|buarkan|buatkn|bikinkan|bikin|hasilkan|generate|create|draw|render|ciptakan|gambarkan)\b[\s\S]{0,80}\b(?:gambar|foto|ilustrasi|poster|video|image|picture|photo|illustration|animation)\b/i.test(p) ||
    /\b(?:image|video|gambar|foto)\s+(?:generation|generator|creation)\b/i.test(p)||require('./task-language').mediaAsked(p);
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
    const transient=['COMPOSER_NOT_FOUND','COMPOSER_REJECTED','GENERATING','SEND_BUTTON_NOT_FOUND'].includes(e.code);
    if(!transient||attempt===attempts)throw e;
    if(global.__kantorLog)global.__kantorLog('send retry '+adapter.service.id+' attempt='+attempt+' code='+e.code);
    await (opts.delay||delay)(2000*attempt);
   }
  }
  throw lastErr;
}
// The provider emptied the field after a verified fill and before any click
// (late draft restore or editor re-mount). Refill only while the page proves,
// over several reads, that nothing was sent and the owner typed nothing.
async function emptiedBeforeClick(adapter,session,before,{wait,cancel,attached=false,verify,reads=4,pollMs=600}){
  let cur=null;
  for(let i=0;i<reads;i++){
    await wait(pollMs);
    if(cancel?.requested)return null;
    try{cur=await readReply(adapter,session);}catch(_){return null;}
    if(!cur.composer||norm(cur.composerText)||cur.authRequired||cur.providerActionRequired||cur.quotaLimited||cur.generating||cur.mediaPending||providerBusy(cur)
      ||cur.providerActivity?.state==='dormant'||cur.pageKey!==before.pageKey||cur.userCount!==before.userCount||!!cur.pendingAttachment!==attached||isNewReply(cur,before,''))return null;
  }
  if(verify)await verify(cur);
  return cur;
}
const changedMessage=change=>({
  truncated:'Pesan belum terkirim: kolom chat hanya menampilkan sebagian teks tugas. Batas panjang akun belum terverifikasi. Periksa chat anggota; tidak ada pesan yang dikirim oleh SYNERA.',
  attachment:'Pesan belum terkirim: layanan mengubah teks tugas menjadi lampiran. Buka chat anggota untuk memeriksa.',
  edited:'Pesan belum terkirim: isi kolom chat anggota berubah sebelum dikirim. Teks di kolom itu tidak dihapus.',
}[change?.state]||'Pesan belum terkirim: layanan mengosongkan kolom chat sebelum pesan dikirim. Tidak ada yang terkirim, jadi aman dicoba lagi.');
async function sendMessageOnce(adapter, session, text, opts = {}, shared={}) {
  const wait=opts.delay||delay,prompt=String(text??'');
  if(!prompt.trim())throw err('EMPTY_MESSAGE','Pesan kosong.');
  const before=opts.readyTimeoutMs!=null
    ?await waitForReady(adapter,session,{delay:wait,timeoutMs:opts.readyTimeoutMs})
    :await readReply(adapter,session);
  if(before.providerActionRequired)throw providerActionError();if(before.mediaAuthRequired&&mediaRequested(prompt))throw err('LOGIN_REQUIRED','Gemini meminta login untuk membuat gambar. Buka HP anggota Gemini terkait, lalu login manual. Pesan belum dikirim.');
  if(before.quotaLimited)throw err('QUOTA_LIMIT','Kuota layanan habis/terbatas untuk anggota ini. Anggota lain tetap jalan; tidak diulang tanpa henti.');
  if(before.providerActivity?.state==='dormant')throw err('PROVIDER_DORMANT','Provider belum siap menerima pesan.');
  if(before.generating||providerBusy(before))throw err('GENERATING','Anggota masih menghasilkan balasan. Tunggu sampai selesai.');
  if(!before.composer)throw err('COMPOSER_NOT_FOUND','Kolom chat tidak ditemukan. Buka HP dan periksa halaman/login anggota.');
  if(opts.cancel?.requested)throw err('STOPPED','Pengiriman dibatalkan sebelum dikirim.');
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
    const expression=batch=>'('+browserProbe.toString()+')('+JSON.stringify(config(adapter))+',"file-input",'+JSON.stringify((batch||attachments).map(f=>({name:f.name,kind:f.kind})))+')';
    const groups=adapter.service.id==='gemini'?[attachments.filter(f=>['image','video'].includes(f.kind)),attachments.filter(f=>!['image','video'].includes(f.kind))].filter(x=>x.length):[attachments];
    await session.uploadAttachments(attachments,expression,
      names=>evaluate(adapter,session,'attachment-status',names||[]),
      ()=>evaluate(adapter,session,'open-attachment-menu'),groups).catch(e=>{if(typeof e?.code!=='string')throw err('UPLOAD_FAILED','Lampiran belum bisa dimasukkan ke kolom chat: '+String(e?.message||e).slice(0,160));throw e;});
    shared.uploaded=true;
  }
  if(opts.cancel?.requested)throw err('STOPPED','Pengiriman dibatalkan sebelum dikirim. Lampiran/draf layanan dipertahankan.');
  const fillText={text:prompt,automation:!!opts.automation,groupGuard:true,pageKey:before.pageKey,userCount:before.userCount,expected:before.composerText||'',...(opts.automation&&!opts.nativeRequest&&!attachments.length&&opts.stagedFill!==false?{stageId:randomUUID()}: {})};
  let filled=await evaluate(adapter,session,'fill',opts.nativeRequest?{text:prompt,original:opts.nativeRequest.text,id:opts.nativeRequest.id,token:opts.nativeRequest.token,groupGuard:true,pageKey:before.pageKey,userCount:before.userCount}:fillText);
  if(filled?.staged){
    const id=fillText.stageId,poll=opts.fillPollMs||120,timeout=opts.fillTimeoutMs??Math.max(30000,(Math.ceil(prompt.length/4000)+Math.ceil((prompt.match(/\n/g)||[]).length/64))*poll*8);
    const start=Date.now();let elapsed=0;
    try{
      while(filled.staged&&elapsed<timeout&&Date.now()-start<timeout){
        if(opts.cancel?.requested)throw err('STOPPED','Pengisian dibatalkan. Draf dipertahankan.');
        await wait(poll);elapsed+=poll;
        if(opts.cancel?.requested)throw err('STOPPED','Pengisian dibatalkan. Draf dipertahankan.');
        filled=await evaluate(adapter,session,'fill-stage',{id,step:'observe'});
        if(filled.staged&&filled.stable>=2){
          if(opts.cancel?.requested)throw err('STOPPED','Pengisian dibatalkan. Draf dipertahankan.');
          filled=await evaluate(adapter,session,'fill-stage',{id,step:'advance'});
        }
      }
      if(!filled.ok)throw err(filled.staged?'COMPOSER_CHANGED':filled.code||'COMPOSER_CHANGED','Teks belum lengkap atau editor berubah. Draf dipertahankan; tidak ada klik kirim.');
    }finally{if(!filled?.ok)try{await evaluate(adapter,session,'fill-stage',{id,step:'abandon'});}catch{}}
  }
  if(filled.code==='PROVIDER_ACTION_REQUIRED')throw providerActionError();if(!filled.ok)throw Object.assign(err(filled.code,filled.code==='UNSENT_DRAFT'?'Ada draf lama di HP yang bukan milik pengiriman ini. Kosongkan hanya jika tidak diperlukan.':filled.code==='SEND_UNCONFIRMED'?'Draf ini berkaitan dengan pengiriman yang belum terverifikasi. Periksa HP dahulu.':'Kolom chat tidak menerima pesan. Buka HP untuk memeriksa.'),{draftText:before.composerText,change:filled.change});
  if(state&&filled.owned)state.draftPending=true;
  let clicked=false,possiblyClicked=false,refills=0,prefixReads=0;
  if(opts.beforeClick)await opts.beforeClick({before,prompt});
  const sendPoll=opts.sendPollMs||500,sendTimeout=opts.sendButtonTimeoutMs??(opts.readyTimeoutMs!=null?30000:4500);
  for(let elapsed=0;elapsed<=sendTimeout;elapsed+=sendPoll){
    await wait(sendPoll);
    if(opts.cancel?.requested){if(opts.afterNoClick)await opts.afterNoClick();throw err('STOPPED','Pengiriman dibatalkan sebelum klik kirim. Draf layanan dipertahankan.');}
    // If the script itself crashes during the operation, a click may already
    // have happened. In that case proceed only to observation, never click again.
    if(opts.beforeSendAttempt){try{await opts.beforeSendAttempt();}catch(e){if(opts.afterNoClick)await opts.afterNoClick();throw e;}}
    let result;
    try{result=await evaluate(adapter,session,'send',{groupGuard:true,pageKey:before.pageKey,text:prompt,userCount:before.userCount,expectedAttachment:!!before.pendingAttachment||!!shared.uploaded});}
    catch(_){possiblyClicked=true;break;}
    if(result.ok){clicked=true;break;}if(result.code==='PROVIDER_ACTION_REQUIRED'){if(opts.afterNoClick)await opts.afterNoClick();throw providerActionError();}
    if(result.code==='COMPOSER_CHANGED'){
      if(global.__kantorLog)global.__kantorLog('composer changed before click '+adapter.service.id+' refill='+refills+' '+JSON.stringify(result.change||{}));
      // The editor is being re-mounted: keep observing, never fail or refill yet.
      if(result.change?.state==='missing')continue;
      // A temporarily shortened rich-editor view is not evidence of an
      // account length limit. Observe in-place only; no re-fill or deletion.
      // For any provider, if the original full text returns, the existing send guard
      // still checks it at the actual click. Abort on any other turn/route.
      if(result.change?.state==='truncated'&&opts.automation&&!opts.nativeRequest){
        prefixReads++;
        let cur=null;try{cur=await readReply(adapter,session);}catch{}
        const same=cur&&cur.composer&&!cur.authRequired&&!cur.providerActionRequired&&!cur.quotaLimited&&!cur.generating&&!cur.mediaPending&&!providerBusy(cur)&&cur.pageKey===before.pageKey&&cur.userCount===before.userCount&&!!cur.pendingAttachment===(!!before.pendingAttachment||!!shared.uploaded)&&!isNewReply(cur,before,'');
        const cleanPrefix=x=>String(x??'').replace(/\r\n?/g,'\n');
        const got=cleanPrefix(cur?.composerText),wanted=cleanPrefix(prompt);
        if(same&&got&&wanted.startsWith(got)&&elapsed+sendPoll<=sendTimeout){
          // No ownership claim is synthesized for a partial draft.
          // Do not reset the original send timeout or overwrite a partial draft.
          continue;
        }
      }
      if(result.change?.state==='attachment'&&(before.pendingAttachment||shared.uploaded))result.change.state='empty';
      if(result.change?.state==='empty'&&!opts.nativeRequest&&refills<(opts.maxRefills??3)){
        refills++;let again=null;
        try{again=await emptiedBeforeClick(adapter,session,before,{wait,cancel:opts.cancel,attached:!!before.pendingAttachment||!!shared.uploaded,verify:opts.verifyBeforeFill,pollMs:opts.refillPollMs||400+200*refills});if(again)again=await evaluate(adapter,session,'fill',{...fillText,stageId:null,expected:''});}
        catch(e){if(opts.afterNoClick)await opts.afterNoClick();throw e;}
        if(again?.ok){if(state&&again.owned)state.draftPending=true;elapsed=-sendPoll;continue;}
      }
      if(state&&result.change?.state==='empty')state.draftPending=false;
      if(opts.afterNoClick)await opts.afterNoClick();
      throw Object.assign(err('COMPOSER_CHANGED',changedMessage(result.change)),{change:result.change});
    }
    if(result.code!=='SEND_BUTTON_NOT_FOUND'){if(['COMPOSER_CHANGED','CONTEXT_MISMATCH','GENERATING','UNSENT_ATTACHMENT','LOGIN_REQUIRED'].includes(result.code)&&opts.afterNoClick)await opts.afterNoClick();throw err(result.code,'Pesan belum terkirim: '+result.code);}
  }
  if(!clicked&&!possiblyClicked){if(opts.afterNoClick)await opts.afterNoClick();throw err('SEND_BUTTON_NOT_FOUND','Tombol kirim belum aktif. Draf aplikasi dipertahankan untuk pemulihan aman.');}
  if(state){state.draftPending=false;state.uncertain={before,prompt};}
  const confirmPoll=opts.confirmPollMs||500,confirmTimeout=opts.confirmTimeoutMs??(opts.readyTimeoutMs!=null?90000:12000);
  let cleared=false,last=null,readFailures=0,wakes=0;
  for(let elapsed=0;elapsed<=confirmTimeout;elapsed+=confirmPoll){
    await wait(confirmPoll);
    try{last=await readReply(adapter,session);readFailures=0;}catch(_){if(++readFailures>=2&&wakes<2){wakes++;try{await session.wake?.()}catch{}}continue;}
    if(last?.providerActionRequired){const e=providerActionError();e.before=before;e.prompt=prompt;throw e;}if(opts.verifyConfirmed?await opts.verifyConfirmed(last,before,prompt):opts.strictUserTurn?(!last?.authRequired&&(last.userCount>before.userCount||last.pageKey!==before.pageKey)&&[last.userTextFull,last.userText].some(t=>norm(t).replace(/\s/g,'').includes(norm(prompt).replace(/\s/g,'')))):opts.confirmMarker?(!last?.authRequired&&String(last?.userText||'').includes(opts.confirmMarker)):confirmedAfterClick(last,before,prompt)){
      if(state)state.uncertain=null;
      return {before,prompt,confirmedState:last};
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
function deferredReply(text){
 const t=String(text||'').trim();
 if(!t||/^(?:[\x60]{3}(?:json)?\s*)?\{/.test(t)||/\b(?:sudah|telah)\s+(?:selesai|jadi|dibuat|dikirim)|\b(?:completed|finished|here is|here's)\b/i.test(t))return false;
 return /(?:lagi|sedang|tengah)\s+(?:saya\s+|kami\s+|gue\s+)?(?:buat|bikin|kerjakan|proses|render|generate|siapkan|unduh|membuat|mengerjakan|memproses|menyiapkan)|(?:nanti|begitu|setelah|kalau)\s+(?:langsung\s+|saya\s+|kami\s+|gue\s+|akan\s+|sudah\s+|hasilnya\s+){0,5}(?:kirim|selesai|jadi|siap|bagikan)|(?:akan|bakal)\s+(?:saya\s+|kami\s+|langsung\s+){0,3}(?:kirim|bagikan)\b|(?:i(?:'m| am)|we(?:'re| are))\s+(?:currently\s+)?(?:working on|creating|generating|preparing|rendering|processing)|(?:i(?:'ll| will)|we(?:'ll| will))\s+(?:send|share|deliver)\b.{0,90}\b(?:once|when|as soon as|later|ready|finished|done)/i.test(t);
}
function requestedKind(prompt){
 if(!mediaRequested(prompt))return '';
 return /\b(?:video|animation|animasi)\b/i.test(prompt)?'video':'image';
}
function mediaRefused(text){
  return /(?:tidak (?:bisa|dapat)|gagal|cannot|can't|unable to)\s+(?:(?:\w+)\s+){0,5}(?:gambar|foto|image|video|animasi|animation)|(?:gambar|foto|image|video|animasi|animation|fitur)(?:nya)?(?:\s+(?:mp4|webm|mov|Muse)(?:-nya)?)?\s+(?:tidak (?:bisa|dapat) dibuat|gagal dibuat|tidak tersedia|belum tersedia|cannot be (?:created|generated)|is (?:not available|unavailable)|failed)|sign in to create|masuk untuk membuat|login untuk membuat|limit reached|kuota habis/i.test(String(text||''));
}
async function waitForReply(adapter, session, opts = {}) {
  const wait = opts.delay || delay, now = opts.now || Date.now;
  const isMedia=opts.media??mediaRequested(opts.prompt);
  const expected=isMedia?requestedKind(opts.prompt||''):'';const museVideo=expected==='video';
  const started = now();let timeout=opts.timeoutMs || (isMedia?20:10)*60*1000; const poll = opts.pollMs || 1500;
  let candidate = null, key = '', stable = 0, lastLog = -Infinity, diagnostic = null, quietSince=0, unverifiedIdleSince=null, lastPartial='',observedProviderWork=false,activityKey='',blockedByProvider=false;
  const preliminary=[];let priorStable=null,readFailures=0,reconnects=0,stopClicked=false,stopQuiet=0;
    const displayText=cur=>{const text=stripPromptEcho(cur.text,opts.prompt),earlier=[...(cur.turnTexts||[]).map(t=>stripPromptEcho(t,opts.prompt)),...preliminary.filter(x=>x.count!==cur.count||x.id&&cur.messageId&&x.id!==cur.messageId).map(x=>x.text)].filter(x=>x&&x!==text&&!text.includes(x));return [...new Set(earlier),text].filter(Boolean).join('\n\n');};
  while (now() - started < timeout) {
    let cur;
    try{cur=await readReply(adapter,session);readFailures=0;}catch(_){stable=0;key='';candidate=null;priorStable=null;quietSince=now();if(++readFailures>=2&&reconnects<2){reconnects++;try{await opts.onActivity?.({state:'reconnecting'})}catch{}try{await session.wake?.()}catch{}activityKey='';}await wait(poll);continue;}
    diagnostic = cur.diagnostic;
    if(opts.verifyReply&&!await opts.verifyReply(cur)){candidate=null;key='';stable=0;quietSince=now();unverifiedIdleSince=null;await wait(poll);continue;}
    if (global.__kantorLog && now() - lastLog >= 15000) {
      global.__kantorLog('transport ' + adapter.service.id + ' generating=' + !!cur.generating + ' ' + JSON.stringify(diagnostic || {}));
      lastLog = now();
    }
    if(cur.providerActionRequired)throw providerActionError();
    const pa=cur.providerActivity,seenActive=providerBusy(cur);
    if(opts.cancel?.requested&&opts.verifyReply){
      if(!stopClicked&&cur.generating&&!opts.cancel.attempted){
        opts.cancel.attempted=true;
        try{const result=await evaluate(adapter,session,'stop-turn',{pageKey:cur.pageKey,userCount:cur.userCount,userText:cur.userText});stopClicked=result?.ok===true;opts.cancel.clicked=stopClicked;}catch{}
        if(!stopClicked)opts.cancel.unavailable=true;
        await wait(poll);continue;
      }
      if(stopClicked){
        // Provider UI must actually become idle; a click alone is not proof.
        const idle=!cur.generating&&!cur.mediaPending&&!seenActive&&!['unknown','dormant'].includes(pa?.state);
        if(idle&&++stopQuiet>=2)return {ok:false,stopped:true,stopVerified:true,text:'',images:[],diagnostic};
        if(!idle)stopQuiet=0;
        await wait(poll);continue;
      }
    }
    if(seenActive)observedProviderWork=true;
    blockedByProvider=seenActive||pa?.state==='dormant'||(observedProviderWork&&pa?.state!=='idle'&&pa?.state!=='stopped');
    const typedOutput=expected==='video'?(cur.media||[]).some(m=>m.kind==='video'):expected==='image'?((cur.media||[]).some(m=>m.kind==='image')||(cur.images||[]).length>0):(cur.media||[]).length>0;
    // If the profile badge is absent, a verified final media asset and a quiet
    // turn are completion evidence. Never override a visible active status.
    if(observedProviderWork&&pa?.state==='unknown'&&typedOutput&&!cur.generating&&!cur.mediaPending&&!deferredReply(cur.text))blockedByProvider=false;
    const awaiting=deferredReply(cur.text)&&!typedOutput&&!mediaRefused(cur.text);if(awaiting&&!opts.now)timeout=Math.max(timeout,20*60*1000); const notice=seenActive?pa:awaiting?{state:'waiting',source:'reply-acknowledgement'}:blockedByProvider?{state:'unknown',source:'muse-profile'}:{state:cur.generating?'typing':cur.mediaPending?'media':'idle'};
    const nextActivity=JSON.stringify(notice);if(nextActivity!==activityKey){activityKey=nextActivity;if(typeof opts.onActivity==='function'){try{await opts.onActivity(notice)}catch{}}}
    if(observedProviderWork&&pa?.state==='stopped'&&opts.baseline?.providerActivity?.state!=='stopped')return {ok:false,stopped:true,text:'',images:[],diagnostic};
    if (cur.stopped && (!opts.baseline?.stopped || cur.count !== opts.baseline.count || cur.messageId !== opts.baseline.messageId)) return {ok:false, stopped:true, text:'', images:[], diagnostic};
    if (isNewReply(cur, opts.baseline, opts.prompt)&&(!museVideo||!cur.userText||norm(cur.userText).includes(norm(opts.prompt)))) {
      candidate = cur;
      // Only a freshly observed, user-confirmed reply may be shown as partial.
      // Never synthesize token deltas from the final answer or expose tool prompts.
      if(typeof opts.onPartial==='function'&&(cur.generating||blockedByProvider||awaiting||cur.mediaPending)&&!cur.authRequired&&(opts.verifyReply||userTurnConfirmed(cur,opts.baseline,opts.prompt))&&((cur.messageId&&opts.baseline?.messageId&&cur.messageId!==opts.baseline.messageId)||(Number.isInteger(cur.count)&&Number.isInteger(opts.baseline?.count)&&cur.count>opts.baseline.count))){
        const text=displayText(cur);
        if(text&&text!==lastPartial){try{await opts.onPartial({text,pageKey:cur.pageKey});lastPartial=text}catch{}}
      }
      const k = JSON.stringify([cur.text, cur.images, cur.media, cur.unsupportedMedia, cur.messageId,cur.count]);
      const active=cur.generating||cur.mediaPending||blockedByProvider||awaiting;
      if((seenActive||awaiting)&&!cur.generating&&!cur.mediaPending){const txt=stripPromptEcho(cur.text,opts.prompt);const marker=JSON.stringify([cur.messageId,cur.count,txt]);if(priorStable?.marker===marker&&txt&&preliminary.length<12&&!preliminary.some(x=>x.marker===marker))preliminary.push({marker,text:txt,count:cur.count,id:cur.messageId});priorStable={marker};}else priorStable=null;
      if(k===key&&!active)stable++;
      else {key=k;stable=0;quietSince=now();}
      const hasMedia=(cur.media||[]).length||(cur.images||[]).length||cur.unsupportedMedia;
      // A media request often first produces a short caption before its asset.
      // Give it a longer quiet period, but do not invent an attachment.
      const quietMs=opts.stableNeeded!=null?0:(isMedia?(hasMedia?12000:45000):(adapter.service.id==='muse'?5000:0));
      const hasVideo=(cur.media||[]).some(m=>m.kind==='video');
      const videoRefused=/(?:tidak bisa|tidak dapat|gagal|cannot|can't|unable to)\s+(?:\w+\s+){0,3}(?:video|animasi)|(?:video|animasi)(?:nya)?(?:\s+(?:mp4|webm|mov)(?:-nya)?)?\s+(?:gagal dibuat|tidak (?:bisa|dapat) dibuat|belum (?:bisa|dapat) dibuat|failed|(?:is |was )?unavailable|cannot be (?:created|generated))|(?:fitur (?:pembuatan |generasi )?(?:video|animasi)(?:\s+Muse)?|video generation)\s+(?:tidak tersedia|belum tersedia|is (?:not available|unavailable))/i.test(cur.text||'');
            const hasExpected=expected==='video'?hasVideo:expected==='image'?((cur.media||[]).some(m=>m.kind==='image')||(cur.images||[]).length>0):!!hasMedia;
      const refused=videoRefused||mediaRefused(cur.text);
      if(!active&&stable>=(opts.stableNeeded??4)&&now()-quietSince>=quietMs&&(!isMedia||hasExpected||refused))return {...cur,text:stripPromptEcho(cur.text,opts.prompt),displayText:displayText(cur),ok:true,timeout:false,mediaMissing:isMedia&&!hasExpected};
    } else { key = ''; stable = 0; candidate = null; quietSince=now(); }
    // Do not show typing for 10 minutes after a completed, confirmed text
    // turn with no readable response. Fail closed, never resend or use old text.
    if(adapter.service.id==='muse'&&!isMedia&&!cur.generating&&!cur.mediaPending&&!blockedByProvider&&!candidate&&cur.userCount>Number(opts.baseline?.userCount||0)){
      if(unverifiedIdleSince===null)unverifiedIdleSince=now();
      if(now()-unverifiedIdleSince>=(opts.unverifiedIdleMs??45000))return {ok:false,timeout:true,unverifiedIdle:true,text:'',images:[],diagnostic};
    }else unverifiedIdleSince=null;
    await wait(poll);
  }
  if(candidate&&(deferredReply(candidate.text)||isMedia))return {ok:false,timeout:true,providerWorkUnverified:true,partial:true,text:'',images:[],diagnostic};
  return {ok:false, timeout:true, providerWorkUnverified:blockedByProvider, text:'', images:[], partial:!!candidate, diagnostic};
}
module.exports = {stripPromptEcho, clearAutomationDraft,clearContextDraft,clearArchivedGroupDraft, nativeQueueScript, pollNativeQueue, ackNativeQueue, setProjectInputMode, watchNativeInput, readReply, isLoggedIn, waitForReady, sendMessage, waitForReply, isNewReply, config, mediaRequested, confirmedAfterClick, userTurnConfirmed, deferredReply, requestedKind, stripGeminiMediaChrome, stripMuseMediaChrome };
