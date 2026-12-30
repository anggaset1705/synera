'use strict';
// 0.17.0 Advanced Design Studio. Fixture agents, real canvas files, real rules.
const fs=require('fs'),os=require('os'),path=require('path'),http=require('http'),assert=require('node:assert/strict');
const {DesignCanvas,DESIGN_OPS,normalizeState}=require('./design-canvas'),{DesignJobs,authorize,designContext}=require('./design-job');
const {BLOCK_NAMES}=require('./design-kit'),{audit,contrast,forAgent}=require('./design-audit'),{shootBoard}=require('./design-shot'),render=require('./design-render');
const follow=require('./design-followup'),{applyAgentDesign}=require('./design-documents'),{canvasDigest}=require('./persistent-task');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'synera-advanced-'));let n=0;const canvas=()=>new DesignCanvas(path.join(dir,'c'+(++n)+'.json'));
const sleep=ms=>new Promise(r=>setTimeout(r,ms)),call=(name,args)=>({name:'design_'+name,arguments:args});
const wait=async(jobs,room)=>{for(let i=0;i<2000;i++){const s=jobs.status(room);if(!s.running)return s;await sleep(3);}throw Error('job did not settle');};
const reply=v=>({ok:true,text:JSON.stringify(v)});
const solo=[{name:'Raka',service:'muse',role:'UI/UX'}],pair=[{name:'Asisten',service:'muse',role:'Master Orchestrator'},{name:'Raka',service:'muse',role:'UI/UX'}];
const board=(id='b',extra={})=>call('create_artboard',{id,name:'Beranda',kind:'mobile',...extra});
const title=(id='t',text='Selamat datang',extra={})=>call('create_text',{id,artboardId:'b',name:'Judul',text,x:16,y:20,w:300,h:40,style:{fontSize:24},...extra});
const tests={
 'ready-made blocks are ordinary token based elements on every size'(){
  for(const kind of ['desktop','mobile','component'])for(const block of BLOCK_NAMES){
   const c=canvas(),a=c.apply('Raka','create_artboard',{kind,h:900}).artboard,r=c.apply('Raka','create_block',{block,artboardId:a.id});
   assert.equal(c.state().revision,2,'one step for undo');assert.ok(r.elements.length);
   const bad=audit(c.state()).findings.filter(f=>f.severity==='error'&&!(kind==='component'&&f.code==='OUTSIDE'));
   assert.deepEqual(bad,[],kind+' '+block);
   if(kind!=='component'||!['navbar','table','sidebar','form'].includes(block))assert.ok(r.elements.every(e=>e.x>=0&&e.x+e.w<=a.w+1),kind+' '+block+' inside width');
   if(r.elements.length>1)assert.ok(r.elements.every(e=>c.state().elements.find(x=>x.id===e.id).parentId===r.group.id));
   c.apply('user','undo',{});assert.equal(c.state().elements.length,0);
  }
  const c=canvas(),a=c.apply('Raka','create_artboard',{kind:'mobile'}).artboard;
  const r=c.apply('Raka','create_block',{block:'button',artboardId:a.id,texts:['Bayar']});assert.equal(r.element.text,'Bayar');assert.equal(r.element.tokenRefs.fill,'colors.primary');
  c.apply('user','create_design_token',{category:'colors',name:'primary',value:'#059669'});assert.equal(c.state().elements[0].style.fill,'#059669');
  const before=c.state();assert.throws(()=>c.apply('Raka','create_block',{block:'nope',artboardId:a.id}),/tidak dikenal/);assert.throws(()=>c.apply('Raka','create_block',{block:'card',artboardId:a.id,x:'abc'}),/tidak valid/);
  assert.equal(c.state().revision,before.revision);assert.equal(c.state().elements.length,before.elements.length);
 },
 'copying to another size keeps every element and stays readable'(){
  const c=canvas(),A=(o,a)=>c.apply('Raka',o,a),d=A('create_artboard',{kind:'dashboard'}).artboard;
  A('create_block',{block:'sidebar',artboardId:d.id});for(let i=0;i<4;i++)A('create_block',{block:'stat-card',artboardId:d.id,x:264+i*290,y:90,w:270});A('create_block',{block:'table',artboardId:d.id,x:264,y:250,w:760});
  const src=c.state().elements;
  for(const kind of ['mobile','tablet','desktop']){
   const rev=c.state().revision,r=A('duplicate_artboard',{id:d.id,kind}),s=c.state(),els=s.elements.filter(e=>e.artboardId===r.artboard.id);
   assert.equal(s.revision,rev+1);assert.equal(els.length,src.length);assert.deepEqual(els.map(e=>e.text),src.map(e=>e.text));assert.ok(!els.some(e=>src.some(x=>x.id===e.id)));
   assert.ok(els.filter(e=>e.parentId).every(e=>els.some(p=>p.id===e.parentId)),'groups point inside the copy');
   assert.ok(els.every(e=>e.x>=-1&&e.x+e.w<=r.artboard.w+1&&e.y+e.h<=r.artboard.h+1),kind+' inside');assert.equal(audit(s,{artboardIds:[r.artboard.id]}).errors,0,kind);
  }
  assert.deepEqual(c.state().elements.filter(e=>e.artboardId===d.id).map(e=>[e.x,e.y,e.w,e.h]),src.map(e=>[e.x,e.y,e.w,e.h]),'original untouched');
  const same=A('duplicate_artboard',{id:d.id});assert.equal(same.adapted,false);assert.equal(same.artboard.w,d.w);
  assert.throws(()=>A('duplicate_artboard',{id:d.id,kind:'watch'}),/tidak dikenal/);assert.throws(()=>A('duplicate_artboard',{id:d.id,w:10}),/batas/);
 },
 'align, spacing and moving a group carry the parts of the group'(){
  const c=canvas(),a=c.apply('Raka','create_artboard',{kind:'desktop'}).artboard,mk=(x,y,w=100)=>c.apply('Raka','create_shape',{artboardId:a.id,x,y,w,h:40}).element.id;
  const p=mk(10,10),q=mk(300,90,200),r=mk(900,30);c.apply('Raka','align_elements',{elementIds:[p,q,r],align:'top'});
  const at=id=>c.state().elements.find(e=>e.id===id);assert.ok([p,q,r].every(id=>at(id).y===10));
  c.apply('Raka','distribute_elements',{elementIds:[p,q,r],axis:'x'});assert.equal(at(q).x-(at(p).x+100),at(r).x-(at(q).x+200));
  c.apply('Raka','distribute_elements',{elementIds:[p,q],axis:'x',gap:16});assert.equal(at(q).x,126);
  c.apply('Raka','align_elements',{elementIds:[p],align:'center'});assert.equal(at(p).x,(a.w-100)/2);
  const card=c.apply('Raka','create_block',{block:'card',artboardId:a.id,x:0,y:200}),kid=card.elements[1].id,x=at(kid).x;
  c.apply('Raka','move_element',{id:card.group.id,dx:50,dy:0});assert.equal(at(kid).x,x+50);
  c.apply('Raka','align_elements',{elementIds:[card.group.id],align:'right'});assert.equal(at(card.group.id).x+at(card.group.id).w,a.w);assert.ok(at(kid).x>x+50);
  assert.throws(()=>c.apply('Raka','align_elements',{elementIds:[p,p],align:'top'}),/berbeda/);assert.throws(()=>c.apply('Raka','align_elements',{elementIds:[p],align:'sideways'}),/align/);
  assert.throws(()=>c.apply('Aldo','align_elements',{elementIds:[card.group.id],align:'left'}),/dikunci/,'another member keeps its lock');
 },
 'comments are saved without touching revision, history or the handoff digest'(){
  const c=canvas(),a=c.apply('Raka','create_artboard',{kind:'mobile'}).artboard,e=c.apply('Raka','create_text',{artboardId:a.id,text:'Halo'}).element,before=c.state(),digest=canvasDigest(before);
  const m=c.apply('user','add_comment',{artboardId:a.id,elementId:e.id,text:'Besarkan judul'}).comment;let s=c.state();
  assert.equal(s.revision,before.revision);assert.equal(s.history.length,before.history.length);assert.equal(canvasDigest(s),digest);assert.equal(s.comments[0].text,'Besarkan judul');
  c.apply('user','undo',{});assert.equal(c.state().comments.length,1,'undo is about the design');
  c.apply('Raka','resolve_comment',{id:m.id,note:'sudah'});assert.equal(new DesignCanvas(c.filePath).state().comments[0].resolved.by,'Raka');
  assert.throws(()=>c.apply('user','add_comment',{artboardId:a.id,text:'   '}),/kosong/);assert.throws(()=>c.apply('user','add_comment',{artboardId:a.id,text:'x'.repeat(1001)}),/panjang/);
  assert.equal(normalizeState({version:1,artboards:[]}).comments.length,0,'older documents open');
  assert.throws(()=>c.applyOwnerTakeover('add_comment',{artboardId:a.id,text:'x',expectedRevision:c.state().revision}),/Invalid owner takeover/);
 },
 'design check reports real problems and stays quiet on a clean board'(){
  assert.equal(Math.round(contrast({r:0,g:0,b:0},{r:255,g:255,b:255})),21);
  const c=canvas(),a=c.apply('R','create_artboard',{kind:'mobile'}).artboard,T=(x)=>c.apply('R','create_text',{artboardId:a.id,...x}).element.id;
  const cut=T({text:'Kalimat yang jauh lebih panjang daripada kotak kecil yang disediakan untuknya di layar ini',x:10,y:10,w:120,h:20}),pale=T({text:'Pucat',x:10,y:200,w:200,h:30,style:{color:'#eeeeee'}}),out=T({text:'Hilang',x:900,y:10,w:50,h:20}),one=T({text:'Satu dua tiga',x:10,y:300,w:200,h:30}),two=T({text:'Empat lima',x:14,y:304,w:200,h:30});
  const btn=c.apply('R','create_shape',{artboardId:a.id,name:'Button kecil',text:'OK',x:10,y:400,w:40,h:20,style:{color:'#ffffff'}}).element.id;
  const f=audit(c.state()).findings,has=(code,id)=>f.some(x=>x.code===code&&x.elementIds.includes(id));
  assert.ok(has('TEXT_CUT',cut)&&has('LOW_CONTRAST',pale)&&has('OUTSIDE',out)&&has('TEXT_OVERLAP',one)&&has('TEXT_OVERLAP',two)&&has('SMALL_TARGET',btn));
  assert.ok(forAgent({findings:f}).every(x=>typeof x.problem==='string'&&!/undefined|NaN/.test(x.problem)));
  const rev=c.state().revision,r=c.apply('R','audit_design',{artboardId:a.id});assert.ok(r.report.errors>=3);assert.equal(c.state().revision,rev);
  {const q=canvas(),m=q.apply('R','create_artboard',{kind:'mobile'}).artboard,put=(op,x)=>q.apply('R',op,{artboardId:m.id,...x}).element,off=()=>audit(q.state()).findings.filter(x=>x.code==='LABEL_OFF_CENTRE').length;
   put('create_shape',{name:'Tombol Tambah',x:254,y:340,w:92,h:44,style:{fill:'#8A4B2A',radius:999}});const t=put('create_text',{name:'Teks Tambah',text:'Tambah',x:262,y:351,w:76,h:22,style:{color:'#ffffff',fontSize:14,fontWeight:700}});
   assert.equal(off(),1,'left aligned label on a button');q.apply('R','update_element',{id:t.id,patch:{style:{...t.style,textAlign:'center'}}});assert.equal(off(),0,'centred label');
   q.apply('R','update_element',{id:t.id,patch:{style:{...t.style,textAlign:'left'}}});put('create_shape',{name:'Ikon',x:320,y:354,w:16,h:16,style:{fill:'#ffffff'}});assert.equal(off(),0,'label beside an icon');}
  // The Studio canvas must use every text style that the chat pictures use.
  const src=require('fs').readFileSync(require('path').join(__dirname,'../../../renderer/design-studio.js'),'utf8'),draw=src.slice(src.indexOf('function elHtml('),src.indexOf('function renderCanvas('));
  for(const k of ['textAlign','lineHeight','fontWeight','fontFamily','fontSize','color'])assert.ok(draw.includes('st.'+k),'canvas draws '+k);
  const g=canvas(),b=g.apply('R','create_artboard',{kind:'mobile'}).artboard;g.apply('R','create_text',{artboardId:b.id,text:'Selamat datang',x:16,y:20,w:300,h:40,style:{fontSize:24}});assert.deepEqual(audit(g.state()).findings,[]);
 },
 'exported files and vector pictures follow what the canvas shows'(){
  const c=canvas(),a=c.apply('R','create_artboard',{kind:'mobile'}).artboard;
  c.apply('R','create_shape',{id:'cta',artboardId:a.id,name:'Tombol',text:'Beli sekarang',x:10,y:10,w:200,h:50,style:{shadow:'md',gradient:{from:'#112233',to:'#445566',angle:90}}});
  c.apply('R','create_text',{id:'long',artboardId:a.id,text:'Teks panjang yang harus turun ke baris berikutnya ketika tidak muat',x:10,y:90,w:160,h:120});
  const out=c.apply('R','export_design',{}).files,css=out['styles.css'];
  assert.match(css,/\.el-cta\{[^}]*box-shadow:0 8px 24px/);assert.match(css,/\.el-cta\{[^}]*justify-content:center/);assert.ok(!/box-shadow:(?:sm|md|lg)\b/.test(css));assert.ok(!out['tailwind.html'].includes('[object'));
  const svg=c.apply('R','capture_artboard',{artboardId:a.id}).svg;assert.match(svg,/feDropShadow/);assert.match(svg,/x1="0" y1="0\.5" x2="1" y2="0\.5"/);assert.ok((svg.match(/<tspan/g)||[]).length>=4,'long text wraps');
 },
 async 'progress picture is one local page behind a random path, then gone'(){
  const c=canvas(),a=c.apply('R','create_artboard',{kind:'desktop',name:'<script>x</script>'}).artboard;c.apply('R','create_text',{artboardId:a.id,text:'<img src=x onerror=alert(1)>',w:400});c.apply('R','create_image',{artboardId:a.id,src:'https://tracker.example/p.png'});
  let seen;const get=u=>new Promise((res,rej)=>http.get(u,r=>{let b='';r.on('data',d=>b+=d);r.on('end',()=>res({status:r.statusCode,body:b,headers:r.headers}));}).on('error',rej));
  const r=await shootBoard({state:c.state(),artboardId:a.id,capture:async(url,w,h)=>{seen=url;assert.match(url,/^http:\/\/127\.0\.0\.1:\d+\/[0-9a-f]{48}$/);assert.deepEqual([w,h],[1440,900]);const p=await get(url);assert.equal(p.status,200);assert.match(p.headers['content-security-policy'],/default-src 'none'/);assert.ok(!p.body.includes('tracker.example')&&!p.body.includes('<img src=x')&&!p.body.includes('<script'));assert.equal((await get(new URL('/',url).href)).status,404);return [{id:'f'}];}});
  assert.equal(r.revision,c.state().revision);await assert.rejects(get(seen),'server closed');
  await assert.rejects(shootBoard({state:c.state(),artboardId:a.id,timeoutMs:30,capture:()=>new Promise(()=>{})}),/tepat waktu/);
  const v=render.viewport({w:390,h:3000});assert.ok(v.height<=1200&&v.width>=320&&v.scale<1);
 },
 'agent scope: new tools stay on assigned artboards and own tokens'(){
  const c=canvas();for(const id of ['mine','other'])c.apply('user','create_artboard',{id,name:id,kind:'mobile'});c.apply('user','create_shape',{id:'x',artboardId:'other',style:{fill:'$colors.primary'}});c.apply('user','create_shape',{id:'y',artboardId:'mine'});const note=c.apply('user','add_comment',{artboardId:'other',text:'punya orang'}).comment;
  const s={boards:new Set(['mine']),existingOnly:false,shared:true,keep:new Set(['mine'])};
  for(const [op,args] of [['create_block',{block:'card',artboardId:'other'}],['duplicate_artboard',{id:'other',kind:'mobile'}],['align_elements',{elementIds:['x'],align:'left'}],['distribute_elements',{elementIds:['x','y']}],['audit_design',{artboardId:'other'}],['add_comment',{elementId:'x',text:'hai'}],['resolve_comment',{id:note.id}],['create_design_token',{category:'colors',name:'primary',value:'#000000'}],['create_design_token',{category:'colors',name:'accent',value:'#000000'}],['delete_artboard',{id:'mine'}]])assert.throws(()=>authorize(c,s,op,args),Error,op);
  assert.deepEqual(authorize(c,s,'create_design_token',{category:'colors',name:'brand-soft',value:'#eef2ff',expectedRevision:1}),{category:'colors',name:'brand-soft',value:'#eef2ff'});
  assert.deepEqual(authorize(c,s,'audit_design',{}),{artboardIds:['mine']});assert.throws(()=>authorize(c,{boards:new Set(['mine']),existingOnly:true},'duplicate_artboard',{id:'mine',kind:'tablet'}),/Selected-artboard/);
  c.agentWriteGuard=()=>false;assert.ok(applyAgentDesign(c,'Raka','audit_design',{}).ok);assert.throws(()=>applyAgentDesign(c,'Raka','create_block',{block:'card',artboardId:'mine'}),/reserved/);
 },
 'a large document is shortened for the agent, never a reason to stop'(){
  const c=canvas(),A=(o,a)=>c.apply('Raka',o,a);for(const id of ['big','small'])A('create_artboard',{id,kind:'desktop'});
  for(let i=0;i<12;i++)A('create_elements',{elements:Array.from({length:30},(_,k)=>({type:'text',artboardId:'big',name:'Baris '+i+'-'+k,text:'Isi '.repeat(20),x:k*10,y:i*10}))});A('create_text',{artboardId:'small',text:'Kecil'});
  const own=designContext(c,new Set(['small']));assert.equal(own.elements.length,1);assert.equal(own.artboards.find(a=>a.id==='big').elements,360);
  const all=designContext(c);assert.ok(JSON.stringify(all).length<=36000);assert.ok(all.omittedElements>0);assert.match(all.note,/shortened/);
 },
 async 'owner message, comment and canvas edit reach a working agent and are answered'(){
  const c=canvas(),said=[],prompts=[];let jobs;
  jobs=new DesignJobs({canvasFor:()=>c,say:x=>said.push(x),send:async(m,p)=>{prompts.push(p);const i=prompts.length;
   if(i===1)return reply({tool_calls:[board(),title()]});
   if(i===2){jobs.addNote('group:a',{text:'Pakai warna hijau ya'});c.apply('user','add_comment',{artboardId:'b',elementId:'t',text:'Judul lebih besar'});return reply({done:true,report:'selesai'});}
   if(i===3){assert.match(p,/OWNER UPDATES/);assert.match(p,/Pakai warna hijau ya/);assert.match(p,/Judul lebih besar/);assert.match(p,/Not finished yet/);const id=c.state().comments[0].id;return reply({message:'Siap bos, saya ganti hijau.',tool_calls:[call('set_style',{elementId:'t',style:{color:'#166534',fontSize:28}}),call('resolve_comment',{id,note:'diperbesar'})]});}
   if(i===4){assert.ok(!/Pakai warna hijau ya/.test(p),'delivered once');return reply({done:true,report:'hijau dan besar'});}throw Error('unexpected turn '+i);
  }});
  jobs.start({room:'group:a',task:'Buat beranda',members:solo});const s=await wait(jobs,'group:a');
  assert.equal(s.status,'done');assert.equal(prompts.length,4);assert.deepEqual(s.notes[0].seen,['Raka']);assert.equal(said[0].text,'Siap bos, saya ganti hijau.');assert.equal(c.state().comments[0].resolved.by,'Raka');
  assert.equal(s.workers[0].operations,3,'comments are not design operations');assert.equal(c.state().revision,3);assert.equal(jobs.addNote('group:a',{text:'terlambat'}),null,'a finished job takes no notes');
  const c2=canvas(),seen=[];const j2=new DesignJobs({canvasFor:()=>c2,send:async(m,p)=>{seen.push(p);if(seen.length===1)return reply({tool_calls:[board(),title()]});if(seen.length===2){c2.data.elements[0].lockedBy=null;c2.apply('user','update_element',{id:'t',text:'Halo bos'});return reply({tool_calls:[call('audit_design',{})]});}assert.match(p,/canvasEdits/);assert.match(p,/update_element/);return reply({done:true,report:'ok'});}});
  j2.start({room:'group:b',task:'Buat beranda',members:solo});assert.equal((await wait(j2,'group:b')).status,'done');assert.equal(seen.length,3,'a canvas edit alone does not force another turn');
 },
 async 'words after a worker finished reopen only that worker before the review'(){
  const c=canvas(),order=[];let jobs,late=false;
  jobs=new DesignJobs({canvasFor:()=>c,send:async(m,p)=>{order.push(m.name);
   if(m.name==='Asisten')return reply(/READ-ONLY REVIEW/.test(p)?(late?{done:true,report:'Sesuai'}:(late=true,jobs.addNote('group:a',{text:'Tambah nomor telepon',to:['Raka']}),{done:true,report:'Sesuai'})):{assignments:[{name:'Raka',brief:'Halaman beranda'}]});
   const k=order.filter(x=>x==='Raka').length;if(k===1)return reply({tool_calls:[board(),title()]});if(k===2)return reply({done:true,report:'jadi'});if(k===3){assert.match(p,/REVISION/);assert.match(p,/Tambah nomor telepon/);return reply({tool_calls:[title('tel','0812',{y:90})]});}return reply({done:true,report:'telepon ada'});}});
  jobs.start({room:'group:a',task:'Buat beranda',members:pair});const s=await wait(jobs,'group:a');assert.equal(s.status,'done');assert.ok(c.state().elements.some(e=>e.id==='tel'));assert.equal(order.at(-1),'Asisten','the result with the late words is reviewed again');assert.equal(s.revisions,0);
 },
 async 'Master sends defects back to the named worker, bounded to two rounds'(){
  const run=async verdicts=>{const c=canvas(),log=[];let v=0;const jobs=new DesignJobs({canvasFor:()=>c,send:async(m,p)=>{log.push([m.name,p]);
    if(m.name==='Asisten')return reply(/READ-ONLY REVIEW/.test(p)?verdicts[v++]:{assignments:[{name:'Raka',brief:'Halaman beranda'}]});
    if(!c.state().artboards.length)return reply({tool_calls:[board(),title()]});if(/REVISION\./.test(p))return reply({tool_calls:[title('r'+log.length,'Revisi',{y:60+log.length*30})]});return reply({done:true,report:'selesai'});}});
   jobs.start({room:'group:a',task:'Buat beranda',members:pair});return {s:await wait(jobs,'group:a'),c,log};};
  const good=await run([{done:false,report:'Belum ada harga',fixes:[{name:'Raka',brief:'Tambahkan harga di bawah judul'}]},{done:true,report:'Harga sudah ada'}]);
  assert.equal(good.s.status,'done');assert.equal(good.s.revisions,1);assert.ok(good.log.some(([m,p])=>m==='Raka'&&p.includes('Tambahkan harga di bawah judul')));assert.ok(good.log.at(-1)[1].includes('Belum ada harga'),'the second review knows the first');assert.equal(good.c.state().artboards.length,1);
  const bad={done:false,report:'Missing required contrast'},stop=await run([bad,bad,bad]);assert.equal(stop.s.status,'blocked');assert.equal(stop.s.revisions,2);assert.match(stop.s.error,/Missing required contrast/);assert.equal(stop.log.filter(([m,p])=>m==='Asisten'&&/REVIEW/.test(p)).length,3);
  const odd=await run([{done:false,report:'x',fixes:[{name:'Dimas',brief:'bukan pekerja'}]},{done:true,report:'ok sesuai'}]);assert.equal(odd.s.status,'done');assert.equal(odd.s.revisions,0,'a fix for an unknown worker is a format problem, not work');
 },
 async 'finishing with real errors gives two chances, then the result is recorded honestly'(){
  const c=canvas(),p=[];const jobs=new DesignJobs({canvasFor:()=>c,send:async(m,x)=>{p.push(x);return reply(p.length===1?{tool_calls:[board(),title('t','Pucat',{style:{fontSize:16,color:'#f3f4f6'}})]}:{done:true,report:'biar saja'});}});
  jobs.start({room:'group:a',task:'Buat beranda',members:solo});const s=await wait(jobs,'group:a');assert.equal(p.length,4);assert.match(p[2],/design check found 1 errors/);assert.equal(s.status,'done');assert.equal(s.check.errors,1);
 },
 async 'progress pictures: automatic, on request, limited, and never able to fail the design'(){
  const many=call('create_elements',{elements:Array.from({length:8},(_,i)=>({type:'text',artboardId:'b',text:'Baris '+i,x:16,y:20+i*40,w:300,h:30}))});
  const run=async(share,sharing,turns)=>{const c=canvas(),p=[],shots=[];const jobs=new DesignJobs({canvasFor:()=>c,sharing,share:async x=>{shots.push(x);return share(x);},send:async(m,x)=>{p.push(x);return reply(turns[p.length-1]||{done:true,report:'selesai'});}});jobs.start({room:'group:a',task:'Buat beranda',members:solo});return {s:await wait(jobs,'group:a'),shots,p};};
  const a=await run(()=>({}),()=>true,[{tool_calls:[board(),many]},{tool_calls:[title('z','Akhir',{y:400})]}]);assert.deepEqual(a.shots.map(x=>x.reason),['progress','done']);assert.match(a.p[0],/design_share_progress/);
  const b=await run(()=>{throw Error('kamera rusak')},()=>true,[{tool_calls:[board(),many]}]);assert.equal(b.s.status,'done');assert.equal(b.s.workers[0].shotProblem,'kamera rusak');
  const off=await run(()=>({}),()=>false,[{tool_calls:[board(),many,call('share_progress',{artboardId:'b'})]}]);assert.equal(off.shots.length,0);assert.ok(!off.p[0].includes('design_share_progress'));assert.match(off.p[1],/turned off/);
  const lim=await run(()=>({}),()=>true,[{tool_calls:[board(),title()]},...Array.from({length:6},()=>({tool_calls:[call('share_progress',{artboardId:'b',note:'hai'})]}))]);assert.equal(lim.shots.length,4);assert.ok(lim.p.some(x=>/limit for this task/.test(x)));
  const other=await run(()=>({}),()=>true,[{tool_calls:[board(),title(),call('share_progress',{artboardId:'zzz'})]}]);assert.match(other.p[1],/not assigned/);
 },
 async 'follow-up continues saved artboards in place and cannot delete them'(){
  const c=canvas();c.apply('Raka','create_artboard',{id:'b',name:'Beranda',kind:'mobile'});c.apply('Raka','create_text',{id:'t',artboardId:'b',text:'Lama',x:16,y:20,w:200,h:30});const p=[];
  const jobs=new DesignJobs({canvasFor:()=>c,send:async(m,x)=>{p.push(x);return reply(p.length===1?{tool_calls:[call('update_element',{id:'t',text:'Baru'}),call('delete_artboard',{id:'b'})]}:{done:true,report:'diganti'});}});
  const boards=follow.assignBoards(c.state(),solo,'ubah desain Beranda');assert.deepEqual(boards,{Raka:['b']});
  jobs.start({room:'group:a',task:'Ubah desain Beranda',members:solo,boards,context:'Bos: warna biru'});const s=await wait(jobs,'group:a');
  assert.equal(s.status,'done');assert.match(p[0],/FOLLOW-UP on your saved artboards/);assert.match(p[0],/Recent group chat/);assert.match(p[1],/Cannot delete owner-selected/);assert.equal(c.state().elements[0].text,'Baru');assert.equal(c.state().artboards.length,1);
  assert.throws(()=>jobs.start({room:'group:c',task:'Ubah desain',members:solo,boards:{Raka:['missing']}}),/Invalid artboard assignment/);
 },
 'chat wording: follow-ups, questions, code and running design notes'(){
  const c=canvas();const empty=c.state();c.apply('Raka','create_artboard',{id:'b',name:'Beranda',kind:'mobile'});c.apply('Raka','create_text',{artboardId:'b',text:'Hai'});c.apply('Aldo','create_artboard',{id:'k',name:'Kasir',kind:'tablet'});c.apply('Aldo','create_text',{artboardId:'k',text:'Hai'});const s=c.state();
  for(const t of ['@Raka revisi desainnya, tombol lebih besar','ubah desain Beranda jadi hijau','buat versi mobile dari desain ini','tolong rapikan artboard Kasir','change the design to dark mode'])assert.equal(follow.classifyFollowUp(t,s)?.revise,true,t);
  for(const t of ['desainnya sudah selesai?','bagaimana mengubah desain ini','ubah kode desain di file css','halo semua','perbaiki tampilan halaman','jangan ubah desainnya','/design ubah desain','ubah warnanya'])assert.equal(follow.classifyFollowUp(t,s),null,t);
  assert.equal(follow.classifyFollowUp('ubah desain jadi hijau',empty),null,'nothing saved yet');
  const two=[...pair,{name:'Aldo',service:'muse',role:'UI Designer'}];assert.deepEqual(follow.assignBoards(s,two,'ubah desain'),{Raka:['b'],Aldo:['k']});assert.deepEqual(follow.assignBoards(s,two,'ubah desain kasir'),{Raka:[],Aldo:['k']});
  const job={running:true,status:'running',master:'Asisten',workers:[{name:'Asisten'},{name:'Raka'}]};
  assert.deepEqual(follow.noteTargets(job,[],'lebih cerah'),['Raka']);assert.deepEqual(follow.noteTargets(job,['Asisten'],'@Asisten lebih cerah'),['Raka']);assert.equal(follow.noteTargets(job,['Roland'],'@Roland cek server'),null);assert.equal(follow.noteTargets(job,[],'@Tidakada halo'),null);assert.equal(follow.noteTargets(job,[],'/unified-status'),null);assert.equal(follow.noteTargets({...job,running:false},[],'x'),null);
  assert.equal(follow.recentContext([{from:'Bos',text:'satu\n dua'},{text:5},null]),'Bos: satu dua');
 }
};
(async()=>{let ok=0;try{assert.equal(DESIGN_OPS.length,42);for(const [name,fn] of Object.entries(tests)){try{await fn();ok++;console.log('PASS '+name);}catch(e){console.error('FAIL '+name+'\n',e);process.exitCode=1;}}console.log(ok+'/'+Object.keys(tests).length);}finally{fs.rmSync(dir,{recursive:true,force:true});}})();
