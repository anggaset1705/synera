'use strict';
const path=require('path'),crypto=require('crypto');
const {redact}=require('./workspace');
const labels={running:'Bekerja',paused:'Dijeda',blocked:'Belum selesai',completed:'Selesai',cancelled:'Dibatalkan'};
const sha=s=>crypto.createHash('sha256').update(s).digest('hex');
function buildContext(root,job){
 if(!root)return null;
 const workers=job?.workers||[],checks=job?.checks||[];
 const info={name:path.basename(root),root,jobId:job?.id||null,jobStatus:job?.status||null,status:labels[job?.status]||'Belum ada tugas aktif',mode:job?.mode||'auto',ready:workers.filter(w=>['ready','covered'].includes(w.status)).length,total:workers.length,passed:checks.filter(c=>c.ok).length,checks:checks.length,changed:(job?.changed||[]).length,changedPaths:(job?.changed||[]).slice(0,12).map(x=>redact(x).slice(0,150))};
 const revision=sha(root),marker='SYNERA-KONTEKS-'+revision.slice(0,12);
 // Attach to one real user submission, never send as a separate message on folder selection.
 const footer='[Proyek SYNERA: '+info.name+' | Folder PC: '+root+']';
 const message='Konteks proyek terpilih: '+info.name+'. Lokasi folder PC: '+root+'. Status: '+info.status+'. Akses file lokal dilakukan melalui mesin SYNERA; jangan mengaku mengerjakan tindakan tanpa hasil terverifikasi.';
 const terminal=['completed','blocked','cancelled'].includes(info.jobStatus);
 const resultRevision=terminal?sha(JSON.stringify({root,id:info.jobId,status:info.jobStatus,changed:info.changedPaths,passed:info.passed,checks:info.checks})):null;
 const resultMarker=resultRevision?'SYNERA-HASIL-'+resultRevision.slice(0,12):null;
 const resultMessage=resultMarker?'[Hasil proyek SYNERA | '+resultMarker+'] '+info.name+' — '+info.status+'. '+(info.changedPaths.length?'File diubah: '+info.changedPaths.join(', ')+'. ':'Tidak ada file diubah. ')+(info.checks?'Validasi: '+info.passed+'/'+info.checks+'. ':'')+(info.jobStatus==='completed'?'Pekerjaan terverifikasi selesai. ':'Pekerjaan belum dinyatakan selesai. ')+'Sampaikan hasil faktual ini kepada pemilik secara singkat.':'';
 return {revision,marker,footer,message,resultRevision,resultMarker,resultMessage,info};
}
module.exports={buildContext};
