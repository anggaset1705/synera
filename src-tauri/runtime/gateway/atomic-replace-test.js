'use strict';
const fs=require('fs'),path=require('path'),os=require('os'),assert=require('node:assert/strict'),{replaceFile}=require('./atomic-replace');
const err=code=>Object.assign(Error(code),{code});
let calls=0,waits=0;const wait=()=>{waits++;};
replaceFile('a','b',{wait,rename:()=>{if(++calls<4)throw err('EPERM');}});assert.equal(calls,4);assert.equal(waits,3);console.log('PASS brief sharing violation is retried');
calls=0;assert.throws(()=>replaceFile('a','b',{wait,rename:()=>{calls++;throw err('EBUSY');}}),{code:'EBUSY'});assert.equal(calls,12);console.log('PASS a lasting lock still fails with the original error');
calls=0;assert.throws(()=>replaceFile('a','b',{wait,rename:()=>{calls++;throw err('ENOENT');}}),{code:'ENOENT'});assert.equal(calls,1);console.log('PASS other errors are not retried');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'synera-replace-'));
try{const a=path.join(dir,'a'),b=path.join(dir,'b');fs.writeFileSync(a,'new');fs.writeFileSync(b,'old');replaceFile(a,b);assert.equal(fs.readFileSync(b,'utf8'),'new');assert(!fs.existsSync(a));console.log('PASS real replace');}
finally{fs.rmSync(dir,{recursive:true,force:true});}
