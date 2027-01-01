'use strict';
// Standby agents are explicitly admitted at the start of a group task.
// Never treat an unrelated role, reviewer, master, or other group as a backup.
const fs=require('fs/promises');
const {safePath,hash}=require('./workspace');
const id=m=>String(m?.accountId||m?.id||'');
const service=m=>String(m?.service||'').trim().toLowerCase();
const same=(a,b)=>!!id(a)&&id(a)===id(b)&&a.name===b.name&&service(a)===service(b)&&role(a)===role(b);
function role(m){
 const r=String(m?.role||'').toLowerCase().trim().replace(/\s+/g,' ');
 if(/\b(?:master|orchestrator|qa|review|tester|quality|devops|design|desain|designer|ui|ux|security)\b/.test(r))return null;
 const front=/\b(?:front[- ]?end|fronted)\b/.test(r),back=/\b(?:back[- ]?end|backned|backed)\b/.test(r);
 if(front&&back)return null;
 if(front)return 'frontend';if(back)return 'backend';
 if(/\bfull[- ]?stack\b/.test(r))return 'fullstack';
 if(/^(?:software |web )?(?:developer|programmer|engineer)$/.test(r))return r;
 return null;
}
function partitionDevelopment(members,{enabled=false}={}){
 const active=[],standby=[];
 if(!enabled||!Array.isArray(members)||members.filter(m=>service(m)==='muse'&&/\bmaster\s+orchestrator\b/i.test(m.role||'')).length!==1)return {active:members||[],standby};
 if(new Set(members.map(id)).size!==members.length||members.some(m=>!id(m))||new Set(members.map(m=>m.name.toLowerCase())).size!==members.length)return {active:members,standby};
 for(const m of members){
  const original=active.find(a=>role(a)&&role(a)===role(m)&&service(a)!==service(m));
  if(original&&m.connected===true)standby.push(m);else active.push(m);
 }
 const distinctReview=active.length===2||active.some(m=>/devops|qa|review|tester|quality/i.test(m.role||''));return active.length>=2&&distinctReview?{active,standby}:{active:members,standby:[]};
}
function candidates(job,w){
 if(!job?.failover?.allowed||!w||w.status!=='blocked'||w.providerCode!=='QUOTA_LIMIT'||w.failoverSettled!==true||w.replacement||!w.taskId||!job.plan)return [];
 if(job.solo||job.directed||job.freeTerminal||job.autoGit||job.commit||job.safetyPolicy!=='shared-root-serial-write'||!['development','files','read-only'].includes(job.mode))return [];
 const old=job.members.find(m=>m.name===w.name);
 if(!old||!role(old)||!id(old)||[job.orchestrator,job.reviewer].includes(old.name))return [];
 const used=new Set(job.members.map(id)),names=new Set(job.members.map(m=>m.name.toLowerCase()));
 for(const h of job.failover.history||[]){used.add(h.from.accountId);used.add(h.to.accountId);names.add(h.from.name.toLowerCase());}
 return (job.failover.standby||[]).filter(m=>id(m)&&m.name&&role(m)===role(old)&&service(m)!==service(old)&&!used.has(id(m))&&!names.has(m.name.toLowerCase()));
}
async function verifiedFiles(job){
 if(!Array.isArray(job.changed)||job.changed.length>100)throw Error('Too many or missing checkpoint files');
 const out=[];
 for(const rel of job.changed){
  const proof=[...job.evidence].reverse().find(e=>e.op==='write'&&e.path===rel&&e.ok&&e.hash);
  if(!proof)throw Error('Missing verified file receipt: '+rel);
  const p=await safePath(job.root,rel),stat=await fs.stat(p);
  if(!stat.isFile()||stat.size>180000)throw Error('Invalid checkpoint file: '+rel);
  const actual=hash(await fs.readFile(p));if(actual!==proof.hash)throw Error('Checkpoint file changed: '+rel);
  out.push({path:rel,hash:actual});
 }
 return out;
}
const actor=m=>({accountId:id(m),name:m.name,service:service(m),role:m.role});
function replaceWorker(job,w,next,known){
 const previous=job.members.find(m=>m.name===w.name);
 if(!previous||!candidates(job,w).some(m=>same(m,next)))throw Error('Standby candidate no longer eligible');
 const old=w.name,record={taskId:w.taskId,from:actor(previous),to:actor(next),code:w.providerCode,at:new Date().toISOString(),known,ownFiles:known.filter(f=>job.evidence.some(e=>e.name===old&&!e.reviewer&&e.op==='write'&&e.ok&&e.hash&&e.path===f.path)),previousReport:String(w.report||'').slice(0,1200)};
 // One attempt per stable task ID. Keep original evidence and graph.
 job.failover.history.push(record);job.members=job.members.map(m=>m===previous?next:m);
 for(const x of job.workers)x.dependsOn=(x.dependsOn||[]).map(n=>n===old?next.name:n);
 for(const a of job.plan.assignments||[]){if(a.name===old)a.name=next.name;a.dependsOn=(a.dependsOn||[]).map(n=>n===old?next.name:n);}
 Object.assign(w,{name:next.name,replacement:record,status:'pending',rounds:0,failures:0,quota:false,quotaNotified:false,providerCode:null,failoverSettled:false,startedAt:null,finishedAt:null,files:[],context:''});
 return record;
}
function sourceQuotaSettled({service,state,mapped,foreign=false}){
 const {conversationUrl,fingerprint,blank}=require('./conversations');
 if(!state||state.quotaLimited!==true||foreign||mapped?.pending||state.authRequired||state.providerActionRequired||state.generating||state.mediaPending||state.pendingAttachment||String(state.composerText||'').trim())return false;
 if(service==='muse'&&!['idle','stopped'].includes(state.providerActivity?.state))return false;
 if(['active','waiting','unknown','dormant'].includes(state.providerActivity?.state))return false;
 if(mapped)return conversationUrl(service,state.pageKey)===mapped.url&&fingerprint(state)===mapped.mark;const fresh={muse:'https://muse.ai/thread/new',gemini:'https://gemini.google.com/app',chatgpt:'https://chatgpt.com/',claude:'https://claude.ai/new'};return state.pageKey===fresh[service]&&blank(state);
}
function authorizeRoomReplacement({job,worker,from,to,stage,room,roster,enabled,root,revision,blockedRoom,permits,accountBusy,scopeClear}){
 try{
  if(!enabled||blockedRoom||!require('./rooms').isGroupRoom(room)||!job?.failover?.allowed||job.status!=='running'||job.phase!=='work'||!worker||!role(from)||role(from)!==role(to)||service(from)===service(to))return false;
  if(!root||require('path').relative(root,job.root)!==''||!Number.isInteger(job.failover.designRevision)||revision!==job.failover.designRevision)return false;
  if(!job.failover.standby.some(m=>same(m,to)))return false;
  if(stage==='admit'){if(!candidates(job,worker).some(m=>same(m,to)))return false;}
  else if(!['continue','queued','sending','click'].includes(stage)||worker.name!==to.name||!same(worker.replacement?.from,from)||!same(worker.replacement?.to,to))return false;
  if(!Array.isArray(roster)||!roster.some(m=>m.connected===true&&same(m,from))||!roster.some(m=>m.connected===true&&same(m,to)))return false;
  return permits(from,to)===true&&!accountBusy(from,false,stage)&&!accountBusy(to,true,stage)&&scopeClear(from,false,stage)===true&&scopeClear(to,true,stage)===true;
 }catch{return false;}
}
module.exports={role,same,partitionDevelopment,candidates,verifiedFiles,replaceWorker,id,service,authorizeRoomReplacement,sourceQuotaSettled};