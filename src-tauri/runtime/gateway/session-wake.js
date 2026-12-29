'use strict';
const {conversationUrl,blank,contextError}=require('./conversations');
const error=(code,message)=>Object.assign(Error(message),{code});
const busy=s=>!!(s?.generating||s?.mediaPending||['active','waiting'].includes(s?.providerActivity?.state));
const protectedState=s=>!!(!s||s.authRequired||s.providerActionRequired||s.quotaLimited||busy(s)||s.pendingAttachment||String(s.composerText||'').trim());
function canRefresh(session,state){
 const c=session.roomContext,mapped=c?.registry.get(c.key,c.service);
 if(!mapped||mapped.pending||session.transportState?.uncertain||session.transportState?.draftPending||!session.recoveryHidden?.()||protectedState(state))return false;
 if(conversationUrl(c.service,state.pageKey)!==mapped.url||c.registry.foreign(c.service,mapped.url,c.key))return false;
 // Never reload a Muse workspace whose real status is unavailable.
 if(c.service==='muse'&&!['idle','dormant','stopped'].includes(state.providerActivity?.state))return false;
 // A composer may be missing on a newly restored hidden view, but never
 // discard an established view's unreadable draft on that evidence alone.
 return !!state.composer||session.cold===true;
}
async function prepareSession(session,adapter,{timeoutMs=60000,onStage=()=>{}}={}){
 const c=session.roomContext;
 if(c?.registry.get(c.key,c.service)?.pending||session.transportState?.uncertain)throw error('SEND_UNCONFIRMED','Pesan sebelumnya belum terverifikasi. Tidak dikirim ulang.');
 const wake=async()=>{try{await session.wake?.()}catch{}};
 await wake();
 try{return await adapter.waitForReady(session,{timeoutMs:Math.min(15000,timeoutMs)});}
 catch(e){
  if(!['COMPOSER_NOT_FOUND','PROVIDER_DORMANT','GENERATING'].includes(e.code))throw e;
  onStage('reconnecting');
  // A busy provider is observed, never refreshed or restarted.
  let snapshot=null;try{snapshot=await adapter.readReply(session)}catch{}
  await wake();
  if(e.code!=='GENERATING'&&canRefresh(session,snapshot)){
   // This is a retry of navigation only, never a retry of message send.
   await session.page.navigate(c.registry.get(c.key,c.service).url);
  }
  return adapter.waitForReady(session,{timeoutMs:Math.max(1000,timeoutMs-Math.min(15000,timeoutMs))});
 }
}
// Muse's blank /thread/new page may accept a turn without creating a
// durable route. Use its verified New side chat control before the first
// send in a hidden, unbound context. Never rotate an existing conversation.
async function prepareFreshMuse(session,adapter,ready){
 const c=session.roomContext;
 if(c?.service!=='muse'||c.started||c.restored||c.registry.get(c.key,c.service)||!session.recoveryHidden?.()||session.transportState?.uncertain||session.transportState?.draftPending)return ready;
 if(ready?.pageKey!=='https://muse.ai/thread/new'||!blank(ready)||protectedState(ready)||ready.providerActivity?.state==='dormant')return ready;
 await adapter.openNewChat(session);
 const after=await adapter.waitForReady(session,{timeoutMs:60000});
 if(after?.pageKey!=='https://muse.ai/thread/new'||!blank(after)||protectedState(after))throw contextError('Side chat Muse belum terverifikasi kosong. Pesan tidak dikirim.');
 return after;
}
module.exports={prepareSession,prepareFreshMuse,canRefresh,protectedState,busy};