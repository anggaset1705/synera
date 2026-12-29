'use strict';
const blocked=s=>!s?.composer||s.authRequired||s.pendingAttachment||s.mediaPending||s.generating||['active','waiting','unknown','dormant'].includes(s.providerActivity?.state)||String(s.composerText||'').trim();
async function restoreSession({manager,member,scope,adapter,journal,isBusy,locks}){
 const id=member.id,key=id+'|'+scope;
 if(isBusy(id)||locks.has(id))throw Error('Anggota masih bekerja atau memulihkan sesi. Tunggu status akhir.');
 locks.add(id);
 try{
  const session=await manager.ensureBrowser(id,member.service,{scope});
  // A cold view needs time to expose the real composer. Never reset a draft
  // or a provider job merely because the first probe cannot see it.
  await session.wake?.();
  let state=await adapter.readReply(session);
  if(!state.composer&&!state.authRequired&&!state.pendingAttachment&&!state.mediaPending&&!state.generating&&!String(state.composerText||'').trim()||state.providerActivity?.state==='dormant'){
   await adapter.waitForReady(session,{timeoutMs:20000});state=await adapter.readReply(session);
  }
  if(blocked(state)||isBusy(id))throw Error('Sesi belum aman dipulihkan. Periksa chat asli; draf, lampiran dan pekerjaan aktif dipertahankan.');
  if(!session.roomContext?.key||session.roomContext.key!==key)throw Error('Identitas sesi tidak cocok.');
  manager.registry.archiveContext(key,member.service,state);
  if(!manager.reset(id,scope,member.service))throw Error('Anggota masih bekerja.');
  journal.archive(key);return {ok:true};
 }finally{locks.delete(id)}
}
module.exports={restoreSession};
