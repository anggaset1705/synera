'use strict';
// 0.18.0 Visual Intelligence. Fixture agents and pictures, real canvas files,
// real PNG bytes, real rules. No provider is contacted.
const fs=require('fs'),os=require('os'),path=require('path'),http=require('http'),zlib=require('zlib'),assert=require('node:assert/strict');
const {DesignCanvas}=require('./design-canvas'),{DesignJobs}=require('./design-job'),{shootBoard}=require('./design-shot'),render=require('./design-render'),V=require('./design-vision');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'synera-vision-'));let n=0;const canvas=()=>new DesignCanvas(path.join(dir,'c'+(++n)+'.json'));
const sleep=ms=>new Promise(r=>setTimeout(r,ms)),call=(name,args)=>({name:'design_'+name,arguments:args}),reply=v=>({ok:true,text:JSON.stringify(v)});
const wait=async(jobs,room)=>{for(let i=0;i<2000;i++){const s=jobs.status(room);if(!s.running)return s;await sleep(3);}throw Error('job did not settle');};
const waitJudge=async(jobs,room)=>{for(let i=0;i<2000;i++){const s=jobs.judgeStatus(room);if(!s.running)return s;await sleep(3);}throw Error('judge did not settle');};
const solo=[{name:'Raka',service:'muse',role:'UI/UX'}],pair=[{name:'Asisten',service:'muse',role:'Master Orchestrator'},{name:'Raka',service:'muse',role:'UI/UX'}];
const board=(id='b')=>call('create_artboard',{id,name:'Beranda',kind:'mobile'}),title=(id='t',text='Selamat datang',extra={})=>call('create_text',{id,artboardId:'b',name:'Judul',text,x:16,y:20,w:300,h:40,style:{fontSize:24},...extra});
const crc=b=>{let c=~0;for(const x of b){c^=x;for(let k=0;k<8;k++)c=c&1?c>>>1^0xedb88320:c>>>1;}return ~c>>>0;};
function png(w,h,at,{bpp=3,filter=0}={}){
 const raw=Buffer.alloc((w*bpp+1)*h),line=y=>Buffer.from(Array.from({length:w},(_,x)=>[...at(x,y),255].slice(0,bpp)).flat());let prev=Buffer.alloc(w*bpp);
 for(let y=0;y<h;y++){const l=line(y),o=y*(w*bpp+1);raw[o]=filter;for(let i=0;i<l.length;i++){const a=i>=bpp?l[i-bpp]:0,b=prev[i],c=i>=bpp?prev[i-bpp]:0,p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c);raw[o+1+i]=l[i]-[0,a,b,(a+b)>>1,pa<=pb&&pa<=pc?a:pb<=pc?b:c][filter];}prev=l;}
 const part=(t,d)=>{const b=Buffer.concat([Buffer.from(t),d]),o=Buffer.alloc(b.length+8);o.writeUInt32BE(d.length);b.copy(o,4);o.writeUInt32BE(crc(b),b.length+4);return o;},head=Buffer.alloc(13);head.writeUInt32BE(w);head.writeUInt32BE(h,4);head[8]=8;head[9]=bpp===4?6:2;
 return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),part('IHDR',head),part('IDAT',zlib.deflateSync(raw)),part('IEND',Buffer.alloc(0))]);
}
const flat={blank:false,flatBand:{y:0,h:10,share:.1},cells:['a']};
// A stand-in for the app: remembers which code each picture shows.
function eyes(facts=()=>flat){const codes=new Map(),looks=[];let i=0;return {codes,looks,look:async({state,artboardId,stamp})=>{const id='f'+(++i);codes.set(id,stamp);const b=state.artboards.find(a=>a.id===artboardId);looks.push({artboardId,...stamp,revision:state.revision});return {fileId:id,board:{id:b.id,name:b.name,w:b.w,h:b.h},view:render.viewport(b,render.STRIP),facts:facts(state,i)};},seen:files=>files.map(f=>({picture:codes.get(f).label,code:codes.get(f).code}))};}
function team({turns,members=pair,facts,say=null,...more}){
 const c=canvas(),e=eyes(facts),log=[],rows=[],said=[];
 const jobs=new DesignJobs({canvasFor:()=>c,look:e.look,onVision:x=>rows.push(x.row),say:x=>said.push(x),send:async(m,p,room,id,cancel,opts)=>{log.push({who:m.name,p,...opts});for(const s of e.codes.values())assert.ok(!p.includes(s.code),'the code never appears in a prompt');return turns({who:m.name,p,opts,c,e,log,review:/READ-ONLY REVIEW/.test(p),look:/LOOK AT YOUR RESULT/.test(p)});},...more});
 return {c,e,log,rows,said,jobs,run:async(extra={})=>{jobs.start({room:'group:a',task:'Buat beranda',members,...extra});return wait(jobs,'group:a');}};
}
const plan={assignments:[{name:'Raka',brief:'Halaman beranda'}]};
const tests={
 'pictures are measured: every PNG filter, blank, empty band, changes'(){
  const draw=(x,y)=>y<44?[11,18,32]:y<100?[x&255,y&255,(x*y)&255]:[255,255,255],view={width:390,height:444,boardW:390,boardH:400,strip:44,scale:.5},b={w:780,h:800};
  for(const bpp of [3,4])for(let filter=0;filter<5;filter++){const f=V.measure(png(390,444,draw,{bpp,filter}),view,b);assert.equal(f.blank,false);assert.deepEqual([f.flatBand.y,f.flatBand.h],[112,688],'band in artboard pixels, filter '+filter);}
  const one=V.measure(png(390,444,draw),view,b);
  assert.equal(V.changedShare(one,V.measure(png(390,444,draw,{filter:4}),view,b)),0);
  assert.equal(V.changedShare(one,V.measure(png(390,444,(x,y)=>y<44?[200,0,0]:draw(x,y)),view,b)),0,'the code strip is not part of the comparison');
  const small=V.changedShare(one,V.measure(png(390,444,(x,y)=>x===200&&y===300?[0,0,0]:draw(x,y)),view,b));assert.ok(small>0&&small<.01,'one changed pixel is noticed');
  assert.equal(V.measure(png(390,444,(x,y)=>y<44?[1,2,3]:[250,250,250]),view,b).blank,true);
  const twice=V.measure(png(780,888,(x,y)=>draw(x>>1,y>>1)),view,b);assert.ok(Math.abs(twice.flatBand.h-688)<=2,'display scaling');
  for(const bad of [Buffer.alloc(0),Buffer.from('not a picture'),png(50,60,draw).subarray(0,80),'x'])assert.equal(V.measure(bad,view,b),null,'unreadable means not measured, not a defect');
  assert.match(V.factLine({label:'P1',facts:one,changed:0}),/empty band is y 112 to 800.*EXACTLY the same/);assert.match(V.factLine({label:'P1',facts:null}),/not measured/);
 },
 async 'the review picture carries its code, the chat picture does not'(){
  const c=canvas(),a=c.apply('R','create_artboard',{kind:'desktop',h:1200}).artboard;c.apply('R','create_text',{artboardId:a.id,text:'Halo'});
  const get=u=>new Promise((res,rej)=>http.get(u,r=>{let b='';r.on('data',d=>b+=d);r.on('end',()=>res(b));}).on('error',rej));let page,size;
  const capture=async(u,w,h)=>{page=await get(u);size=[w,h];return [{id:'f'}];},stamp={label:'P1',code:V.newCode()};
  const r=await shootBoard({state:c.state(),artboardId:a.id,stamp,capture});assert.ok(page.includes(stamp.code));assert.equal(r.view.strip,44);assert.ok(size[1]<=1200&&r.view.boardH+44<=1200);
  const plain=await shootBoard({state:c.state(),artboardId:a.id,capture});assert.ok(!page.includes(stamp.code)&&!/Consolas/.test(page));assert.equal(plain.view.strip,0);
  const codes=new Set(Array.from({length:200},V.newCode));assert.ok(codes.size>195);assert.ok([...codes].every(x=>/^[ACDEFHJKLMNPRTUVWXY3479]{5}$/.test(x)));
 },
 'only the right code for every picture counts as seen'(){
  const p=[{label:'P1',code:'AC347'},{label:'P2',code:'XYH97'}],ok=[{picture:'P1',code:'ac 347'},{picture:'p2',code:'XYH97'}];
  assert.equal(V.readSeen({seen:ok},p),'verified');assert.equal(V.readSeen({seen:ok.slice(1)},p),'mismatch');assert.equal(V.readSeen({seen:[{picture:'P1',code:'XYH97'},{picture:'P2',code:'AC347'}]},p),'mismatch');
  assert.equal(V.readSeen({done:true,report:'indah sekali'},p),'mismatch');assert.equal(V.readSeen({cannot_see:true,seen:ok},p),'unseen');assert.equal(V.readSeen({seen:[]},[]),'mismatch');
 },
 'a marked place is linked to the elements there'(){
  const c=canvas(),a=c.apply('R','create_artboard',{id:'b',kind:'mobile'}).artboard;for(const [id,x,y,w,h] of [['card',10,100,300,200],['label',30,120,100,24],['far',10,700,50,20]])c.apply('R','create_shape',{id,artboardId:'b',x,y,w,h});
  const s=c.state(),p=[{label:'P1',artboardId:'b',board:a}],read=f=>V.readFindings({findings:[{picture:'P1',problem:'Kurang rapi',...f}]},p,s)[0];
  assert.deepEqual(V.elementsAt(s,'b',[25,115,120,40]),['label','card']);c.apply('R','create_shape',{id:'latar',artboardId:'b',x:0,y:0,w:a.w,h:a.h});assert.deepEqual(V.elementsAt(c.state(),'b',[25,115,120,40]),['label','card'],'a background that fills the artboard is not what a small finding is about');assert.equal(read({area:[25,115,120,40]}).elementIds[0],'label');assert.deepEqual(read({area:{x:0,y:690,width:100,height:50}}).elementIds,['far']);
  assert.deepEqual(read({area:[-50,-50,9999,9999]}).area,[0,0,a.w,a.h]);assert.equal(read({area:'atas'}).area,null);assert.equal(read({severity:'must'}).severity,'must');assert.equal(read({severity:'selera'}).severity,'could');
  assert.throws(()=>V.readFindings({findings:[{problem:'Kurang rapi'}]},[p[0],{...p[0],label:'P2'}],s),/picture/);assert.throws(()=>V.readFindings({findings:[{picture:'P1'}]},p,s),/problem/);assert.throws(()=>V.readFindings({findings:'x'},p,s),/list/);
  assert.equal(V.readFindings({findings:Array(40).fill({picture:'P1',problem:'Kurang rapi'})},p,s).length,12);
 },
 async 'a designer looks at the result, fixes what it sees and looks once more'(){
  let k=0;const t=team({members:solo,turns:({opts,look,e,c})=>{k++;
   if(k===1)return reply({tool_calls:[board(),title()]});if(k===2)return reply({done:true,report:'jadi'});
   if(k===3){assert.ok(look);assert.deepEqual(opts.files,['f1']);return reply({seen:e.seen(opts.files),findings:[{picture:'P1',area:[0,0,390,80],severity:'must',problem:'Judul terlalu kecil'}],tool_calls:[call('set_style',{elementId:'t',style:{fontSize:28}})]});}
   if(k===4){assert.deepEqual(opts.files,[]);return reply({done:true,report:'judul besar'});}
   if(k===5){assert.ok(look);assert.deepEqual(opts.files,['f2']);return reply({seen:e.seen(opts.files),findings:[],done:true,report:'rapi'});}throw Error('turn '+k);}});
  const s=await t.run();assert.equal(s.status,'done');assert.equal(k,5);assert.deepEqual(t.rows.map(r=>[r.by,r.kind,r.status,r.revision]),[['Raka','self','verified',2],['Raka','self','verified',3]]);assert.deepEqual(t.rows[0].findings[0].elementIds,['t']);assert.equal(s.vision.length,2);assert.equal(s.live,undefined);
 },
 async 'the Master judges the picture and its findings reach the designer with element ids'(){
  let reviews=0;const t=team({turns:({who,opts,look,review,c,e,p})=>{
   if(who==='Asisten'){if(!review)return reply(plan);reviews++;assert.equal(opts.files.length,1);assert.match(p,/PICTURES of the saved design are attached/);assert.ok(!/You see saved data, not a picture/.test(p));
    return reply(reviews===1?{seen:e.seen(opts.files),done:false,report:'Judul menempel ke atas',message:'Saya lihat judulnya terlalu menempel ke atas.',findings:[{picture:'P1',area:[10,15,310,50],severity:'must',problem:'Judul menempel ke tepi atas'}],fixes:[{name:'Raka',brief:'Turunkan judul'}]}:{seen:e.seen(opts.files),done:true,report:'Sudah rapi',message:'Sudah rapi, bos.',findings:[{picture:'P1',severity:'could',problem:'Warna bisa lebih hangat'}]});}
   if(!c.state().artboards.length)return reply({tool_calls:[board(),title()]});
   if(look)return reply({seen:e.seen(opts.files),findings:[],done:true,report:'bagus'});
   if(/REVISION\./.test(p)){assert.match(p,/Seen by the Master in the picture of revision 2/);assert.match(p,/"elementIds":\["t"\]/);return reply({tool_calls:[call('move_element',{id:'t',x:16,y:60})]});}
   return reply({done:true,report:'selesai'});}});
  const s=await t.run();assert.equal(s.status,'done');assert.equal(s.revisions,1);assert.deepEqual(t.rows.map(r=>r.kind+':'+r.status),['self:verified','review:verified','review:verified']);
  assert.deepEqual(t.said.map(x=>x.text),['Saya lihat judulnya terlalu menempel ke atas.','Sudah rapi, bos.']);assert.deepEqual(t.said[1].vision,{revision:3,boards:1,findings:1,done:true});assert.equal(t.rows[2].findings[0].severity,'could');assert.equal(t.rows[2].boards[0].changed,0,'compared with the last review');
 },
 async 'a guessed code gets one correction, then the review counts as not seen'(){
  const go=async second=>{let r=0;const t=team({turns:({who,opts,look,review,c,e,p})=>{
    if(who==='Asisten'){if(!review)return reply(plan);r++;if(r===2){assert.match(p,/codes in "seen" do not match/);assert.deepEqual(opts.files,[],'the picture is not uploaded twice');}
     return reply({seen:r===2&&second?e.seen(['f2']):[{picture:'P1',code:'AAAAA'}],done:true,report:'Indah sekali',message:'Gambarnya indah sekali',findings:[{picture:'P1',problem:'Tombol pucat'}]});}
    if(!c.state().artboards.length)return reply({tool_calls:[board(),title()]});if(look)return reply({seen:e.seen(opts.files),done:true,report:'ok'});return reply({done:true,report:'selesai'});}});const s=await t.run();return {t,s,r};};
  const good=await go(true);assert.equal(good.t.rows.at(-1).status,'verified');assert.equal(good.t.said.length,1);
  const bad=await go(false);assert.equal(bad.s.status,'done','saved work is not thrown away');assert.equal(bad.r,2);const row=bad.t.rows.at(-1);assert.equal(row.status,'unproven');assert.deepEqual(row.findings,[]);assert.deepEqual(bad.t.said,[],'no claim about a picture in the chat');assert.equal(bad.s.vision.at(-1).status,'unproven');
 },
 async 'an agent that cannot open pictures says so and is not asked again'(){
  let k=0;const t=team({members:solo,turns:({look,opts})=>{k++;if(k===1)return reply({tool_calls:[board(),title()]});if(k===2)return reply({done:true,report:'jadi'});assert.ok(look);return reply({cannot_see:true,seen:[]});}});
  const s=await t.run();assert.equal(s.status,'done');assert.equal(k,3);assert.equal(t.rows[0].status,'unseen');
 },
 async 'done with an open must finding is contradictory and must be corrected'(){
  let r=0;const t=team({turns:({who,opts,look,review,c,e,p})=>{const must={picture:'P1',severity:'must',problem:'Teks terpotong'};
   if(who==='Asisten'){if(!review)return reply(plan);r++;if(r===2)assert.match(p,/contradicts itself/);return reply({seen:e.seen(['f2']),done:true,report:'Oke',findings:r===1?[must]:[]});}
   if(!c.state().artboards.length)return reply({tool_calls:[board(),title()]});if(look)return reply({seen:e.seen(opts.files),done:true,report:'ok'});return reply({done:true,report:'selesai'});}});
  const s=await t.run();assert.equal(s.status,'done');assert.equal(r,2);
 },
 async 'an empty picture of a filled artboard is never accepted'(){
  const t=team({facts:()=>({...flat,blank:true}),turns:({who,opts,look,review,c,e,p})=>{
   if(who==='Asisten')return reply(review?{seen:e.seen(opts.files),done:true,report:'Bagus'}:plan);
   if(!c.state().artboards.length)return reply({tool_calls:[board(),title()]});if(look){assert.match(p,/ONE flat colour/);return reply({seen:e.seen(opts.files),done:true,report:'ok'});}
   return reply({done:true,report:'selesai'});}});
  const s=await t.run();assert.equal(s.status,'blocked');assert.equal(s.revisions,2);assert.match(s.error,/kosong, padahal ada elemen/);assert.ok(t.log.some(x=>x.who==='Raka'&&/one flat colour although it has elements/.test(x.p)));
 },
 async 'a failed upload continues in a fresh chat without pictures; an uncertain send is never repeated'(){
  let k=0;const t=team({members:solo,turns:({opts,p})=>{k++;if(k===1)return reply({tool_calls:[board(),title()]});if(k===2)return reply({done:true,report:'jadi'});
   if(k===3){assert.equal(opts.files.length,1);assert.equal(opts.part,0);return {ok:false,code:'UPLOAD_UNCONFIRMED',error:'Lampiran belum terverifikasi'};}
   assert.deepEqual(opts.files,[]);assert.equal(opts.part,1);assert.match(p,/could not be attached after all/);return reply({cannot_see:true,seen:[],done:true,report:'data rapi'});}});
  const s=await t.run();assert.equal(s.status,'done');assert.equal(k,4);assert.equal(t.rows[0].status,'upload');assert.match(s.vision[0].problem,/belum terverifikasi/);
  let m=0;const u=team({members:solo,turns:()=>{m++;if(m===1)return reply({tool_calls:[board(),title()]});if(m===2)return reply({done:true,report:'jadi'});return {ok:false,code:'SEND_UNCONFIRMED',error:'Pengiriman belum terverifikasi'};}});
  const x=await u.run();assert.equal(x.status,'blocked');assert.equal(m,3,'no second send');assert.equal(x.workers[0].providerCode,'SEND_UNCONFIRMED');assert.equal(u.rows.length,0);
 },
 async 'switched off or a broken camera: the design works as before and says so'(){
  const turns=({who,review,c,opts})=>{assert.deepEqual(opts.files,[]);return who==='Asisten'?reply(review?{done:true,report:'Data sesuai'}:plan):reply(c.state().artboards.length?{done:true,report:'selesai'}:{tool_calls:[board(),title()]});};
  const off=team({turns,looking:()=>false});assert.equal((await off.run()).status,'done');assert.equal(off.e.looks.length,0);assert.ok(off.log.some(x=>/You see saved data, not a picture/.test(x.p)));
  const broken=team({turns,look:async()=>{throw Error('kamera rusak');}});const s=await broken.run();assert.equal(s.status,'done');assert.equal(s.visionProblem,'kamera rusak');assert.equal(broken.rows.length,0);
 },
 async 'the owner can ask for a judgement; it changes nothing and needs proof'(){
  let answer;const t=team({turns:({opts,e,p})=>{assert.equal(opts.judge,true);assert.match(p,/READ-ONLY VISUAL REVIEW/);return reply(answer(e,opts));}}),room='group:a',ask=(x={})=>t.jobs.judge({room,member:solo[0],artboardId:'b',...x});
  assert.throws(()=>ask(),/masih kosong/);t.c.apply('user','create_artboard',{id:'b',name:'Beranda',kind:'mobile'});assert.throws(()=>ask(),/masih kosong/);t.c.apply('user','create_text',{id:'t',artboardId:'b',text:'Halo',x:16,y:20,w:200,h:30});const rev=t.c.state().revision;
  answer=(e,o)=>({seen:e.seen(o.files),report:'Judul jelas, bagian bawah kosong.',findings:[{picture:'P1',area:[0,0,300,60],severity:'could',problem:'Judul bisa lebih besar'}],tool_calls:[call('delete_artboard',{id:'b'})]});
  assert.equal(ask({note:'Apakah judulnya jelas?'}).running,true);assert.throws(()=>ask(),/selesai dulu/);assert.throws(()=>t.jobs.start({room,task:'Buat beranda',members:solo}),/picture review is running/);
  assert.equal((await waitJudge(t.jobs,room)).status,'done');assert.match(t.log[0].p,/Apakah judulnya jelas/);assert.equal(t.rows[0].kind,'owner');assert.equal(t.rows[0].findings[0].elementIds[0],'t');assert.equal(t.c.state().revision,rev);assert.equal(t.c.state().artboards.length,1);
  answer=()=>({seen:[{picture:'P1',code:'WWWWW'}],report:'Sangat indah',findings:[]});ask();const s=await waitJudge(t.jobs,room);assert.equal(s.status,'blocked');assert.match(s.error,/tidak terbukti membuka gambarnya/);assert.equal(t.rows[1].report,'');
  assert.equal(t.jobs.status(room),null,'a judgement is not a design task');
 },
 'judgements survive a restart, stay bounded, and a damaged file is restored'(){
  const file=path.join(dir,'log','r.json'),a=new V.VisionLog(file,3);for(let i=0;i<5;i++)a.add({id:'r'+i,boards:[],findings:[]});assert.deepEqual(new V.VisionLog(file,3).list().map(r=>r.id),['r2','r3','r4']);
  a.list()[0].id='changed';assert.equal(a.list()[0].id,'r2');fs.writeFileSync(file,'{rusak');assert.deepEqual(new V.VisionLog(file).list().map(r=>r.id),['r2','r3','r4']);
  fs.writeFileSync(file,'{rusak');fs.rmSync(file+'.bak');assert.deepEqual(new V.VisionLog(file).list(),[]);
 }
};
(async()=>{let ok=0;try{for(const [name,fn] of Object.entries(tests)){try{await fn();ok++;console.log('PASS '+name);}catch(e){console.error('FAIL '+name+'\n',e);process.exitCode=1;}}console.log(ok+'/'+Object.keys(tests).length);}finally{fs.rmSync(dir,{recursive:true,force:true});}})();
