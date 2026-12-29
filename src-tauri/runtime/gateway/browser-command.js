'use strict';
// Perintah sederhana pemilik untuk membuka Browser SYNERA langsung dari
// chat custom. Ini bukan tugas proyek dan tidak diteruskan ke chat layanan
// anggota, jadi riwayat chat anggota tidak bisa memblokirnya.
const {explicitUserTargets}=require('./routing');
const KNOWN={
 google:'https://www.google.com/',
 youtube:'https://www.youtube.com/',
 github:'https://github.com/',
 gmail:'https://mail.google.com/',
};
function searchUrl(site,query){
 const q=encodeURIComponent(String(query||'').trim());
 if(!q)return KNOWN[site]||KNOWN.google;
 if(site==='youtube')return 'https://www.youtube.com/results?search_query='+q;
 if(site==='github')return 'https://github.com/search?q='+q;
 return 'https://www.google.com/search?q='+q;
}
function targetUrl(rest){
 let tail=String(rest||'').trim().replace(/^[,:;-]\s*/,'').replace(/[.!]+$/,'').trim();
 if(!tail||/^(?:dong|ya|yah|sekarang|dulu|please|now)$/i.test(tail))return KNOWN.google;
 // Frasa lanjutan yang wajar dari pemilik, misalnya:
 // "dan masuk ke youtube dan cari musik dangdut terbaru",
 // "ke youtube lalu cari ...", "masuk youtube cari ...".
 tail=tail.replace(/^(?:dan|lalu|terus|kemudian)\s+/i,'').trim();
 const query=tail.match(/(?:^|\s)(?:dan\s+|lalu\s+|terus\s+|kemudian\s+)?(?:cari(?:kan)?|search(?:\s+for)?)\s+(.+)$/i)?.[1]?.trim().replace(/^pencarian\s+/i,'');
 const explicit=tail.match(/https?:\/\/[^\s]+/i)?.[0];
 if(explicit){
  try{const u=new URL(explicit);if(!u.username&&!u.password)return u.href;}catch{}
  return null;
 }
 const knownName=Object.keys(KNOWN).find(name=>new RegExp('(?:^|\\s)(?:ke\\s+|di\\s+|pada\\s+|to\\s+|masuk\\s+(?:ke\\s+)?|pergi\\s+(?:ke\\s+)?|open\\s+)?'+name+'(?:\\s|$|[,.;:])','i').test(tail));
 if(knownName)return query?{url:KNOWN[knownName],search:{site:knownName,query}}:KNOWN[knownName];
 const addressed=tail.match(/^(?:(?:dan|lalu|terus|kemudian)\s+)?(?:masuk\s+|pergi\s+|buka\s+)?(?:ke|to|pada|di|alamat|url)\s+(.+)$/i);
 const value=(addressed?addressed[1]:tail).trim();
 const domain=value.match(/(?:^|\s)((?:[a-z0-9-]+\.)+[a-z]{2,}(?:\/[^\s]*)?)(?:\s|$)/i)?.[1];
 if(domain)return 'https://'+domain.replace(/[.,;]+$/,'');
 if(query&&/^(?:dan\s+)?(?:cari(?:kan)?|search(?:\s+for)?)\s+/i.test(tail))return {url:KNOWN.google,search:{site:'google',query}};
 // "buka browser ke <kata>" diperlakukan sebagai pencarian, bukan tebakan
 // alamat. Frasa lain sesudah perintah browser tidak dianggap perintah.
 if(addressed)return searchUrl('google',value.replace(/\s+(?:dan\s+)?(?:cari(?:kan)?|search(?:\s+for)?)\s+.+$/i,''));
 return null;
}
const complexResearch=q=>/\b(?:kompetitor|competitors?|bandingkan|perbandingan|compare|analisis|analysis|riset|research|audit|investigasi|teliti)\b/i.test(q);
function researchSeed(q){return q.replace(/\s+(?:dan|lalu|kemudian)\s+(?:bandingkan|analisis|compare|review|jelaskan|buat|rangkum)\b.*$/i,'').replace(/[.!?]+$/,'').trim()}
function browserCommand(text){
 let raw=String(text||'').trim();
 if(!raw||raw.length>500)return null;raw=raw.replace(/\?+$/,'').trim();
 // Mention/nama di awal hanya routing; anggota dipilih di main.js.
 raw=raw.replace(/^@[\w.-]+\s*[:,]?\s*/,'').trim();
 const match=raw.match(/^(?:tolong\s+|please\s+|bos\s*[:,]?\s*)?(?:buka(?:kan)?|open|launch|start|jalankan)\s+(?:browser(?:nya)?|browse|the\s+browser|synera\s+browser|browser\s+synera)\b(.*)$/i);
 if(!match)return implicitBrowserIntent(raw);
 const target=targetUrl(match[1]);
 if(!target)return null;
 const url=typeof target==='string'?target:target.url;
 const search=typeof target==='string'?null:target.search;
 const goal=raw;
 const needsLogin=/\b(login|log in|masuk akun|sign in)\b/i.test(goal);
 const simple=!complexResearch(goal)&&!/\b(?:daftar(?:kan)?|registrasi|sign up|register|buat akun|analisis|bandingkan|audit|isi formulir|checkout|bayar|beli|hapus|kirim)\b/i.test(goal)&&/^(?:tolong\s+|please\s+|bos\s*[:,]?\s*)?(?:buka(?:kan)?|open|launch|start|jalankan)\s+(?:browser(?:nya)?|the\s+browser|synera\s+browser|browser\s+synera)(?:\s+(?:dan\s+)?(?:masuk\s+)?(?:ke\s+)?[^,.;]+)?$/i.test(goal)&&!needsLogin;
 const research=complexResearch(goal)&&!needsLogin&&!/\b(?:daftar|registrasi|register|buat akun|bayar|beli|hapus|kirim)\b/i.test(goal);return {kind:'browser-open',url:research&&search?searchUrl(search.site,researchSeed(search.query)):url,search:research?null:search,goal,needsLogin,simple,research};
}
// Conservative intent routing: direct information requests use the browser;
// explanations, negated requests and local file/project work stay on their existing path.
function implicitBrowserIntent(raw){
 const q=raw.replace(/^(?:tolong|coba|bos|please)\s*[:,]?\s+/i,'').trim();
 if(/^(?:jangan|tidak|tanpa|bagaimana cara|cara|how to|jelaskan|apa itu)\b/i.test(q)||/\b(?:tanpa browser|jangan (?:buka|pakai|gunakan) browser)\b/i.test(q))return null;
 const action=q.match(/^(?:daftar(?:kan)?(?: akun)?|registrasi(?: akun)?|buat(?:kan)? akun|sign up|register|login|masuk akun)\s+(?:di|ke|pada|on|at)?\s*(.+)$/i);
 const audit=q.match(/^(?:periksa|cek|audit|analisis|bandingkan|review)\s+(?:website|situs|halaman web|kompetitor|web)\s+(.+)$/i);
 const seek=q.match(/^(?:cari(?:kan)?|telusuri|search(?: for)?|look up)\s+(.+)$/i);
 const current=q.match(/^(?:berapa|apa|siapa)\s+(.+\b(?:terbaru|terkini|hari ini|saat ini|sekarang)\b.*)$/i);
 if(action||audit){const rest=(action||audit)[1],target=targetUrl(rest);const url=typeof target==='string'?target:target?.url;return {kind:'browser-open',url:audit&&(!url||url===KNOWN.google)?searchUrl('google',researchSeed(q)):url||KNOWN.google,search:null,goal:raw,needsLogin:false,simple:false,implicit:true,research:!!audit}}
 if(seek||current){let query=(seek||current)[1].replace(/^(?:informasi|pencarian|info|data)\s+(?:tentang\s+)?/i,'').trim();
  if(!query||/\b(?:file|folder|source code|kode sumber|di proyek|dalam proyek|di komputer|di pc|skill|bug|kesalahan kode|error kode)\b/i.test(query))return null;
  if(complexResearch(query))return {kind:'browser-open',url:searchUrl('google',researchSeed(query)),search:null,goal:raw,needsLogin:false,simple:false,implicit:true,research:true};
  return {kind:'browser-open',url:KNOWN.google,search:{site:'google',query},goal:raw,needsLogin:false,simple:true,implicit:true};}
 return null;
}
function selectBrowserMembers({text,roster,thread,group}){
 const online=(roster||[]).filter(m=>m.connected===true);
 if(!group){
  const selected=online.filter(m=>(m.dmRoom||m.name)===thread);
  if(selected.length!==1)throw Error('Login akun anggota DM terlebih dahulu.');
  return selected;
 }
 const named=explicitUserTargets(text,online);
 if(/@\w+/.test(text)&&!/@semuanya\b/i.test(text)&&!named.length)throw Error('Tidak ada anggota terhubung yang cocok dengan mention.');
 if(named.length)return named;
 if(!online.length)throw Error('Tidak ada anggota terhubung untuk membuka Browser SYNERA.');
 // Tanpa mention, satu anggota saja yang membuka browser agar grup tidak
 // membuka banyak jendela untuk perintah yang sama.
 return [online.find(m=>/devops/i.test(m.role||''))||online[0]];
}
module.exports={browserCommand,selectBrowserMembers};
