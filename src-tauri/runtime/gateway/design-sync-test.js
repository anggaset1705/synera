'use strict';
// 0.19.0 Design-Code Synchronization. Real files, real canvas, and pages drawn
// by a real browser on this computer. No provider is contacted.
const fs=require('fs'),os=require('os'),path=require('path'),cp=require('child_process'),http=require('http'),assert=require('node:assert/strict');
const {DesignSync,color,gradient,shadow}=require('./design-sync'),P=require('./design-page'),{DesignCanvas}=require('./design-canvas'),{DesignJobs}=require('./design-job'),V=require('./design-vision');
const {syncCommand,runCommand,outcome}=require('./design-sync-chat'),PANEL=require('../../../renderer/design-code-panel.js'),N=require('../../../renderer/system-notice.js');
const tmp=fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()),'synera-sync-'));let n=0;
const browser=[process.env.SYNERA_TEST_BROWSER,'/usr/bin/google-chrome','/usr/bin/chromium','C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe','C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe','C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].find(f=>f&&fs.existsSync(f));
const open=(url,w,h)=>new Promise((res,rej)=>{const f=path.join(tmp,'shot'+(++n)+'.png'),prof=path.join(tmp,'profile'+n);cp.execFile(browser,['--headless=new','--no-sandbox','--disable-gpu','--hide-scrollbars','--no-proxy-server','--no-first-run','--force-device-scale-factor=1','--user-data-dir='+prof,'--window-size='+w+','+h,'--virtual-time-budget=4000','--screenshot='+f,url],{timeout:60000},e=>e&&!fs.existsSync(f)?rej(e):res([{id:f}]));});
function room({guard=()=>{}}={}){
 const root=path.join(tmp,'p'+(++n)),dir=path.join(tmp,'d'+n);fs.mkdirSync(root);fs.mkdirSync(dir);const c=new DesignCanvas(path.join(dir,'c.json')),opened=[];
 const s=new DesignSync({dir,canvasFor:()=>c,rootFor:()=>root,open:(u,w,h)=>{opened.push(w+'x'+h);return open(u,w,h);},guard});
 return {root,dir,c,s,opened,A:(o,a)=>c.apply('user',o,a),el:id=>c.state().elements.find(e=>e.id===id),read:f=>fs.readFileSync(path.join(root,f),'utf8'),put:(f,t)=>{fs.mkdirSync(path.dirname(path.join(root,f)),{recursive:true});fs.writeFileSync(path.join(root,f),t);},swap(f,a,b){const t=this.read(f);assert.ok(t.includes(a),'fixture: '+a);this.put(f,t.replace(a,b));}};
}
const svg='data:image/svg+xml;base64,'+Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10" fill="red"/></svg>').toString('base64');
function shop(r){
 r.A('create_artboard',{id:'b',name:'Beranda Toko',kind:'mobile',bg:'#f8fafc'});
 r.A('create_text',{id:'t',artboardId:'b',name:'Judul',text:'Selamat datang\n& belanja',x:20,y:30,w:350,h:80,style:{fontSize:28,fontWeight:700}});
 r.A('create_shape',{id:'btn',artboardId:'b',name:'Tombol beli',text:'Beli',x:20,y:140,w:200,h:48,style:{fill:'#2563eb',color:'#fff',radius:12,shadow:'md'}});
 r.A('create_shape',{id:'dot',artboardId:'b',shape:'ellipse',x:240,y:140,w:50,h:50,style:{gradient:{from:'#f00',to:'#00f',angle:90}}});
 r.A('create_frame',{id:'card',artboardId:'b',name:'Kartu',x:20,y:220,w:300,h:150});
 r.A('create_image',{id:'pic',artboardId:'b',src:svg,x:20,y:400,w:100,h:100,rotation:10});return r;
}
const kinds=r=>r.items.map(i=>i.kind+' '+i.key).sort();
const pure={
 'colours, gradients and shadows are the same however they are written'(){
  assert.equal(color('#FFF'),color('white'));assert.equal(color('rgb(22 163 74)'),'22,163,74,1');assert.equal(color('hsl(0, 100%, 50%)'),'255,0,0,1');assert.equal(color('rgba(0,0,0,.5)'),color('#00000080'));assert.equal(color('var(--x)'),null);
  assert.equal(gradient('linear-gradient(to right, #111, #333)'),gradient('linear-gradient(90deg, rgb(17, 17, 17) 0%, rgb(51, 51, 51) 100%)'));assert.notEqual(gradient('linear-gradient(#111,#333)'),gradient('linear-gradient(90deg,#111,#333)'));
  assert.equal(shadow('0 8px 24px rgba(15,23,42,.18)'),shadow('rgba(15, 23, 42, 0.18) 0px 8px 24px 0px'));assert.equal(shadow('0 0 0 rgba(0,0,0,0)'),'none');
 },
 'a page is patched in place: comments, spacing and unclosed tags survive'(){
  const src='<!-- <h1>bukan</h1> --><body class=a><ul><li>Satu<li id="x">Dua &amp; tiga</ul><p>Halo <b>bos</b><div>Isi</div><script>if(a<b){"<h1>"}</script>',d=P.readHtml(src);
  assert.deepEqual(d.nodes.map(x=>x.tag),['body','ul','li','li','p','b','div','script']);const li=d.nodes[3];assert.equal(P.textValue(P.textOf(d,li),false),'Dua & tiga');assert.equal(d.nodes[6].parent.tag,'body','a div closes an open paragraph');
  const t=P.textOf(d,li);assert.equal(P.applyEdits(src,[P.setAttr(li,P.ID,'k"1'),{start:t.at[0],end:t.at[1],text:P.htmlText('a<b',false)}]),src.replace('<li id="x">Dua &amp; tiga','<li data-synera-id="k&quot;1" id="x">a&lt;b'));
  const p=P.textOf(d,d.nodes[4]);assert.equal(P.textValue(p,false),'Halo bos');assert.equal(p.at,null,'words over several tags are never written back');
  assert.throws(()=>P.applyEdits('abcdef',[{start:1,end:4,text:''},{start:3,end:5,text:''}]),/bertumpuk/);
 },
 'only the rule of the element changes in a stylesheet'(){
  const css='/* a{b} */\r\n.x{color:red}\r\n@media (max-width:9px){[data-synera-id="t"]{color:blue}}\r\n[data-synera-id=\'t\'] {\r\n  color: red; /* merah */\r\n  background-color: #fff;\r\n  margin: 3px\r\n}\r\n';
  const out=P.setRule(css,'[data-synera-id="t"]',{color:'#000',background:'none','font-size':'9px'});
  assert.ok(out.startsWith(css.slice(0,css.indexOf('color: red;'))));assert.match(out,/color: #000; \/\* merah \*\//);assert.ok(!/background-color/.test(out)&&/background: none;/.test(out)&&/margin: 3px;/.test(out)&&/font-size: 9px;/.test(out));assert.ok(!/[^\r]\n/.test(out),'line endings are kept');
  assert.equal(P.readCss(P.setRule('.a{b:c}','.n',{x:'y'})).length,2);assert.equal(P.dropRules(out,k=>k.startsWith('[data-synera-id="t"]')).includes('merah'),false);assert.match(P.dropRules(out,k=>k.startsWith('[data-synera-id="t"]')),/@media/);
 },
 'chat words: which side follows'(){
  for(const [t,want] of [['samakan kode dengan desain','design'],['Tolong samakan kodenya dengan desain ini','design'],['make the code match the design','design'],['update the code from the design','design'],['samakan desain dengan kode','code'],['sesuaikan desainnya dengan halaman web','code'],['sinkronkan desain dan kode','both'],['sync design and code','both'],['sinkronkan kode dan desain Beranda','both']])assert.equal(syncCommand(t)?.direction,want,t);
  for(const t of ['cek apakah desain dan kode masih sama','apakah kode sudah sama dengan desain?','are the design and the code in sync?'])assert.equal(syncCommand(t)?.action,'check',t);
  for(const t of ['buat kode dari desain ini','buat desain dan kode toko online','@Raka samakan kode dengan desain','jangan samakan kode dengan desain','perbaiki desain beranda','kenapa kode sama dengan desain lama?','samakan kode dengan desain\nlalu buat halaman baru','samakan warna tombol dengan logo','/unified buat desain dan kode'])assert.equal(syncCommand(t),null,t);
 },
 'every answer has both languages and no internal words'(){
  const l={name:'Beranda "A"',page:'beranda.html'};for(const r of [{toCode:2,toDesign:1,left:0},{toCode:2,toDesign:1,left:3},{left:0},{left:4},{error:'File hilang.'}])for(const lang of ['id','en']){const v=N.view({name:'SYNERA Sistem',text:outcome(l,r)},{lang});assert.ok(!/Design sync|Design check|to code|open\./.test(v.text),v.text);assert.ok(v.text.includes('beranda.html'));}
  for(const t of ['Design sync: no linked page.','Design sync: no project folder.','Design linked "Beranda" / beranda.html.'])assert.notEqual(N.view({name:'SYNERA Sistem',text:t},{lang:'id'}).text,N.view({name:'SYNERA Sistem',text:t},{lang:'en'}).text);
 },
 async 'one agent sees both pictures and answers only about the difference'(){
  const r=shop(room()),rows=[],codes=[];let prompt='',files;
  const pic=(label,id)=>({fileId:id,board:{id:'b',name:'Beranda Toko',w:390,h:844},view:{scale:1},facts:{blank:false,flatBand:{y:0,h:1,share:0},cells:['a',label]}});
  const jobs=new DesignJobs({canvasFor:()=>r.c,look:async({stamp})=>{codes.push(stamp);return pic('design','f1');},lookCode:async({stamp,artboardId})=>{assert.equal(artboardId,'b');codes.push(stamp);return pic('page','f2');},onVision:x=>rows.push(x.row),send:async(m,p,rm,id,ctrl,o)=>{prompt=p;files=o.files;return {ok:true,text:JSON.stringify({report:'Halamannya hampir sama.',seen:codes.map(s=>({picture:s.label,code:s.code})),findings:[{picture:'P2',area:[20,140,200,48],severity:'must',problem:'Warna tombol berbeda'}]})};}});
  jobs.judge({room:'global',member:{name:'Raka'},artboardId:'b',compare:true});for(let i=0;i<500&&jobs.judgeStatus('global').running;i++)await new Promise(a=>setTimeout(a,5));
  assert.equal(jobs.judgeStatus('global').error,null);assert.deepEqual(files,['f1','f2']);assert.match(prompt,/P1 is the saved design, P2 is the real web page/);assert.match(prompt,/50% of the picture area differs/);assert.ok(codes.every(s=>!prompt.includes(s.code)));
  assert.equal(rows[0].kind,'compare');assert.equal(rows[0].difference,.5);assert.equal(rows[0].findings[0].elementIds[0],'btn');assert.deepEqual(rows[0].boards.map(b=>!!b.code),[false,true]);
  assert.throws(()=>new DesignJobs({canvasFor:()=>r.c,look:async()=>{},send:async()=>{}}).judge({room:'global',member:{name:'Raka'},artboardId:'b',compare:true}),/belum bisa difoto/);
 },
 'the panel shows every state in both languages and escapes page text'(){
  const art={id:'b',name:'Beranda <x>'},link={artboardId:'b',page:'beranda.html',css:'beranda.css',mode:'page',auto:true,stale:false,canUndo:true,report:{equal:3,count:3,matched:2,total:3,items:[{key:'t|text',id:'t',name:'<img onerror=1>',prop:'text',kind:'conflict',design:'A<b>',code:'B'},{key:'t|fill',id:'t',name:'J',prop:'fill',kind:'toCode',design:'1,2,3,1',code:'0,0,0,0'},{key:'n|exists',id:'n',name:'Baru',prop:'exists',kind:'newDesign',agent:true}]}};
  const show=(lang,o)=>PANEL.html({lang,art,sync:{root:true,busy:null,links:[link]},pages:['beranda.html','lain.html'],members:[{id:'a',name:'Raka'}],canLook:true,...o});
  const id=show('id',{}),en=show('en',{});assert.ok(!/<img onerror|A<b>|Beranda <x>/.test(id+en));assert.match(id,/Berubah di dua tempat/);assert.match(en,/Changed on both sides/);assert.match(id,/data-key="t\|text" data-side="design"/);assert.match(id,/#010203/);assert.ok(!/data-key="n\|exists"/.test(id),'a place in a flowing page is chosen by an agent');
  assert.ok(!/\b(?:Pakai|Samakan|Batalkan|perbedaan|Desain)\b/.test(en.replace(/title="[^"]*"/g,'')));assert.match(show('id',{sync:{root:false,links:[]}}),/Pilih folder proyek/);assert.match(show('id',{sync:{root:true,links:[]}}),/code-generate[\s\S]*lain\.html/);assert.ok(!/<style/.test(id));
  const task=PANEL.task(link,'Beranda',false);assert.match(task,/data-synera-id="n"/);assert.match(task,/beranda\.html/);
  assert.match(show('id',{blocked:true}),/code-sync"[^>]*disabled/);assert.match(show('id',{pictures:{artboardId:'b',design:'data:a',page:'data:b',difference:0}}),/Kedua gambar sama persis/);assert.ok(!/Kedua gambar sama persis/.test(show('id',{pictures:{artboardId:'b',design:'data:a',page:'data:b',difference:0,old:true}})),'old pictures say nothing about now');
 },
 'the app is wired to the engine'(){
  const base=path.join(__dirname,'../../..'),read=f=>fs.readFileSync(path.join(base,f),'utf8'),main=read('src-tauri/runtime/main.js'),html=read('renderer/index.html'),files=JSON.parse(html.match(/id="boot-files">([^<]+)</)[1]);
  assert.ok(files.indexOf('design-code-panel.js')>=0&&files.indexOf('design-code-panel.js')<files.indexOf('design-studio.js'));assert.match(read('renderer/tauri-bridge.js'),/designSync:p=>ipcRenderer\.invoke\('design:sync',p\)/);assert.match(main,/ipcMain\.handle\('design:sync',async\(e,p\)=>\{\s*if\(!mainSender\(e\)\)/);
  for(const a of read('renderer/design-studio.js').match(/codeAction\('(\w+)'/g).map(x=>x.slice(12,-1)))assert.ok(main.includes("a==='"+a+"'"),a);assert.match(main,/guard:syncGuard/);assert.match(main,/s\.due\(room,l\)[\s\S]{0,120}syncGuard\(room\)[\s\S]{0,900}s\.giveUp\(l\)/);
  // Pictures reach the screen only when their address travels as "preview".
  assert.match(main,/return \{preview:f\?getAttachments\(\)\.public\(f\)\.preview:null\}/);assert.match(read('renderer/design-studio.js'),/design: x\.design\.preview, page: x\.page\.preview/);
 }
};
const real={
 async 'a new page looks exactly like the design and both sides agree'(){
  const r=shop(room()),g=await r.s.generate('global','b');assert.deepEqual([g.page,g.css],['beranda-toko.html','beranda-toko.css']);assert.deepEqual(g.report.items,[]);assert.ok(g.report.equal>=60);
  const html=r.read(g.page);assert.match(html,/<h2 data-synera-id="t">Selamat datang\n&amp; belanja<\/h2>/);assert.match(html,/<button data-synera-id="btn" type="button">Beli<\/button>/);assert.ok(fs.existsSync(path.join(r.root,'assets'))&&!/data:image/.test(html));
  assert.ok(!/<script/.test(html));await assert.rejects(r.s.generate('global','b'),/sudah terhubung/);
  const look=async stamp=>{const s=await require('./design-shot').shootBoard({state:r.c.state(),artboardId:'b',stamp,capture:open});return {f:fs.readFileSync(s.files[0].id),v:s.view,b:s.board};},d=await look({label:'P1',code:'AC347'}),q=await r.s.picture('global','b',{label:'P2',code:'XYH97'});
  const diff=V.changedShare(V.measure(d.f,d.v,d.b),V.measure(fs.readFileSync(q.files[0].id),q.view,q.board));assert.ok(diff!==null&&diff<=.02,'the picture of the page equals the design: '+diff);
 },
 async 'changes on both sides travel to the other side, and nothing else changes'(){
  const r=shop(room()),g=await r.s.generate('global','b'),{page,css}=g;
  r.A('update_element',{id:'t',text:'Halo <bos>',style:{fontSize:32}});r.A('move_element',{id:'btn',y:160});r.A('create_text',{id:'baru',artboardId:'b',text:'Baru',x:20,y:600});r.A('update_element',{id:'card',text:'Label'});
  r.swap(css,'background: #2563eb','background-color: rgb(22 163 74)');r.swap(page,'>Beli<','>Beli sekarang<');r.swap(page,'</main>','<div style="position:absolute;left:10px;top:700px;width:80px;height:30px;background:gold">Dari kode</div></main>');r.put('lain.html','x');
  const c=await r.s.check('global','b');assert.deepEqual(kinds(c),['newCode #13|exists','newDesign baru|exists','toCode btn|y','toCode card|text','toCode t|fontSize','toCode t|text','toDesign btn|fill','toDesign btn|text']);
  const before=r.c.state().revision,x=await r.s.sync('global','b');assert.deepEqual([x.toCode,x.toDesign,x.left],[5,3,0]);assert.deepEqual(kinds(x.report),[]);
  assert.equal(r.el('btn').style.fill,'#16a34a');assert.equal(r.el('btn').text,'Beli sekarang');assert.equal(r.el('t').text,'Halo <bos>');const made=r.c.state().elements.find(e=>e.text==='Dari kode');assert.deepEqual([made.x,made.y,made.w,made.h,made.style.fill],[10,700,80,30,'#ffd700']);
  assert.match(r.read(page),/Halo &lt;bos&gt;/);assert.match(r.read(page),/<p data-synera-id="baru">Baru<\/p>/);assert.match(r.read(css),/top: 160px/);assert.equal(r.read('lain.html'),'x');assert.ok(r.c.state().revision-before<=2);
  const again=[r.read(page),r.read(css),r.c.state().revision],y=await r.s.sync('global','b');assert.deepEqual([y.toCode,y.toDesign],[0,0]);assert.deepEqual([r.read(page),r.read(css),r.c.state().revision],again,'a second sync writes nothing');
 },
 async 'a conflict and a deletion wait for the owner; a sync can be undone'(){
  const r=shop(room()),{page,css}=await r.s.generate('global','b');r.A('update_element',{id:'t',text:'Dari desain'});r.swap(page,'Selamat datang\n&amp; belanja','Dari kode');r.A('delete_element',{id:'dot'});r.swap(page,/<div data-synera-id="card">.*\n/.exec(r.read(page))[0],'');
  const all=()=>[r.read(page),r.read(css),r.c.state().revision],old=all(),x=await r.s.sync('global','b');assert.deepEqual(kinds(x.report),['conflict t|text','goneCode card|exists','goneDesign dot|exists']);assert.deepEqual(all(),old,'nothing is overwritten or deleted unasked');
  const files=[r.read(page),r.read(css)],y=await r.s.sync('global','b',{choices:{'t|text':'design','dot|exists':'design','card|exists':'code'}});assert.deepEqual(y.report.items,[]);assert.match(r.read(page),/>Dari desain</);assert.ok(!r.read(page).includes('"dot"')&&!r.read(css).includes('"dot"'));assert.equal(r.el('card'),undefined);
  const u=await r.s.undo('global','b');assert.deepEqual([r.read(page),r.read(css)],files);assert.ok(r.el('card'));assert.deepEqual(kinds(u),['conflict t|text','goneCode card|exists','goneDesign dot|exists']);
  await r.s.sync('global','b',{choices:{'t|text':'code'}});assert.equal(r.el('t').text,'Dari kode');r.A('update_element',{id:'t',text:'Lagi'});await assert.rejects(r.s.undo('global','b'),/sudah berubah lagi/);
 },
 async 'a side that moves while it is being compared is never overwritten'(){
  const r=room();r.c.lockMs=0;shop(r);const {page,css}=await r.s.generate('global','b');r.A('update_element',{id:'t',text:'Versi desain'});const real=r.s.open;let once=true;
  r.s.open=async(...a)=>{const x=await real(...a);if(once){once=false;r.put(css,r.read(css)+'/* diketik barusan */\n');}return x;};await assert.rejects(r.s.sync('global','b'),/baru saja berubah/);assert.ok(r.read(css).endsWith('/* diketik barusan */\n')&&!r.read(page).includes('Versi desain'));
  once=true;r.s.open=async(...a)=>{const x=await real(...a);if(once){once=false;r.A('update_element',{id:'btn',text:'Baru diketik'});}return x;};await assert.rejects(r.s.sync('global','b'),/baru saja berubah/);assert.ok(!r.read(page).includes('Versi desain'));
  r.s.open=real;r.s.guard=()=>{throw Error('Tunggu tugas');};await assert.rejects(r.s.sync('global','b'),/Tunggu tugas/);assert.ok(!r.read(page).includes('Versi desain'));r.s.guard=()=>{};
  // The canvas refuses (an agent holds the element): files go back as they were.
  r.swap(page,'<div data-synera-id="card"></div>','<div data-synera-id="card">Kartu saya</div>');r.c.lockMs=60000;r.c.apply('Raka','update_element',{id:'card',name:'Kartu Raka'});const held=[r.read(page),r.read(css)],rev=r.c.state().revision;await assert.rejects(r.s.sync('global','b'),/dikunci Raka/);assert.deepEqual([r.read(page),r.read(css)],held);assert.equal(r.c.state().revision,rev);
 },
 async 'an existing page becomes a design, and changes go back into its own code'(){
  const r=room();r.put('css/x.css','.hero{background:linear-gradient(to right,#111,#333);padding:40px;color:#fff}.hero h1{font-size:40px;margin:0}.card{border:2px solid tomato;border-radius:9px;padding:16px;margin:20px}a.btn{display:inline-block;background:#0a0;padding:8px 14px}');
  r.put('toko.html','<!doctype html><html><head><title>Toko &amp; Kopi</title><link rel="stylesheet" href="/css/x.css"></head><body><section class=hero><h1>Kopi Enak</h1><p>Diseduh <b>segar</b> tiap hari <a class=btn href=#>Pesan</a></section><div class="card"><h2>Menu</h2><ul><li>Kopi susu<li>Teh</ul></div><script>document.body.innerHTML="x"</script></body></html>');
  const g=await r.s.importPage('global','toko.html',768),b=r.c.state().artboards[0],texts=r.c.state().elements.filter(e=>e.text).map(e=>e.text);assert.equal(b.name,'Toko & Kopi');assert.equal(b.w,768);for(const t of ['Kopi Enak','Diseduh segar tiap hari','Menu','Kopi susu','Teh'])assert.ok(texts.includes(t),t+' in '+texts);assert.deepEqual(g.report.items,[]);
  const h=r.c.state().elements.find(e=>e.text==='Kopi Enak');assert.equal(h.style.fontSize,40);r.A('update_element',{id:h.id,text:'Kopi Mantap',style:{color:'#ffcc00',fontSize:44}});
  const x=await r.s.sync('global',g.artboardId);assert.deepEqual(x.report.items,[],'also against the stronger rule ".hero h1"');assert.match(r.read('toko.html'),/<h1 data-synera-id="[\w-]+">Kopi Mantap<\/h1>/);assert.ok(r.read('css/x.css').startsWith('.hero{background:linear-gradient'));
  const p=r.c.state().elements.find(e=>/^Diseduh/.test(e.text));r.A('update_element',{id:p.id,text:'Kalimat baru'});r.A('create_text',{id:'tambahan',artboardId:g.artboardId,text:'Promo',x:1,y:1});const y=await r.s.sync('global',g.artboardId);assert.deepEqual(y.report.items.map(i=>[i.key,!!i.agent]),[[p.id+'|text',true],['tambahan|exists',true]],'what needs an agent is said, not faked');assert.match(r.read('toko.html'),/Diseduh <b>segar<\/b>/);
  await assert.rejects(r.s.importPage('global','../luar.html'),/Path/);r.put('app.html','<div id="root"></div><script type="module" src="/src/main.js"></script>');await assert.rejects(r.s.importPage('global','app.html'),/JavaScript/);
 },
 async 'a page made by an agent is linked by its markers or by equal words'(){
  const r=shop(room());r.put('index.html','<html><head><style>.t{font-size:28px}</style></head><body><h1 class="t">Selamat datang<br>&amp; belanja</h1><p>Halo</p><button>Beli</button></body></html>');
  const g=await r.s.connect('global','b','index.html');assert.deepEqual([g.matched,g.css],[2,null]);assert.match(r.read('index.html'),/<h1 data-synera-id="t" class="t">/);assert.ok(g.report.items.every(i=>['known','newDesign'].includes(i.kind)));assert.ok(!g.report.items.some(i=>['x','y','w','h'].includes(i.prop)),'a flowing layout is not compared by position');
  const x=await r.s.sync('global','b',{direction:'design'});assert.ok(fs.existsSync(path.join(r.root,'index.css')));assert.match(r.read('index.html'),/<link rel="stylesheet" href="index\.css">/);assert.ok(x.report.items.every(i=>i.prop==='exists'),JSON.stringify(x.report.items));
  assert.match(r.s.brief('global'),/artboard "Beranda Toko" \(id b\) = index\.html \+ index\.css/);r.s.unlink('global','b');assert.equal(r.s.brief('global'),'');
  assert.deepEqual((await r.s.adoptPages('global',['index.html','x.css'])).map(m=>[m.page,m.artboardId]),[['index.html','b']]);assert.equal((await r.s.adoptPages('global',['index.html']))[0].known,true);
  const out=await runCommand(r.s,'global',syncCommand('cek apakah desain dan kode sama'));assert.equal(out.length,1);assert.match(out[0].text,/^Design check "Beranda Toko" \/ index\.html/);
 },
 async 'the measured page is private: a random address, no scripts, only its own folder'(){
  const r=room();r.put('a.html','<h1 data-synera-id="t">x</h1><script>fetch("/~bad")</script><link rel="stylesheet" href="a.css">');r.put('a.css','h1{color:red}');r.put('.env','RAHASIA=1');let seen;
  const get=u=>new Promise(a=>http.get(u,x=>{let b='';x.on('data',d=>b+=d);x.on('end',()=>a([x.statusCode,b,x.headers]));}));
  await assert.rejects(P.show({root:r.root,rel:'a.html',html:r.read('a.html'),width:400,height:300,timeoutMs:15000,open:async u=>{const base=u.slice(0,-6),o=new URL(u).origin;seen=[await get(u),await get(base+'a.css'),await get(base+'.env'),await get(base+'..%2f..%2fetc/x.css'),await get(o+'/a.css'),await get(o+'/a.html')];}}),/tidak bisa diukur/);
  assert.deepEqual(seen.map(x=>x[0]),[200,200,404,404,404,404]);assert.match(seen[0][2]['content-security-policy'],/default-src 'none'.*script-src 'nonce-/);assert.ok(!seen.some(x=>x[1].includes('RAHASIA')));
 },
 async 'an automatic link also carries what a check saw first, and does not repeat a failure'(){
  const r=shop(room()),{page}=await r.s.generate('global','b'),l=r.s.link('global','b');assert.equal(await r.s.due('global',l),false,'nothing changed');
  r.swap(page,'>Beli<','>Pesan<');assert.equal(await r.s.due('global',l),false,'wait one look');await r.s.check('global','b');assert.equal(await r.s.stale('global',l),false);assert.equal(await r.s.due('global',l),true,'a check does not swallow the work');
  r.s.giveUp(l);assert.equal(await r.s.due('global',l),false);r.A('update_element',{id:'t',text:'Dan ini'});await r.s.due('global',l);assert.equal(await r.s.due('global',l),true,'a new change is a new try');
  await r.s.sync('global','b');assert.equal(r.el('btn').text,'Pesan');assert.match(r.read(page),/Dan ini/);for(let i=0;i<3;i++)assert.equal(await r.s.due('global',l),false);
  r.A('update_element',{id:'t',text:'Dari desain'});r.swap(page,'>Dan ini<','>Dari kode<');await r.s.sync('global','b');for(let i=0;i<3;i++)assert.equal(await r.s.due('global',l),false,'a conflict waits for the owner');
 },
 async 'links survive a restart and unreadable link data is left alone'(){
  const r=shop(room());await r.s.generate('global','b');r.s.setAuto('global','b',true);const s=new DesignSync({dir:r.dir,canvasFor:()=>r.c,rootFor:()=>r.root,open}),v=await s.view('global');assert.equal(v.links[0].auto,true);assert.equal(v.links[0].stale,false);const mark=v.links[0].mark;assert.ok(mark);r.put('beranda-toko.css',r.read('beranda-toko.css')+'\n/* x */');assert.notEqual((await s.view('global')).links[0].mark,mark);
  r.A('move_element',{id:'t',x:25});assert.equal((await s.view('global')).links[0].stale,true);assert.equal(new DesignSync({dir:r.dir,canvasFor:()=>r.c,rootFor:()=>path.join(r.root,'lain'),open}).links('global').length,0,'another project folder has its own links');
  fs.rmSync(path.join(r.root,'beranda-toko.css'));await assert.rejects(s.check('global','b'),/tidak ada lagi/);const f=s.file('global');fs.writeFileSync(f,'{rusak');assert.throws(()=>new DesignSync({dir:r.dir,canvasFor:()=>r.c,rootFor:()=>r.root,open}).links('global'),/tidak terbaca/);assert.equal(fs.readFileSync(f,'utf8'),'{rusak');
 }
};
(async()=>{
 const only=process.argv[2];
 const run=async([name,test])=>{if(only&&!name.includes(only))return;try{await test();}catch(e){console.error('FAIL '+name);throw e;}};
 for(const t of Object.entries(pure))await run(t);
 const queue=browser?Object.entries(real):[];await Promise.all([1,2,3].map(async()=>{while(queue.length)await run(queue.shift());}));
 console.log('PASS design and code sync: '+Object.keys(pure).length+' groups'+(browser?' and '+Object.keys(real).length+' groups in a real browser':'; NO BROWSER FOUND, page tests skipped'));
})().then(()=>{try{fs.rmSync(tmp,{recursive:true,force:true});}catch{}},e=>{console.error(e);process.exit(1);});
