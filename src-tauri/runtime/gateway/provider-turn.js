'use strict';
const {conversationUrl,fingerprint,contextError}=require('./conversations');
const clean=s=>String(s||'').normalize('NFKC').replace(/[\u200B-\u200D\uFEFF]/g,'').replace(/\s+/g,'').trim();
const comparable=x=>String(x||'').trim().replace(/^(?:you said|anda berkata|kamu berkata)\s*(?::\s*)?/i,'').replace(/^(?:you|anda|kamu|gemini user)\s*:\s*/i,'');
const candidates=cur=>typeof cur?.userTextCanonical==='string'?[cur.userTextCanonical]:[cur?.userTextFull,cur?.userText,...(Array.isArray(cur?.userTextVariants)?cur.userTextVariants:[])];
const userMatch=(cur,prompt)=>{const expected=clean(prompt);return !!expected&&(typeof cur?.userTextCanonical==='string'?clean(cur.userTextCanonical)===expected:candidates(cur).some(x=>clean(x)===expected||clean(comparable(x))===expected));};
const digestText=text=>require('crypto').createHash('sha256').update(clean(text)).digest('hex');
function payloadMatchesDigest(cur,digest){
 if(typeof digest!=='string'||!/^[a-f0-9]{64}$/.test(digest))return false;
 return candidates(cur).some(x=>clean(x)&&(digestText(x)===digest||(typeof cur?.userTextCanonical!=='string'&&digestText(comparable(x))===digest)));
}
// Muse may append a short delivery notice to an unaccepted user bubble. Return
// only that notice: the exact prompt is removed first and long remainders are dropped.
function deliveryNotice(cur,prompt){
 const expected=clean(prompt);if(!expected)return null;
 for(const x of [cur?.userText,cur?.userTextFull]){const t=clean(x),i=t.indexOf(expected);if(i<0)continue;const rest=(t.slice(0,i)+'|'+t.slice(i+expected.length)).replace(/^\||\|$/g,'');if(rest&&rest.length<=40)return rest;}
 return null;
}
class ProviderTurn{
 constructor(context,before,prompt,{protectedUrl=()=>null,automationMarker=null,onAccept=null}={}){
  if(!context?.key||!context.registry)throw contextError('Identitas ruang belum tersedia.');
  this.onAccept=onAccept;this.c=context;this.before=before;this.prompt=prompt;this.protectedUrl=protectedUrl;this.base=conversationUrl(context.service,before?.pageKey);this.route=null;this.count=null;this.mark=null;this.accepted=null;this.automationMarker=typeof automationMarker==='string'&&/^[a-f0-9-]{36}$/.test(automationMarker)&&String(prompt).endsWith('SYNERA TURN ID: '+automationMarker)?automationMarker:null;
 }
 validRoute(cur){const url=conversationUrl(this.c.service,cur?.pageKey);return url&&!this.c.registry.foreign(this.c.service,url,this.c.key)&&url!==this.protectedUrl()?url:null;}
 // Muse can virtualize earlier message bubbles: a genuine new user turn
 // need not increase the number of visible user nodes. Only a uniquely
 // marked, full automation payload on the already owned conversation can
 // prove that case. A generic count plateau is never enough.
 virtualized(cur,url){
  if(this.c.service!=='muse'||!this.automationMarker||!this.base||url!==this.base||!Number.isInteger(cur?.userCount)||cur.userCount<1||cur.userCount>Number(this.before?.userCount||0))return false;
  const old=this.c.registry.get(this.c.key,this.c.service);
  if(old?.url!==url||old.mark!==fingerprint(this.before)||old.pending)return false;
  if(candidates(this.before).some(x=>String(x||'').includes(this.automationMarker)))return false;
  if(!userMatch(cur,this.prompt)||cur.authRequired||cur.providerActionRequired||cur.pendingAttachment)return false;
  return true;
 }
 accept(cur){
  if(this.route)return this.verify(cur);
  const url=this.validRoute(cur),virtualized=this.virtualized(cur,url),fresh=Number(cur?.userCount)>Number(this.before?.userCount||0)||virtualized,match=userMatch(cur,this.prompt),known=conversationUrl(this.c.service,cur?.pageKey);
  const shape={route:!!known,allowed:!!url,baseMatch:!this.base||this.base===url,fresh,match,auth:!!cur?.authRequired,count:Number(cur?.userCount||0),beforeCount:Number(this.before?.userCount||0),textSizes:candidates(cur).map(x=>clean(x).length),promptSize:clean(this.prompt).length,contains:candidates(cur).some(x=>clean(x).includes(clean(this.prompt))),...(this.c.service==='muse'?{activity:cur?.providerActivity?.state||null,notice:deliveryNotice(cur,this.prompt)}:{})};
  const signature=JSON.stringify(shape);if(this.diag!==signature&&(fresh||match||this.automationMarker)){this.diag=signature;global.__kantorLog?.('turn-check '+this.c.service+' '+signature);}
  if(!url||cur.authRequired||!match||this.base&&this.base!==url)return false;
  if(!fresh)return false;
  const mark=fingerprint(cur);if(!mark)return false;
  this.onAccept?.({service:this.c.service,route:url,mark,count:cur.userCount,payloadHash:digestText(this.prompt)});this.route=url;this.count=cur.userCount;this.mark=mark;this.accepted=cur;this.variableCount=!!this.automationMarker&&this.c.service==='muse';return true;
 }
 verify(cur){if(!this.route)return this.accept(cur);return !!cur&&!cur.authRequired&&this.validRoute(cur)===this.route&&(cur.userCount===this.count||(this.variableCount&&Number.isInteger(cur.userCount)&&cur.userCount>0))&&userMatch(cur,this.prompt);}
 bind(jobId=null){
  if(!this.route||!this.mark)throw contextError('Pesan pengguna belum terverifikasi.');
  const c=this.c,old=c.registry.get(c.key,c.service);
  if(old&&old.url!==this.route)c.registry.archiveContext?.(c.key,c.service,this.accepted);
  if(!c.registry.set(c.key,c.service,this.route,this.mark,{jobId,at:Date.now(),userCount:this.count}))throw contextError('Pemetaan percakapan tidak dapat disimpan.');
  c.started=true;c.restored=true;c.lastPage=this.accepted.pageKey;c.lastMark=this.mark;
 }
}
module.exports={deliveryNotice,ProviderTurn,userMatch,digestText,payloadMatchesDigest};