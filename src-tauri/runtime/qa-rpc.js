'use strict';
const fs=require('fs'),path=require('path'),os=require('os'),assert=require('assert/strict'),{spawn,execFileSync}=require('child_process'),readline=require('readline');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'synera-qa-'));
const a=path.join(root,'group'),b=path.join(root,'private'),data=path.join(root,'data');for(const p of [a,b,data])fs.mkdirSync(p);
fs.writeFileSync(path.join(a,'hello.txt'),'before');fs.writeFileSync(path.join(b,'secret.txt'),'ROOM-B');
execFileSync('git',['init','-b','main',a],{stdio:'ignore'});
execFileSync('git',['-C',a,'add','hello.txt'],{stdio:'ignore'});
execFileSync('git',['-C',a,'-c','user.name=SYNERA QA','-c','user.email=qa@example.invalid','commit','-m','fixture'],{stdio:'ignore'});
let nextFolder=a,seq=0;const pending=new Map();
const child=spawn(process.execPath,[path.join(__dirname,'engine.js')],{env:{...process.env,SYNERA_DATA:data},stdio:['pipe','pipe','inherit'],windowsHide:true});
const write=v=>child.stdin.write(JSON.stringify(v)+'\n');
readline.createInterface({input:child.stdout}).on('line',line=>{const v=JSON.parse(line);if(v.type==='native'&&v.method==='dialog')write({type:'native-reply',id:v.id,ok:true,value:[nextFolder]});else if(v.type==='reply'){const p=pending.get(v.id);if(p){clearTimeout(p.t);pending.delete(v.id);v.ok?p.resolve(v.value):p.reject(Error(v.error));}}});
function call(channel,...args){const id=String(++seq);return new Promise((resolve,reject)=>{const t=setTimeout(()=>reject(Error('timeout '+channel)),12000);pending.set(id,{resolve,reject,t});write({type:'invoke',id,channel,args});});}
(async()=>{
 assert.equal((await call('member:status')).ok,true);
 const first=await call('kantor:pick-folder','global');assert.equal(first.ok,true,JSON.stringify(first));
 nextFolder=b;const second=await call('kantor:pick-folder','dm-qa');assert.equal(second.ok,true,JSON.stringify(second));
 assert.equal((await call('kantor:read-file',path.join(a,'hello.txt'),'global')).content,'before');
 assert.equal((await call('kantor:write-file',path.join(a,'hello.txt'),'after','global')).ok,true);
 assert.equal(fs.readFileSync(path.join(a,'hello.txt'),'utf8'),'after');
 assert.equal((await call('kantor:read-file',path.join(b,'secret.txt'),'global')).ok,false);
 assert.equal((await call('kantor:read-file',path.join(b,'secret.txt'),'dm-qa')).content,'ROOM-B');
 assert.equal((await call('kantor:run-command','echo SYNERA_QA','global')).stdout.trim(),'SYNERA_QA');
 const git=await call('kantor:git-status','global');assert.equal(git.ok,true);assert.equal(git.branch,'main');assert.ok(git.changes.some(x=>x.file.trim()==='hello.txt'));
 console.log('PASS actual files, independent group/DM project folders, denied cross-room read, local terminal, real Git status, JSON RPC.');
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{write({type:'shutdown'});child.stdin.end();setTimeout(()=>{child.kill();fs.rmSync(root,{recursive:true,force:true});},600)});
