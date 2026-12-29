'use strict';
// Only a disposable about:blank page is used; no real account or provider message.
const fs=require('fs'),path=require('path'),crypto=require('crypto'),assert=require('node:assert/strict');
module.exports=async(native,root)=>{
const out=path.join(root,'original-view-qa-098.json'),report={ok:false,started:new Date().toISOString(),checks:[],geometry:[]},save=()=>fs.writeFileSync(out,JSON.stringify(report,null,2));
const suffix=crypto.randomBytes(5).toString('hex'),id='agent-provider-qa-'+suffix,profile='qa-original-'+suffix,wait=ms=>new Promise(r=>setTimeout(r,ms));
const evalJs=async expression=>{const r=await native('cdp',{id,method:'Runtime.evaluate',params:{expression,returnByValue:true,awaitPromise:true}});if(r.exceptionDetails)throw Error('Fixture page evaluation failed');return r.result?.value};
const check=(name,v)=>{assert(v,name);report.checks.push(name);save()};
save();
try{
 await native('create',{id,profile,url:'about:blank',title:'Original view QA',width:800,height:600,dockable:true,visible:false});
 await evalJs('window.__qaMarker="same-controller";document.body.innerHTML="<h1>Original DM fixture</h1><input id=field value=draft><button id=btn>Test</button>";document.getElementById("btn").onclick=()=>window.__qaClicked=true;true');
 check('Original account WebView created and queryable',await evalJs('window.__qaMarker')==='same-controller');
 const url=await native('url',{id});
 for(const rect of [{x:130,y:100,width:360,height:260},{x:220,y:150,width:440,height:300}]){
  await native('provider-dock',{id,rect});await wait(400);
  const actual=await native('browser-qa-bounds',{id});report.geometry.push({rect,actual});save();
  check('Native bounds correct '+rect.x,['x','y','width','height'].every(k=>Math.abs(actual[k]-rect[k])<=2)&&Math.abs(actual.controllerWidth-rect.width)<=2&&Math.abs(actual.controllerHeight-rect.height)<=2);
  check('Same controller and draft after dock '+rect.x,await evalJs('window.__qaMarker==="same-controller"&&document.getElementById("field").value==="draft"'));
 }
 const xy=await evalJs('(()=>{const r=document.getElementById("btn").getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()');
 for(const type of ['mousePressed','mouseReleased'])await native('cdp',{id,method:'Input.dispatchMouseEvent',params:{...xy,type,button:'left',clickCount:1}});
 check('Docked provider accepts native mouse input',await evalJs('window.__qaClicked===true'));
 await native('provider-dock',{id,rect:null});await wait(300);
 check('Undock preserves original page and draft',await evalJs('window.__qaMarker==="same-controller"&&document.getElementById("field").value==="draft"'));
 check('No navigation on toggle',await native('url',{id})===url);
 await native('provider-dock',{id,rect:{x:130,y:100,width:360,height:260}});await wait(350);
 check('Reopen same WebView preserves prior interaction',await evalJs('window.__qaClicked===true&&window.__qaMarker==="same-controller"'));
 await native('provider-dock',{id,rect:null});
 report.ok=true;
}catch(e){report.error=String(e.message||e)}
finally{await native('provider-dock',{id,rect:null}).catch(()=>{});await native('destroy',{id}).catch(()=>{});report.finished=new Date().toISOString();save();}
};