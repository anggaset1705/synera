'use strict';
// Browser SYNERA: jendela WebView terpisah berlabel SYNERA (bukan browser
// layanan AI anggota). Anggota memberi instruksi alat browser; mesin
// SYNERA yang menjalankannya secara terlihat di PC pemilik. Kata sandi
// dan kode OTP tidak pernah dibaca/diketik anggota: halaman seperti itu
// menjeda pekerjaan dan meminta bantuan pemilik lewat chat.
const path=require('path'),crypto=require('crypto');
const {safePath,redact}=require('./workspace');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const BROWSER_TOOLS=['browser_open','browser_navigate','browser_click','browser_type','browser_upload','browser_read'];
function browserUrl(value){
 const u=new URL(String(value||''));
 if(!['http:','https:'].includes(u.protocol)||u.username||u.password)throw Error('Alamat browser harus http/https tanpa kredensial di URL.');
 return u.href;
}
const SENSITIVE_JS=`(()=>{const els=[...document.querySelectorAll('input')];const hit=els.find(el=>{const t=(el.type||'').toLowerCase(),a=(el.autocomplete||'').toLowerCase(),n=((el.name||'')+' '+(el.id||'')+' '+(el.placeholder||'')).toLowerCase();return t==='password'||a==='one-time-code'||a==='current-password'||a==='new-password'||/\\b(otp|one[- ]?time|kode verifikasi|verification code)\\b/.test(n);});return hit?{sensitive:true,kind:(hit.type||'').toLowerCase()==='password'?'kata sandi':'kode OTP/verifikasi'}:{sensitive:false};})()`;
class SyneraBrowser{
 constructor({native,memberName,root,onEvent=()=>{},onHelp=()=>{},onCard=()=>{}}){
  this.native=native;this.memberName=memberName;this.root=root;
  this.onEvent=onEvent;this.onHelp=onHelp;this.onCard=onCard;
  this.id='agent-synera-browser-'+String(memberName||'anggota').toLowerCase().replace(/[^a-z0-9]+/g,'-');
  this.created=false;this.url='';this.cardStatus='Mengerjakan';this.takenOver=false;
 }
 async cdp(method,params={}){return this.native('cdp',{id:this.id,method,params});}
 async evaluate(expression){
  const data=await this.cdp('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true,userGesture:true});
  if(data.exceptionDetails)throw Error(data.exceptionDetails.exception?.description||data.exceptionDetails.text||'Browser SYNERA gagal menjalankan aksi halaman.');
  return data.result?.value;
 }
 async ensure(url){
  const title='Browser SYNERA — '+this.memberName;
  if(!this.created){
   await this.native('browser-create',{id:this.id,title,url:url||'about:blank'});
   this.created=true;
   // Jendela anggota yang sama bisa sudah ada dari ruang lain; browser-create
   // tidak menavigasi jendela lama, jadi alamat tujuan tetap dibuka eksplisit.
   if(url)await this.native('browser-navigate',{id:this.id,url});
  }else if(url){
   await this.native('browser-navigate',{id:this.id,url});
  }else{
   await this.native('show',{id:this.id}).catch(()=>{});
  }
  await this.waitReady(url);
 }
 async waitReady(expectedUrl){
  let expected=null;try{expected=expectedUrl?new URL(expectedUrl):null;}catch{}
  for(let i=0;i<60;i++){
   try{
    const st=await this.evaluate('({href:location.href,state:document.readyState,title:document.title})');
    let matches=true;
    if(expected&&st?.href){try{const actual=new URL(st.href);matches=actual.origin===expected.origin&&actual.pathname.replace(/\/$/,'')===expected.pathname.replace(/\/$/,'');}catch{matches=false;}}
    if(matches&&st&&st.href&&st.href!=='about:blank'&&(st.state==='complete'||st.state==='interactive')){this.url=st.href;this.title=st.title||'';await wait(300);return st;}
    if(st)this.url=st.href||this.url;
   }catch{}
   await wait(300);
  }
  return {href:this.url,state:'unknown',title:this.title||''};
 }
 async decorate(){
  // Bilah alamat SYNERA adalah baris tetap sendiri di jendela browser
  // (webview terpisah di atas webview halaman), bukan tempelan melayang
  // di halaman: halaman digeser ke bawah dan tidak ada konten tertutup.
  // Judul jendela juga memuat alamat.
  try{
   const url=this.url||'';
   await this.native('title',{id:this.id,title:'Browser SYNERA — '+this.memberName+' — '+url}).catch(()=>{});
   await this.native('browser-bar',{id:this.id,text:(this.takenOver?'Diambil alih pemilik · ':'')+this.memberName+' · '+url}).catch(()=>{});
   // Bersihkan tempelan bilah lama bila halaman masih menyimpannya.
   await this.evaluate(`(()=>{const bar=document.getElementById('synera-browser-bar');if(bar)bar.remove();if(document.documentElement.style.paddingTop==='30px')document.documentElement.style.paddingTop='';return true})()`).catch(()=>{});
  }catch{}
 }
 async preview(){
  try{
   const r=await this.cdp('Page.captureScreenshot',{format:'jpeg',quality:45,fromSurface:true,captureBeyondViewport:false});
   const data=String(r.data||'');
   return data&&data.length<900000?'data:image/jpeg;base64,'+data:null;
  }catch{return null;}
 }
 async card(status){
  this.cardStatus=status||this.cardStatus;
  const preview=await this.preview();
  this.onCard({id:this.cardId||undefined,member:this.memberName,status:this.cardStatus,url:this.url||'',title:this.title||'',preview});
 }
 async sensitive(){
  try{return await this.evaluate(SENSITIVE_JS)||{sensitive:false};}catch{return {sensitive:false};}
 }
 async readState(){
  const st=await this.evaluate(`(()=>{const clean=s=>String(s||'').replace(/\\s+/g,' ').trim().slice(0,300);const fields=[...document.querySelectorAll('input,textarea,select,button,a')].slice(0,60).map(el=>{const t=(el.type||el.tagName||'').toLowerCase();const sensitive=t==='password'||/otp|one-time|verification|kode verifikasi/i.test((el.name||'')+' '+(el.id||'')+' '+(el.autocomplete||''));return {tag:el.tagName.toLowerCase(),type:t,id:el.id||'',name:el.name||'',label:clean(el.innerText||el.placeholder||el.getAttribute('aria-label')||''),value:sensitive?'[tersembunyi]':clean(el.value||'').slice(0,120)};});return {url:location.href,title:document.title,text:clean(document.body?document.body.innerText:'').slice(0,4000),fields};})()`);
  this.url=st.url;this.title=st.title;
  return st;
 }
 async waitOwnerHelp(kind){
  // Jeda: pemilik memasukkan sendiri kata sandi/OTP di jendela Browser
  // SYNERA. Anggota tidak memegang nilainya. Lanjut sendiri sesudah
  // kolom sensitif hilang (form terkirim / halaman berganti).
  this.onEvent('browser-help',kind);
  await this.card('Menunggu bantuan');
  this.onHelp(kind,this.url);
  const started=Date.now();
  while(Date.now()-started<10*60*1000){
   await wait(2000);
   const s=await this.sensitive();
   const st=await this.waitReady().catch(()=>null);
   if(st)this.url=st.href||this.url;
   if(!s.sensitive){
    this.onEvent('browser-help-done',kind);
    await this.decorate();
    await this.card('Mengerjakan');
    return true;
   }
  }
  throw Error('Menunggu bantuan pemilik di Browser SYNERA terlalu lama ('+kind+'). Pekerjaan dijeda; pemilik dapat melanjutkan dari chat.');
 }
 async maybeHelp(){
  const s=await this.sensitive();
  if(s.sensitive)await this.waitOwnerHelp(s.kind||'kata sandi');
  return s.sensitive;
 }
 async locate(selector,text){
  const expr=`(()=>{const sel=${JSON.stringify(selector||'')},txt=${JSON.stringify(String(text||'').toLowerCase())};let el=null;if(sel){try{el=document.querySelector(sel)}catch(e){return {error:'Selector tidak valid: '+sel}}}if(!el&&txt){el=[...document.querySelectorAll('button,a,input,textarea,select,[role=button]')].find(x=>String(x.innerText||x.value||x.placeholder||x.getAttribute('aria-label')||'').toLowerCase().includes(txt));}if(!el)return {error:'Elemen tidak ditemukan'+(sel?' untuk selector '+sel:'')+(txt?' dengan teks '+txt:'')};el.scrollIntoView({block:'center'});const r=el.getBoundingClientRect();el.style.outline='3px solid #f59e0b';el.style.outlineOffset='2px';setTimeout(()=>{el.style.outline=''},1600);return {x:r.left+r.width/2,y:r.top+r.height/2,type:(el.type||'').toLowerCase(),tag:el.tagName.toLowerCase(),name:el.name||'',id:el.id||'',autocomplete:el.autocomplete||''};})()`;
  const found=await this.evaluate(expr);
  if(!found||found.error)throw Error(found?.error||'Elemen tidak ditemukan di Browser SYNERA.');
  await wait(450); // klik/ketik terlihat pemilik
  return found;
 }
 async clickAt(x,y){
  await this.cdp('Input.dispatchMouseEvent',{type:'mouseMoved',x,y});
  await this.cdp('Input.dispatchMouseEvent',{type:'mousePressed',x,y,button:'left',clickCount:1});
  await wait(120);
  await this.cdp('Input.dispatchMouseEvent',{type:'mouseReleased',x,y,button:'left',clickCount:1});
 }
 async waitTurn(){
  // Diambil alih pemilik: anggota berhenti menggerakkan browser sampai
  // pemilik mengembalikan lewat tombol Kembalikan ke anggota.
  const started=Date.now();
  while(this.takenOver){
   if(Date.now()-started>30*60*1000)throw Error('Browser masih diambil alih pemilik. Klik Kembalikan ke anggota untuk melanjutkan.');
   await wait(600);
  }
 }
 async execute(call,opts={}){
  if(opts.owner)this.takenOver=false;else await this.waitTurn();
  const name=call.name,args=call.arguments||call.args||{};
  this.onEvent('browser-tool',name);
  let result;
  if(name==='browser_open'||name==='browser_navigate'){
   this.cardId='browser-card-'+crypto.randomUUID();
   const url=browserUrl(args.url);
   await this.ensure(url);
   result={ok:true,action:name,url:this.url};
  }else if(name==='browser_read'){
   if(!this.created)throw Error('Browser SYNERA belum dibuka. Gunakan browser_open dahulu.');
   await this.native('show',{id:this.id}).catch(()=>{});
   result={ok:true,action:name,...await this.readState()};
  }else if(name==='browser_click'){
   if(!this.created)throw Error('Browser SYNERA belum dibuka. Gunakan browser_open dahulu.');
   await this.native('show',{id:this.id}).catch(()=>{});
   const el=await this.locate(args.selector,args.text);
   await this.clickAt(el.x,el.y);
   await wait(700);await this.waitReady();
   result={ok:true,action:name,url:this.url,clicked:args.selector||args.text||''};
  }else if(name==='browser_type'){
   if(!this.created)throw Error('Browser SYNERA belum dibuka. Gunakan browser_open dahulu.');
   const text=String(args.text??'');
   if(text.length>4000)throw Error('Teks browser terlalu panjang.');
   await this.native('show',{id:this.id}).catch(()=>{});
   const el=await this.locate(args.selector,args.text_label||args.label);
   const sensitive=el.type==='password'||/otp|one-time|verification|kode verifikasi/i.test(el.name+' '+el.id+' '+el.autocomplete);
   if(sensitive){
    // Anggota tidak mengetik kata sandi/OTP: jeda + minta pemilik.
    await this.waitOwnerHelp(el.type==='password'?'kata sandi':'kode OTP/verifikasi');
    result={ok:true,action:name,url:this.url,note:'Kolom sensitif diisi pemilik sendiri di Browser SYNERA; anggota tidak memegang nilainya.'};
   }else{
    await this.clickAt(el.x,el.y);
    await this.evaluate('(()=>{const el=document.activeElement;if(el&&(el.tagName==="INPUT"||el.tagName==="TEXTAREA")){el.focus();el.select&&el.select();}return true})()').catch(()=>{});
    await this.cdp('Input.insertText',{text});
    await wait(350);
    result={ok:true,action:name,url:this.url,typed:text.length+' karakter'};
   }
  }else if(name==='browser_upload'){
   if(!this.created)throw Error('Browser SYNERA belum dibuka. Gunakan browser_open dahulu.');
   if(!this.root)throw Error('Folder proyek belum dipilih untuk unggahan browser.');
   const rel=String(args.path||'');
   const file=await safePath(this.root,rel); // hanya file folder proyek (izin folder)
   await this.native('show',{id:this.id}).catch(()=>{});
   const el=await this.locate(args.selector||'input[type=file]',args.text);
   if(el.type!=='file')throw Error('Elemen unggahan bukan input file.');
   const doc=await this.cdp('DOM.getDocument',{depth:1});
   const node=await this.cdp('DOM.querySelector',{nodeId:doc.root.nodeId,selector:args.selector||'input[type=file]'});
   if(!node.nodeId)throw Error('Input file tidak ditemukan di halaman.');
   await this.cdp('DOM.setFileInputFiles',{nodeId:node.nodeId,files:[file]});
   await wait(500);
   result={ok:true,action:name,url:this.url,uploaded:path.basename(file)};
  }else{
   throw Error('Alat browser tidak dikenal: '+name);
  }
  await this.waitReady().catch(()=>{});
  await this.decorate();
  const helped=await this.maybeHelp();
  const state=await this.readState().catch(()=>({url:this.url,title:this.title,text:'',fields:[]}));
  await this.card('Mengerjakan');
  return {...result,url:state.url||result.url,title:state.title,pageText:String(state.text||'').slice(0,2500),fields:(state.fields||[]).slice(0,40),ownerHelped:helped||undefined};
 }
 async show(){
  if(!this.created)throw Error('Browser SYNERA '+this.memberName+' belum dibuka anggota.');
  // Klik Buka tab = pemilik mengambil alih; anggota berhenti.
  this.takenOver=true;
  await this.native('show',{id:this.id});
  await this.decorate();
  await this.card('Diambil alih pemilik');
  return {ok:true,url:this.url,takenOver:true};
 }
 async handBack(){
  if(!this.takenOver)return {ok:true,url:this.url,takenOver:false};
  this.takenOver=false;
  await this.waitReady().catch(()=>{});
  await this.decorate();
  await this.card('Mengerjakan');
  return {ok:true,url:this.url,takenOver:false};
 }
 async finish(){
  await this.card('Selesai').catch(()=>{});
 }
}
function parseBrowserCalls(text){
 const str=String(text||'');
 if(!/browser_(open|navigate|click|type|upload|read)/.test(str))return null;
 const {jsonCandidates}=require('./workspace');
 for(const candidate of jsonCandidates(str)){
  try{
   const obj=JSON.parse(candidate);
   const calls=Array.isArray(obj.tool_calls)?obj.tool_calls:(Array.isArray(obj.actions)?obj.actions:[]);
   const browser=calls.filter(c=>BROWSER_TOOLS.includes(String(c?.name||c?.op||'')));
   if(browser.length)return browser.map(c=>({name:String(c.name||c.op),arguments:c.arguments||c.args||c}));
  }catch{}
 }
 return null;
}
module.exports={SyneraBrowser,BROWSER_TOOLS,browserUrl,parseBrowserCalls,redact};
