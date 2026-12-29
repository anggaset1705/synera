'use strict';
const {conversationUrl,fingerprint,contextError}=require('./conversations');
const clean=s=>String(s||'').normalize('NFKC').replace(/[\u200B-\u200D\uFEFF]/g,'').replace(/\s+/g,'').trim();
const comparable=x=>String(x||'').trim().replace(/^(?:you said|anda berkata|kamu berkata)\s*(?::\s*)?/i,'').replace(/^(?:you|anda|kamu|gemini user)\s*:\s*/i,'');
const candidates=cur=>typeof cur?.userTextCanonical==='string'?[cur.userTextCanonical]:[cur?.userTextFull,cur?.userText,...(Array.isArray(cur?.userTextVariants)?cur.userTextVariants:[])];
const userMatch=(cur,prompt)=>{const expected=clean(prompt);return !!expected&&(typeof cur?.userTextCanonical==='string'?clean(cur.userTextCanonical)===expected:candidates(cur).some(x=>clean(x)===expected||clean(comparable(x))===expected));};
class ProviderTurn{
 constructor(context,before,prompt,{protectedUrl=()=>null}={}){
  if(!context?.key||!context.registry)throw contextError('Identitas ruang belum tersedia.');
  this.c=context;this.before=before;this.prompt=prompt;this.protectedUrl=protectedUrl;this.base=conversationUrl(context.service,before?.pageKey);this.route=null;this.count=null;this.mark=null;this.accepted=null;
 }
 validRoute(cur){const url=conversationUrl(this.c.service,cur?.pageKey);return url&&!this.c.registry.foreign(this.c.service,url,this.c.key)&&url!==this.protectedUrl()?url:null;}
 accept(cur){
  if(this.route)return this.verify(cur);
  const url=this.validRoute(cur),fresh=Number(cur?.userCount)>Number(this.before?.userCount||0),match=userMatch(cur,this.prompt),known=conversationUrl(this.c.service,cur?.pageKey);
  const shape={route:!!known,allowed:!!url,baseMatch:!this.base||this.base===url,fresh,match,auth:!!cur?.authRequired,count:Number(cur?.userCount||0),beforeCount:Number(this.before?.userCount||0),textSizes:candidates(cur).map(x=>clean(x).length),promptSize:clean(this.prompt).length,contains:candidates(cur).some(x=>clean(x).includes(clean(this.prompt)))};
  const signature=JSON.stringify(shape);if(this.diag!==signature&&fresh){this.diag=signature;global.__kantorLog?.('turn-check '+this.c.service+' '+signature);}
  if(!url||cur.authRequired||!match||this.base&&this.base!==url)return false;
  if(!fresh)return false;
  const mark=fingerprint(cur);if(!mark)return false;
  this.route=url;this.count=cur.userCount;this.mark=mark;this.accepted=cur;return true;
 }
 verify(cur){if(!this.route)return this.accept(cur);return !!cur&&!cur.authRequired&&this.validRoute(cur)===this.route&&cur.userCount===this.count&&userMatch(cur,this.prompt);}
 bind(jobId=null){
  if(!this.route||!this.mark)throw contextError('Pesan pengguna belum terverifikasi.');
  const c=this.c,old=c.registry.get(c.key,c.service);
  if(old&&old.url!==this.route)c.registry.archiveContext?.(c.key,c.service,this.accepted);
  if(!c.registry.set(c.key,c.service,this.route,this.mark,{jobId,at:Date.now(),userCount:this.count}))throw contextError('Pemetaan percakapan tidak dapat disimpan.');
  c.started=true;c.restored=true;c.lastPage=this.accepted.pageKey;c.lastMark=this.mark;
 }
}
module.exports={ProviderTurn,userMatch};