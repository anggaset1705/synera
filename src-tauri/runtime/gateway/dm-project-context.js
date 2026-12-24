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
 // Tahap 4 chat bersih: konteks proyek adalah data internal SYNERA.
 // Tidak ada footer/pesan konteks/hasil yang ditempel ke chat anggota;
 // marker dipertahankan hanya agar parser mengenali riwayat lama.
 const terminal=['completed','blocked','cancelled'].includes(info.jobStatus);
 const resultRevision=terminal?sha(JSON.stringify({root,id:info.jobId,status:info.jobStatus,changed:info.changedPaths,passed:info.passed,checks:info.checks})):null;
 const resultMarker=resultRevision?'SYNERA-HASIL-'+resultRevision.slice(0,12):null;
 return {revision,marker,resultRevision,resultMarker,info};
}
module.exports={buildContext};
