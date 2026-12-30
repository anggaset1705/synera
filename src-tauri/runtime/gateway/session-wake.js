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
// Muse paints the user bubble before its server has accepted the turn. If the
// page is not connected, that bubble never gets a durable route and the send
// ends as SEND_UNCONFIRMED. Verify the connection while nothing has been sent.
// Only an empty, unmapped, hidden page may be reloaded, and only once.
const MUSE_NEW='https://muse.ai/thread/new';
const emptyMuse=s=>!!s&&s.pageKey===MUSE_NEW&&!!s.composer&&!s.authRequired&&!s.providerActionRequired&&!s.quotaLimited&&!s.generating&&!s.mediaPending&&!s.pendingAttachment&&!String(s.composerText||'').trim()&&!s.count&&!s.userCount&&!String(s.text||'').trim();
async function requireMuseConnection(session,adapter,ready,{strict=false,wait=ms=>new Promise(r=>setTimeout(r,ms)),polls=30,pollMs=650,log=()=>{}}={}){
 const c=session.roomContext;
 if(c?.service!=='muse'||c.registry.get(c.key,c.service)||!session.recoveryHidden?.()||session.transportState?.uncertain||session.transportState?.draftPending||!emptyMuse(ready))return ready;
 const settle=async first=>{
  let s=first,n=0;
  for(let i=0;i<polls;i++){
   // Any change (draft, login, foreign turn) belongs to the existing guards.
   if(!emptyMuse(s))return {state:s,changed:true};
   n=s.providerActivity?.state==='idle'?n+1:0;if(n>=2)return {state:s,connected:true};
   if(i<polls-1){await wait(pollMs);s=await adapter.readReply(session);}
  }
  return {state:s};
 };
 let result=await settle(ready),reloaded=false;
 if(!result.changed&&!result.connected&&session.page?.navigate){
  reloaded=true;await session.page.navigate(MUSE_NEW);await adapter.openNewChat(session);
  result=await settle(await adapter.waitForReady(session,{timeoutMs:60000}));
 }
 log('muse connection connected='+!!result.connected+' reloaded='+reloaded+' changed='+!!result.changed+' activity='+String(result.state?.providerActivity?.state||'missing'));
 if(result.changed&&reloaded)throw contextError('Side chat Muse berubah saat koneksi diperiksa. Pesan tidak dikirim.');
 if(!result.connected&&!result.changed&&strict)throw error('PROVIDER_DORMANT','Koneksi Muse belum terverifikasi Connected. Pesan belum dikirim.');
 return result.state;
}
module.exports={requireMuseConnection,prepareSession,prepareFreshMuse,canRefresh,protectedState,busy};