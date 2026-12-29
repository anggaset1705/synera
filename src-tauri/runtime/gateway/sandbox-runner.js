'use strict';
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),crypto=require('node:crypto');
const [mode,script,outputsJSON]=process.argv.slice(1),outputs=JSON.parse(outputsJSON);
function tree(root){const files=Object.create(null);let n=0,total=0;function walk(d,prefix='',depth=0){if(depth>24)throw Error('depth');for(const e of fs.readdirSync(d,{withFileTypes:true})){const f=path.join(d,e.name),r=prefix+e.name,s=fs.lstatSync(f);if(++n>4000||s.isSymbolicLink())throw Error('unsupported tree');if(s.isDirectory())walk(f,r+'/',depth+1);else if(s.isFile()){if((total+=s.size)>100*1024*1024)throw Error('size');files[r]=crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex')}else throw Error('nonregular')}}walk(root);return files}
try{
 if(Number(process.versions.node.split('.')[0])<22)throw Error('Node 22+ required');
 const before=tree('/input');fs.cpSync('/input','/work',{recursive:true});
 const argv=['--permission','--allow-fs-read=/work','--allow-fs-write=/work','--no-addons'];
 if(mode==='test')argv.push('--test-reporter=tap');
 argv.push('/work/'+script);
 const result=cp.spawnSync(process.execPath,argv,{cwd:'/work',env:{HOME:'/work',TMPDIR:'/work',PATH:'/usr/local/bin:/usr/bin:/bin',NO_COLOR:'1',NODE_DISABLE_COLORS:'1'},timeout:mode==='test'?30000:60000,maxBuffer:256*1024,encoding:'utf8'});
 const ok=result.status===0&&!result.error;
 if(mode==='test'){process.stdout.write(JSON.stringify({ok,tap:String(result.stdout||'').slice(0,262144)}));}
 else{
  if(!ok){process.stdout.write(JSON.stringify({ok:false,files:[]}));}
  else{const after=tree('/work'),expected=new Set([...Object.keys(before),...outputs]);if(Object.keys(after).length!==expected.size||Object.keys(after).some(k=>!expected.has(k))||Object.keys(before).some(k=>before[k]!==after[k]))throw Error('Build changed inputs or generated undeclared files');
   let total=0;const files=outputs.map(p=>{const b=fs.readFileSync('/work/'+p);if(!b.length||b.length>4*1024*1024||(total+=b.length)>8*1024*1024)throw Error('Build output cap');return {path:p,base64:b.toString('base64')}});process.stdout.write(JSON.stringify({ok:true,files}));}
 }
}catch{process.stdout.write(JSON.stringify({ok:false,files:[],tap:''}));process.exitCode=1}
