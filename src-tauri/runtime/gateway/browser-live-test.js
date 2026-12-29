'use strict';
const assert=require('assert');
const {SyneraBrowser}=require('./synera-browser');
const {browserCommand}=require('./browser-command');
(async()=>{
 let page='enter',shown=0,typed='';
 const cards=[],notes=[],observations=[];
 const native=async(method,p)=>{
  if(method==='show')shown++;
  if(method==='browser-create'||method==='browser-navigate'||method==='title'||method==='browser-bar')return true;
  if(method==='cdp'){
   if(p.method==='Page.captureScreenshot')return {data:'aGVsbG8='};
   if(p.method==='Input.insertText'){typed+=p.params.text;return {};}
   if(p.method.startsWith('Input.')){if(page==='enter')page='login';return {};}
   if(p.method==='Runtime.evaluate'){
    const ex=p.params.expression;
    if(ex.includes("querySelectorAll('input')")&&ex.includes('sensitive'))return {result:{value:page==='login'?{sensitive:true,kind:'kata sandi'}:{sensitive:false}}};
    if(ex.includes('elements:els'))return {result:{value:{url:'https://shellauction.net/',title:'shellauction',text:page==='enter'?'click to enter':'login password',elements:page==='enter'?[{tag:'a',type:'',label:'www.shellauction.net click to enter',href:'https://shellauction.net/'}]:[]}}};
    if(ex.includes('scrollIntoView'))return {result:{value:{x:10,y:10,type:'',tag:'a',name:'',id:'',autocomplete:''}}};
    if(ex.includes('fields'))return {result:{value:{url:'https://shellauction.net/',title:'shellauction',text:page,fields:[]}}};
    return {result:{value:{href:'https://shellauction.net/',state:'complete',title:'shellauction'}}};
   }
  }
  return true;
 };
 const browser=new SyneraBrowser({native,memberName:'Roland',root:process.cwd(),onCard:c=>cards.push({...c})});
 const intent=browserCommand('buka browser dan masuk ke shellauction.net dan nanti jika perlu login kabarin saya');
 const run=browser.runGoal(intent,t=>notes.push(t),async obs=>{observations.push(obs);return obs.kind==='password'?'Bos, saya sudah sampai formulir masuknya; kolom kata sandinya tampil, jadi silakan Buka tab dan isi sendiri ya, nanti saya sambung lagi.':'Sudah beres dari sisi saya, bos — halaman sesudah login sudah terbuka.';});
 // Owner enters password via Buka tab, then hands back.
 setTimeout(()=>{browser.show().catch(()=>{});},4500);
 setTimeout(()=>{page='home';browser.handBack().catch(()=>{});},5200);
 const result=await run;
 assert.strictEqual(result.ok,true);
 assert.ok(cards[0].status==='Mengerjakan'&&!cards[0].preview,'kartu Working dulu');
 assert.ok(cards.some(c=>c.address==='https://shellauction.net/'&&/Membuka halaman/.test(c.step||'')),'alamat aktual ditampilkan tanpa simulasi mengetik');
 assert.ok(cards.some(c=>/Mengklik/.test(c.step||'')),'klik terlihat');
 assert.ok(cards.some(c=>c.status==='Menunggu bantuan'),'menunggu login, bukan Selesai');
 assert.ok(notes.some(t=>/kolom kata sandinya tampil/.test(t)),'kabari login natural: '+notes.join(' | '));
 assert.ok(!notes.some(t=>/Menu login sudah tampil bos\. Perlu login/.test(t)),'bukan templat paten');
 assert.ok(observations.some(o=>o.kind==='password'&&/login/.test(o.text)),'anggota membaca keadaan halaman');
 assert.ok(observations.some(o=>o.kind==='done'),'kabar selesai dari observasi');
 assert.strictEqual(cards.at(-1).status,'Selesai');
 assert.strictEqual(shown,1,'show hanya Buka tab pemilik');
 // Satu gelembung per tugas: begin ulang alamat beda memakai id sama.
 const b2cards=[];const b2=new SyneraBrowser({native,memberName:'Aldo',root:process.cwd(),onCard:c=>b2cards.push({...c})});
 b2.begin('https://shellauction.net');const firstId=b2cards[0].id;
 b2.begin('https://www.shellauction.net/login.php');
 assert.ok(b2cards.length>=2&&b2cards.every(c=>c.id===firstId),'begin ulang satu id kartu: '+b2cards.map(c=>c.id).join(','));
 b2.active=false;b2.stopLivePreview();
 // Buka tab sesudah restart/Terhalang: jendela belum ada -> dihidupkan
 // ke alamat kartu, bukan ditolak "belum dibuka".
 const b3=new SyneraBrowser({native,memberName:'Baskara',root:process.cwd(),onCard:()=>{}});
 b3.cardId='browser-card-lama';b3.url='https://www.shellauction.net/login.php';b3.active=true;b3.waitingHelp=true;
 const shownBefore=shown;const revived=await b3.show();
 assert.strictEqual(revived.takenOver,true,'Buka tab menghidupkan jendela');
 assert.strictEqual(shown,shownBefore+1,'jendela tampil sesudah dihidupkan');
 const back=await b3.handBack();
 assert.strictEqual(back.takenOver,false,'Kembalikan ke anggota berfungsi');
 console.log('PASS browser live: kartu Working, alamat aktual, klik enter, menu login, bantuan pemilik, handback, selesai');
})().catch(e=>{console.error(e);process.exit(1);});
