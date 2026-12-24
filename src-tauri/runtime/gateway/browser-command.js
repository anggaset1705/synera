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
function targetUrl(rest){
 const tail=String(rest||'').trim().replace(/^[,:;-]\s*/,'').replace(/[.!]+$/,'').trim();
 if(!tail||/^(?:dong|ya|yah|sekarang|dulu|please|now)$/i.test(tail))return KNOWN.google;
 const search=tail.match(/^(?:dan\s+)?(?:cari(?:kan)?|search(?:\s+for)?)\s+(.+)$/i);
 if(search)return 'https://www.google.com/search?q='+encodeURIComponent(search[1].trim());
 const addressed=tail.match(/^(?:ke|to|pada|di|alamat|url)\s+(.+)$/i);
 const value=(addressed?addressed[1]:tail).trim();
 const explicit=value.match(/https?:\/\/[^\s]+/i)?.[0];
 if(explicit){
  try{const u=new URL(explicit);if(!u.username&&!u.password)return u.href;}catch{}
  return null;
 }
 const known=KNOWN[value.toLowerCase()];
 if(known)return known;
 if(/^(?:[a-z0-9-]+\.)+[a-z]{2,}(?:\/[^\s]*)?$/i.test(value))return 'https://'+value;
 // "buka browser ke <kata>" diperlakukan sebagai pencarian, bukan tebakan
 // alamat. Frasa lain sesudah perintah browser tidak dianggap perintah.
 if(addressed)return 'https://www.google.com/search?q='+encodeURIComponent(value);
 return null;
}
function browserCommand(text){
 let raw=String(text||'').trim();
 if(!raw||raw.length>500||/\?/.test(raw))return null;
 // Mention/nama di awal hanya routing; anggota dipilih di main.js.
 raw=raw.replace(/^@[\w.-]+\s*[:,]?\s*/,'').trim();
 const match=raw.match(/^(?:tolong\s+|please\s+|bos\s*[:,]?\s*)?(?:buka(?:kan)?|open|launch|start|jalankan)\s+(?:browser(?:nya)?|the\s+browser|synera\s+browser|browser\s+synera)\b(.*)$/i);
 if(!match)return null;
 const url=targetUrl(match[1]);
 return url?{kind:'browser-open',url}:null;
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
