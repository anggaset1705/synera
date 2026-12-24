'use strict';
const fs=require('fs'),path=require('path'),crypto=require('crypto');
const roomName=r=>{if(r===undefined)return 'global';if(typeof r!=='string'||!r.trim()||r.length>100||/[\u0000-\u001f]/.test(r))throw Error('Ruang tidak valid.');return r;};
const isGroupRoom=r=>r==='global'||/^group:[a-f0-9-]{36}$/i.test(r);
const roomKey=r=>roomName(r)==='global'?'global':(isGroupRoom(r)?'grp-':'dm-')+crypto.createHash('sha256').update(roomName(r)).digest('hex').slice(0,32);
const chatScope=r=>'chat-'+roomKey(r);
const taskScope=(r,id)=>'task-'+roomKey(r)+'-'+String(id).replace(/[^a-z0-9-]/gi,'');
const lane=(id,r)=>id+'|'+roomKey(r);
const inside=(root,p)=>{const rel=path.relative(root,p);return rel===''||(!rel.startsWith('..'+path.sep)&&rel!=='..'&&!path.isAbsolute(rel));};
const overlaps=(a,b)=>inside(a,b)||inside(b,a);
const busyJob=j=>!!j&&(j.running||['running','paused','blocked'].includes(j.status));
const portOf=u=>{if(!u)return '';const x=new URL(u);return x.port||(x.protocol==='https:'?'443':'80');};
class RoomFolders{
 constructor(file){this.file=file;this.rooms=new Map();try{for(const [k,v] of Object.entries(JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,'')))){if(v&&typeof v.room==='string'&&typeof v.root==='string'&&roomKey(v.room)===k)this.rooms.set(k,v);}}catch{}}
 save(){fs.mkdirSync(path.dirname(this.file),{recursive:true});const tmp=this.file+'.tmp';fs.writeFileSync(tmp,JSON.stringify(Object.fromEntries(this.rooms),null,2));fs.renameSync(tmp,this.file);}
 remove(r){this.rooms.delete(roomKey(r));this.save();}
 get(r){return this.rooms.get(roomKey(r))?.root||null;}
 async assign(r,p){r=roomName(r);const root=await fs.promises.realpath(p);if(!(await fs.promises.stat(root)).isDirectory()||root===path.parse(root).root)throw Error('Pilih subfolder proyek.');
 const key=roomKey(r);for(const [k,v] of this.rooms)if(k!==key&&overlaps(v.root,root))throw Error('Folder ini sama/beririsan dengan ruang '+(v.room==='global'?'Grup Kantor':v.room)+'. Pilih folder lain.');
 this.rooms.set(key,{room:r,root});this.save();return root;}
 async resolve(r,p){const root=this.get(r);if(!root)throw Error('Pilih folder proyek ruang ini dahulu.');const current=await fs.promises.realpath(root);if(current!==root&&path.relative(root,current)!=='')throw Error('Folder proyek berubah; pilih ulang.');const target=await fs.promises.realpath(p||root);if(!inside(root,target))throw Error('File berada di luar folder ruang ini.');return target;}
}
module.exports={roomName,isGroupRoom,roomKey,chatScope,taskScope,lane,inside,overlaps,busyJob,portOf,RoomFolders};
