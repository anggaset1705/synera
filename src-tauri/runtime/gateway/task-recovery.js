'use strict';
// Descriptive classification is never permission to replay a send.
const CODES=Object.freeze({INTERRUPTED_EXECUTION:'interrupted_execution',SEND_UNCONFIRMED:'unconfirmed_send',REPLY_TIMEOUT:'timeout',PROVIDER_ACTION_REQUIRED:'owner_action',STOPPED:'owner_action',LOGIN_REQUIRED:'session_expired',QUOTA_LIMIT:'quota',CONTEXT_MISMATCH:'context_conflict',UNSENT_DRAFT:'context_conflict',UNSENT_ATTACHMENT:'context_conflict',COMPOSER_CHANGED:'context_conflict',GENERATING:'provider_active',PROVIDER_DORMANT:'provider_state_unknown',COMPOSER_NOT_FOUND:'provider_state_unknown',SEND_BUTTON_NOT_FOUND:'provider_state_unknown',VERIFIED_DESIGN_FORMAT:'verified_format'});
const safeCode=v=>typeof v==='string'&&/^[A-Z_]{3,60}$/.test(v)?v:null;
function classifyFailure(value){
 const code=safeCode(value?.code);if(code&&Object.hasOwn(CODES,code))return CODES[code];
 const t=String(value?.code||'')+' '+String(value?.message||value||'');
 if(/SEND_UNCONFIRMED|unconfirmed|uncertain|belum terverifikasi|pulihkan sesi|reply unverified/i.test(t))return 'unconfirmed_send';
 if(/PROVIDER_ACTION_REQUIRED|permission|approval|izin|persetujuan|owner paused|stopped by owner|dijeda|takeover/i.test(t))return 'owner_action';
 if(/LOGIN_REQUIRED|auth.required|session expired|login manual|sesi.*login/i.test(t))return 'session_expired';
 if(/QUOTA_LIMIT|quota|kuota|usage limit|message limit|rate limit|batas penggunaan/i.test(t))return 'quota';
 if(/CONTEXT_MISMATCH|UNSENT_DRAFT|context mismatch|draft|draf|revision changed|saved file changed/i.test(t))return 'context_conflict';
 if(/GENERATING|provider.*still active|masih bekerja|provider.*working/i.test(t))return 'provider_active';
 if(/timeout|batas waktu|timed out|tidak merespons/i.test(t))return 'timeout';
 if(/ECONNRESET|ENETUNREACH|offline|disconnect|terputus|network|transport/i.test(t))return 'connection';
 if(/Provider returned invalid design JSON:|Master review response invalid/i.test(t))return 'verified_format';
 if(/menunggu bagian|dependency|dependensi|ketergantungan/i.test(t))return 'dependency';
 return 'unknown';
}
// Never infer "not sent" from network errors or a timeout.
function mayRetryWorker(w){
 if(!w||w.quota||w.providerCode||w.interruptedExecution)return false;
 const kind=classifyFailure(w.report);
 return kind==='verified_format'||(kind==='unknown'&&/^(?:operasi yang sama gagal|validation failed|validasi gagal|missing required evidence)/i.test(String(w.report||'')));
}
module.exports={classifyFailure,mayRetryWorker,safeCode};