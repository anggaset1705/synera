'use strict';
// The visible custom composer is authoritative. Only a submitted owner
// message can route to a selected local workspace. Native browser input is
// no longer intercepted. Ordinary chat/media continue through provider adapters.
const {classify,FORCE}=require('./native-project-intent');
const {explicitUserTargets}=require('./routing');
function localIntent({text,root,roster,thread,group,files=0,media=false,taskMode=null}){
 const raw=String(text||'').trim();
 // taskMode comes from the File task button: the owner chose, so no wording is needed.
 const chosen=['read-only','files'].includes(taskMode)?taskMode:null;
 const forced=!!chosen||FORCE.test(raw);
 // Media generation remains a native-provider capability unless the owner
 // explicitly requests local file work.
 if(media&&!forced&&!/\b(?:file|berkas|lokal|terminal|repo|source code|kode)\b/i.test(raw))return null;
 let intent=chosen?{kind:'work',task:raw.replace(FORCE,'$1').trim(),mode:chosen}:classify(raw,{root});
 if(chosen&&(classify(intent.task,{root})||{}).mode&&chosen==='files'){const auto=classify(intent.task,{root});if(['development','visual'].includes(auto.mode))intent={...auto,task:intent.task};}
 // Questions about specific file contents are real read-only project requests.
 if(!intent&&root&&!media&&/\b(?:apa isi|what(?:'s| is) (?:the )?content(?:s)? of|isi dari)\b/i.test(raw)&&/\b(?:file|berkas|[\w.-]+\.(?:txt|md|json|js|ts|jsx|tsx|html|css|py|rs|toml|yaml|yml|sql))\b/i.test(raw))
  intent={kind:'work',task:raw,mode:'read-only'};
 if(!intent)return null;
 if(intent.kind==='context')return {kind:'context',root:root||null};
 if(!root){
  if(forced||/\b(?:di (?:pc|komputer)|folder (?:lokal|proyek) (?:ini|saya|yang dipilih)|local folder)\b/i.test(raw))throw Error('Pilih folder proyek ruang ini dahulu.');
  return null;
 }
 if(files)throw Error('Masukkan lampiran ke folder proyek terlebih dahulu, lalu sebut nama filenya di instruksi lokal.');
 const online=(roster||[]).filter(m=>m.connected===true);
 let selected;
 if(!group){
  selected=online.filter(m=>(m.dmRoom||m.name)===thread);
  if(selected.length!==1)throw Error('Login akun anggota DM terlebih dahulu.');
 }else{
  const named=explicitUserTargets(raw,online);
  if(/@\w+/.test(raw)&&!forced&&!/@semuanya\b/i.test(raw)&&!named.length)throw Error('Tidak ada anggota terhubung yang cocok dengan mention.');
  selected=named.length?named:online;
  // Owner rule (2026-12-26): a directed @name task is worked ONLY by the
  // named member(s); everyone else stays standby. A reviewer joins only
  // when the owner explicitly asks for a review.
  let reviewerId=null,directed=false;
  const wantsReview=/\b(?:review|tinjau|periksa\s+hasil|cek\s+hasil|direview|di-review)\b/i.test(raw);
  if(named.length&&wantsReview){
   if(named.length===1&&named.length<online.length){
    const rest=online.filter(m=>!named.some(n=>n.id===m.id));
    const reviewer=rest.find(m=>/devops|qa|review|tester/i.test(m.role||''))||rest[0];
    if(reviewer){selected=[...named,reviewer];reviewerId=reviewer.id||reviewer.accountId;}
   }else if(named.length>1){
    const near=named.find(m=>new RegExp('@?'+m.name+'\\b[^.]{0,40}\\b(?:review|tinjau)\\b|\\b(?:review|tinjau)\\b[^.]{0,40}@?'+m.name+'\\b','i').test(raw));
    const reviewer=near||named[named.length-1];
    reviewerId=reviewer.id||reviewer.accountId;
   }
  }else if(named.length){
   directed=true;
   return {kind:'work',intent,root,selected:named,solo:named.length===1,reviewerId:null,directed};
  }
  // A group with a single member has nobody to review; it works like a DM.
  if(selected.length===1&&(roster||[]).length===1)return {kind:'work',intent,root,selected,solo:true,reviewerId:null,directed:true};
  if(selected.length<2)throw Error('Pekerjaan grup membutuhkan minimal dua anggota terhubung untuk kerja dan review.');
  return {kind:'work',intent,root,selected,solo:false,reviewerId,directed};
 }
 return {kind:'work',intent,root,selected,solo:!group,reviewerId:null};
}
module.exports={localIntent};
