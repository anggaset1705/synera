/* SYNERA Design Studio, "Code" tab: one artboard and its page, kept the same.
 * Only builds HTML from what the engine reported; design-studio.js handles clicks. */
(function(root){
'use strict';
const esc=s=>String(s??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const PROPS={text:['teks','text','文本'],fill:['warna isi','fill','填充颜色'],color:['warna teks','text colour','文本颜色'],fontSize:['ukuran huruf','font size','字号'],fontWeight:['tebal huruf','font weight','字重'],fontFamily:['jenis huruf','font','字体'],lineHeight:['jarak baris','line height','行高'],textAlign:['perataan teks','text alignment','文本对齐'],radius:['lengkung sudut','corner radius','圆角半径'],border:['garis tepi','border','边框'],shadow:['bayangan','shadow','阴影'],opacity:['transparansi','opacity','不透明度'],x:['posisi kiri','left position','左位置'],y:['posisi atas','top position','上位置'],w:['lebar','width','宽度'],h:['tinggi','height','高度'],rotation:['putaran','rotation','旋转'],src:['gambar','image','图片'],bg:['latar layar','screen background','屏幕背景'],link:['tujuan tombol','link target','链接目标']};
const GROUPS=[
 ['conflict',['Berubah di dua tempat, pilih salah satu','Changed on both sides, choose one','两处都已更改，选择其一']],
 ['toCode',['Berubah di desain','Changed in the design','设计中已更改']],
 ['toDesign',['Berubah di kode','Changed in the code','代码中已更改']],
 ['newDesign',['Baru di desain','New in the design','设计中新增']],
 ['newCode',['Baru di kode','New in the code','代码中新增']],
 ['goneDesign',['Dihapus di desain, masih ada di kode','Deleted in the design, still in the code','设计中已删除，代码中仍有']],
 ['goneCode',['Hilang dari kode, masih ada di desain','Missing in the code, still in the design','代码中缺失，设计中仍有']],
 ['known',['Sudah berbeda sejak dihubungkan','Different since they were linked','链接以来一直不同']],
 ['twice',['Penandanya dipakai dua kali di halaman','The same marker is used twice in the page','同一标记在页面中使用两次']]
];
const rgba=v=>{const m=/^(\d+),(\d+),(\d+),([\d.]+)$/.exec(String(v));return m?m[4]==='0'?'':m[4]==='1'?'#'+m.slice(1,4).map(x=>(+x).toString(16).padStart(2,'0')).join(''):'rgba('+m.slice(1,5).join(', ')+')':null;};
function html(o){
 const en=o.lang==='en',zh=o.lang==='zh',t=(id,e,z)=>esc(zh?(z??e):en?e:id),art=o.art,v=o.sync,busy=o.busy||v&&v.busy,L=zh?2:en?1:0;
 const link=art&&v&&v.links.find(l=>l.artboardId===art.id);
 let h='<div class="ds-panel-heading"><b>'+t('Kode halaman','Page code','页面代码')+'</b><small>'+esc(art?art.name:'')+'</small></div>';
 if(!v)return h+'<div class="ds-empty-note">'+t('Memuat…','Loading…','加载中…')+'</div>';
 if(v.root===false)return h+'<div class="ds-empty-note">'+t('Pilih folder proyek untuk ruang ini dahulu. Halaman kodenya disimpan di folder itu.','Choose a project folder for this room first. The page code is saved in that folder.','请先为此房间选择项目文件夹。页面代码保存在该文件夹中。')+'</div>';
 const btn=(act,label,more='',cls='',off=false)=>'<button type="button" class="ds-btn'+(cls?' '+cls:'')+'" data-ds-act="'+act+'"'+more+(off||busy||o.blocked?' disabled':'')+'>'+label+'</button>';
 const error=o.error||v.error||link&&link.report&&link.report.error;
 if(error)h+='<p class="ds-error" role="alert">'+esc(error)+'</p>';
 if(o.done)h+='<div class="ds-empty-note" role="status">'+esc(o.done)+'</div>';
 if(busy)h+='<div class="ds-empty-note" role="status">'+t('Sedang membandingkan desain dan kodenya…','Comparing the design and its code…','正在比较设计与其代码…')+'</div>';
 else if(o.blocked)h+='<div class="ds-empty-note">'+t('Tunggu tugas di ruang ini selesai dulu.','Wait until the task in this room is finished.','等待此房间的任务完成。')+'</div>';
 const pick=(name,label)=>{const free=(o.pages||[]).filter(p=>!v.links.some(l=>l.page===p));return '<select class="ds-in" data-code-page="'+name+'" aria-label="'+label+'"'+(busy||!free.length?' disabled':'')+'>'+(free.length?free.map(p=>'<option'+(o.picked&&o.picked[name]===p?' selected':'')+'>'+esc(p)+'</option>').join(''):'<option value="">'+t('Belum ada halaman .html','No .html page yet','尚无 .html 页面')+'</option>')+'</select>';},none=!(o.pages||[]).some(p=>!v.links.some(l=>l.page===p));
 if(!art)h+='<div class="ds-empty-note">'+t('Pilih satu artboard untuk melihat kodenya.','Select an artboard to see its code.','选择一个画板查看其代码。')+'</div>';
 else if(!link){
  h+='<div class="ds-code-step"><b>'+t('Buat halaman dari desain ini','Create a page from this design','从此设计创建页面')+'</b><p>'+t('SYNERA menulis file HTML dan CSS yang tampil sama dengan artboard ini. Ukurannya tetap, belum menyesuaikan layar lain.','SYNERA writes HTML and CSS that look the same as this artboard. The size is fixed; it does not adapt to other screens yet.','SYNERA 编写与此画板外观相同的 HTML 和 CSS。尺寸固定；尚不能适应其他屏幕。')+'</p>'+btn('code-generate',t('Buat halaman','Create page','创建页面'),'','ds-primary')+'</div>';
  h+='<div class="ds-code-step"><b>'+t('Hubungkan halaman yang sudah ada','Link an existing page','链接现有页面')+'</b><p>'+t('Bagian yang teksnya sama akan dikenali dan diberi penanda di file itu.','Parts with the same text are recognised and marked in that file.','文本相同的部分会被识别并在该文件中标记。')+'</p><div class="ds-look-ask">'+pick('connect',t('Halaman yang dihubungkan','Page to link','要链接的页面'))+btn('code-connect',t('Hubungkan','Link','链接'),'','',none)+'</div></div>';
 }else{
  const r=link.report||{items:[],count:0,equal:0},n=r.count,by=k=>r.items.filter(i=>i.kind===k),easy=r.items.some(i=>['toCode','toDesign','newCode'].includes(i.kind)||i.kind==='newDesign'&&!i.agent);
  h+='<div class="ds-code-files"><code>'+esc(link.page)+'</code>'+(link.css?'<code>'+esc(link.css)+'</code>':'')+'</div>';
  if(!r.error)h+='<p class="ds-check-sum">'+(link.stale&&!busy?t('Ada perubahan baru sejak diperiksa.','Something changed since the last check.','自上次检查以来有更改。'):n?'<b class="bad">'+n+'</b> '+t('perbedaan','differences','处差异'):'<b>✓</b> '+t('Desain dan kodenya sama','The design and the code are the same','设计和代码相同'))+' <small>'+(r.total?esc(r.matched+'/'+r.total)+' '+t('elemen terhubung','elements linked','个元素已链接'):'')+'</small></p>';
  h+='<div class="ds-btnrow">'+btn('code-sync',t('Sinkronkan','Sync','同步'),' data-direction="both"','ds-primary',!easy&&!link.stale)+btn('code-check',t('Periksa','Check','检查'))+(link.canUndo?btn('code-undo',t('Batalkan sinkron terakhir','Undo last sync','撤销上次同步')):'')+'</div>';
  if(link.mode==='page')h+='<p class="ds-note">'+t('Susunan halaman ini diatur kodenya sendiri, jadi yang disamakan adalah isi dan tampilannya, bukan posisinya.','The layout of this page is set by its own code, so content and look are kept the same, not positions.','此页面的布局由其自身代码决定，因此保持内容和外观相同，而不是位置。')+'</p>';
  let shown=0;for(const [k,title] of GROUPS){const list=by(k);if(!list.length)continue;const part=list.slice(0,Math.max(0,60-shown));shown+=part.length;if(!part.length)continue;
   h+='<div class="ds-h">'+esc(title[L])+' ('+list.length+')</div>'+part.map(i=>row(i,link)).join('');}
  if(n>shown&&!r.error)h+='<div class="ds-empty-note">'+t('dan ','and ','和 ')+(n-shown)+t(' lagi',' more',' 个更多')+'</div>';
  if(n)h+='<div class="ds-btnrow">'+btn('code-sync',t('Semua ikut desain','Everything follows the design','一切以设计为准'),' data-direction="design"')+btn('code-sync',t('Semua ikut kode','Everything follows the code','一切以代码为准'),' data-direction="code"')+'</div>';
  if(r.items.some(i=>i.agent||i.why||i.stuck))h+='<div class="ds-code-step"><p>'+t('Sebagian perbedaan perlu dikerjakan agent di kodenya.','Some differences need an agent to work on the code.','有些差异需要 Agent 在代码中处理。')+'</p>'+btn('code-task',t('Salin tugasnya ke chat','Copy the task for the chat','复制聊天任务'))+'</div>';
  h+='<label class="ds-check ds-code-auto"><input type="checkbox" data-code-auto'+(link.auto?' checked':'')+(busy?' disabled':'')+'> <span>'+t('Sinkron otomatis. Perubahan di satu sisi langsung diteruskan; yang bertabrakan tetap menunggu bos.','Sync automatically. A change on one side is passed on; conflicts wait for you.','自动同步。一侧的更改会被传递；冲突等待你处理。')+'</span></label>';
  h+=pictures(link);
  h+='<div class="ds-btnrow">'+btn('code-unlink',t('Lepaskan hubungan','Unlink','解除链接'))+'</div><p class="ds-note">'+t('File dan desainnya tidak dihapus.','The files and the design are not deleted.','文件和设计不会被删除。')+'</p>';
 }
 h+='<details class="ds-sec"'+(o.openImport?' open':'')+'><summary>'+t('Jadikan halaman kode sebagai desain','Turn a code page into a design','将代码页面转为设计')+'</summary><p class="ds-note">'+t('SYNERA membuka halaman itu dan membuat artboard baru yang bisa diedit, langsung terhubung ke filenya.','SYNERA opens the page and creates a new editable artboard linked to the file.','SYNERA 打开页面并创建一个链接到文件的新可编辑画板。')+'</p>'+pick('import',t('Halaman yang dijadikan desain','Page to turn into a design','要转为设计的页面'))+'<div class="ds-look-ask"><select class="ds-in" data-code-width aria-label="'+t('Lebar layar','Screen width','屏幕宽度')+'"><option value="1440">'+t('Desktop','Desktop','桌面')+' 1440</option><option value="768">Tablet 768</option><option value="390">'+t('HP','Phone','手机')+' 390</option></select>'+btn('code-import',t('Buat artboard','Create artboard','创建画板'),'','',none)+'</div></details>';
 return h;

 function value(i,side){
  const x=i[side];if(x==null||x==='')return '<i>'+t('kosong','empty','空')+'</i>';const c=['fill','color','bg'].includes(i.prop)?rgba(x):null;
  if(c==='')return '<i>'+t('tanpa warna','no colour','无颜色')+'</i>';if(c)return '<i class="ds-swatch" style="background:'+esc(c)+'"></i>'+esc(c);
  if(i.prop==='src')return t('gambar lain','another image','另一张图片');
  const s=String(x).replace(/(\d+),(\d+),(\d+),([\d.]+)/g,m=>rgba(m)||t('tanpa warna','no colour','无颜色')).replace(/^linear:/,'').replace(/[[\]]/g,'').replace(/\|/g,' → ');
  return esc(s==='none'?zh?'无':en?'none':'tidak ada':s==='ellipse'?zh?'圆形':en?'round':'bulat':s.length>70?s.slice(0,69)+'…':s)+(typeof x==='number'&&['fontSize','radius','x','y','w','h'].includes(i.prop)?' px':'');
 }
 function row(i){
  const exists=i.prop==='exists',p=PROPS[i.prop]||[i.prop,i.prop,i.prop],label=exists?'':' · '+p[L];
  const say={newDesign:i.agent?['Belum ada di halaman. Tempatnya perlu ditentukan agent.','Not in the page yet. An agent has to decide where it goes.','尚不在页面中。需要 Agent 决定其位置。']:['Akan ditulis ke kode.','Will be written to the code.','将写入代码。'],newCode:['Akan ditambahkan ke desain.','Will be added to the design.','将添加到设计。'],twice:['Perbaiki di kodenya: satu penanda untuk satu elemen.','Fix this in the code: one marker for one element.','在代码中修复：一个标记对应一个元素。']}[i.kind];
  const pair={goneDesign:[['Hapus di kode','Delete in the code','在代码中删除'],['Kembalikan ke desain','Restore in the design','在设计中恢复']],goneCode:[['Tulis lagi di kode','Write it again','重新写入'],['Hapus di desain','Delete in the design','在设计中删除']],newCode:[null,['Tambahkan','Add','添加']],newDesign:[['Tulis','Write','写入'],null]}[i.kind]||[['Pakai desain','Use design','使用设计'],['Pakai kode','Use code','使用代码']];
  const acts=i.kind==='twice'?'':['design','code'].map((side,k)=>pair[k]&&!(side==='design'&&i.agent||side==='code'&&i.oneWay)?btn('code-choose',esc(pair[k][L]),' data-key="'+esc(i.key)+'" data-side="'+side+'"','ds-small'):'').join('');
  const why=i.stuck?['Aturan lain di halaman ini masih menimpanya.','Another rule in this page still overrides it.','此页面中的另一条规则仍覆盖它。']:i.why==='children'?['Masih berisi elemen lain, jadi tidak dihapus.','Still contains other elements, so it was not deleted.','仍包含其他元素，因此未被删除。']:i.agent&&!exists?['Kalimat ini tersusun dari beberapa bagian, jadi kodenya diubah lewat agent.','This text is made of several parts, so an agent has to change the code.','此文本由几部分组成，因此需要 Agent 修改代码。']:i.why?['Belum bisa diubah otomatis.','Cannot be changed automatically yet.','尚不能自动更改。']:null;
  return '<div class="ds-code-row '+i.kind+'"><button type="button" class="ds-code-name" data-ds-act="code-show" data-id="'+esc(i.id)+'"><b>'+esc(i.id==='@board'?(zh?'屏幕':en?'Screen':'Layar'):i.name)+'</b>'+esc(label)+'</button>'+(exists?(say?'<small>'+esc(say[L])+'</small>':''):'<div class="ds-code-pair"><span><em>'+t('Desain','Design','设计')+'</em> '+value(i,'design')+'</span><span><em>'+t('Kode','Code','代码')+'</em> '+value(i,'code')+'</span></div>')+(why?'<small>'+esc(why[L])+'</small>':'')+(acts?'<div class="ds-btnrow">'+acts+'</div>':'')+'</div>';
 }
 function pictures(link){
  const p=o.pictures&&o.pictures.artboardId===link.artboardId?o.pictures:null,members=o.members||[];
  let x='<div class="ds-h">'+t('Bandingkan gambarnya','Compare the pictures','比较图片')+'</div><div class="ds-btnrow">'+btn('code-pictures',t('Ambil kedua gambar','Take both pictures','拍摄两张图片'))+'</div>';
  if(p){const d=p.difference;x+='<div class="ds-code-pics"><figure>'+(p.design?'<img src="'+esc(p.design)+'" alt="'+t('Gambar desain','Picture of the design','设计图片')+'">':'')+'<figcaption>'+t('Desain','Design','设计')+'</figcaption></figure><figure>'+(p.page?'<img src="'+esc(p.page)+'" alt="'+t('Gambar halaman','Picture of the page','页面图片')+'">':'')+'<figcaption>'+t('Halaman jadinya','The real page','真实页面')+'</figcaption></figure></div><p class="ds-check-sum">'+(d==null?t('Kedua gambar tidak bisa dibandingkan titik per titik.','The pictures cannot be compared point by point.','图片无法逐点比较。'):d===0&&p.old?t('Saat itu kedua gambar sama persis.','Both pictures were exactly the same then.','两张图片当时完全相同。'):d===0?t('Kedua gambar sama persis.','Both pictures are exactly the same.','两张图片完全相同。'):'<b class="bad">'+Math.max(1,Math.round(d*100))+'%</b> '+t('dari luas gambar berbeda.','of the picture area is different.','的图片区域不同。'))+(p.old?' <small>'+t('Desain atau kodenya sudah berubah sejak gambar ini. Ambil lagi untuk membandingkan yang terbaru.','The design or its code changed since these pictures. Take them again to compare the latest.','自拍摄这些图片以来设计或其代码已更改。重新拍摄以比较最新版本。')+'</small>':'')+'</p>';}
  if(o.canLook&&members.length)x+='<div class="ds-look-ask"><select class="ds-in" data-vision-member aria-label="'+t('Anggota yang membandingkan','Member who compares','进行比较的成员')+'">'+members.map(m=>'<option value="'+esc(m.id)+'"'+(m.id===o.member?' selected':'')+'>'+esc(m.name)+'</option>').join('')+'</select>'+btn('code-look',o.looking?t('Sedang dilihat…','Looking…','查看中…'):t('Minta agent membandingkan','Ask an agent to compare','请 Agent 比较'),'','',o.looking)+'</div>';
  return x+(o.looks||'');
 }
}
// What an agent has to finish in the code, as an ordinary chat task.
function task(link,name,lang){
 const L=lang==='zh'?'zh':lang==='en'?'en':'id',i=L==='zh'?2:L==='en'?1:0;
 const list=(link.report?link.report.items:[]).filter(x=>x.agent||x.why||x.stuck).slice(0,20);
 return (L==='zh'?'更新页面 '+link.page+'，使其遵循 Design Studio 中的设计「'+name+'」。保留每个 data-synera-id 属性。剩余差异：':L==='en'?'Update the page '+link.page+' so that it follows the design "'+name+'" in Design Studio. Keep every data-synera-id attribute. Remaining differences:':'Perbarui halaman '+link.page+' supaya mengikuti desain "'+name+'" di Design Studio. Pertahankan semua atribut data-synera-id. Perbedaan yang tersisa:')+'\n'+list.map((x,k)=>(k+1)+'. '+(x.prop==='exists'?(L==='zh'?'添加元素「':L==='en'?'add the element "':'tambahkan elemen "')+x.name+(L==='zh'?'」':'"')+' (data-synera-id="'+x.id+'")':x.name+' (data-synera-id="'+x.id+'"): '+(PROPS[x.prop]||[x.prop,x.prop,x.prop])[i]+(L==='zh'?' 应为 ':L==='en'?' must be ':' harus ')+JSON.stringify(rgba(x.design)||x.design))).join('\n');
}
const api={html,task,PROPS,rgba};
if(typeof module==='object'&&module.exports)module.exports=api;else root.SYNERA_DSCODE=api;
})(typeof window==='undefined'?globalThis:window);
