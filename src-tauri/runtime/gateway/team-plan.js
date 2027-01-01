'use strict';
// Commander-style delegation, adapted to SYNERA's existing bounded local
// executor. The reviewer can propose sub-tasks, never filesystem operations.
// Only selected workers and original owner scope are accepted.
const {randomUUID}=require('crypto');
const cap=(s,n)=>String(s||'').trim().slice(0,n);
function planPrompt(job,nonce){
 const workers=job.workers.map(w=>{const m=job.members.find(x=>x.name===w.name);return {member:w.name,role:m?.role||'Developer',skills:Array.isArray(m?.skillCapabilities)?m.skillCapabilities.slice(0,12):[]};});
 return ['SYNERA TEAM COMMANDER. Plan only; do NOT modify files or run commands.',
  'Owner task: '+job.task,'Workspace: selected local project (use project-relative names, no absolute paths)','Allowed mode: '+job.mode,
  'Workers (assign each exactly once): '+JSON.stringify(workers),
  'Divide the original task into separate concrete role-specific assignments that run IN PARALLEL: each worker owns distinct files/areas so they never collide, and only a part that truly needs another member result waits for it. Implementers by role work at the same time (for example frontend and backend together), then the integrator/DevOps role merges and tests on localhost when a preview is approved, then QA roles check functionally and visually and return concrete defects to the owning worker by @name. Address each handover only to the named next member; everyone else stays standby and does not reply. For simple work, assign one implementer and other workers meaningful read-only inspection/integration checks. Do not invent extra requirements or expand the selected folder. Reviewer '+job.reviewer+' independently reviews the merged result after all parts finish.',
  'Return only one JSON object: {"nonce":"'+nonce+'","assignments":[{"member":"EXACT NAME","task":"specific role task naming the distinct files this member owns","acceptance":"concrete evidence","dependsOn":[],"mode":"'+(job.mode==='read-only'?'read-only':job.mode+' or read-only')+'"}]}. dependsOn lists exact member names whose finished result this part truly needs; leave it empty for independent parallel work. Use read-only for inspection, otherwise the original allowed mode. No tools, code, or prose outside JSON.'].join('\n');
}
function parsePlan(text,job,nonce){
 const cleaned=String(text||'').trim().replace(/^\x60{3}(?:json)?\s*/i,'').replace(/\s*\x60{3}$/,'');
 const obj=JSON.parse(cleaned);
 if(obj?.nonce!==nonce||!Array.isArray(obj.assignments)||obj.assignments.length!==job.workers.length)throw Error('Rencana tidak cocok dengan roster.');
 const names=new Set(job.workers.map(w=>w.name)),seen=new Set(),result=[];
 for(const item of obj.assignments){
  const name=item?.member,task=cap(item?.task,1600),acceptance=cap(item?.acceptance,700),mode=item?.mode;
  if(!names.has(name)||seen.has(name)||!task||!acceptance||!['read-only',job.mode].includes(mode))throw Error('Penugasan, anggota, atau izin tidak valid.');
  const deps=item.dependsOn??[];if(!Array.isArray(deps)||deps.some(x=>!names.has(x)||x===name))throw Error('Dependensi tidak valid.');const dependsOn=[...new Set(deps)];seen.add(name);result.push({name,task,acceptance,mode,dependsOn});
 }
 const remaining=new Map(result.map(a=>[a.name,a])),done=new Set();while(remaining.size){const ready=[...remaining.values()].filter(a=>a.dependsOn.every(d=>done.has(d)));if(!ready.length)throw Error('Dependensi melingkar.');for(const a of ready){done.add(a.name);remaining.delete(a.name);}}return result.sort((a,b)=>Number(a.mode==='read-only')-Number(b.mode==='read-only'));
}
function fallbackPlan(job){
 return job.workers.map(w=>{
  const m=job.members.find(x=>x.name===w.name),role=cap(m?.role||'Developer',160);
  return {name:w.name,mode:job.mode,dependsOn:[],task:'Kerja barengan dengan anggota lain (paralel, bukan giliran). Ambil bagian yang sesuai peran '+role+' dari tugas pemilik. Baca struktur dan laporan anggota sebelumnya; kerjakan file/bagian milikmu sendiri agar tidak tabrakan dengan rekan yang bekerja bersamaan; jangan mengulangi atau menimpa hasil rekan. Jika tidak ada perubahan yang relevan untuk peranmu, lakukan pemeriksaan nyata dan laporkan tanpa mengubah file.',acceptance:'Bukti alat lokal dan laporan bagian '+role+' yang relevan dengan tujuan pemilik.'};
 });
}
async function makePlan(job,send,shouldStop=()=>false){
 const leader=job.members.find(m=>m.name===(job.orchestrator||job.reviewer));let problem=null;
 try{
  for(let attempt=0;attempt<3;attempt++){
   if(shouldStop())throw Error('Planning paused by owner');
   const nonce=randomUUID();
   const correction=attempt?'\nFORMAT CORRECTION '+attempt+'/2. Previous verified response was rejected: '+String(problem?.message||problem).slice(0,240)+'. No assignment was applied. Return a NEW valid JSON object with the CURRENT nonce, exact roster, short plain-text task and acceptance, allowed mode, and exact dependencies. Use project-relative names, not absolute paths or backslashes. No tools or markdown.':'';
   const reply=await send(leader,planPrompt(job,nonce)+correction,[]);
   if(shouldStop())throw Error('Planning paused by owner');
   if(!reply?.ok)throw Error(reply?.error||reply?.code||'Planner tidak merespons.');
   try{return {source:'commander',assignments:parsePlan(reply.text,job,nonce)};}catch(e){problem=e;}
  }
  throw problem||Error('Invalid plan');
 }catch(e){if(job.orchestrator||shouldStop())throw Error('Rencana Master Orchestrator belum terverifikasi: '+String(e.message||e));return {source:'role-fallback',assignments:fallbackPlan(job)};}
}
module.exports={planPrompt,parsePlan,fallbackPlan,makePlan};
