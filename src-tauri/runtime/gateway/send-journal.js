'use strict';
const fs=require('fs'),path=require('path'),crypto=require('crypto');
const {conversationUrl,fingerprint}=require('./conversations');
const {digestText}=require('./provider-turn');
const validHash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
function metadata(service,before,prompt){
 if(!['muse','gemini','chatgpt','claude'].includes(service)||!before||typeof prompt!=='string'||!prompt.trim())throw Error('Invalid turn baseline');
 return {schema:2,service,baselineRoute:conversationUrl(service,before.pageKey),baselineMark:fingerprint(before),baselineCount:Number.isSafeInteger(before.userCount)&&before.userCount>=0?before.userCount:0,payloadHash:digestText(prompt)};
}
function receiptRoute(record,service,registry,key){
 const route=record?.schema===2&&record.key===key&&record.service===service&&validHash(record.payloadHash)&&record.confirmed?.payloadHash===record.payloadHash&&validHash(record.confirmed?.mark)?conversationUrl(service,record.confirmed.route):null;
 const mapped=registry.get(key,service);
 return route&&!registry.foreign(service,route,key)&&(!mapped||mapped.url===route)?route:null;
}
class SendJournal{
 constructor(dir){this.dir=dir;fs.mkdirSync(dir,{recursive:true});}
 file(key){return path.join(this.dir,crypto.createHash('sha256').update(String(key)).digest('hex')+'.json')}
 get(key){try{const v=JSON.parse(fs.readFileSync(this.file(key),'utf8'));if(v.key!==key||!v.jobId)throw Error('Invalid receipt');return v}catch(e){if(e.code==='ENOENT')return null;throw Object.assign(Error('Jurnal pengiriman tidak dapat dibaca; pengiriman diblokir.'),{code:'SEND_UNCONFIRMED'});}}
 // Keys of every unresolved receipt. One unreadable receipt fails closed.
 keys(){return fs.readdirSync(this.dir).filter(f=>/^[a-f0-9]{64}\.json$/.test(f)).map(f=>{const v=JSON.parse(fs.readFileSync(path.join(this.dir,f),'utf8'));if(!v?.key||!v.jobId||this.file(v.key)!==path.join(this.dir,f))throw Error('Invalid receipt');return v.key;});}
 assertClear(key){if(this.get(key))throw Object.assign(Error('Pengiriman sebelumnya belum terverifikasi. Tidak dikirim ulang. Periksa chat asli atau pulihkan sesi.'),{code:'SEND_UNCONFIRMED'});}
 begin(key,jobId,details){this.assertClear(key);const extra=details?metadata(details.service,details.before,details.prompt):{};const file=this.file(key);let fd;try{fd=fs.openSync(file,'wx',0o600);fs.writeFileSync(fd,JSON.stringify({key,jobId,at:Date.now(),...extra}));fs.fsyncSync(fd);}finally{if(fd!==undefined)fs.closeSync(fd);}}
 confirmRoute(key,jobId,proof){
  const r=this.get(key),route=conversationUrl(r?.service,proof?.route);
  if(!r||r.schema!==2||r.jobId!==jobId||r.service!==proof?.service||r.payloadHash!==proof.payloadHash||!validHash(proof.mark)||!route||r.baselineRoute&&r.baselineRoute!==route||!Number.isSafeInteger(proof.count)||proof.count<1)throw Error('Receipt route proof mismatch');
  if(r.confirmed){if(r.confirmed.route!==route||r.confirmed.mark!==proof.mark||r.confirmed.payloadHash!==proof.payloadHash)throw Error('Receipt already bound to another turn');return r;}
  const next={...r,confirmed:{route,mark:proof.mark,count:proof.count,payloadHash:proof.payloadHash,at:Date.now()}};
  require('./persistent-task').atomicSave(this.file(key),next);return next;
 }
 reserveObservation(key,jobId){
  const record=this.get(key);if(!record||record.jobId!==jobId||record.observationAttempts)return false;
  require('./persistent-task').atomicSave(this.file(key),{...record,observationAttempts:1,observationAt:Date.now()});return true;
 }
 complete(key,jobId){const record=this.get(key);if(!record)return;if(record.jobId!==jobId)throw Error('Receipt ownership mismatch');fs.unlinkSync(this.file(key));}
 archive(key){const record=this.get(key);if(!record)return;fs.renameSync(this.file(key),this.file(key)+'.archived-'+crypto.randomUUID());}
}
module.exports={SendJournal,receiptRoute};