'use strict';
const fs=require('fs'),{randomUUID}=require('crypto');
const {MAX_FILE,MAX_FILES,MAX_TOTAL}=require('./attachments');
class ClipboardImport{
 constructor(store){this.store=store;this.jobs=new Map();}
 async sweep(){for(const [id,j] of this.jobs)if(!j.busy&&Date.now()-j.at>300000)await this.abort(id);}
 async begin(p){
  await this.sweep();
  if(this.jobs.size>=2)throw Error('Another attachment import is in progress');
  const specs=p?.files;
  if(!Array.isArray(specs)||!specs.length||specs.length>MAX_FILES||specs.some(f=>!f||typeof f.name!=='string'||!Number.isSafeInteger(f.size)||f.size<1||f.size>MAX_FILE)||specs.reduce((n,f)=>n+f.size,0)>MAX_TOTAL)throw Error('Maximum 5 files, 50 MB each, 150 MB total');
  const id=randomUUID(),j={items:[],at:Date.now(),busy:true};this.jobs.set(id,j);
  try{for(const f of specs){const item=await this.store.reserve(f.name);j.items.push({item,size:f.size,offset:0});await fs.promises.writeFile(item.path,Buffer.alloc(0),{flag:'wx'});}return {id};}
  catch(e){j.busy=false;await this.abort(id);throw e}finally{j.busy=false}
 }
 async chunk(p){
  const j=this.jobs.get(p?.id);if(!j||j.busy)throw Error('Invalid import session');
  const f=j.items[p.index];if(!f||p.offset!==f.offset||typeof p.data!=='string'||p.data.length>350000||!/^[A-Za-z0-9+/]+={0,2}$/.test(p.data))throw Error('Invalid file chunk');
  const b=Buffer.from(p.data,'base64');if(!b.length||b.length>262144||b.toString('base64')!==p.data||f.offset+b.length>f.size)throw Error('Invalid file bytes');
  j.busy=true;try{await fs.promises.appendFile(f.item.path,b);f.offset+=b.length;j.at=Date.now();return {offset:f.offset};}finally{j.busy=false}
 }
 async finish(id){
  const j=this.jobs.get(id);if(!j||j.busy||j.items.some(f=>f.size!==f.offset))throw Error('Incomplete attachment import');
  j.busy=true;try{const files=[];for(const f of j.items)files.push(await this.store.finish(f.item));this.jobs.delete(id);return {files};}catch(e){j.busy=false;await this.abort(id);throw e}
 }
 async abort(id){
  const j=this.jobs.get(id);if(!j)return {};if(j.busy)throw Error('Import busy');
  this.jobs.delete(id);for(const f of j.items){this.store.items.delete(f.item.id);await fs.promises.rm(f.item.dir,{recursive:true,force:true});}this.store.persist();return {};
 }
}
module.exports={ClipboardImport};