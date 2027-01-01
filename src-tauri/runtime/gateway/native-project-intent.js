'use strict';
// Native DM routing: only confirmed, freshly captured user submissions.
// No assistant replies/history, ordinary conversation or synthetic context send can start work.
const {detect,readOnlyAsked,withoutNegation,writes,reads}=require('./task-language');const {explicitPreview}=require('./approved-preview');
const norm=s=>String(s||'').replace(/\s+/g,' ').trim();
// Leading @mentions only choose the member; /task and /tugas force a file task
// in any language, exactly like @project and @proyek.
const FORCE=/^((?:@[^\s@]+[\s:,]+)*)(?:@(?:proyek|project)\b|\/(?:tugas|task)(?=\s|$))\s*[:,-]?\s*/iu;
function classify(text,{root=null}={}){
 const raw=String(text||'').trim();if(!raw||raw.length>8000||/SYNERA-KONTEKS-/i.test(raw))return null;
 const explicit=FORCE.test(raw);
 const task=raw.replace(FORCE,'$1').trim();
 if(!task)return null;
 const scope=/\b(?:proyek|project|folder|direktori|directory|repo|repository|source\s+code|kode|code|file|berkas|aplikasi|app|website|web\s+app|frontend|backend|react|vite|typescript|javascript|python|php|html|css|localhost|terminal|git|halaman|tampilan|ui|ux|layout|komponen|database|api|login|apk)\b/i.test(task)||/\b[\w.-]+\.(?:txt|md|json|js|ts|jsx|tsx|html|css|py|rs|toml|yaml|yml|sql)\b/i.test(task);
 const read=/\b(?:baca|periksa|cek(?:kan)?|check|audit|inspect|list|lihat|teliti|analisis|review|read|sebutkan|tampilkan|struktur|inventaris)\b/i.test(task);
 const write=/\b(?:buat(?:kan)?|bikin(?:kan)?|tambah(?:kan)?|ubah|edit|perbaiki|ganti|tulis(?:kan)?|implement(?:asikan)?|create|modify|write|fix|update|build|kerjakan|bangun|refactor|hapus)\b/i.test(task)||writes(withoutNegation(task).text);
 const question=/^(?:apa(?:kah)?|siapa|kenapa|mengapa|bagaimana|gimana|how|what|where|can|could)\b/i.test(task);
 const location=/(?:lokasi|path|folder|proyek|project)/i.test(task)&&/(?:sekarang|sedang|nama|lokasi|di mana|dimana|where|yang dipilih|which|aktif|status)/i.test(task)&&!write&&!/\b(?:periksa|cek(?:kan)?|audit|inspect|baca|read|list|struktur|inventaris|jumlah file)\b/i.test(task);
 if(location&&!explicit)return {kind:'context',task};
 if(/^(?:lanjutkan|lanjut|resume)\s+(?:tugas|proyek|project|pekerjaan)(?:\s+(?:ini|sebelumnya|yang tadi))?[.!]?$/i.test(task))return {kind:'resume',task};
 if(!explicit&&question&&/\b(?:apa isi|isi dari|what(?:'s| is) (?:the )?content(?:s)? of)\b/i.test(task)&&scope)return {kind:'work',task,mode:'read-only'};
 // Every other language, and wording the lists above do not cover.
 if(!explicit&&(!scope||question||(!write&&!read))){const found=detect(task,{root});return found?{kind:'work',task,mode:found.mode}:null;}
 if(readOnlyAsked(task)||explicit&&!write&&!writes(withoutNegation(task).text)&&(read||reads(task)))return {kind:'work',task,mode:'read-only'};
 // "Tambahkan baris, jangan ubah baris lama" is a write task with a partial
 // constraint, not read-only. Only a negation with no write verb outside it
 // (or an explicit read-only request) makes the task read-only.
 const writeOutsideNegation=/\b(?:buat(?:kan)?|bikin(?:kan)?|tambah(?:kan)?|edit|perbaiki|ganti|tulis(?:kan)?|implement(?:asikan)?|create|modify|write|fix|update|build|kerjakan|bangun|refactor|hapus)\b/i.test(task.replace(/\b(?:jangan|tanpa)\s+(?:mengubah|menulis|mengedit|ubah|modifikasi)\b[^,.]*/gi,''));
 if(/\bread[- ]?only\b/i.test(task)||(!writeOutsideNegation&&/\b(?:tanpa\s+(?:mengubah|menulis|mengedit|modifikasi)|jangan\s+(?:mengubah|menulis|mengedit|ubah))\b/i.test(task))||read&&!write)return {kind:'work',task,mode:'read-only'};
 const unfile=task.replace(/\b[\w.-]+\.(?:txt|md|json|js|ts|jsx|tsx|html|css|py|rs|toml|yaml|yml|sql)\b/gi,'');const script=/\b(?:react|vite|npm|build|test|lint|uji|localhost|server|jalankan|run|compile|backend|frontend|aplikasi|app|apk|database|api|halaman|tampilan|ui|ux|layout|komponen|login)\b/i.test(unfile);
 const approval=explicitPreview(task);if(approval)return {kind:'work',task,mode:'visual',url:approval.url,preview:approval.script};
 const localUrl=task.match(/https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\]):\d{2,5}(?:\/[\w./?=&%#-]*)?/i)?.[0];
 if(localUrl&&/\b(?:jalankan|run|preview|review|screenshot|tinjau|uji|cek|periksa)\b/i.test(task)){
  // Do not turn a quoted, negated or incidental npm mention into permission.
  const run=task.split(/\r?\n/).filter(l=>/^(?:\s*@\S+\s+)*(?:please\s+|tolong\s+)?(?:run|jalankan|start|mulai)\s+npm\s+run\s+(dev|start|preview)\b/i.test(l)&&!/[\x60"']|\b(?:do not|don't|never|jangan|tanpa|without|not)\b/i.test(l));const scriptName=run.length===1?run[0].match(/\bnpm\s+run\s+(dev|start|preview)\b/i)?.[1]?.toLowerCase():'';return {kind:'work',task,mode:'visual',url:localUrl,preview:scriptName||''};
 }
 return {kind:'work',task,mode:script?'development':'files'};
}
function matchesUserText(observed,expected){
 const a=norm(observed).replace(/^(?:you said|you|anda berkata|anda|kamu)\s*:\s*/i,'');return !!a&&a===norm(expected);
}
module.exports={FORCE,classify,matchesUserText,norm};
