'use strict';
const fs=require('fs'),path=require('path'),{randomUUID}=require('crypto'),{createAdapter}=require('./gateway/adapters');
module.exports=async({send,root,roster,manager})=>{
 const file=path.join(root,'lifecycle-live-097.json'),report={started:new Date().toISOString(),results:[],samples:[],finished:null};
 const save=()=>fs.writeFileSync(file,JSON.stringify(report,null,2)),wait=ms=>new Promise(r=>setTimeout(r,ms));save();
 const record=async(name,fn)=>{const r={name,ok:false,start:new Date().toISOString()};report.results.push(r);save();try{Object.assign(r,await fn())}catch(e){r.error=String(e.message||e).slice(0,300)}finally{r.end=new Date().toISOString();save()}};
 await Promise.all(roster.map(m=>record('Greeting '+m.name,async()=>{const scope='task-097-greeting-'+randomUUID().replace(/-/g,''),r=await send(m,'Selamat pagi. Balas satu kalimat sapaan natural. Ini uji komunikasi.', 'qa-greeting-097',true,[],scope,{fixedModel:true,replyTimeoutMs:90000});return {ok:!!r.ok&&!!String(r.text||'').trim(),chars:String(r.text||'').length,code:r.code,error:r.error}})));
 const m=roster.find(x=>x.service==='muse');
 await record('Muse tool activity with initial answer',async()=>{
  const scope='task-097-live-'+randomUUID().replace(/-/g,''),session=await manager.ensureBrowser(m.accountId,m.service,{scope,label:'SYNERA lifecycle test'}),adapter=createAdapter(m.service);
  let settled=false,result,early=false,activitySeen=false,lastState;
  const pending=send(m,'Ini pengujian singkat fitur aktivitas. Balas pengantar singkat, lalu gunakan browser bawaan Muse untuk membuka https://example.com dan membaca judul halaman. Jangan gunakan komputer lokal, jangan login, jangan mengubah data. Setelah selesai laporkan judul.', 'qa-lifecycle-097',true,[],scope,{fixedModel:true,replyTimeoutMs:120000}).then(r=>{result=r;settled=true;report.returnedAt=new Date().toISOString();save()});
  while(!settled){
   try{const s=await adapter.readReply(session);lastState=s.providerActivity?.state||'missing';const active=['active','waiting'].includes(lastState);
    if(active)activitySeen=true;if(active&&!s.generating&&String(s.text||'').trim())early=true;
    report.samples.push({at:new Date().toISOString(),activity:lastState,generating:!!s.generating,replyChars:String(s.text||'').length,count:s.count,userCount:s.userCount});save()
   }catch{}
   if(!settled)await wait(1000);
  }
  await pending;const end=await adapter.readReply(session).catch(()=>null);
  return {ok:!!result?.ok&&activitySeen&&early&&end?.providerActivity?.state==='idle',providerReplyOk:!!result?.ok,activitySeen,earlyReplyWhileActive:early,activityAtReturn:end?.providerActivity?.state,lastSample:lastState,replyChars:String(result?.text||'').length,displayChars:String(result?.displayText||'').length,code:result?.code,error:result?.error};
 });
 report.finished=new Date().toISOString();save();
};