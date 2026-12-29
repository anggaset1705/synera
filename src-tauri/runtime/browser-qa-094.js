
'use strict';
// Explicit one-time smoke test using only an isolated local fixture and disposable test profile.
const fs=require('fs'),path=require('path'),http=require('http'),crypto=require('crypto'),{SyneraBrowser}=require('./gateway/synera-browser');
module.exports=async(native,root)=>{
 const out=path.join(root,'browser-qa-094.json'),report={ok:false,tests:[],started:new Date().toISOString()},save=()=>fs.writeFileSync(out,JSON.stringify(report,null,2));
 let server,b;const ids=new Set(),delay=ms=>new Promise(r=>setTimeout(r,ms));
 const pass=name=>{report.tests.push(name);save()};
 try{
  server=http.createServer((_q,r)=>{r.setHeader('Content-Type','text/html');r.end('<!doctype html><title>SYNERA browser QA</title><h1>Local QA</h1><div style="display:none"><input id="hidden-password" type="password"></div><input id="field"><button id="btn" onclick="document.body.dataset.clicked=1">Click</button>')});
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
  const url='http://127.0.0.1:'+server.address().port+'/';
  b=new SyneraBrowser({native:async(op,p)=>{if(op==='browser-create')ids.add(p.id);return native(op,p)},memberName:'QA-'+crypto.randomBytes(4).toString('hex'),root});
  await b.ensure(url);
  if((await b.evaluate('document.title'))!=='SYNERA browser QA')throw Error('Fixture did not load');pass('native WebView navigation');
  if((await b.sensitive()).sensitive)throw Error('Hidden login incorrectly blocks public page');const shot=await b.preview();if(!shot||shot.length<1000)throw Error('Native frame missing');pass('native screenshot with hidden password field');
  await b.evaluate('document.getElementById("hidden-password").parentElement.style.display="block"');if(!(await b.sensitive()).sensitive||await b.preview())throw Error('Visible password must suppress preview');await b.evaluate('document.getElementById("hidden-password").parentElement.style.display="none"');pass('visible password protection');
  await b.evaluate('localStorage.setItem("qa-profile","shared")');
  b.takenOver=true;b.ownerPreviousStatus='Selesai';
  for(const rect of [{x:100,y:110,width:360,height:260},{x:210,y:150,width:420,height:300},{x:60,y:190,width:520,height:250}]){await native('browser-dock',{id:b.pageId,rect});await delay(350);const actual=await native('browser-qa-bounds',{id:b.pageId});report.geometry??=[];report.geometry.push({expected:rect,actual});save();for(const k of ['x','y','width','height'])if(Math.abs(actual[k]-rect[k])>2)throw Error('Native geometry mismatch '+k+' '+JSON.stringify({rect,actual}));if(Math.abs(actual.controllerWidth-rect.width)>2||Math.abs(actual.controllerHeight-rect.height)>2)throw Error('Controller geometry mismatch');}pass('native dock exact physical bounds at three positions and sizes');
  const main=b.pageId,next=await b.ownerControl('new');if(next.tabs.length!==2||next.tabId===main)throw Error('New tab missing');
  await b.ownerControl('navigate',{url});
  for(let i=0;i<30;i++){if(await b.evaluate('document.title').catch(()=>null)==='SYNERA browser QA')break;await delay(150)}
  if(await b.evaluate('localStorage.getItem("qa-profile")')!=='shared')throw Error('Browser profile not shared');
  pass('real second WebView and shared profile');
  await b.ownerControl('switch',{tabId:main});await native('browser-dock',{id:main,rect:{x:100,y:110,width:360,height:260}});
  const xy=await b.evaluate('(()=>{const r=document.getElementById("btn").getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()');
  await native('cdp',{id:main,method:'Input.dispatchMouseEvent',params:{...xy,type:'mousePressed',button:'left',clickCount:1}});
  await native('cdp',{id:main,method:'Input.dispatchMouseEvent',params:{...xy,type:'mouseReleased',button:'left',clickCount:1}});
  if(await b.evaluate('document.body.dataset.clicked')!=='1')throw Error('Docked WebView did not accept input');pass('docked page responds to click');
  await b.evaluate('document.activeElement.blur()');const manualFrame=await b.preview(true);if(!manualFrame||manualFrame.length<1000)throw Error('Manual frame missing');pass('actual safe manual live frame');
  report.phase='switch';save();await b.ownerControl('switch',{tabId:next.tabId});report.phase='close original';save();await b.ownerControl('close',{tabId:main});report.phase='new blank reused';save();await b.ownerControl('new');if(b.pageId!==main)throw Error('Closed tab was not reused');report.phase='dock blank';save();await native('browser-dock',{id:b.pageId,rect:{x:100,y:110,width:360,height:260}});report.phase='handback';save();const start=Date.now();await b.handBack();report.handbackMs=Date.now()-start;if(b.takenOver||report.handbackMs>2000)throw Error('Handback on blank tab slow: '+report.handbackMs);pass('fast native handback on blank tab');
  report.phase='monitor frame after handback';save();await b.ensure(url);let backFrame=null;for(let i=0;i<5&&!backFrame;i++){await delay(350);backFrame=await b.preview();}const parked=await native('browser-qa-bounds',{id:b.pageId});report.parkedGeometry=parked;save();if(parked.x+parked.width>0)throw Error('Parked page overlaps main workspace');if(!backFrame||backFrame.length<1000)throw Error('Live preview unavailable after handback');pass('actual monitoring frame after handback');
  report.ok=true;
 }catch(e){report.error=String(e.message||e)}finally{b?.stopLivePreview();for(const id of ids)await native('browser-park',{id}).catch(()=>{});server?.close();report.finished=new Date().toISOString();save()}
};
