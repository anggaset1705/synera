'use strict';
const assert=require('node:assert/strict');
const fs=require('fs'),os=require('os'),path=require('path');
const {AttachmentStore,inspectImage}=require('./attachments');
(async()=>{
 const dir=await fs.promises.mkdtemp(path.join(os.tmpdir(),'kantor-image-'));
 try{
  const b=Buffer.alloc(30);b.write('RIFF',0);b.writeUInt32LE(22,4);b.write('WEBPVP8X',8);b.writeUInt32LE(10,16);b.writeUIntLE(1752-1,24,3);b.writeUIntLE(2336-1,27,3);
  const store=new AttachmentStore(path.join(dir,'files'));
  const capture=await store.capture({downloadAttachment:async(_m,destination)=>{await fs.promises.writeFile(destination,b);return {quality:'original',suggestedName:'poster.png'};}},[{url:'https://gemini.google.com/test',kind:'image',name:'image-1.png'}]);
  assert.equal(capture.warnings.length,0);
  const f=capture.files[0];assert.equal(f.name,'poster.webp');assert.equal(f.width,1752);assert.equal(f.height,2336);assert.equal(f.quality,'original');
  const actual=store.resolve([f.id])[0];assert.deepEqual(await fs.promises.readFile(actual.path),b);
  const preview=await store.capture({service:'gemini',downloadAttachment:async(_m,destination)=>{await fs.promises.writeFile(destination,b);return {quality:'display-reencoded',suggestedName:'preview.webp'};}},[{url:'blob:https://gemini.google.com/test',kind:'image',name:'preview.webp'}]);
  assert.equal(preview.files[0].quality,'display-reencoded');assert.equal(preview.warnings.length,1);assert.match(preview.warnings[0],/pratinjau/);
  const invalid=await store.capture({downloadAttachment:async(_m,p)=>fs.promises.writeFile(p,'<html>not image</html>')},[{url:'https://chatgpt.com/err',kind:'image',name:'failed.png'}]);
  assert.equal(invalid.files.length,0);assert.equal(invalid.warnings.length,1);
  assert.deepEqual(await inspectImage(actual.path),{ext:'.webp',width:1752,height:2336});
  console.log('PASS real image signature, correct extension, exact byte preservation, dimensions and invalid-image rejection');
 }finally{await fs.promises.rm(dir,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
