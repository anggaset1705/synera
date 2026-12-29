'use strict';
const {conversationUrl,fingerprint}=require('./conversations');
const {protectedState}=require('./session-wake');
function settledConfirmedTurn({service,mapped,receipt,state,foreign=false}){
 if(!mapped?.pending||!receipt?.jobId||mapped.pending.jobId!==receipt.jobId||foreign||!state?.composer||protectedState(state))return false;
 if(service==='muse'&&!['idle','stopped'].includes(state.providerActivity?.state))return false;
 return conversationUrl(service,state.pageKey)===mapped.url&&Number(state.userCount)===Number(mapped.pending.userCount)&&fingerprint(state)===mapped.mark;
}
async function canRestartConfirmedTask({member,scope,manager,journal,busy=()=>false,adapterFor}){
 const key=member.accountId+'|'+scope;
 if(busy(member.accountId))return false;
 const receipt=journal.get(key),mapped=manager.registry.get(key,member.service);
 if(!receipt||!mapped?.pending||mapped.pending.jobId!==receipt.jobId)return false;
 // Only the mapped existing test/work conversation is inspected, not refreshed
 // or resubmitted. Uncertain receipt remains intact.
 const session=await manager.ensureBrowser(member.accountId,member.service,{scope,label:'Task recovery'});
 const state=await adapterFor(member.service).readReply(session);
 return !busy(member.accountId)&&settledConfirmedTurn({service:member.service,mapped,receipt,state,foreign:manager.registry.foreign(member.service,state.pageKey,key)});
}
module.exports={settledConfirmedTurn,canRestartConfirmedTask};
