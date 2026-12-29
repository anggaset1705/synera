'use strict';
const fs=require('fs'),path=require('path'),http=require('http'),crypto=require('crypto');
const {announceBrowser}=require('./gateway/browser-announcement'),{SyneraBrowser}=require('./gateway/synera-browser');
module.exports=async function({native,send,root,roster}){
 const report={started:new Date().toISOString(),results:[],finished:null},file=path.join(root,'provider-qa-095.json');
 const save=()=>fs.writeFileSync(file,JSON.stringify(report,null,2));save();
 const wait=ms=>new Promise(r=>setTimeout(r,ms));
 async function check(member,mode){
  const item={provider:member.service,name:member.name,mode,started:new Date().toISOString(),ok:false};report.results.push(item);save();
  const scope='task-qa-'+crypto.randomUUID().replace(/-/g,'');let server,browser;
  const call=prompt=>send(member,prompt,'qa-provider-'+member.service,true,[],scope,{fixedModel:true,replyTimeoutMs:120000});
  try{
   if(mode==='greeting'){
    const start=Date.now(),r=await call('Selamat pagi. Ini pengujian komunikasi SYNERA; balas sapaan singkat dan natural dalam bahasa Indonesia.');
    item.ms=Date.now()-start;item.ok=!!(r?.ok&&String(r.text||'').trim());item.code=r?.code||null;item.replyLength=String(r?.text||'').length;item.error=r?.ok?null:String(r?.error||'Balasan kosong');
   }else{
    const timeline=[];item.timeline=timeline;
    server=http.createServer((req,res)=>{res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<html><title>SYNERA local QA</title><body><h1>SYNERA local QA</h1><p>Halaman pengujian lokal browser. Tidak ada data pengguna.</p></body></html>')});
    await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
    const url='http://127.0.0.1:'+server.address().port+'/';
    browser=new SyneraBrowser({native,memberName:'Provider-QA-095-'+member.service,root:null,onCard:c=>{if(!timeline.includes('card'))timeline.push('card');if(c.preview&&!timeline.includes('frame'))timeline.push('frame');}});
    const started=Date.now();await announceBrowser({goal:'Buka halaman pengujian lokal SYNERA untuk memeriksa judul halaman.',member,send:call,notify:text=>{timeline.push('agent-reply');item.replyLength=text.length;item.announcementMs=Date.now()-started;save()},begin:()=>browser.begin(url)});
    await browser.execute({name:'browser_open',arguments:{url}},{deferHelp:true,readOnly:true});
    for(let i=0;i<15&&!timeline.includes('frame');i++){await browser.captureFrame().catch(()=>{});await wait(400)}
    const st=await browser.readState();item.title=st.title;item.ok=timeline[0]==='agent-reply'&&timeline[1]==='card'&&timeline.includes('frame')&&st.title==='SYNERA local QA';if(!item.ok)item.error='Urutan atau frame belum terverifikasi';await browser.finish();
   }
  }catch(e){item.error=String(e.message||e).slice(0,400);}
  finally{if(browser){browser.active=false;browser.stopLivePreview();if(browser.created)await native('browser-park',{id:browser.pageId}).catch(()=>{});}if(server)server.close();item.finished=new Date().toISOString();save()}
 }
 await Promise.all(roster.map(m=>check(m,m.service==='gemini'?'browser-announcement-and-frame':'greeting')));
 report.finished=new Date().toISOString();save();
};
