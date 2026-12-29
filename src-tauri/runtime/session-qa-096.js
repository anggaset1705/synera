'use strict';
const fs=require('fs'),path=require('path'),{randomUUID}=require('crypto'),{chatScope}=require('./gateway/rooms'),{planRelayWave}=require('./gateway/routing');
module.exports=async({send,root,roster,manager})=>{
 const file=path.join(root,'session-qa-096.json'),report={started:new Date().toISOString(),results:[],finished:null};
 const save=()=>fs.writeFileSync(file,JSON.stringify(report,null,2));
 const record=async(name,fn)=>{const t={name,started:new Date().toISOString(),ok:false};report.results.push(t);save();try{Object.assign(t,await fn())}catch(e){t.error=String(e.message||e).slice(0,320)}finally{t.finished=new Date().toISOString();save()}};
 const opts={fixedModel:true,replyTimeoutMs:90000},dmRoom='qa-session-'+randomUUID(),group='group:'+randomUUID();
 const call=(member,prompt,room)=>send(member,prompt,room,true,[],chatScope(room),opts);
 const checkRoute=(member,room)=>{
  const key=member.accountId+'|'+chatScope(room),reg=manager.registry.get(key,member.service),rec=manager.windows.get(key);
  return !!(reg?.url&&!reg.pending&&rec&&!rec.win.isDestroyed()&&rec.roomContext.key===key);
 };
 await Promise.all(roster.map(member=>record('DM '+member.name,async()=>{
  const a=await call(member,'Selamat pagi, ini uji komunikasi SYNERA. Balas satu kalimat sapaan saja.',dmRoom);
  const first=checkRoute(member,dmRoom);
  if(!a.ok||!first)return {ok:false,code:a.code,error:a.error,first};
  const b=await call(member,'Terima kasih. Balas singkat tanpa menggunakan alat.',dmRoom);
  return {ok:!!b.ok&&checkRoute(member,dmRoom),first,followup:!!b.ok,code:b.code,error:b.error,chars:String(b.text||'').length};
 })));
 const muse=roster.find(x=>x.service==='muse'),gemini=roster.find(x=>x.service==='gemini');
 if(muse&&gemini&&report.results.every(r=>r.ok))await record('Group Muse to Gemini',async()=>{
  const r=await call(muse,'Ini uji komunikasi grup. Jawab hanya satu pesan singkat kepada @'+gemini.name+' untuk meminta konfirmasi bahwa pesan grup diterima. Awali jawaban dengan @'+gemini.name+'.',group);
  if(!r.ok)return {ok:false,code:r.code,error:r.error};
  const jobs=planRelayWave([r],roster.map(x=>({...x,id:x.accountId})),new Set());
  const j=jobs.find(x=>x.dest.id===gemini.accountId);
  if(!j)return {ok:false,error:'Provider reply contained no directed handoff'};
  const b=await call(gemini,j.messages.map(m=>'Pesan dari '+m.sender+' untuk '+gemini.name+':\n'+m.text).join('\n\n'),group);
  const mr=manager.registry.get(muse.accountId+'|'+chatScope(group),muse.service),md=manager.registry.get(muse.accountId+'|'+chatScope(dmRoom),muse.service);
  const gr=manager.registry.get(gemini.accountId+'|'+chatScope(group),gemini.service),gd=manager.registry.get(gemini.accountId+'|'+chatScope(dmRoom),gemini.service);
  const separated=!!(mr?.url&&md?.url&&gr?.url&&gd?.url&&mr.url!==md.url&&gr.url!==gd.url);
  return {ok:!!b.ok&&separated&&checkRoute(muse,group)&&checkRoute(gemini,group),relay:!!b.ok,separated,code:b.code,error:b.error};
 });
 report.finished=new Date().toISOString();save();
};