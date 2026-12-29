'use strict';
const {randomUUID}=require('node:crypto');
// Only isolated jobs opt in. The handshake is a new harmless turn, not a replay.
// One cold Muse initialization at a time; established work turns remain parallel.
function createSessionGate(send,{enabled=true,onEvent=()=>{},shouldStop=()=>false}={}){
 const ready=new Set(),pending=new Map();let tail=Promise.resolve();
 const key=m=>String(m.accountId||m.id||m.name);
 async function prepare(member,meta={}){
  if(!enabled||!['muse','gemini'].includes(member.service))return;
  const k=key(member)+'|'+String(meta.reviewAttempt||meta.taskAttempt||'');if(ready.has(k))return;if(pending.has(k))return pending.get(k);
  const p=tail.catch(()=>{}).then(async()=>{
   if(shouldStop())throw Object.assign(Error('Stopped before session initialization'),{code:'STOPPED_SAFE'});
   const nonce='SYNERA_READY_'+randomUUID().replace(/-/g,'');
   onEvent(member,'starting');
   const r=await send(member,'Session initialization only. Do not start any work or use tools. Reply with exactly this token and nothing else: '+nonce,{phase:'bootstrap',reviewAttempt:meta.reviewAttempt,taskAttempt:meta.taskAttempt});
   if(!r?.ok)throw Object.assign(Error('Session initialization not verified: '+String(r?.code||'UNKNOWN')), {code:r?.code||'UNKNOWN'});
   if(String(r.text||'').trim().replace(/^`|`$/g,'')!==nonce)throw Object.assign(Error('Session acknowledgement format invalid'),{code:'BOOTSTRAP_INVALID'});
   ready.add(k);onEvent(member,'ready');
  });
  tail=p.catch(()=>{});pending.set(k,p);try{await p}finally{pending.delete(k)}
 }
 const dispatch=async(member,prompt,meta={})=>{await prepare(member,meta);if(shouldStop())throw Object.assign(Error('Stopped before task request'),{code:'STOPPED_SAFE'});return send(member,prompt,meta)};
 dispatch.prepare=prepare;return dispatch;
}
module.exports={createSessionGate};