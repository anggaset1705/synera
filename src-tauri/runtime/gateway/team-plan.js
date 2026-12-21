'use strict';
// Commander-style delegation, adapted to SYNERA's existing bounded local
// executor. The reviewer can propose sub-tasks, never filesystem operations.
// Only selected workers and original owner scope are accepted.
const {randomUUID}=require('crypto');
const cap=(s,n)=>String(s||'').trim().slice(0,n);
function planPrompt(job,nonce){
 const workers=job.workers.map(w=>{const m=job.members.find(x=>x.name===w.name);return {member:w.name,role:m?.role||'Developer'};});
 return ['SYNERA TEAM COMMANDER. Plan only; do NOT modify files or run commands.',
  'Owner task: '+job.task,'Workspace: '+job.root,'Allowed mode: '+job.mode,
  'Workers (assign each exactly once): '+JSON.stringify(workers),
  'Divide the original task into separate concrete role-specific assignments. For simple work, assign one implementer and other workers meaningful read-only inspection/integration checks. Do not invent extra requirements or expand the selected folder. Workers execute sequentially and receive previous verified reports. Reviewer '+job.reviewer+' independently reviews the result.',
  'Return only one JSON object: {"nonce":"'+nonce+'","assignments":[{"member":"EXACT NAME","task":"specific role task","acceptance":"concrete evidence","mode":"'+(job.mode==='read-only'?'read-only':job.mode+' or read-only')+'"}]}. Use read-only for inspection, otherwise the original allowed mode. No tools, code, or prose outside JSON.'].join('\n');
}
function parsePlan(text,job,nonce){
 const cleaned=String(text||'').trim().replace(/^\x60{3}(?:json)?\s*/i,'').replace(/\s*\x60{3}$/,'');
 const obj=JSON.parse(cleaned);
 if(obj?.nonce!==nonce||!Array.isArray(obj.assignments)||obj.assignments.length!==job.workers.length)throw Error('Rencana tidak cocok dengan roster.');
 const names=new Set(job.workers.map(w=>w.name)),seen=new Set(),result=[];
 for(const item of obj.assignments){
  const name=item?.member,task=cap(item?.task,1600),acceptance=cap(item?.acceptance,700),mode=item?.mode;
  if(!names.has(name)||seen.has(name)||!task||!acceptance||!['read-only',job.mode].includes(mode))throw Error('Penugasan, anggota, atau izin tidak valid.');
  seen.add(name);result.push({name,task,acceptance,mode});
 }
 return result.sort((a,b)=>Number(a.mode==='read-only')-Number(b.mode==='read-only'));
}
function fallbackPlan(job){
 return job.workers.map(w=>{
  const m=job.members.find(x=>x.name===w.name),role=cap(m?.role||'Developer',160);
  return {name:w.name,mode:job.mode,task:'Ambil bagian yang sesuai peran '+role+' dari tugas pemilik. Baca struktur dan laporan anggota sebelumnya; jangan mengulangi atau menimpa hasil yang sudah benar. Jika tidak ada perubahan yang relevan untuk peranmu, lakukan pemeriksaan nyata dan laporkan tanpa mengubah file.',acceptance:'Bukti alat lokal dan laporan bagian '+role+' yang relevan dengan tujuan pemilik.'};
 });
}
async function makePlan(job,send){
 const nonce=randomUUID(),leader=job.members.find(m=>m.name===job.reviewer);
 try{const reply=await send(leader,planPrompt(job,nonce),[]);if(!reply?.ok)throw Error('Planner tidak merespons.');return {source:'commander',assignments:parsePlan(reply.text,job,nonce)};}
 catch{return {source:'role-fallback',assignments:fallbackPlan(job)};}
}
module.exports={planPrompt,parsePlan,fallbackPlan,makePlan};
