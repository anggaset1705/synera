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
 constructor({native,memberName,root,onEvent=()=>{},onHelp=()=>{},onCard=()=>{},onReport=null}){
  this.native=native;this.memberName=memberName;this.root=root;
  this.onEvent=onEvent;this.onHelp=onHelp;this.onCard=onCard;this.onReport=onReport;
  this.id='agent-synera-browser-'+String(memberName||'anggota').toLowerCase().replace(/[^a-z0-9]+/g,'-');
  this.created=false;this.url='';this.cardStatus='Mengerjakan';this.takenOver=false;this.active=false;this.waitingHelp=false;this.previewTimer=null;this.cardBusy=false;this.step='';this.address='';this.lastPreview=null;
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
    if(st)this.url=st.href||this.url;if(s.sensitive)clean=0;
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
  if(this.cardBusy&&!status)return;
  const seq=(this.cardSeq=(this.cardSeq||0)+1);
  this.cardStatus=status||this.cardStatus;
  this.cardBusy=true;
  this.onCard({id:this.ensureCardId(),member:this.memberName,status:this.cardStatus,url:this.url||'',title:this.title||'',preview:this.lastPreview,step:this.step,address:this.address});
  try{const preview=this.created?await this.preview():null;if(seq!==this.cardSeq)return;
  if(preview)this.lastPreview=preview;this.onCard({id:this.ensureCardId(),member:this.memberName,status:this.cardStatus,url:this.url||'',title:this.title||'',preview:preview||this.lastPreview,step:this.step,address:this.address});}
  finally{this.cardBusy=false;}
 }
 async setStep(step,address){
  this.step=step||this.step;if(address!==undefined)this.address=address;
  this.onCard({id:this.ensureCardId(),member:this.memberName,status:this.cardStatus,url:this.url||'',title:this.title||'',preview:this.lastPreview,step:this.step,address:this.address});
  await this.card().catch(()=>{});
 }
 async typeAddress(url){
  const shown=String(url).replace(/^https?:\/\//,'');
  await this.setStep('Mengetik alamat…','');
  for(let i=1;i<=shown.length;i+=Math.max(1,Math.ceil(shown.length/18))){
   this.address=shown.slice(0,i);
   this.onCard({id:this.ensureCardId(),member:this.memberName,status:this.cardStatus,url:this.url||'',title:this.title||'',preview:this.lastPreview,step:this.step,address:this.address});
   await wait(70);
  }
  this.address=shown;await this.setStep('Membuka '+shown+'…',shown);
 }
 async typeVisible(selector,text,label){
  await this.waitTurn();
  const el=await this.locate(selector,'');
  await this.setStep('Mengklik kolom '+(label||'pencarian')+'…');
  await this.clickAt(el.x,el.y);
  await this.evaluate('(()=>{const el=document.activeElement;if(el&&(el.tagName==="INPUT"||el.tagName==="TEXTAREA")){el.focus();el.select&&el.select();}return true})()').catch(()=>{});
  await this.setStep('Mengetik “'+text+'”…');
  for(let i=0;i<text.length;i+=3){
   await this.cdp('Input.insertText',{text:text.slice(i,i+3)});
   await wait(90);await this.card().catch(()=>{});
  }
 }
 startLivePreview(){
  this.stopLivePreview();
  this.previewTimer=setInterval(()=>{if(this.active&&!this.takenOver)this.card().catch(()=>{});},1200);
  this.previewTimer.unref?.();
 }
 stopLivePreview(){if(this.previewTimer)clearInterval(this.previewTimer);this.previewTimer=null;}
 begin(url){
  // Kartu Browser muncul seketika di gelembung chat (seperti Muse);
  // jendela browser tidak dibuka sampai pemilik klik Buka tab.
  // SATU gelembung per tugas: selama tugas aktif, begin() ulang (mis.
  // handler chat lalu runGoal, atau alamat berubah garis miring/www)
  // memakai id kartu yang sama dan memperbarui kartu itu di tempat,
  // tidak meninggalkan kartu "Menyiapkan browser…" terpisah di atas.
  if(this.active&&this.cardId){
   if(url)this.url=url;
   this.startLivePreview();
   this.onCard({id:this.cardId,member:this.memberName,status:this.cardStatus,url:this.url,title:this.title||'',preview:this.lastPreview,step:this.step,address:this.address});
   return;
  }
  this.cardId='browser-card-'+crypto.randomUUID();
  this.url=url||this.url;this.title='';this.active=true;this.takenOver=false;this.waitingHelp=false;this.cardStatus='Mengerjakan';
  this.step='Menyiapkan browser…';this.address='';this.lastPreview=null;this.onCard({id:this.cardId,member:this.memberName,status:'Mengerjakan',url:this.url,title:'',preview:null,step:this.step,address:''});
  this.startLivePreview();
 }
 ensureCardId(){if(!this.cardId)this.cardId='browser-card-'+crypto.randomUUID();return this.cardId;}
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
  this.onEvent('browser-help',kind);this.waitingHelp=true;this.step='Menunggu pemilik memasukkan login sendiri…';
  await this.card(this.takenOver?'Diambil alih pemilik':'Menunggu bantuan');
  this.onHelp(kind,this.url);
  const started=Date.now();let clean=0;
  while(Date.now()-started<10*60*1000){
   await wait(2000);
   const s=await this.sensitive();
   const st=await this.waitReady().catch(()=>null);
   if(st)this.url=st.href||this.url;if(s.sensitive)clean=0;
   if(!s.sensitive){clean++;if(clean<2)continue;
    this.waitingHelp=false;this.onEvent('browser-help-done',kind);
    await this.decorate();
    await this.card('Mengerjakan');
    return true;
   }
  }
  this.waitingHelp=false;throw Error('Menunggu bantuan pemilik di Browser SYNERA terlalu lama ('+kind+'). Pekerjaan dijeda; pemilik dapat melanjutkan dari chat.');
 }
 async maybeHelp(){
  const s=await this.sensitive();
  if(s.sensitive){
   if(this.onReport&&this.notifyOwner){
    const state=await this.inspectGoal().catch(()=>({url:this.url,title:this.title,text:'',elements:[]}));
    this.waitingHelp=true;await this.card('Menunggu bantuan');
    await this.naturalReport({...this.classifyPage(state,s),phase:'waiting-owner'},this.notifyOwner,this.onReport);
   }
   await this.waitOwnerHelp(s.kind||'kata sandi');
  }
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
  const started=Date.now();let clean=0;
  while(this.takenOver){
   if(Date.now()-started>30*60*1000)throw Error('Browser masih diambil alih pemilik. Klik Kembalikan ke anggota untuk melanjutkan.');
   await wait(600);
  }
 }
 async execute(call,opts={}){
  if(opts.owner)this.takenOver=false;else await this.waitTurn();
  const name=call.name,args=call.arguments||call.args||{};this.active=true;this.startLivePreview();
  this.onEvent('browser-tool',name);
  let result;
  if(name==='browser_open'||name==='browser_navigate'){
   if(!this.cardId||this.cardStatus==='Selesai')this.cardId='browser-card-'+crypto.randomUUID();
   const url=browserUrl(args.url);
   await this.typeAddress(url);
   await this.ensure(url);
   await this.setStep('Halaman terbuka, membaca isi…');
   result={ok:true,action:name,url:this.url};
  }else if(name==='browser_read'){
   if(!this.created)throw Error('Browser SYNERA belum dibuka. Gunakan browser_open dahulu.');
   result={ok:true,action:name,...await this.readState()};
  }else if(name==='browser_click'){
   if(!this.created)throw Error('Browser SYNERA belum dibuka. Gunakan browser_open dahulu.');
   const el=await this.locate(args.selector,args.text);
   await this.setStep('Mengklik '+(args.text||args.selector||'elemen')+'…');
   await this.card().catch(()=>{});
   await this.clickAt(el.x,el.y);
   await this.setStep('Menunggu halaman sesudah klik…');
   await wait(700);await this.waitReady();
   result={ok:true,action:name,url:this.url,clicked:args.selector||args.text||''};
  }else if(name==='browser_type'){
   if(!this.created)throw Error('Browser SYNERA belum dibuka. Gunakan browser_open dahulu.');
   const text=String(args.text??'');
   if(text.length>4000)throw Error('Teks browser terlalu panjang.');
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
  const helped=opts.deferHelp?false:await this.maybeHelp();
  const state=await this.readState().catch(()=>({url:this.url,title:this.title,text:'',fields:[]}));
  await this.card('Mengerjakan');
  return {...result,url:state.url||result.url,title:state.title,pageText:String(state.text||'').slice(0,2500),fields:(state.fields||[]).slice(0,40),ownerHelped:helped||undefined};
 }

 async inspectGoal(){
  const st=await this.evaluate(`(()=>{const clean=s=>String(s||'').replace(/\s+/g,' ').trim().slice(0,160);const els=[...document.querySelectorAll('a,button,input,textarea,select,[role=button]')].slice(0,120).map(el=>({tag:el.tagName.toLowerCase(),type:(el.type||'').toLowerCase(),label:clean(el.innerText||el.placeholder||el.getAttribute('aria-label')||el.title||el.name||el.id||''),href:el.href||'',name:el.name||'',id:el.id||'',autocomplete:el.autocomplete||''}));const frames=[...document.querySelectorAll('iframe')].slice(0,20).map(f=>({title:clean(f.title||''),src:String(f.src||'').slice(0,200)}));return {url:location.href,title:document.title,text:clean(document.body?document.body.innerText:'').slice(0,2500),elements:els,frames};})()`);
  this.url=st.url;this.title=st.title;return st;
 }
 classifyPage(state={},sensitive={}){
  const text=String(state.text||''),els=state.elements||[],frames=state.frames||[];
  const labels=els.map(el=>String(el.label||'')).filter(Boolean);
  const hay=(text+' '+labels.join(' ')+' '+frames.map(f=>(f.title||'')+' '+(f.src||'')).join(' ')).toLowerCase();
  let kind='page',need='';
  if(sensitive.sensitive){kind=/otp|verifikasi/i.test(sensitive.kind||'')?'otp':'password';need=sensitive.kind||'kata sandi';}
  else if(/recaptcha|hcaptcha|turnstile|captcha|i'?m not a robot|saya bukan robot|verify you are human|verifikasi bahwa anda manusia/.test(hay)){kind='captcha';need='captcha/verifikasi manusia';}
  else if(els.some(el=>el.type==='password')){kind='password';need='kata sandi';}
  else if(els.some(el=>/otp|one-time|verification|kode verifikasi/i.test((el.name||'')+' '+(el.id||'')+' '+(el.autocomplete||'')+' '+(el.label||'')))){kind='otp';need='kode OTP/verifikasi';}
  else if(/\b(log ?in|sign ?in|masuk akun|login member|member login|username|password)\b/i.test(hay)&&els.some(el=>/\b(log ?in|sign ?in|masuk|login)\b/i.test(el.label||'')||/login|signin/i.test(el.href||''))){kind='login';need='login';}
  else if(els.some(el=>/^(accept|allow|approve|authorize|agree|setuju|izinkan|setujui|terima)$/i.test(String(el.label||'').trim()))&&/(consent|permission|authorize|authorization|persetujuan|izin akses|oauth)/i.test(hay)){kind='consent';need='persetujuan pemilik';}
  return {kind,need,url:state.url||this.url||'',title:state.title||this.title||'',text:String(state.text||'').slice(0,1800),elements:els.slice(0,40).map(el=>({tag:el.tag,type:el.type,label:el.label,href:el.href})),frames};
 }
 async naturalReport(observation,notify,reportFn){
  const report=reportFn||this.onReport;
  let text='';
  if(report){
   try{text=String(await report(observation)||'').trim();}
   catch{text='';}
  }
  text=text.replace(/^```(?:\w+)?\s*|\s*```$/g,'').replace(new RegExp('^'+this.memberName.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'\\s*[:：-]\\s*','i'),'').trim().slice(0,1000);
  if(text){notify(text);return text;}
  // Hanya bila anggota benar-benar tidak bisa mengabari (mis. kuota):
  // sistem menyebut itu terus terang, bukan menyamar jadi kata anggota.
  const where=observation.title||observation.url||'halaman ini';
  const fallback=observation.kind==='done'
   ? 'SYNERA Sistem: '+this.memberName+' belum bisa mengabari sendiri, tetapi tujuan browser tercapai di '+where+'.'
   : observation.kind==='blocked'
   ? 'SYNERA Sistem: '+this.memberName+' belum bisa mengabari sendiri. Browser terhalang di '+where+': '+(observation.error||'penyebab belum diketahui')+'.'
   : 'SYNERA Sistem: '+this.memberName+' belum bisa mengabari sendiri. Halaman '+where+' menunggu '+(observation.need||'bantuan pemilik')+'; klik Buka tab pada kartu Browser untuk menanganinya sendiri.';
  notify(fallback);return fallback;
 }
 async waitOwnerCondition(kind){
  this.onEvent('browser-help',kind);this.waitingHelp=true;this.step='Menunggu pemilik menangani '+kind+' sendiri…';
  await this.card(this.takenOver?'Diambil alih pemilik':'Menunggu bantuan');
  this.onHelp(kind,this.url);
  const started=Date.now();let clean=0;
  while(Date.now()-started<10*60*1000){
   await wait(2000);
   const state=await this.inspectGoal().catch(()=>({url:this.url,title:this.title,text:'',elements:[]}));
   const sensitive=await this.sensitive();
   const now=this.classifyPage(state,sensitive);
   if(now.kind!==kind){clean++;if(clean<2)continue;this.waitingHelp=false;this.onEvent('browser-help-done',kind);await this.card('Mengerjakan');return true;}
   clean=0;
  }
  this.waitingHelp=false;throw Error('Menunggu bantuan pemilik di Browser SYNERA terlalu lama ('+kind+'). Pekerjaan dijeda; pemilik dapat melanjutkan dari chat.');
 }
 async runGoal(intent,notify=()=>{},reportFn=null){
  const url=browserUrl(intent.url);
  this.begin(url);
  try{
   await this.execute({name:'browser_open',arguments:{url}},{owner:true,deferHelp:true});
   if(intent.search?.query){
    const selectors={youtube:'input[name="search_query"],input#search',google:'textarea[name="q"],input[name="q"]',github:'input[name="q"],input[type="search"]'};
    await this.typeVisible(selectors[intent.search.site]||selectors.google,intent.search.query,'pencarian');
    await this.setStep('Menekan Enter untuk mencari…');
    await this.cdp('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});
    await this.cdp('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});
    await wait(900);await this.waitReady();await this.card(this.waitingHelp?'Menunggu bantuan':'Mengerjakan');
   }
   let helped=false;
   for(let step=0;step<10;step++){
    await this.waitTurn();
    const state=await this.inspectGoal().catch(()=>({url:this.url,title:this.title,text:'',elements:[]}));
    await this.card(this.waitingHelp?'Menunggu bantuan':'Mengerjakan');
    const sensitive=await this.sensitive();
    const observed=this.classifyPage(state,sensitive);
    if(sensitive.sensitive){
     if(!helped){
      this.waitingHelp=true;await this.card('Menunggu bantuan');
      await this.naturalReport({...observed,goal:intent.goal||'',phase:'waiting-owner'},notify,reportFn);
     }
     helped=true;
     await this.waitOwnerHelp(sensitive.kind||'kata sandi');
     continue;
    }
    if(['captcha','consent'].includes(observed.kind)){
     if(!helped){
      this.waitingHelp=true;await this.card('Menunggu bantuan');
      await this.naturalReport({...observed,goal:intent.goal||'',phase:'waiting-owner'},notify,reportFn);
     }
     helped=true;
     await this.waitOwnerCondition(observed.kind);
     continue;
    }
    if(!intent.needsLogin)break;
    if(helped)break;
    const els=state.elements||[];
    const login=els.find(el=>/\b(log ?in|sign ?in|masuk akun|login member|member login)\b/i.test(el.label)||/login|signin/i.test(el.href));
    const enter=els.find(el=>/click to enter|enter site|masuk situs|klik untuk masuk|^\s*enter\s*$/i.test(el.label));
    const target=login||enter;
    if(!target){
     if(/\b(log ?in|sign ?in|username|password)\b/i.test(state.text||'')){
      this.waitingHelp=true;await this.card('Menunggu bantuan');
      await this.naturalReport({...this.classifyPage(state,sensitive),kind:'login',need:'login',goal:intent.goal||'',phase:'waiting-owner'},notify,reportFn);
      return {ok:true,url:this.url,waitingOwner:true};
     }
     throw Error('Menu login belum ditemukan di halaman ini.');
    }
    this.onEvent('browser-tool','browser_click');
    await this.execute({name:'browser_click',arguments:{text:/click to enter/i.test(target.label)?'click to enter':target.label}},{deferHelp:true});
   }
   const finalState=await this.inspectGoal().catch(()=>({url:this.url,title:this.title,text:'',elements:[]}));
   await this.finish();
   await this.naturalReport({...this.classifyPage(finalState),kind:'done',need:'',goal:intent.goal||'',search:intent.search||null,helped,phase:'done'},notify,reportFn);
   return {ok:true,url:this.url};
  }catch(err){
   this.active=false;this.stopLivePreview();
   await this.card('Terhalang').catch(()=>{});
   const state=await this.inspectGoal().catch(()=>({url:this.url,title:this.title,text:'',elements:[]}));
   await this.naturalReport({...this.classifyPage(state),kind:'blocked',need:'',goal:intent.goal||'',error:String(err.message||err),phase:'blocked'},notify,reportFn);
   throw err;
  }
 }
 async show(){
  // Klik Buka tab = pemilik mengambil alih; anggota berhenti.
  // Jendela bisa belum ada (aplikasi direstart sesudah kartu tersimpan,
  // atau tugas sudah Terhalang): hidupkan lagi ke alamat kartu, jangan
  // menolak dengan "belum dibuka" padahal pratinjau login tampil.
  if(!this.created)await this.ensure(this.url||'about:blank');
  this.takenOver=true;
  await this.native('show',{id:this.id});
  await this.decorate();
  await this.card('Diambil alih pemilik');
  return {ok:true,url:this.url,takenOver:true};
 }
 async handBack(){
  this.takenOver=false;
  await this.native('hide',{id:this.id}).catch(()=>{});
  if(this.created){await this.waitReady().catch(()=>{});await this.decorate();}
  const back=this.active?(this.waitingHelp?'Menunggu bantuan':'Mengerjakan'):(this.cardStatus==='Diambil alih pemilik'?'Menunggu bantuan':this.cardStatus);
  await this.card(back);
  return {ok:true,url:this.url,takenOver:false};
 }
 async finish(){
  this.active=false;this.stopLivePreview();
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
