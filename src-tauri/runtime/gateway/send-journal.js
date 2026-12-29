'use strict';
const fs=require('fs'),path=require('path'),crypto=require('crypto');
class SendJournal{
 constructor(dir){this.dir=dir;fs.mkdirSync(dir,{recursive:true});}
 file(key){return path.join(this.dir,crypto.createHash('sha256').update(String(key)).digest('hex')+'.json')}
 get(key){try{const v=JSON.parse(fs.readFileSync(this.file(key),'utf8'));if(v.key!==key||!v.jobId)throw Error('Invalid receipt');return v}catch(e){if(e.code==='ENOENT')return null;throw Object.assign(Error('Jurnal pengiriman tidak dapat dibaca; pengiriman diblokir.'),{code:'SEND_UNCONFIRMED'});}}
 assertClear(key){if(this.get(key))throw Object.assign(Error('Pengiriman sebelumnya belum terverifikasi. Tidak dikirim ulang. Periksa chat asli atau pulihkan sesi.'),{code:'SEND_UNCONFIRMED'});}
 begin(key,jobId){this.assertClear(key);const file=this.file(key);let fd;try{fd=fs.openSync(file,'wx',0o600);fs.writeFileSync(fd,JSON.stringify({key,jobId,at:Date.now()}));fs.fsyncSync(fd);}finally{if(fd!==undefined)fs.closeSync(fd);}}
 complete(key,jobId){const record=this.get(key);if(!record)return;if(record.jobId!==jobId)throw Error('Receipt ownership mismatch');fs.unlinkSync(this.file(key));}
 archive(key){const record=this.get(key);if(!record)return;fs.renameSync(this.file(key),this.file(key)+'.archived-'+crypto.randomUUID());}
}
module.exports={SendJournal};