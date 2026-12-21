const assert=require('assert/strict'),fs=require('fs'),path=require('path'),os=require('os'),{AttachmentStore}=require('./attachments');
(async()=>{const root=fs.mkdtempSync(path.join(os.tmpdir(),'synera-attachment-'));
try{const file=path.join(root,'fixture.txt');fs.writeFileSync(file,'test persistence');
const dir=path.join(root,'attachments'),before=new AttachmentStore(dir),[f]=await before.import([file]);
const after=new AttachmentStore(dir);assert.equal(fs.readFileSync(after.resolve([f.id])[0].path,'utf8'),'test persistence');
fs.rmSync(after.resolve([f.id])[0].path);
assert.throws(()=>new AttachmentStore(dir).resolve([f.id]));
console.log('PASS persistent attachment index, restored real bytes, missing file rejected');
}finally{fs.rmSync(root,{recursive:true,force:true})}})().catch(e=>{console.error(e);process.exitCode=1});
