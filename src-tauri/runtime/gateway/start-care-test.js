'use strict';
const assert=require('assert'),fs=require('fs'),os=require('os'),path=require('path'),{EventEmitter}=require('events');
const {snapshot,rotateLogs,guardProcess}=require('./start-care');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'synera-start-care-')),data=path.join(root,'data');
try{
 assert.strictEqual(snapshot(root,'1.0.0'),null);// new install: nothing to copy
 fs.mkdirSync(path.join(data,'send-receipts'),{recursive:true});fs.rmSync(path.join(data,'app-version.json'));fs.rmSync(path.join(data,'app-version.json.bak'));
 fs.writeFileSync(path.join(data,'rooms.json'),'{"a":1}');fs.writeFileSync(path.join(data,'credentials.json'),'secret');fs.writeFileSync(path.join(data,'send-receipts','r.json'),'{}');
 const first=snapshot(root,'1.0.0',new Date('2026-12-30T01:00:00Z'));
 assert.strictEqual(fs.readFileSync(path.join(first,'rooms.json'),'utf8'),'{"a":1}');assert(fs.existsSync(path.join(first,'send-receipts','r.json')));assert(!fs.existsSync(path.join(first,'credentials.json')));
 assert.strictEqual(snapshot(root,'1.0.0'),null);// same version: once only
 for(let i=1;i<6;i++)snapshot(root,'1.0.'+i,new Date(Date.UTC(2026,11,30,1+i)));
 assert.strictEqual(fs.readdirSync(path.join(root,'data-snapshots')).length,3);assert(!fs.existsSync(first));
 assert.strictEqual(fs.readFileSync(path.join(data,'rooms.json'),'utf8'),'{"a":1}');
 fs.writeFileSync(path.join(root,'detect.log'),'x'.repeat(50));rotateLogs(root,100);assert(!fs.existsSync(path.join(root,'detect.log.old')));rotateLogs(root,10);assert.strictEqual(fs.statSync(path.join(root,'detect.log.old')).size,50);
 const p=new EventEmitter(),out=[];let code=null;guardProcess(p,t=>out.push(t),c=>{code=c;});
 for(let i=0;i<100;i++)p.emit('unhandledRejection','same');assert(out.length<30&&code===null);
 p.emit('uncaughtException',Error('boom'));assert.strictEqual(code,70);assert(/uncaughtException: Error: boom/.test(out.at(-1)));
 // The real engine process: a stray rejection must not stop it.
 const r=require('child_process').spawnSync(process.execPath,['-e',"require('./start-care').guardProcess(process,t=>process.stderr.write(t));Promise.reject(Error('stray'));setTimeout(()=>{process.stdout.write('alive');setTimeout(()=>{throw Error('fatal')},5)},50)"],{cwd:__dirname,encoding:'utf8'});
 assert.strictEqual(r.stdout,'alive');assert.strictEqual(r.status,70);assert(/stray/.test(r.stderr)&&/fatal/.test(r.stderr));
 console.log('PASS start-care: snapshot, logs, process guard');
}finally{fs.rmSync(root,{recursive:true,force:true});}
