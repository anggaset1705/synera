'use strict';
// One bounded, read-only observation of the SAME confirmed provider turn.
// The receipt is consumed only by the ordinary successful reply path.
// No navigation, new chat, resend, archive, or session reset is allowed.
const {conversationUrl}=require('./conversations');
async function observeConfirmedReply({session,adapter,journal,key,jobId,turn,sent,enabled=()=>false,cancel,onActivity}){
 if(!enabled()||cancel?.requested||!turn?.route||!turn?.mark||!sent?.before||!sent?.prompt)return null;
 const c=session?.roomContext;
 const owned=()=>{
  const r=journal.get(key),m=c?.registry.get(key,c.service);
  return enabled()&&!cancel?.requested&&c?.key===key&&r?.jobId===jobId&&m?.pending?.jobId===jobId&&m.url===turn.route&&m.mark===turn.mark&&!c.registry.foreign(c.service,m.url,key)&&!session.transportState?.draftPending;
 };
 const verified=state=>owned()&&state&&!state.authRequired&&!state.providerActionRequired&&!state.quotaLimited&&!state.pendingAttachment&&!String(state.composerText||'').trim()&&conversationUrl(c.service,state.pageKey)===turn.route&&turn.verify(state)&&(c.service!=='muse'||['idle','active','waiting'].includes(state.providerActivity?.state));
 try{
  if(!owned()||!journal.reserveObservation(key,jobId))return null;
  await onActivity?.({state:'reconnecting'});
  const first=await adapter.readReply(session);if(!verified(first))return null;
  const result=await adapter.waitForReply(session,{baseline:sent.before,prompt:sent.prompt,media:false,timeoutMs:60000,now:Date.now,cancel,onActivity,verifyReply:state=>{if(!verified(state))throw Error('Original turn no longer verified');return true;}});
    if(!result?.ok||!owned())return null;
  const last=await adapter.readReply(session);
  if(!verified(last)||last.generating||last.mediaPending||c.service==='muse'&&last.providerActivity?.state!=='idle'||!result.messageId||last.messageId!==result.messageId||last.count!==result.count||String(last.text||'').trim()!==String(result.text||'').trim())return null;
  return result;
 }catch{return null;}
}
module.exports={observeConfirmedReply};