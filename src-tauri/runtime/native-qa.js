'use strict';
const fs=require('fs'),path=require('path'),http=require('http'),{randomUUID}=require('crypto');
module.exports=async(native,root)=>{
 const report={version:require('./version.json').version,started:new Date().toISOString(),tests:{}};
 const save=()=>fs.writeFileSync(path.join(root,'native-qa.json'),JSON.stringify(report,null,2));
 const sleep=ms=>new Promise(r=>setTimeout(r,ms));
 const listen=(server)=>new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',()=>resolve(server.address().port));});
 const test=async(name,fn)=>{try{report.tests[name]={ok:true,...await fn()};}catch(e){report.tests[name]={ok:false,error:String(e.message||e)};}save();};
 save();
 await test('localhostScreenshot',async()=>{
  let escaped=0;
  const trap=http.createServer((_q,r)=>{escaped++;r.end('blocked')});
  let local;
  try{
   const trapPort=await listen(trap);
   local=http.createServer((_q,r)=>{r.setHeader('Content-Type','text/html');r.end('<!doctype html><html><body style="background:#eef4ff"><h1>SYNERA QA fixture</h1><p>Local review</p><button>Test button</button><img src="http://127.0.0.1:'+trapPort+'/cross-origin"></body></html>')});
   const port=await listen(local);
   const v=await native('preview',{url:'http://127.0.0.1:'+port,width:800,height:600});
   const png=Buffer.from(v.data||'','base64');
   if(png.subarray(0,8).toString('hex')!=='89504e470d0a1a0a'||png.length<1000)throw Error('Invalid screenshot PNG');
   if(escaped)throw Error('Preview isolation violation: cross-origin request reached trap');
   fs.writeFileSync(path.join(root,'qa-localhost.png'),png);
   return {width:png.readUInt32BE(16),height:png.readUInt32BE(20),bytes:png.length,crossOriginRequests:escaped};
  }finally{local?.close();trap.close()}
 });
 await test('profileLifecycle',async()=>{
  const profileA='qa-a-'+randomUUID(),profileB='qa-b-'+randomUUID(),ids=[];
  const open=async(profile)=>{
   const id='agent-'+randomUUID();ids.push(id);
   await native('create',{id,profile,url:'https://example.com/',width:800,height:600,visible:false,title:'SYNERA profile QA'});
   for(let i=0;i<35;i++){try{const v=await native('cdp',{id,method:'Runtime.evaluate',params:{expression:'location.origin',returnByValue:true}});if(v.result?.value==='https://example.com')return id;}catch{}await sleep(300);}
   throw Error('Profile QA public page did not load');
  };
  const evalJS=async(id,expression)=>(await native('cdp',{id,method:'Runtime.evaluate',params:{expression,returnByValue:true,awaitPromise:true}})).result?.value;
  try{
   const a=await open(profileA);const marker=randomUUID();
   if(await evalJS(a,'localStorage.setItem("synera-test",'+JSON.stringify(marker)+');localStorage.getItem("synera-test")')!==marker)throw Error('Profile local storage write failed');
   const b=await open(profileB);if(await evalJS(b,'localStorage.getItem("synera-test")')!==null)throw Error('Profile isolation failed');
   await native('destroy',{id:a});await sleep(800);
   const again=await open(profileA);if(await evalJS(again,'localStorage.getItem("synera-test")')!==marker)throw Error('Persisted profile not restored');
   await evalJS(again,'localStorage.removeItem("synera-test");true');
   return {separateProfiles:true,restoredAfterDestroy:true};
  }finally{for(const id of ids)await native('destroy',{id}).catch(()=>{});}
 });
 report.finished=new Date().toISOString();save();return report;
};
