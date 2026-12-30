'use strict';
// Does another room still hold this account? An actively running task always
// does. A settled paused/blocked checkpoint cannot send anything, so it only
// holds a member whose own send in that task is still unresolved. Unreadable
// evidence counts as held; no receipt or checkpoint is changed here.
const {busyJob}=require('./rooms');
const clean=id=>String(id).replace(/[^a-z0-9-]/gi,'');
const within=(key,prefix)=>key===prefix||key.startsWith(prefix+'-');
function heldElsewhere({id,engine,works,memberIdOf,manager,journal}){
 try{
  for(const [room,w] of works){
   if(w===engine)continue;
   const j=w.status(),members=w.job?.members||j?.members;
   if(!busyJob(j)||!members?.some(m=>memberIdOf(m)===id))continue;
   const jobId=w.job?.id||j.id;
   if(w.running||j.running||j.status==='running'||!jobId)return true;
   const prefix=id+'|task-'+room+'-'+clean(jobId);
   if(journal.keys().some(k=>within(k,prefix)))return true;
   if([...manager.registry.records].some(([k,v])=>within(k,prefix)&&v.pending))return true;
   if([...manager.transportStates].some(([k,v])=>within(k,prefix)&&(v?.uncertain||v?.draftPending)))return true;
  }
  return false;
 }catch{return true;}
}
module.exports={heldElsewhere};
