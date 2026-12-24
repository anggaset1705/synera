'use strict';
// The visible custom composer is authoritative. Only a submitted owner
// message can route to a selected local workspace. Native browser input is
// no longer intercepted. Ordinary chat/media continue through provider adapters.
const {classify}=require('./native-project-intent');
const {explicitUserTargets}=require('./routing');
function localIntent({text,root,roster,thread,group,files=0,media=false}){
 const raw=String(text||'').trim();
 const forced=/^@(?:proyek|project)\b/i.test(raw);
 // Media generation remains a native-provider capability unless the owner
 // explicitly requests local file work.
 if(media&&!forced&&!/\b(?:file|berkas|lokal|terminal|repo|source code|kode)\b/i.test(raw))return null;
 let intent=classify(raw);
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
  // Directed members are the workers, whoever they are (also a DevOps/QA
  // member). The reviewer is added explicitly from the members who were
  // NOT directed, so the supervisor never reassigns the directed member
  // as coordinator/reviewer of their own task.
  let reviewerId=null;
  if(named.length&&named.length<online.length){
   const rest=online.filter(m=>!named.some(n=>n.id===m.id));
   const reviewer=rest.find(m=>/devops|qa|review|tester/i.test(m.role||''))||rest[0];
   if(reviewer){selected=[...named,reviewer];reviewerId=reviewer.id||reviewer.accountId;}
  }
  if(selected.length<2)throw Error('Pekerjaan grup membutuhkan minimal dua anggota terhubung untuk kerja dan review.');
  return {kind:'work',intent,root,selected,solo:false,reviewerId};
 }
 return {kind:'work',intent,root,selected,solo:!group,reviewerId:null};
}
module.exports={localIntent};
