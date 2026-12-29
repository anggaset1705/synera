'use strict';
const {conversationUrl,fingerprint,blank,contextError}=require('./conversations');
const START={muse:'https://muse.ai/thread/new',gemini:'https://gemini.google.com/app',chatgpt:'https://chatgpt.com/',claude:'https://claude.ai/new'};
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const draft=s=>String(s?.composerText||'').trim();
const safe=s=>!!s?.composer&&!s.authRequired&&!s.generating&&!s.mediaPending&&!['active','waiting','dormant'].includes(s.providerActivity?.state)&&!s.pendingAttachment;
function startRoute(service,value){try{const u=new URL(value),v=new URL(START[service]);return u.origin===v.origin&&u.pathname.replace(/\/$/,'')===v.pathname.replace(/\/$/,'');}catch{return false;}}
function protectedRoute(c,s,dm){const url=conversationUrl(c.service,s?.pageKey);return c.registry.foreign(c.service,s?.pageKey,c.key)||!!(url&&url===dm());}
async function prepareGroupContext(session,adapter,ready,{dm=()=>null,wait=delay,log=()=>{},polls=16,allowAutomationDraft=false}={}){
 const c=session.roomContext;if(!c)throw contextError('Sesi grup belum tersedia.');
 if(!/^[^|]+\|(?:chat-(?:global|grp-[a-f0-9]{32})|task-(?:global|grp-[a-f0-9]{32})-[a-z0-9-]+)$/.test(c.key))throw contextError('Identitas ruang grup tidak valid.');
 if(session.transportState?.uncertain)throw Object.assign(Error('Pesan sebelumnya belum terkonfirmasi. Tidak dikirim ulang.'),{code:'SEND_UNCONFIRMED'});
 // A mapped route is usable only when both the URL and stored fingerprint match.
 const mapped=c.registry.get(c.key,c.service),expected=c.lastMark||mapped?.mark;
 const automationDraft=s=>!!(allowAutomationDraft&&(s?.ownedDraft||/^(?:SYNERA LOCAL AGENT|KANTOR AI TOOL BRIDGE|SYNERA TEAM COMMANDER)/.test(draft(s))||(draft(s).includes('LOCAL EXECUTOR')&&draft(s).includes('tool_calls'))));
 const matched=s=>safe(s)&&(!draft(s)||automationDraft(s))&&!!mapped&&!!expected&&conversationUrl(c.service,s.pageKey)===mapped.url&&fingerprint(s)===expected&&!protectedRoute(c,s,dm);
 const fresh=s=>blank(s)&&startRoute(c.service,s.pageKey)&&!protectedRoute(c,s,dm);
 async function stable(test,first,limit=polls){
  let s=first,n=0;
  for(let i=0;i<limit;i++){
   if(s?.authRequired)throw Object.assign(Error('Sesi meminta login ulang.'),{code:'LOGIN_REQUIRED'});
   n=test(s)?n+1:0;if(n>=2)return s;
   if(i<limit-1){await wait(650);s=await adapter.readReply(session);}
  }
  return null;
 }
 const bind=(s,newThread=false)=>{c.started=true;c.restored=!newThread&&!!mapped;c.lastPage=s.pageKey;c.lastMark=newThread?null:expected;return s;};
 const settleFresh=async result=>{
  // Claude restores a global unsent draft asynchronously, seconds after a
  // fresh page first reads blank. Wait, archive that exact draft, clear it,
  // and re-verify blank before the baseline check rejects the send.
  await wait(1400);
  let after=await adapter.readReply(session);
  if(safe(after)&&startRoute(c.service,after.pageKey)&&!protectedRoute(c,after,dm)&&draft(after)&&!automationDraft(after)&&blank({...after,composerText:''})&&adapter.clearArchivedGroupDraft){
   c.registry.archiveGroup(c.key,c.service,after);
   const removed=await adapter.clearArchivedGroupDraft(session,{pageKey:after.pageKey,text:after.composerText});
   if(removed){const clean=await stable(fresh,await adapter.readReply(session),8);if(clean)return clean;}
  }
  return blank(after)&&startRoute(c.service,after.pageKey)?after:result;
 };
 if(matched(ready)){const result=await stable(matched,ready,4);if(result)return bind(result);}
 if(!mapped&&fresh(ready)){const result=await stable(fresh,ready,4);if(result)return bind(await settleFresh(result),true);}
 // Re-read immediately before navigation. Never move an in-flight turn or attachment.
 ready=await adapter.readReply(session);
 if(!safe(ready))throw contextError('Halaman grup masih aktif atau ada lampiran belum dikirim. Tidak ada pesan baru yang dikirim.');
 if(mapped&&!draft(ready)&&!session.transportState?.draftPending&&!protectedRoute(c,{pageKey:mapped.url},dm)&&session.page?.navigate){
  if(conversationUrl(c.service,ready.pageKey)!==mapped.url){
   await session.page.navigate(mapped.url);await wait(650);
  }
  const recovered=await stable(matched,await adapter.readReply(session));
  if(recovered){log('group context '+c.service+' restored=true');return bind(recovered);}
  ready=await adapter.readReply(session);
 }
 if(!safe(ready)||session.transportState?.uncertain)throw contextError('Sesi grup belum aman dipulihkan. Tidak ada pesan baru yang dikirim.');
 // Archive the previous pointer and any unsent text locally before leaving the page.
 // No provider history is removed, and other registry entries remain untouched.
 const saved=c.registry.archiveGroup(c.key,c.service,ready);
 if(!session.page?.navigate)throw contextError('Browser grup tidak mendukung pemulihan aman.');
 // Direct navigation avoids selectors that accidentally open the user's DM.
 await session.page.navigate(START[c.service]);await wait(650);
 let after=await adapter.readReply(session);
 let result=await stable(fresh,after,8);
 if(!result){
  after=await adapter.readReply(session);
  // Some providers restore a global unsent draft on their empty new-chat page.
  // Save it first, then clear only that exact draft on an otherwise blank start page.
  if(safe(after)&&startRoute(c.service,after.pageKey)&&!protectedRoute(c,after,dm)&&draft(after)&&blank({...after,composerText:''})&&adapter.clearArchivedGroupDraft){
   c.registry.archiveGroup(c.key,c.service,after);
   const removed=await adapter.clearArchivedGroupDraft(session,{pageKey:after.pageKey,text:after.composerText});
   if(removed)result=await stable(fresh,await adapter.readReply(session));
  }else if(safe(after)){
   if(draft(after))c.registry.archiveGroup(c.key,c.service,after);
   // Muse may restore its main chat on direct navigation; use its verified side-chat switcher.
   await adapter.openNewChat(session);
   result=await stable(fresh,await adapter.readReply(session));
  }
 }
 if(!result)throw contextError('Chat grup baru belum dapat diverifikasi. Riwayat dan draf tersimpan; pesan belum dikirim.');
 // Commit recovery only after a clean independent composer has been verified.
 if(mapped)c.registry.clear(c.key);
 if(session.transportState)session.transportState.draftPending=false;
 log('group context '+c.service+' fresh=true archived='+String(!!saved));
 return bind(await settleFresh(result),true);
}
function assertGroupBaseline(session,before,dm=()=>null,opts={}){
 const c=session.roomContext;
 // A leftover SYNERA automation prompt in the composer (a rejected fill
 // being retried) is not a manual draft or a page change; page, history
 // fingerprint, and foreign-route checks below still apply in full.
 const automationDraft=!!(opts.allowAutomationDraft&&(before?.ownedDraft||/^(?:SYNERA LOCAL AGENT|KANTOR AI TOOL BRIDGE|SYNERA TEAM COMMANDER)/.test(draft(before))||(draft(before).includes('LOCAL EXECUTOR')&&draft(before).includes('tool_calls'))));
 const checks={safe:safe(before),draft:!!draft(before),automationDraft,protected:protectedRoute(c,before,dm),page:before.pageKey===c.lastPage,mark:!c.lastMark||fingerprint(before)===c.lastMark,blank:!!c.lastMark||blank(automationDraft?{...before,composerText:''}:before)};
 if(!checks.safe||(checks.draft&&!automationDraft)||checks.protected||!checks.page||!checks.mark||!checks.blank){
  global.__kantorLog?.('group baseline mismatch '+c.service+' '+JSON.stringify(checks));
  throw contextError('Halaman grup berubah sebelum pengiriman. Pesan belum dikirim.');
 }
}
module.exports={prepareGroupContext,assertGroupBaseline,startRoute,protectedRoute};
