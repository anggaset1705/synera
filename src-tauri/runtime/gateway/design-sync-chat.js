'use strict';
// Chat words that SYNERA answers itself: keep the design and its code the same.
// Only short, clear sentences; everything else stays a normal message or task.
const DESIGN='(?:desain(?:nya)?|design)',CODE='(?:kode(?:nya)?|code|halaman(?: web)?(?:nya)?|web ?page|page|html)';
const W=String.raw`(?:\s+(?:the|its|ini|itu|yang|sudah|jadi))*\s+`;
const SAME='(?:samakan|cocokkan|sesuaikan|sinkronkan|sinkronisasi(?:kan)?|sync(?:hroni[sz]e)?|match|update|perbarui)';
const VIA='(?:dengan|sama|ke|dari|mengikuti|ikut|agar sama dengan|supaya sama dengan|with|to|from|match(?:es)?|follow(?:s)?)';
const POLITE=String.raw`^(?:(?:tolong|coba|mohon|please|bos|synera)[,\s]+)*(?:make\s+)?(?:the\s+)?`;
const re=s=>new RegExp(POLITE+s,'i');
// "samakan kode dengan desain": the first thing follows the second one.
const CODE_FOLLOWS=[re(SAME+W+CODE+W+VIA+W+DESIGN+'\\b'),re(CODE+W+VIA+W+DESIGN+'\\b')],DESIGN_FOLLOWS=[re(SAME+W+DESIGN+W+VIA+W+CODE+'\\b'),re(DESIGN+W+VIA+W+CODE+'\\b')];
const BOTH=[re('(?:samakan|sinkronkan|sinkronisasi(?:kan)?|sync(?:hroni[sz]e)?|cocokkan)'+W+'(?:'+DESIGN+W+'(?:dan|and|&)'+W+CODE+'|'+CODE+W+'(?:dan|and|&)'+W+DESIGN+')\\b')];
const ASK=/^(?:(?:tolong|coba|mohon|please|bos|synera)[,\s]+)*(?:cek|periksa|apa(?:kah)?|check|are|is|do|does)\b/i,CHECK={test:t=>ASK.test(t)&&/\b(?:desain(?:nya)?|design)\b/i.test(t)&&/\b(?:kode(?:nya)?|code|html)\b/i.test(t)&&/\b(?:sama|sinkron|same|match(?:es)?|in sync)\b/i.test(t)};
function syncCommand(text){
 const raw=String(text||'').trim();if(!raw||raw.length>160||/\n/.test(raw)||/(?:^|\s)@[\p{L}\p{N}_-]+/u.test(raw)||/^\//.test(raw)||/\b(?:jangan|tanpa|don't|do not|without)\b/i.test(raw))return null;
 const hit=(list,direction)=>list.some(r=>r.test(raw))?{action:'sync',direction,text:raw}:null;
 if(CHECK.test(raw))return {action:'check',text:raw};
 if(/\?\s*$/.test(raw))return null;
 return hit(BOTH,'both')||hit(CODE_FOLLOWS,'design')||hit(DESIGN_FOLLOWS,'code');
}
const escape=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),norm=s=>String(s||'').toLowerCase().replace(/\s+/g,' ').trim();
// Named screens win; otherwise every linked screen of the room.
function chosen(links,text){const body=' '+norm(text)+' ',named=links.filter(l=>[l.name,l.page].some(n=>norm(n).length>=3&&new RegExp('(?:^|[^\\p{L}\\p{N}])'+escape(norm(n))+'(?:$|[^\\p{L}\\p{N}])','u').test(body)));return named.length?named:links;}
const quote=s=>String(s||'').replace(/[\r\n"]+/g,' ').slice(0,80);
// One plain sentence per screen; system-notice.js shows it in the app language.
function outcome(link,r){
 const n='"'+quote(link.name)+'" / '+link.page;if(r.error)return 'Design sync failed for '+n+': '+String(r.error).slice(0,300);
 const left=r.left||0;if(!r.toCode&&!r.toDesign)return left?'Design check '+n+': '+left+' differences.':'Design check '+n+': same.';
 return 'Design sync '+n+': '+r.toCode+' to code, '+r.toDesign+' to design, '+left+' open.';
}
async function runCommand(sync,room,cmd){
 const v=await sync.view(room);if(!v.root)return [{text:'Design sync: no project folder.',level:'attention'}];if(!v.links.length)return [{text:'Design sync: no linked page.',level:'answer'}];
 const out=[];for(const l of chosen(v.links,cmd.text).slice(0,12)){let r;try{if(cmd.action==='check'){const c=await sync.check(room,l.artboardId);r={toCode:0,toDesign:0,left:c.items.length};}else r=await sync.sync(room,l.artboardId,{direction:cmd.direction,by:'chat'});}catch(e){r={error:String(e.message||e)};}out.push({text:outcome(l,r),level:r.error||r.left?'attention':'answer'});}
 return out;
}
module.exports={syncCommand,chosen,outcome,runCommand};
