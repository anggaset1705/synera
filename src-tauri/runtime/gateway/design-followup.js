'use strict';
// Chat side of the Design Studio: which message continues a saved design, which
// words belong to a running design, and which artboards each designer continues.
const norm=s=>String(s||'').toLowerCase().replace(/\s+/g,' ').trim();
const escape=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const VERB=/\b(?:revisi|ubah(?:kan)?|ganti(?:kan)?|perbaiki|benahi|rapikan|sesuaikan|perbesar|perkecil|tambah(?:kan|i)?|hapus|kurangi|lanjutkan|poles|percantik|update|revise|change|fix|improve|adjust|polish|continue|tweak|refine|replace|add|remove|resize)\b/i;
const NOUN=/\b(?:desain|desainnya|design|designnya|artboard|artboardnya|kanvas|canvas|design studio)\b/i;
const VARIANT=/\b(?:versi|ukuran|version|size)\s+(?:hp|mobile|ponsel|tablet|desktop|web)\b|\b(?:mobile|tablet|desktop)\s+(?:version|size)\b/i;
const CODE=/\b(?:kode|code|coding|file|folder|repo|css|html|javascript|react|backend|back[- ]end|frontend|front[- ]end|script|api|database|commit|build)\b/i;
const QUESTION=/^(?:apa(?:kah)?|bagaimana|gimana|kenapa|mengapa|siapa|kapan|berapa|how|what|why|who|when|can|could|is|are|does|do)\b|\?\s*$/i;
const filled=state=>state.artboards.filter(a=>state.elements.some(e=>e.artboardId===a.id));
const plain=text=>String(text||'').replace(/(^|\s)@[\p{L}\p{N}_.-]+/gu,'$1').trim();
// A change to a saved design, said in ordinary words. New designs, questions
// and code work are left to the existing rules.
function classifyFollowUp(text,state){
 const raw=String(text||'').trim(),body=plain(raw);
 if(!raw||raw.startsWith('/')||raw.length>6000||!filled(state).length||QUESTION.test(body)||/\b(?:jangan|tanpa|do not|don't|without)\s+(?:\w+\s+)?(?:the\s+)?(?:desain|design|artboard|kanvas|canvas)/i.test(body)||CODE.test(body))return null;
 if(!NOUN.test(body)||!VERB.test(body)&&!VARIANT.test(body))return null;
 return {kind:'design',task:raw,explicit:false,revise:true};
}
const master=m=>String(m.service||'').toLowerCase()==='muse'&&/\bmaster\s+orchestrator\b/i.test(m.role||'');
const MAX_BOARDS=8;
// Named artboards win. Otherwise each designer continues what it made itself and
// the remaining ones go to the first designer.
function assignBoards(state,members,text){
 const workers=members.length>1?members.filter(m=>!master(m)):members,body=' '+norm(text)+' ',all=filled(state);
 const named=all.filter(a=>norm(a.name).length>=3&&new RegExp('(?:^|[^\\p{L}\\p{N}])'+escape(norm(a.name))+'(?:$|[^\\p{L}\\p{N}])','u').test(body));
 const chosen=(named.length?named:all).slice(-MAX_BOARDS*workers.length),out=Object.fromEntries(workers.map(w=>[w.name,[]]));
 for(const a of chosen)(out[a.owner]||out[workers[0].name]).push(a.id);
 for(const k of Object.keys(out)){out[k]=out[k].slice(-MAX_BOARDS);}
 return out;
}
// Who receives an ordinary message while a design runs. null = not for the
// design; the message then follows the normal chat route.
function noteTargets(job,mentioned,text){
 if(!job?.running||job.status==='stopping'||/^\//.test(String(text||'').trim()))return null;
 const names=job.workers.map(w=>w.name),workers=names.filter(n=>n!==job.master);
 if(/@semuanya\b|@all\b/i.test(text)||!mentioned.length)return /(?:^|[^\p{L}\p{N}._@-])@[\p{L}\p{N}_-]+/u.test(String(text))&&!/@semuanya\b|@all\b/i.test(text)?null:workers;
 const hit=mentioned.filter(n=>names.includes(n));if(!hit.length)return null;
 return hit.includes(job.master)?workers:hit;
}
// Last visible lines of the group, given by the chat page. Data only.
function recentContext(list){
 if(!Array.isArray(list))return '';
 return list.filter(m=>m&&typeof m.text==='string'&&m.text.trim()).slice(-10).map(m=>String(m.from||'').replace(/\s+/g,' ').slice(0,60)+': '+m.text.replace(/\s+/g,' ').trim().slice(0,400)).join('\n').slice(0,4000);
}
// An explicit instruction to keep working on one saved artboard, e.g.
// "use the existing artboard ab-2d463a98; do not create a replacement" or
// "perbaiki artboard ab-2d463a98 yang ada, jangan buat artboard baru".
// Returns {id} only when exactly one existing artboard id is named together
// with keep-existing language, {error} when that language names a missing or
// ambiguous artboard (fail closed, never silently start a fresh board), and
// null when the text does not bind an existing artboard.
const BIND=/\b(?:existing|saved|selected|same|current)\s+(?:design\s+studio\s+)?(?:artboard|board|design)\b|\b(?:artboard|board|desain)(?:nya)?\s+(?:yang\s+)?(?:ada|terpilih|sama|tersimpan|ini|itu)\b|\b(?:do not|don't|dont|never|no)\s+(?:create|make|start|discard|replace)[^.!?\n]{0,40}\b(?:replacement|new|another|artboard|board|design)\b|\bjangan\s+(?:buat|membuat|bikin|ganti|buang|hapus)[^.!?\n]{0,40}\b(?:baru|pengganti|artboard|board|desain)\b|\b(?:correct|fix|revise|edit|update|perbaiki|revisi|ubah)[^.!?\n]{0,60}\bon\s+(?:that|the|this)\s+(?:existing\s+)?(?:artboard|board)\b/i;
function explicitArtboard(text,state){
 const raw=String(text||'');
 const ids=[...new Set([...raw.matchAll(/\bab-[a-z0-9]{4,}\b/gi)].map(m=>m[0].toLowerCase()))];
 if(!ids.length||!BIND.test(raw))return null;
 if(ids.length>1)return {error:'Task names more than one existing artboard ('+ids.join(', ')+'); name exactly one artboard to correct.'};
 const board=(state?.artboards||[]).find(a=>String(a.id).toLowerCase()===ids[0]);
 if(!board)return {error:'Existing artboard '+ids[0]+' was not found in this room; task not started and no replacement artboard was created.'};
 return {id:board.id};
}
module.exports={classifyFollowUp,assignBoards,noteTargets,recentContext,explicitArtboard};
