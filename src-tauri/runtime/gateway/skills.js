'use strict';
// SYNERA Skills: folder SKILL.md nyata yang dipasang pemilik/anggota,
// disimpan lokal, diambil otomatis saat tugas cocok, dan disisipkan ke
// instruksi tugas anggota. Skill dari anggota/ZIP/pencarian menunggu
// persetujuan pemilik sebelum aktif. SYNERA tidak menjalankan skrip skill.
const fs=require('fs'),path=require('path'),crypto=require('crypto'),zlib=require('zlib');
const MAX_FILES=500,MAX_TOTAL=20*1024*1024,MAX_FILE=5*1024*1024,MAX_DOWNLOAD=30*1024*1024;
const BLOCKED=/^(?:\.git|node_modules|\.env(?:\..*)?|\.npmrc|\.netrc|\.ssh|\.aws|\.gnupg|credentials(?:[.-].*)?|secrets?(?:[.-].*)?|.*\.(?:pem|pfx|p12|key|kdbx)|id_(?:rsa|ed25519).*)$/i;
const slug=s=>String(s||'skill').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,60)||'skill';
function parseSkillMd(text,fallbackName){
 const str=String(text||'');
 let name='',description='';
 const fm=str.match(/^---\s*\n([\s\S]*?)\n---/);
 if(fm){
  for(const line of fm[1].split(/\n/)){
   const m=line.match(/^(name|description)\s*:\s*(.+)$/i);
   if(m){const v=m[2].trim().replace(/^["']|["']$/g,'');if(m[1].toLowerCase()==='name')name=v;else description=v;}
  }
 }
 if(!name){const h=str.match(/^#\s+(.+)$/m);name=h?h[1].trim():fallbackName||'Skill';}
 if(!description){
  const body=str.replace(/^---[\s\S]*?---/,'').split(/\n/).map(x=>x.trim()).find(x=>x&&!x.startsWith('#'));
  description=(body||'').slice(0,240);
 }
 return {name:String(name).slice(0,80),description:String(description).slice(0,300)};
}
function safeRel(rel){
 const bits=String(rel).replace(/\\/g,'/').split('/').filter(x=>x&&x!=='.');
 if(!bits.length||bits.some(x=>x==='..'||BLOCKED.test(x)||/[<>:"|?*\0]/.test(x)||/[. ]$/.test(x)))return null;
 return bits;
}
// Pembaca ZIP minimal (store + deflate) dengan pagar path traversal.
function unzipEntries(buffer){
 if(!Buffer.isBuffer(buffer)||buffer.length<22)throw Error('File ZIP tidak valid.');
 let eocd=-1;
 for(let i=buffer.length-22;i>=Math.max(0,buffer.length-66000);i--){if(buffer.readUInt32LE(i)===0x06054b50){eocd=i;break;}}
 if(eocd<0)throw Error('File ZIP tidak valid (akhir arsip tidak ditemukan).');
 const count=buffer.readUInt16LE(eocd+10);let off=buffer.readUInt32LE(eocd+16);
 if(count>MAX_FILES)throw Error('ZIP berisi terlalu banyak file.');
 const entries=[];let total=0;
 for(let n=0;n<count;n++){
  if(buffer.readUInt32LE(off)!==0x02014b50)throw Error('Struktur ZIP rusak.');
  const method=buffer.readUInt16LE(off+10),compSize=buffer.readUInt32LE(off+20),size=buffer.readUInt32LE(off+24);
  const nameLen=buffer.readUInt16LE(off+28),extraLen=buffer.readUInt16LE(off+30),commentLen=buffer.readUInt16LE(off+32);
  const localOff=buffer.readUInt32LE(off+42);
  const name=buffer.toString('utf8',off+46,off+46+nameLen);
  off+=46+nameLen+extraLen+commentLen;
  if(name.endsWith('/'))continue;
  const bits=safeRel(name);if(!bits)continue;
  if(size>MAX_FILE)throw Error('File di ZIP terlalu besar: '+name);
  total+=size;if(total>MAX_TOTAL)throw Error('Isi ZIP terlalu besar untuk skill.');
  if(buffer.readUInt32LE(localOff)!==0x04034b50)throw Error('Struktur ZIP rusak.');
  const lName=buffer.readUInt16LE(localOff+26),lExtra=buffer.readUInt16LE(localOff+28);
  const start=localOff+30+lName+lExtra,comp=buffer.subarray(start,start+compSize);
  let data;
  if(method===0)data=Buffer.from(comp);
  else if(method===8)data=zlib.inflateRawSync(comp,{maxOutputLength:MAX_FILE});
  else throw Error('Metode kompresi ZIP tidak didukung.');
  if(data.length!==size)throw Error('Isi ZIP rusak: '+name);
  entries.push({bits,data});
 }
 return entries;
}
function findSkillRoot(entries){
 // SKILL.md di akar, atau satu folder pembungkus, atau folder skill di
 // dalam repo (skills/<nama>/SKILL.md): pilih yang paling dangkal.
 const hits=entries.filter(e=>e.bits[e.bits.length-1].toLowerCase()==='skill.md')
  .sort((a,b)=>a.bits.length-b.bits.length);
 if(!hits.length)throw Error('SKILL.md tidak ditemukan di paket ini.');
 return hits[0].bits.slice(0,-1);
}
class SkillStore{
 constructor(userData){
  this.root=path.join(userData,'skills');
  this.pendingRoot=path.join(userData,'skills-pending');
  this.stateFile=path.join(userData,'data','skills.json');
  fs.mkdirSync(this.root,{recursive:true});fs.mkdirSync(this.pendingRoot,{recursive:true});
  fs.mkdirSync(path.dirname(this.stateFile),{recursive:true});
  this.state=require('./safe-json').loadJson(this.stateFile).value||{};
 }
 save(){require('./safe-json').saveJson(this.stateFile,this.state);}
 // Pasang skill bawaan installer sekali saja. Id = nama folder di dalam
 // bundledDir. Id yang pernah di-seed dicatat di state.__seededBundled,
 // jadi skill bawaan yang dihapus, dimatikan, atau diedit pengguna tidak
 // pernah dipasang ulang atau ditimpa pada pembukaan berikutnya. Folder
 // bundled tidak ada (build publik tanpa skill pack) bukan error.
 seedBundled(bundledDir){
  const seeded=new Set(Array.isArray(this.state.__seededBundled)?this.state.__seededBundled:[]);
  let entries;
  try{entries=fs.readdirSync(bundledDir,{withFileTypes:true});}
  catch{return {seeded:[]};}
  const added=[];
  for(const e of entries.sort((a,b)=>a.name.localeCompare(b.name))){
   if(!e.isDirectory()||e.isSymbolicLink())continue;
   const id=e.name;
   if(seeded.has(id)||BLOCKED.test(id)||/[<>:"|?*\0]/.test(id))continue;
   const src=path.join(bundledDir,id);
   if(!fs.existsSync(path.join(src,'SKILL.md')))continue;
   // Skill pengguna dengan id sama tidak ditimpa; anggap sudah di-seed.
   if(fs.existsSync(path.join(this.root,id,'SKILL.md'))){seeded.add(id);continue;}
   try{
    // entriesFromFolder menerapkan saringan file sensitif yang sama
    // dengan pemasangan biasa (.env, kunci, kredensial tidak ikut).
    const scoped=this.entriesFromFolder(src);
    if(!scoped.some(x=>x.bits.length===1&&x.bits[0].toLowerCase()==='skill.md'))continue;
    this.writeEntries(path.join(this.root,id),scoped);
    this.state[id]={enabled:true,source:'Bawaan SYNERA',installedAt:new Date().toISOString()};
    seeded.add(id);added.push(id);
   }catch{/* skill bawaan rusak dilewati, yang lain tetap terpasang */}
  }
  this.state.__seededBundled=[...seeded].sort();
  this.save();
  return {seeded:added};
 }
 readSkill(dir,fallback){
  const file=path.join(dir,'SKILL.md');
  if(!fs.existsSync(file))return null;
  const text=fs.readFileSync(file,'utf8').slice(0,200000);
  const meta=parseSkillMd(text,fallback);
  let files=0,bytes=0;
  const walk=d=>{for(const e of fs.readdirSync(d,{withFileTypes:true})){if(e.isSymbolicLink())continue;const p=path.join(d,e.name);if(e.isDirectory())walk(p);else if(e.isFile()){files++;bytes+=fs.statSync(p).size;}}};
  try{walk(dir);}catch{}
  return {...meta,text,files,bytes};
 }
 list(){
  const out=[];
  for(const e of fs.readdirSync(this.root,{withFileTypes:true})){
   if(!e.isDirectory())continue;
   const s=this.readSkill(path.join(this.root,e.name),e.name);if(!s)continue;
   const st=this.state[e.name]||{};
   out.push({id:e.name,name:s.name,description:s.description,files:s.files,bytes:s.bytes,enabled:st.enabled!==false,source:st.source||'Pemilik',installedAt:st.installedAt||null});
  }
  return out.sort((a,b)=>a.name.localeCompare(b.name));
 }
 pending(){
  const out=[];
  for(const e of fs.readdirSync(this.pendingRoot,{withFileTypes:true})){
   if(!e.isDirectory())continue;
   const dir=path.join(this.pendingRoot,e.name);
   let meta={};try{meta=JSON.parse(fs.readFileSync(path.join(dir,'.synera-pending.json'),'utf8'));}catch{}
   const s=this.readSkill(dir,e.name);if(!s)continue;
   out.push({id:e.name,name:s.name,description:s.description,files:s.files,bytes:s.bytes,source:meta.source||'Anggota',member:meta.member||'',requestedAt:meta.requestedAt||null});
  }
  return out;
 }
 stageEntries(entries){
  const rootBits=findSkillRoot(entries);
  const scoped=entries.filter(e=>rootBits.every((b,i)=>e.bits[i]===b))
   .map(e=>({bits:e.bits.slice(rootBits.length),data:e.data})).filter(e=>e.bits.length);
  const md=scoped.find(e=>e.bits.length===1&&e.bits[0].toLowerCase()==='skill.md');
  const meta=parseSkillMd(md.data.toString('utf8'),rootBits[rootBits.length-1]);
  return {scoped,meta};
 }
 writeEntries(dir,scoped){
  fs.rmSync(dir,{recursive:true,force:true});fs.mkdirSync(dir,{recursive:true});
  for(const e of scoped){
   const target=path.join(dir,...e.bits);
   if(!target.startsWith(dir+path.sep))continue;
   fs.mkdirSync(path.dirname(target),{recursive:true});
   fs.writeFileSync(target,e.data);
  }
 }
 installEntries(entries,{source='Pemilik',approve=false,member=''}={}){
  const {scoped,meta}=this.stageEntries(entries);
  const id=slug(meta.name);
  if(approve){
   const pid=id+'-'+crypto.randomUUID().slice(0,8);
   const dir=path.join(this.pendingRoot,pid);
   this.writeEntries(dir,scoped);
   fs.writeFileSync(path.join(dir,'.synera-pending.json'),JSON.stringify({source,member,requestedAt:new Date().toISOString(),skillId:id}));
   return {pending:true,id:pid,skillId:id,name:meta.name,description:meta.description};
  }
  const dir=path.join(this.root,id);
  this.writeEntries(dir,scoped);
  this.state[id]={enabled:this.state[id]?.enabled!==false,source,installedAt:new Date().toISOString()};
  this.save();
  return {pending:false,id,name:meta.name,description:meta.description};
 }
 entriesFromFolder(src){
  const entries=[];let total=0;
  const walk=(dir,bits)=>{
   for(const e of fs.readdirSync(dir,{withFileTypes:true})){
    if(e.isSymbolicLink()||BLOCKED.test(e.name))continue;
    const p=path.join(dir,e.name);
    if(e.isDirectory())walk(p,[...bits,e.name]);
    else if(e.isFile()){
     const st=fs.statSync(p);if(st.size>MAX_FILE)throw Error('File skill terlalu besar: '+e.name);
     total+=st.size;if(total>MAX_TOTAL||entries.length>=MAX_FILES)throw Error('Folder skill terlalu besar.');
     entries.push({bits:[...bits,e.name],data:fs.readFileSync(p)});
    }
   }
  };
  walk(src,[]);
  return entries;
 }
 installFromPath(src,opts={}){
  if(typeof src!=='string'||!src)throw Error('Path skill kosong.');
  const st=fs.statSync(src);
  if(st.isDirectory())return this.installEntries(this.entriesFromFolder(src),opts);
  if(/\.zip$/i.test(src)){
   if(st.size>MAX_DOWNLOAD)throw Error('ZIP skill terlalu besar.');
   return this.installEntries(unzipEntries(fs.readFileSync(src)),opts);
  }
  if(/skill\.md$/i.test(src)||/\.md$/i.test(src)){
   const data=fs.readFileSync(src);if(data.length>MAX_FILE)throw Error('SKILL.md terlalu besar.');
   return this.installEntries([{bits:['SKILL.md'],data}],opts);
  }
  throw Error('Pilih folder skill, file SKILL.md, atau ZIP skill.');
 }
 async fetchBuffer(url){
  const u=new URL(url);
  if(u.protocol!=='https:')throw Error('Hanya tautan https yang bisa dipasang.');
  const res=await fetch(u,{redirect:'follow',headers:{'user-agent':'SYNERA-Skills'},signal:AbortSignal.timeout(60000)});
  if(!res.ok)throw Error('Unduhan gagal: HTTP '+res.status);
  const buf=Buffer.from(await res.arrayBuffer());
  if(buf.length>MAX_DOWNLOAD)throw Error('Unduhan skill terlalu besar.');
  return buf;
 }
 async installFromUrl(url,opts={}){
  const u=new URL(String(url||'').trim());
  if(u.hostname==='github.com'){
   const parts=u.pathname.split('/').filter(Boolean);
   if(parts.length>=2){
    const [owner,repo]=parts;
    const branch=parts[2]==='tree'&&parts[3]?parts[3]:null;
    const sub=parts[2]==='tree'?parts.slice(4):[];
    for(const b of branch?[branch]:['main','master']){
     try{
      const buf=await this.fetchBuffer('https://codeload.github.com/'+owner+'/'+repo+'/zip/refs/heads/'+b);
      let entries=unzipEntries(buf);
      if(sub.length){
       entries=entries.map(e=>({bits:e.bits.slice(1),data:e.data}))
        .filter(e=>sub.every((s,i)=>e.bits[i]===s))
        .map(e=>({bits:e.bits.slice(sub.length),data:e.data})).filter(e=>e.bits.length);
      }
      return this.installEntries(entries,{...opts,source:opts.source||('GitHub '+owner+'/'+repo)});
     }catch(e){if(branch)throw e;}
    }
    throw Error('Repo GitHub tidak bisa diunduh atau tidak berisi SKILL.md.');
   }
  }
  const buf=await this.fetchBuffer(u.href);
  if(/\.zip($|\?)/i.test(u.pathname))return this.installEntries(unzipEntries(buf),opts);
  return this.installEntries([{bits:['SKILL.md'],data:buf}],opts);
 }
 async searchGithub(query,opts={}){
  const q=String(query||'').trim();if(!q)throw Error('Kata pencarian skill kosong.');
  const api='https://api.github.com/search/repositories?q='+encodeURIComponent(q+' skill')+'&sort=stars&order=desc&per_page=8';
  const res=await fetch(api,{headers:{'user-agent':'SYNERA-Skills',accept:'application/vnd.github+json'},signal:AbortSignal.timeout(30000)});
  if(!res.ok)throw Error('Pencarian GitHub gagal: HTTP '+res.status);
  const data=await res.json();
  const repos=(data.items||[]).map(r=>r.full_name);
  // Kandidat dikenal yang benar-benar berisi SKILL.md ikut dicoba.
  for(const known of ['anthropics/skills'])if(!repos.includes(known))repos.push(known);
  const errors=[];
  for(const full of repos.slice(0,9)){
   try{
    const r=await this.installFromUrl('https://github.com/'+full,{...opts,source:'GitHub '+full+' (cari: '+q+')'});
    return {...r,repo:full,query:q};
   }catch(e){errors.push(full+': '+String(e.message||e));}
  }
  throw Error('Skill tidak ditemukan di GitHub untuk "'+q+'". '+errors.slice(0,3).join('; '));
 }
 approvePending(id){
  const dir=path.join(this.pendingRoot,path.basename(String(id||'')));
  let meta={};try{meta=JSON.parse(fs.readFileSync(path.join(dir,'.synera-pending.json'),'utf8'));}catch{}
  const s=this.readSkill(dir,id);if(!s)throw Error('Skill menunggu tidak ditemukan.');
  const skillId=meta.skillId||slug(s.name);
  const target=path.join(this.root,skillId);
  fs.rmSync(target,{recursive:true,force:true});
  fs.renameSync(dir,target);
  fs.rmSync(path.join(target,'.synera-pending.json'),{force:true});
  this.state[skillId]={enabled:true,source:meta.source||'Anggota',installedAt:new Date().toISOString()};
  this.save();
  return {id:skillId,name:s.name};
 }
 rejectPending(id){
  const dir=path.join(this.pendingRoot,path.basename(String(id||'')));
  if(!fs.existsSync(dir))throw Error('Skill menunggu tidak ditemukan.');
  fs.rmSync(dir,{recursive:true,force:true});
  return {ok:true};
 }
 setEnabled(id,enabled){
  const key=path.basename(String(id||''));
  if(!fs.existsSync(path.join(this.root,key,'SKILL.md')))throw Error('Skill tidak ditemukan.');
  this.state[key]={...(this.state[key]||{}),enabled:!!enabled};
  this.save();return {id:key,enabled:!!enabled};
 }
 remove(id){
  const key=path.basename(String(id||''));
  fs.rmSync(path.join(this.root,key),{recursive:true,force:true});
  delete this.state[key];this.save();return {ok:true};
 }
 match(taskText){
  const text=String(taskText||'');
  const lower=' '+text.toLowerCase()+' ';
  const forced=new Set();
  for(const m of text.matchAll(/@skill:([a-z0-9-]+)/gi))forced.add(m[1].toLowerCase());
  for(const m of text.matchAll(/(?:pakai|gunakan|use)\s+skill\s+([a-z0-9][a-z0-9 -]{1,50})/gi))forced.add(slug(m[1].trim()));
  const words=new Set(lower.split(/[^a-z0-9]+/).filter(w=>w.length>2));
  const scored=[];
  for(const item of this.list()){
   if(!item.enabled)continue;
   const s=this.readSkill(path.join(this.root,item.id),item.id);
   let score=0;
   if(forced.has(item.id)||forced.has(slug(item.name)))score+=100;
   const nameWords=slug(item.name).split('-').filter(w=>w.length>2);
   for(const w of nameWords)if(words.has(w))score+=6;
   const descWords=new Set((item.description||'').toLowerCase().split(/[^a-z0-9]+/).filter(w=>w.length>3));
   for(const w of descWords)if(words.has(w))score+=2;
   const triggers=[...s.text.matchAll(/(?:trigger|gunakan (?:saat|ketika|untuk)|use (?:when|for))\s*[:\-]?\s*([^\n]{3,120})/gi)]
    .flatMap(m=>m[1].toLowerCase().split(/[^a-z0-9]+/).filter(w=>w.length>3));
   for(const w of new Set(triggers))if(words.has(w))score+=3;
   if(score>=6)scored.push({...item,score,text:s.text});
  }
  return scored.sort((a,b)=>b.score-a.score).slice(0,3);
 }
 referenceBlock(hit,taskText){
  // Reference playbooks live outside the project folder, so SYNERA inserts
  // the most relevant ones itself; members cannot read the skills folder
  // with project-confined tools.
  const dir=path.join(this.root,hit.id,'references');
  let names=[];try{names=fs.readdirSync(dir).filter(n=>/\.md$/i.test(n));}catch{return '';}
  if(!names.length)return '';
  const words=new Set(String(taskText||'').toLowerCase().split(/[^a-z0-9]+/).filter(w=>w.length>3));
  const scored=names.map(n=>({n,score:n.toLowerCase().split(/[^a-z0-9]+/).filter(w=>words.has(w)).length*3}))
   .sort((a,b)=>b.score-a.score||a.n.localeCompare(b.n));
  let out='\n### References skill '+hit.name+' (tersedia: '+names.join(', ')+')\n';
  for(const {n} of scored.slice(0,2)){
   try{out+='\n#### references/'+n+'\n'+fs.readFileSync(path.join(dir,n),'utf8').slice(0,2500)+'\n';}catch{}
  }
  return out;
 }
 promptBlock(taskText){
  const hits=this.match(taskText);
  if(!hits.length)return '';
  let block='\n\n[SYNERA SKILL — aturan kerja terpasang, ikuti untuk tugas ini]\n';
  hits.forEach((h,i)=>{
   if(i===0){
    block+='\n## Skill: '+h.name+'\n'+h.text.replace(/^---[\s\S]*?---\s*/,'').slice(0,8000)+'\n';
    block+=this.referenceBlock(h,taskText);
   }else{
    block+='\n## Skill terkait: '+h.name+' — '+h.description+'\n';
   }
  });
  return block.slice(0,20000);
 }
}
module.exports={SkillStore,parseSkillMd,unzipEntries,slug};
