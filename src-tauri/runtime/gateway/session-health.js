'use strict';
// Read-only session health. This is NOT permission to archive or replay
// any old turn. Only structural flags are returned, never message text/URL.
const {conversationUrl}=require('./conversations');
function shape(s,service){
 if(!s)return {available:false,route:'unknown',activity:'unknown',composer:false,safe:false};
 const activity=String(s.providerActivity?.state||'unknown');
 const route=conversationUrl(service,s.pageKey)?'conversation':/\/(?:new|app)\/?$/.test(String(s.pageKey||''))?'start':'other';
 const hasDraft=!!String(s.composerText||'').trim();
 const safe=!!s.composer&&!s.authRequired&&!s.providerActionRequired&&!s.quotaLimited&&!s.generating&&!s.mediaPending&&!s.pendingAttachment&&!hasDraft&&!['active','waiting','dormant'].includes(activity)&&(service!=='muse'||activity==='idle');
 const diag=s.diagnostic?.museActivity;
 return {available:true,route,activity,composer:!!s.composer,authRequired:!!s.authRequired,providerActionRequired:!!s.providerActionRequired,quotaLimited:!!s.quotaLimited,generating:!!s.generating,mediaPending:!!s.mediaPending,pendingAttachment:!!s.pendingAttachment,hasDraft,safe,...(diag?{activityStructure:diag}:{})};
}
async function inspectHealth(adapter,session,service,{wait=ms=>new Promise(r=>setTimeout(r,ms)),first=null}={}){
 try{
  const a=first||await adapter.readReply(session);await wait(800);const b=await adapter.readReply(session);
  const x=shape(a,service),y=shape(b,service);
  const stable=!!a&&!!b&&a.pageKey===b.pageKey&&a.userCount===b.userCount&&a.count===b.count&&x.activity===y.activity&&x.safe===y.safe;
  return {...y,stable,idleVerified:stable&&x.safe&&y.safe,readOnly:true};
 }catch{return {...shape(null,service),stable:false,idleVerified:false,readOnly:true};}
}
module.exports={shape,inspectHealth};