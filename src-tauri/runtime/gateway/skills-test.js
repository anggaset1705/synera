'use strict';
const assert=require('assert'),fs=require('fs'),os=require('os'),path=require('path'),cp=require('child_process');
const {SkillStore,parseSkillMd}=require('./skills');
(async()=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'synera-skills-'));
 const store=new SkillStore(tmp);
 // folder install (owner)
 const folder=path.join(tmp,'src','uji-format');
 fs.mkdirSync(path.join(folder,'references'),{recursive:true});
 fs.writeFileSync(path.join(folder,'SKILL.md'),'---\nname: uji-format\ndescription: Format laporan uji dengan penanda khusus\n---\n# Uji Format\nGunakan saat: laporan uji format\nSelalu awali laporan dengan baris PENANDA-SKILL-OK.\n');
 fs.writeFileSync(path.join(folder,'references','catatan.md'),'pendukung');
 fs.writeFileSync(path.join(folder,'.env'),'SECRET=1');
 const r1=store.installFromPath(folder,{source:'Pemilik'});
 assert.equal(r1.pending,false);assert.equal(store.list().length,1);
 assert.equal(store.list()[0].files,2,'file sensitif tidak ikut');
 // matching + prompt
 assert.ok(store.promptBlock('buatkan laporan uji format').includes('PENANDA-SKILL-OK'));
 assert.equal(store.promptBlock('halo apa kabar'),'');
 assert.ok(store.match('pakai skill uji-format sekarang').length===1);
 // disable -> no match
 store.setEnabled('uji-format',false);
 assert.equal(store.promptBlock('buatkan laporan uji format'),'');
 store.setEnabled('uji-format',true);
 // zip pending + approve
 const zipSrc=path.join(tmp,'zipsrc','skill-zip');
 fs.mkdirSync(zipSrc,{recursive:true});
 fs.writeFileSync(path.join(zipSrc,'SKILL.md'),'---\nname: skill-zip\ndescription: Skill dari zip anggota\n---\n# Skill Zip\nAturan zip.\n');
 const zipPath=path.join(tmp,'skill-zip.zip');
 cp.execFileSync(process.env.PYTHON || (process.platform==='win32'?'python':'python3'),['-c','import zipfile,sys,os\nz=zipfile.ZipFile(sys.argv[1],"w",zipfile.ZIP_DEFLATED)\nfor root,dirs,files in os.walk(sys.argv[2]):\n for f in files:\n  p=os.path.join(root,f);z.write(p,os.path.relpath(p,os.path.dirname(sys.argv[2])))\nz.close()',zipPath,zipSrc]);
 const r2=store.installFromPath(zipPath,{source:'ZIP anggota',approve:true,member:'Roland'});
 assert.equal(r2.pending,true);assert.equal(store.pending().length,1);
 assert.equal(store.list().length,1,'pending belum aktif');
 const approved=store.approvePending(r2.id);
 assert.equal(approved.id,'skill-zip');assert.equal(store.list().length,2);
 assert.equal(store.pending().length,0);
 // traversal zip rejected/skipped
 const evil=path.join(tmp,'evil.zip');
 cp.execFileSync(process.env.PYTHON || (process.platform==='win32'?'python':'python3'),['-c','import zipfile,sys\nz=zipfile.ZipFile(sys.argv[1],"w")\nz.writestr("../SKILL.md","# Jahat")\nz.writestr("ok/SKILL.md","---\\nname: ok-skill\\ndescription: ok\\n---\\n# OK\\n")\nz.close()',evil]);
 const r3=store.installFromPath(evil,{approve:true});
 assert.equal(r3.name,'ok-skill');
 store.rejectPending(r3.id);
 assert.ok(!fs.existsSync(path.join(tmp,'SKILL.md')));
 // parse fallback
 assert.equal(parseSkillMd('# Nama Judul\nDeskripsi baris.').name,'Nama Judul');
 // remove
 store.remove('skill-zip');assert.equal(store.list().length,1);
 fs.rmSync(tmp,{recursive:true,force:true});
 console.log('skills-test PASS');
})().catch(e=>{console.error(e);process.exit(1);});
