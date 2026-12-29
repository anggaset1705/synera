'use strict';
const fs=require('fs'),path=require('path'),{randomUUID}=require('crypto'),{createAdapter}=require('./gateway/adapters'),{conversationUrl}=require('./gateway/conversations'),{chatScope}=require('./gateway/rooms'),{planRelayWave}=require('./gateway/routing'),{protectedState}=require('./gateway/session-wake');
module.exports=async({send,root,roster,manager})=>{
const file=path.join(root,'wake-live-099.json'),report={started:new Date().toISOString(),results:[],peakBusy:0,group:null,finished:null};
const save=()=>fs.writeFileSync(file,JSON.stringify(report,null,2)),wait=ms=>new Promise(r=>setTimeout(r,ms)),opts={fixedModel:true,replyTimeoutMs:90000};
const timer=setInterval(()=>{report.peakBusy=Math.max(report.peakBusy,manager.busy.size)},200);
const label='qa-wake-'+randomUUID().replace(/-/g,'');
save();
try{
 const rounds=roster.map(m=>({m,scope:'task-'+label+'-'+m.accountId.slice(2,10),row:{name:m.name,service:m.service,initial:false,slept:false,wake:false,ok:false,started:new Date().toISOString()}}));
 report.results=rounds.map(x=>x.row);save();
 await Promise.all(rounds.map(async({m,scope,row})=>{
  const key=m.accountId+'|'+scope,call=prompt=>send(m,prompt,m.dmRoom,true,[],scope,opts);
  try{
   const first=await call('Selamat pagi. Ini pengujian komunikasi SYNERA pada percakapan uji terpisah. Balas satu kalimat sapaan natural saja.');
   const mapped=manager.registry.get(key,m.service),old=manager.windows.get(key);
   row.initial=!!first.ok&&!!mapped?.url&&!mapped.pending&&!!old;row.initialCode=first.code||null;row.initialEnded=new Date().toISOString();save();
   if(!row.initial){row.error=first.error||'Mapping not verified';return;}
   const session=await manager.ensureBrowser(m.accountId,m.service,{scope}),state=await createAdapter(m.service).readReply(session);
   if(protectedState(state)||!state.composer||(m.service==='muse'&&state.providerActivity?.state!=='idle'))throw Error('QA session not verifiably idle');
   row.slept=manager.sleepBrowser(m.accountId,scope)&&!manager.windows.has(key);save();if(!row.slept)throw Error('QA sleep failed');
   row.oldDestroyed=old.win.isDestroyed();
   await wait(2000);
   row.wakeStarted=new Date().toISOString();save();
   const next=await call('Terima kasih. Ini uji bangun otomatis SYNERA setelah WebView ditutup. Balas singkat dan natural tanpa alat.');
   const after=manager.registry.get(key,m.service),rec=manager.windows.get(key);
   row.wake=!!next.ok&&!!after?.url&&!after.pending&&!!rec&&rec!==old&&!rec.win.isVisible();
   row.sameConversation=after?.url===mapped.url;
   row.wakeCode=next.code||null;row.ok=row.initial&&row.slept&&row.oldDestroyed&&row.wake&&row.sameConversation;
   if(!row.ok)row.error=next.error||'Wake/session identity not verified';
  }catch(e){row.error=String(e.message||e).slice(0,250)}
  finally{row.finished=new Date().toISOString();save();}
 }));
 // Real cross-provider directed handoff, isolated group thread; no change to
 // any existing group or project. Only run if both selected members worked.
 const source=rounds.find(x=>x.m.service==='muse'&&x.row.ok&&x.m.name!=='Asisten'),dest=rounds.find(x=>x.m.service==='gemini'&&x.row.ok);
 if(source&&dest){
  const g='group:'+randomUUID(),a=source.m,b=dest.m,group={ok:false,started:new Date().toISOString()};report.group=group;save();
  try{
   const gScope=chatScope(g);
   const reply=await send(a,'Ini percakapan uji grup SYNERA. Balas hanya satu pesan singkat yang dimulai dengan @'+b.name+' untuk meminta konfirmasi bahwa pesan grup diterima. Jangan gunakan alat.',g,true,[],gScope,opts);
   const members=roster.map(m=>({...m,id:m.accountId})),edges=new Set(),jobs=planRelayWave([reply],members,edges);
   const j=jobs.find(x=>x.dest.id===b.accountId);
   if(!reply.ok||!j)throw Error(reply.error||'No directed handoff');
   const answer=await send(b,j.messages.map(m=>'Pesan dari '+m.sender+' untuk '+b.name+':\n'+m.text).join('\n\n'),g,true,[],gScope,opts);
   const aGroup=manager.registry.get(a.accountId+'|'+gScope,a.service),aDm=manager.registry.get(a.accountId+'|'+source.scope,a.service),bGroup=manager.registry.get(b.accountId+'|'+gScope,b.service),bDm=manager.registry.get(b.accountId+'|'+dest.scope,b.service);
   group.separated=!!(aGroup?.url&&aDm?.url&&bGroup?.url&&bDm?.url&&aGroup.url!==aDm.url&&bGroup.url!==bDm.url);
   group.ok=!!answer.ok&&group.separated;group.error=answer.error||null;
  }catch(e){group.error=String(e.message||e).slice(0,250)}finally{group.finished=new Date().toISOString();save()}
 }
}catch(e){report.error=String(e.message||e).slice(0,250)}finally{clearInterval(timer);report.finished=new Date().toISOString();save()}
};