'use strict';
const pause=ms=>new Promise(r=>setTimeout(r,ms));
function pickerProbe(service,task){
 const visible=e=>{const r=e.getBoundingClientRect(),s=getComputedStyle(e);return r.width>0&&r.height>0&&s.display!=='none'&&s.visibility!=='hidden'&&!e.closest('[hidden],[aria-hidden=true]');};
 const norm=s=>String(s||'').replace(/\s+/g,' ').trim();
 const text=e=>norm(e.innerText||e.getAttribute('aria-label'));
 const modelName=/\b(?:GPT(?:-?\s?\d[\w.-]*)?|Claude|Gemini|Hydrogen|Neon|Carbon|Sonnet|Opus|Haiku|Instant|Thinking|Think|Pro|Fast|Auto|Flash|Deep Think|Everyday help|Advanced|Cepat|Berpikir|Otomatis)\b/i;
 const bad=/^(?:upgrade|upgrade plan|settings|help|learn more|manage|view all|more models|lihat semua|pelajari|pengaturan|tingkatkan|new chat|send|close|cancel|edit|copy|thinking level|reasoning level|model|mode|level berpikir)\b/i;
 if(task==='picker'){
   const buttons=[...document.querySelectorAll('button,[role=button],[aria-haspopup=listbox],[aria-haspopup=menu]')].filter(visible);
   const ranked=buttons.map(e=>{
      const attrs=[e.getAttribute('aria-label'),e.getAttribute('data-testid'),e.getAttribute('data-test-id'),e.getAttribute('id'),e.getAttribute('title')].join(' ');
      const t=text(e),s=e.getAttribute('aria-haspopup')||'';
      let rank=/model[-_ ]?(?:picker|selector|switcher|menu|dropdown)|select model|choose model|pilih model|bard[-_ ]mode[-_ ]menu|mode[-_ ]menu|mode[-_ ]selector/i.test(attrs)?100:0;
      if(service==='gemini'&&/bard-mode-menu|model-selector|model-picker|mode-switcher/i.test(attrs))rank+=100;
      if(modelName.test(t)&&t.length<100&&/menu|listbox|true/.test(s))rank+=60;
      if(service==='gemini'&&modelName.test(t)&&t.length<80&&e.closest('input-area,rich-textarea,chat-input,form,.input-area-container'))rank+=30;
      if(bad.test(t)||e.disabled||e.getAttribute('aria-disabled')==='true')rank=0;
      return {e,t,rank};
   }).filter(a=>a.rank>0).sort((a,b)=>b.rank-a.rank);
   const top=ranked[0];if(!top)return null;
   const r=top.e.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2,selected:top.t,expanded:top.e.getAttribute('aria-expanded')==='true'};
 }
 const menus=[...document.querySelectorAll('[role=menu],[role=listbox],mat-menu,.mat-mdc-menu-panel,.mat-menu-panel,.cdk-overlay-pane,[data-testid*="model-menu"],[data-test-id*="mode-menu"]')].filter(visible);
 const candidates=[...new Set(menus.flatMap(m=>[...m.querySelectorAll('[role=menuitem],[role=menuitemradio],[role=option],button[mat-menu-item],button.mat-mdc-menu-item,mat-option,button,[data-testid*="model"],[data-test-id*="model"]')]))].filter(visible);
 const items=candidates.map(e=>{
   const t=text(e),active=e.getAttribute('aria-checked')==='true'||e.getAttribute('aria-selected')==='true'||e.classList.contains('selected')||!!e.querySelector('[aria-label="Selected" i]');
   const r=e.getBoundingClientRect();
   return {text:t,active,x:r.left+r.width/2,y:r.top+r.height/2};
 }).filter(x=>x.text&&x.text.length<=150&&modelName.test(x.text)&&!bad.test(x.text));
 return [...new Map(items.map(x=>[x.text,x])).values()];
}
async function detectModels(session,service){
 if(service==='muse')return {selected:'',options:[]};
 const probe=task=>session.evaluate('('+pickerProbe.toString()+')('+JSON.stringify(service)+','+JSON.stringify(task)+')');
 let opened=false;
 try{
  let p=null;
  for(let i=0;i<8;i++){p=await probe('picker');if(p)break;await pause(500);}
  if(!p)return {selected:'',options:[]};
  if(!p.expanded){await session.clickControl(p.x,p.y);opened=true;}
  let items=[];
  for(let i=0;i<8;i++){await pause(350);items=await probe('items');if(items.length>1)break;}
  const options=[...new Set(items.map(x=>x.text))];
  if(options.length===0||(options.length===1&&/^(auto|otomatis)$/i.test(options[0])))return {selected:'',options:[]};
  const selected=items.find(x=>x.active)?.text||options.find(x=>x===p.selected||x.startsWith(p.selected+' '))||'';
  return {selected,options};
 }catch(_){return {selected:'',options:[]};}
 finally{if(opened)await session.closeMenu().catch(()=>{});}
}
/**
 * Baca opsi pemilih nyata lalu klik opsi yang diminta (auto reasoning).
 * Mengembalikan {selected, options, applied}. Muse: tidak disentuh.
 * Bila opsi sudah aktif, menu ditutup tanpa klik ulang.
 */
async function selectModel(session,service,wanted){
 if(service==='muse'||!wanted)return {selected:'',options:[],applied:false};
 const probe=task=>session.evaluate('('+pickerProbe.toString()+')('+JSON.stringify(service)+','+JSON.stringify(task)+')');
 let opened=false;
 try{
  let p=null;
  for(let i=0;i<8;i++){p=await probe('picker');if(p)break;await pause(500);}
  if(!p)return {selected:'',options:[],applied:false};
  if(!p.expanded){await session.clickControl(p.x,p.y);opened=true;}
  let items=[];
  for(let i=0;i<8;i++){await pause(350);items=await probe('items');if(items.length>1)break;}
  const options=[...new Set(items.map(x=>x.text))];
  const norm=s=>String(s||'').replace(/\s+/g,' ').trim().toLowerCase();
  const target=items.find(x=>norm(x.text)===norm(wanted))||items.find(x=>norm(x.text).startsWith(norm(wanted)));
  if(!target)return {selected:items.find(x=>x.active)?.text||'',options,applied:false};
  if(target.active)return {selected:target.text,options,applied:true,already:true};
  await session.clickControl(target.x,target.y);opened=false;
  await pause(600);
  return {selected:target.text,options,applied:true};
 }catch(_){return {selected:'',options:[],applied:false};}
 finally{if(opened)await session.closeMenu().catch(()=>{});}
}
/** Satu kali buka menu: baca opsi nyata, choose(options)->nama opsi, klik. */
async function pickModel(session,service,choose){
 if(service==='muse')return {selected:'',options:[],applied:false};
 const probe=task=>session.evaluate('('+pickerProbe.toString()+')('+JSON.stringify(service)+','+JSON.stringify(task)+')');
 let opened=false;
 try{
  let p=null;
  for(let i=0;i<8;i++){p=await probe('picker');if(p)break;await pause(500);}
  if(!p)return {selected:'',options:[],applied:false};
  if(!p.expanded){await session.clickControl(p.x,p.y);opened=true;}
  let items=[];
  for(let i=0;i<8;i++){await pause(350);items=await probe('items');if(items.length>1)break;}
  const options=[...new Set(items.map(x=>x.text))];
  const wanted=choose(options);
  if(!wanted)return {selected:items.find(x=>x.active)?.text||'',options,applied:false};
  const norm=s=>String(s||'').replace(/\s+/g,' ').trim().toLowerCase();
  const target=items.find(x=>norm(x.text)===norm(wanted))||items.find(x=>norm(x.text).startsWith(norm(wanted)));
  if(!target)return {selected:items.find(x=>x.active)?.text||'',options,applied:false};
  if(target.active)return {selected:target.text,options,applied:true,already:true};
  await session.clickControl(target.x,target.y);opened=false;
  await pause(600);
  return {selected:target.text,options,applied:true};
 }catch(_){return {selected:'',options:[],applied:false};}
 finally{if(opened)await session.closeMenu().catch(()=>{});}
}
module.exports={detectModels,selectModel,pickModel,pickerProbe};