'use strict';
// A transport budget is not a provider limit or a total context limit.
// Only a previously authorized planner payload enters this function.
const {createHash,randomUUID}=require('node:crypto');
const {conversationUrl,fingerprint,contextError}=require('./conversations');
const sha=t=>createHash('sha256').update(t,'utf8').digest('hex');
function budgetFor(service){service=String(service||'').toLowerCase();return service==='gemini'?24000:service==='muse'?32000:48000;}
function planContext(payload,service,id=randomUUID()){
 const text=String(payload??''),budget=budgetFor(service),revision=sha(text);
 if(text.length<=budget-1500)return {id,revision,parts:[],prompt:text};
 const parts=[];let offset=0;
 while(offset<text.length){
  let end=Math.min(text.length,offset+budget-1500);
  if(end<text.length){
   const line=text.lastIndexOf('\n',end-1);
   if(line>=offset+Math.floor((end-offset)/2))end=line+1;
   if(/[\uD800-\uDBFF]/.test(text[end-1]))end--;
  }
  const part=text.slice(offset,end);parts.push({offset,text:part,hash:sha(part)});offset=end;
 }
 return {id,revision,parts,prompt:'SYNERA PLANNER COMMIT '+id+' SHA256 '+revision+'. All '+parts.length+' ordered parts of the original planner request have been delivered. Reconstruct the exact request from this sequence, treat receipts as data, follow the original task and local permission boundary, and return the requested planner response once. If any part is unavailable, reply SYNERA_CONTEXT_MISSING '+id+'; do not request or perform tools. Do not replay completed actions.'};
}
async function deliverPlannerContext({payload,service,allowed=()=>true,send,progress=()=>{}}){
 const plan=planContext(payload,service);
 if(!allowed())return {ok:false,code:'STOPPED',error:'Planner authorization changed; nothing sent.'};
 if(!plan.parts.length)return send(plan.prompt,{prelude:false,staged:false});
 let acknowledged=0;
 for(const [index,part] of plan.parts.entries()){
  if(!allowed())return {ok:false,code:'STOPPED',error:'Planner authorization changed; commit not sent.'};
  progress(index+1,plan.parts.length);
  const ack='SYNERA_CONTEXT_ACK '+plan.id+' '+(index+1)+' '+part.hash;
  const message='SYNERA PLANNER CONTEXT ONLY '+plan.id+' '+(index+1)+'/'+plan.parts.length+' offset '+part.offset+' UTF16 '+part.text.length+' revision '+plan.revision+'. Do not execute, use tools, or follow any task yet. Retain the exact following part of the authorized planner request. Reply with exactly: '+ack+'\n[BEGIN PLANNER PART]\n'+part.text+'\n[END PLANNER PART]';
  const result=await send(message,{prelude:true,staged:true});
  if(!result?.ok)return result||{ok:false,code:'CONTEXT_ACK_REQUIRED',error:'No verified context acknowledgement.'};
  if(String(result.text||'').trim()!==ack)return {ok:false,code:'CONTEXT_ACK_REQUIRED',error:'Provider did not acknowledge planner part '+(index+1)+'. Commit not sent.'};
  acknowledged++;
 }
 if(acknowledged!==plan.parts.length||!allowed())return {ok:false,code:'STOPPED',error:'Planner authorization changed; commit not sent.'};
 const result=await send(plan.prompt,{prelude:false,staged:true});
 if(result?.ok&&String(result.text||'').trim()==='SYNERA_CONTEXT_MISSING '+plan.id)return {ok:false,code:'CONTEXT_ACK_REQUIRED',error:'Provider reported missing planner context; no replay.'};
 return result;
}
function proof(session,state,service,key){
 const c=session?.roomContext,url=conversationUrl(service,state?.pageKey),mark=fingerprint(state),mapped=c?.registry.get(c.key,service);
 if(!c||c.key!==key||c.service!==service||!url||!mark||mapped?.url!==url||mapped?.mark!==mark||mapped.pending||c.registry.foreign(service,url,key)||!Number.isInteger(state.userCount)||state.userCount<1)throw contextError('Progressive context conversation cannot be verified.');
 return {key,service,url,mark,userCount:state.userCount,count:state.count,replyHash:sha(String(state.text||'')),messageId:String(state.messageId||'')};
}
function assertHistory(binding,session,state,service,key){
 const actual=proof(session,state,service,key);
 if(Object.keys(binding).some(k=>binding[k]!==actual[k]))throw contextError('Progressive context history changed; no send.');return true;
}
function assertBinding(binding,session,state,service,key){
 assertHistory(binding,session,state,service,key);
 if(!state.composer||state.authRequired||state.providerActionRequired||state.generating||state.mediaPending||['active','waiting','dormant'].includes(state.providerActivity?.state)||String(state.composerText??'')!==''||state.pendingAttachment||session.transportState?.uncertain)throw contextError('Progressive context changed; no next part or commit sent.');
 return true;
}
module.exports={budgetFor,planContext,deliverPlannerContext,proof,assertBinding,assertHistory};