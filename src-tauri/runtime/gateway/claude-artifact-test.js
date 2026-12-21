'use strict';
const assert=require('assert'),fs=require('fs'),path=require('path'),os=require('os');
const {isArtifactURL}=require('./claude-artifact');
const {AttachmentStore}=require('./attachments');
(async()=>{
 const url='https://claude.ai/artifact/TestFixtureId123';
 assert(isArtifactURL(url));for(const u of ['http://claude.ai/artifact/TestFixtureId123','https://claude.ai.evil.test/artifact/TestFixtureId123','https://claude.ai@evil.test/artifact/TestFixtureId123','https://claude.ai/chat/TestFixtureId123','https://claude.ai/artifact/TestFixtureId123?x=1','https://claude.ai/artifact/../../test','file:///C:/test'])assert(!isArtifactURL(u),u);
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'synera-artifact-test-'));
 try{
 const store=new AttachmentStore(root);
 const m={url,kind:'image',name:'Poster.png',viewer:'claude-artifact',artifactTitle:'Poster'};
 // minimal real PNG fixture, copied unchanged, with original provider label.
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jZ1sAAAAASUVORK5CYII=','base64');
 let out=await store.capture({service:'claude',memberId:'qa',downloadAttachment:async(_m,d)=>{fs.writeFileSync(d,png);return {quality:'claude-export'}}},[m]);
 assert.equal(out.files.length,1);assert.equal(out.files[0].kind,'image');assert(out.files[0].artifact);assert.equal(out.files[0].quality,'claude-export');assert.equal(store.artifact(out.files[0].id).memberId,'qa');assert.deepEqual(fs.readFileSync(store.resolve([out.files[0].id])[0].path),png);assert(!JSON.stringify(out.files).includes(url));
 out=await store.capture({service:'claude',memberId:'qa',downloadAttachment:async()=>{throw Error('test')}},[m]);assert.equal(out.files[0].kind,'artifact');assert.equal(out.files[0].preview,null);assert.throws(()=>store.resolve([out.files[0].id]));assert.equal(store.artifact(out.files[0].id).url,url);
 console.log('PASS artifact URL allowlist, original bytes, private account binding, fallback card, no fake attachment');
 }finally{fs.rmSync(root,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exitCode=1});
