'use strict';
const {conversationUrl,fingerprint}=require('./conversations');const {payloadMatchesDigest}=require('./provider-turn');const {receiptRoute}=require('./send-journal');
function blockedReason(s){
 if(!s)return 'Provider state unavailable';
 if(s.authRequired)return 'Provider sign-in required';
 if(s.providerActionRequired)return 'Provider requires owner action';
 if(s.pendingAttachment||s.mediaPending)return 'Provider attachment or media pending';
 if(String(s.composerText||'').trim())return 'Unsent draft retained';
 if(s.generating||['active','waiting'].includes(s.providerActivity?.state))return 'Provider still processing';
 if(['unknown','dormant'].includes(s.providerActivity?.state))return 'Provider activity not verified idle';
 if(!s.composer)return 'Provider composer unavailable';
 return null;
}
 // Never infer ownership of an uncertain turn from an idle blank composer.
 // Legacy Muse receipts carry the unique automation turn ID, not the prompt.
 // Require that exact marker on the latest user bubble and a durable route.
function receiptIdentity({key,service,registry,receipt,state}){
 const url=conversationUrl(service,state?.pageKey);
 if(!url||registry.foreign(service,url,key))return null;
 const mapped=registry.get(key,service),mark=fingerprint(state);
 if(!mark)return null;
 if(receipt.schema===2){
  if(receipt.service!==service||!payloadMatchesDigest(state,receipt.payloadHash)||receipt.baselineRoute&&receipt.baselineRoute!==url||mapped&&mapped.url!==url)return null;
  if(receipt.confirmed){if(receipt.confirmed.route!==url||receipt.confirmed.mark!==mark||receipt.confirmed.payloadHash!==receipt.payloadHash)return null;return {url,mark};}
  // An unconfirmed hash alone is not authorization; require the exact marker below.
 }else if(mapped?.pending?.jobId===receipt.jobId&&mapped.url===url&&mapped.mark===mark)return {url,mark};
 if(service!=='muse'||!/^[a-f0-9-]{36}$/.test(String(receipt.jobId)))return null;
 if(mapped&&mapped.url!==url)return null;
 const suffix='SYNERA TURN ID: '+receipt.jobId;
 const values=[state.userTextCanonical,state.userTextFull,state.userText].filter(v=>typeof v==='string'&&v.trim());
 if(!state.userCount||!values.some(v=>v.replace(/\r\n/g,'\n').trimEnd().split('\n').at(-1).trim()===suffix))return null;
 // Any other explicit marker in the latest user bubble is a conflicting turn.
 const marks=values.flatMap(v=>[...v.matchAll(/SYNERA TURN ID:\s*([a-f0-9-]{36})/gi)].map(m=>m[1]));
 if(!marks.length||marks.some(m=>m!==receipt.jobId))return null;
 return {url,mark};
}
async function restoreSession({manager,member,scope,adapter,journal,isBusy,locks,wait=ms=>new Promise(r=>setTimeout(r,ms))}){
 const id=member.id,key=id+'|'+scope;
 if(isBusy(id)||locks.has(id))throw Error('Anggota masih bekerja atau memulihkan sesi. Tunggu status akhir.');
 locks.add(id);
 try{
  const receipt=journal.get(key);
  const route=receipt&&receipt.schema===2?receiptRoute(receipt,member.service,manager.registry,key):null;const session=await manager.ensureBrowser(id,member.service,{scope,receiptRoute:route});
  // A cold view needs time to expose the real composer. Never reset a draft
  // or a provider job merely because the first probe cannot see it.
  await session.wake?.();
  let state=await adapter.readReply(session);
  if(!state.composer&&!state.authRequired&&!state.providerActionRequired&&!state.pendingAttachment&&!state.mediaPending&&!state.generating&&!String(state.composerText||'').trim()||state.providerActivity?.state==='dormant'){
   await adapter.waitForReady(session,{timeoutMs:20000});state=await adapter.readReply(session);
  }
  const reason=blockedReason(state);if(reason||isBusy(id))throw Error('Sesi belum aman dipulihkan: '+(reason||'Agent still busy')+'. Periksa chat asli; draf, lampiran dan pekerjaan aktif dipertahankan.');
  if(!session.roomContext?.key||session.roomContext.key!==key)throw Error('Identitas sesi tidak cocok.');
  if(member.service==='muse'&&!['idle','stopped'].includes(state.providerActivity?.state))throw Error('Sesi belum aman dipulihkan: Provider activity not verified idle.');
  if(receipt){
   const proof=receiptIdentity({key,service:member.service,registry:manager.registry,receipt,state});
   if(!proof)throw Error('Original turn identity unverified. Open the exact blocked task session and select its original conversation; journal retained. No message replayed.');
   await wait(750);
   const last=await adapter.readReply(session),next=receiptIdentity({key,service:member.service,registry:manager.registry,receipt,state:last}),current=journal.get(key);
   if(blockedReason(last)||member.service==='muse'&&!['idle','stopped'].includes(last.providerActivity?.state)||!next||next.url!==proof.url||next.mark!==proof.mark||isBusy(id)||current?.jobId!==receipt.jobId)throw Error('Original turn changed or provider not settled; journal retained.');
   state=last;
  }
  manager.registry.archiveContext(key,member.service,state);
  if(!manager.reset(id,scope,member.service))throw Error('Anggota masih bekerja.');
  journal.archive(key);return {ok:true};
 }finally{locks.delete(id)}
}
module.exports={restoreSession,receiptIdentity};
