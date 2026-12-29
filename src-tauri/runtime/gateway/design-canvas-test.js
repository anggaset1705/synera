'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const {DesignCanvas, DESIGN_OPS} = require('./design-canvas');
const {WorkspaceTools, parseReply} = require('./workspace');

(async () => {
 const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synera-design-test-'));
 try {
  const file = path.join(dir, 'data', 'design.json');
  const dc = new DesignCanvas(file);

  // State awal: kanvas kosong + token bawaan SYNERA.
  const s0 = dc.state();
  assert.deepEqual(s0.pages, []); assert.deepEqual(s0.artboards, []); assert.deepEqual(s0.elements, []);
  assert.equal(s0.tokens.colors.primary, '#2563eb');
  assert.ok(s0.tokens.typography.fontFamily && s0.tokens.spacing.md && s0.tokens.radius.md && s0.tokens.shadows.md && s0.tokens.breakpoints.mobile);

  // Validasi + op tidak dikenal.
  assert.throws(() => dc.apply('Soukle', 'design_terbang', {}), /tidak dikenal/);
  assert.throws(() => dc.apply('Soukle', 'create_text', {text:'x'}), /artboard/);
  assert.throws(() => dc.apply('Soukle', 'create_image', {artboardId:'x'}), /src|Artboard/);

  // Paralel per artboard: dua anggota, dua artboard.
  const page = dc.apply('Soukle', 'create_page', {name:'Ekosistem', projectName:'Aplikasi Uji'}).page;
  const landing = dc.apply('Soukle', 'create_artboard', {name:'Landing', kind:'landing', pageId:page.id}).artboard;
  const mobile = dc.apply({name:'Roland', color:'#db2777'}, 'design_create_artboard', {name:'Mobile Home', kind:'mobile'}).artboard;
  assert.equal(landing.w, 1440); assert.equal(mobile.w, 390); assert.equal(mobile.h, 844);
  assert.ok(mobile.x >= landing.x + landing.w, 'artboard baru di kanan artboard lama');
  assert.equal(landing.owner, 'Soukle'); assert.equal(mobile.owner, 'Roland');

  const hero = dc.apply('Soukle', 'create_frame', {artboardId:landing.id, name:'Hero', x:0, y:0, w:1440, h:520, style:{fill:'$colors.surface'}}).element;
  assert.equal(hero.style.fill, '#f8fafc'); assert.equal(hero.tokenRefs.fill, 'colors.surface');
  const title = dc.apply('Soukle', 'create_text', {artboardId:landing.id, parentId:hero.id, name:'Judul', text:'Halo <SYNERA> & tim', x:80, y:90, w:700, h:56, style:{fontSize:44, fontWeight:700, color:'$colors.text'}}).element;
  const cta = dc.apply('Soukle', 'create_shape', {artboardId:landing.id, name:'Tombol CTA', shape:'rectangle', x:80, y:190, w:220, h:52, text:'Mulai', style:{fill:'$colors.primary', color:'#ffffff', radius:'$radius.md'}}).element;
  assert.equal(cta.style.fill, '#2563eb'); assert.equal(cta.style.radius, 12);
  const logo = dc.apply('Roland', 'create_image', {artboardId:mobile.id, name:'Logo', src:'https://example.com/logo.png', x:24, y:24, w:64, h:64}).element;
  const mTitle = dc.apply('Roland', 'create_text', {artboardId:mobile.id, name:'Judul Mobile', text:'Beranda', x:24, y:110, w:300, h:36, style:{fontSize:24, fontWeight:700}}).element;

  // Kursor + aktivitas + identitas anggota.
  let st = dc.state();
  assert.equal(st.cursors.Soukle.action, 'Adding shape');
  assert.equal(st.cursors.Roland.color, '#db2777');
  assert.ok(st.activity.some(a => a.member === 'Roland' && a.op === 'create_text'));
  assert.ok(st.history.length >= 7 && st.history.every(h => !('snapshot' in h)), 'history tanpa snapshot di state()');

  // Kunci konflik: elemen Soukle tidak bisa diubah Roland selagi terkunci.
  assert.throws(() => dc.apply('Roland', 'update_element', {elementId:title.id, text:'Ditimpa'}), /dikunci Soukle/);
  assert.throws(() => dc.apply('Roland', 'delete_element', {elementId:cta.id}), /dikunci/);
  // Pemilik kunci bisa; artboard lain tetap bebas (paralel).
  dc.apply('Soukle', 'move_element', {elementId:title.id, x:96, y:96});
  dc.apply('Roland', 'resize_element', {elementId:mTitle.id, w:320, h:40});
  // Kunci kedaluwarsa membuka elemen.
  const short = new DesignCanvas(path.join(dir, 'short.json'), {lockMs:1});
  const ab2 = short.apply('Aldo', 'create_artboard', {name:'Uji', kind:'desktop'}).artboard;
  const el2 = short.apply('Aldo', 'create_text', {artboardId:ab2.id, text:'x'}).element;
  await new Promise(r => setTimeout(r, 10));
  assert.equal(short.apply('Baskara', 'update_element', {elementId:el2.id, text:'y'}).element.text, 'y');

  // Token berubah -> diterapkan ke elemen yang mereferensikan.
  const tok = dc.apply('Baskara', 'create_design_token', {path:'colors.primary', value:'#7c3aed'});
  assert.ok(tok.updatedElements.includes(cta.id));
  assert.equal(dc.apply('Baskara', 'inspect_element', {elementId:cta.id}).element.style.fill, '#7c3aed');
  dc.apply('Baskara', 'create_design_token', {category:'radius', name:'md', value:20});
  assert.equal(dc.state().elements.find(e => e.id === cta.id).style.radius, 20);

  // Komponen: dari elemen + instansiasi.
  const comp = dc.apply('Soukle', 'create_component', {elementId:cta.id, name:'Button Primary', variant:'primary'}).component;
  const inst = dc.apply('Roland', 'create_component', {componentId:comp.id, artboardId:mobile.id, x:24, y:700}).element;
  assert.equal(inst.componentId, comp.id); assert.equal(inst.style.fill, '#7c3aed');
  dc.apply('Baskara', 'create_design_token', {path:'colors.primary', value:'#059669'});
  assert.equal(dc.state().elements.find(e => e.id === inst.id).style.fill, '#059669', 'instans ikut token');

  // Grup/ungroup, duplikat, layout, style, prototype.
  const g = dc.apply('Soukle', 'group_elements', {elementIds:[title.id, cta.id], name:'Hero Content'}).group;
  assert.equal(dc.state().elements.find(e => e.id === title.id).parentId, g.id);
  assert.deepEqual(dc.apply('Soukle', 'ungroup_elements', {elementId:g.id}).ungrouped.sort(), [cta.id, title.id].sort());
  const dup = dc.apply('Soukle', 'duplicate_element', {elementId:hero.id}).element;
  assert.ok(dup.id !== hero.id && dup.x === hero.x + 24);
  dc.apply('Soukle', 'delete_element', {elementId:dup.id});
  dc.apply('Soukle', 'set_style', {elementId:hero.id, style:{shadow:'$shadows.lg', opacity:0.95}});
  assert.equal(dc.state().elements.find(e => e.id === hero.id).style.opacity, 0.95);
  dc.apply('Soukle', 'update_element', {elementId:cta.id, prototype:{target:mobile.id}});
  const bar = dc.apply('Roland', 'create_frame', {artboardId:mobile.id, name:'Tab Bar', x:0, y:760, w:390, h:84}).element;
  const tab1 = dc.apply('Roland', 'create_text', {artboardId:mobile.id, parentId:bar.id, text:'Home', x:0, y:0, w:80, h:24}).element;
  const tab2 = dc.apply('Roland', 'create_text', {artboardId:mobile.id, parentId:bar.id, text:'Profil', x:0, y:0, w:80, h:24}).element;
  dc.apply('Roland', 'set_layout', {elementId:bar.id, layout:{direction:'row', gap:24, padding:16}});
  const tabs = dc.state().elements.filter(e => [tab1.id, tab2.id].includes(e.id));
  assert.equal(tabs[0].x, 16); assert.equal(tabs[1].x, 16 + 80 + 24, 'auto-layout row menggeser anak');

  // get_canvas_state ringkas + capture SVG.
  const summary = dc.apply('Baskara', 'get_canvas_state', {summary:true}).summary;
  assert.equal(summary.artboards.length, 2); assert.ok(summary.cursors.Soukle);
  const cap = dc.apply('Baskara', 'capture_artboard', {artboardId:landing.id});
  assert.match(cap.svg, /^<svg /); assert.ok(cap.svg.includes('#059669')); assert.ok(cap.dataUri.startsWith('data:image/svg+xml;base64,'));

  // Undo/redo + persistensi antar-instans.
  const beforeUndo = dc.state().elements.length;
  dc.apply('Roland', 'create_text', {artboardId:mobile.id, text:'Sementara'});
  assert.equal(dc.state().elements.length, beforeUndo + 1);
  dc.apply('Roland', 'undo', {});
  assert.equal(dc.state().elements.length, beforeUndo);
  dc.apply('Roland', 'redo', {});
  assert.equal(dc.state().elements.length, beforeUndo + 1);
  dc.apply('Roland', 'undo', {});
  const reopened = new DesignCanvas(file);
  assert.equal(reopened.state().elements.length, beforeUndo, 'state persisten di file');
  assert.equal(reopened.state().project.name, 'Aplikasi Uji');
  assert.ok(fs.existsSync(file));
  reopened.apply('Soukle', 'undo', {}); // history snapshot persisten
  reopened.apply('Soukle', 'redo', {});

  // Ekspor kode nyata dari elemen.
  const outDir = path.join(dir, 'export');
  const exp = reopened.apply('Soukle', 'export_design', {outDir});
  for (const f of ['index.html','styles.css','app.js','tailwind.html','tokens.json']) assert.ok(exp.files[f], f);
  assert.ok(Object.keys(exp.files).some(f => f.startsWith('react/') && f.endsWith('.tsx')));
  assert.equal(Object.keys(exp.files).filter(f => f.endsWith('.svg')).length, 2);
  assert.ok(exp.files['index.html'].includes('Halo &lt;SYNERA&gt; &amp; tim'), 'teks di-escape');
  assert.ok(exp.files['styles.css'].includes('background:#059669'), 'CSS dari style elemen + token terkini');
  assert.ok(exp.files['index.html'].includes('data-prototype="#artboard-mobile-home'), 'prototype jadi tautan antar-artboard');
  const tsx = exp.files[Object.keys(exp.files).find(f => f.endsWith('Landing.tsx'))];
  assert.ok(tsx.includes('export default function Landing()') && tsx.includes('Halo'));
  assert.ok(exp.files['tailwind.html'].includes('bg-[#059669]'));
  assert.equal(JSON.parse(exp.files['tokens.json']).colors.primary, '#059669');
  for (const p of exp.written) assert.ok(fs.existsSync(p), p);
  assert.ok(fs.readFileSync(path.join(outDir, 'index.html'), 'utf8').includes('<section class="artboard"'));
  const png = reopened.apply('Soukle', 'export_design', {format:'png'});
  assert.ok(Object.keys(png.files).every(f => f.endsWith('.svg')) && /SVG/.test(png.note));

  // Integrasi workspace: OP_ALIASES design_* + eksekusi bersama + identitas.
  const root = path.join(dir, 'project'); fs.mkdirSync(root);
  const designFile = path.join(dir, 'userData', 'design.json');
  const toolsA = new WorkspaceTools(root, {designFile});
  const toolsB = new WorkspaceTools(root, {designFile});
  const reply = parseReply(JSON.stringify({nonce:'n', status:'continue', report:'desain', actions:[
   {op:'design_create_artboard', name:'Landing', kind:'landing'},
   {name:'design_create_text', arguments:{text:'Judul', artboard_id:'ab-x'}}
  ]}), 'n');
  assert.equal(reply.actions[0].op, 'design_create_artboard');
  assert.equal(reply.actions[1].artboardId, 'ab-x', 'snake_case dinormalisasi');
  const ab = (await toolsA.execute({op:'design_create_artboard', name:'Landing', kind:'desktop'}, false, {name:'Soukle'})).artboard;
  const txt = (await toolsB.execute({op:'design_create_text', artboardId:ab.id, text:'Bersama'}, false, {name:'Roland'})).element;
  const seen = await toolsA.execute({op:'design_get_canvas_state', summary:true}, false, {name:'Soukle'});
  assert.equal(seen.summary.elements.length, 1, 'instans kanvas bersama antar-WorkspaceTools');
  assert.equal(seen.summary.elements[0].id, txt.id);
  await assert.rejects(toolsA.execute({op:'design_update_element', elementId:txt.id, text:'timpa'}, false, {name:'Soukle'}), /dikunci Roland/);
  const exp2 = await toolsB.execute({op:'design_export_design'}, false, {name:'Roland'});
  assert.ok(fs.existsSync(path.join(root, 'design-export', 'index.html')), 'ekspor default ke folder proyek');
  assert.ok(exp2.written.length >= 5);
  // Op lama tetap jalan.
  await toolsA.execute({op:'write', path:'a.txt', expectedHash:'NEW', content:'ok'});
  assert.equal((await toolsA.execute({op:'read', path:'a.txt'})).content, 'ok');

  assert.equal(DESIGN_OPS.length, 35);
  console.log('PASS: state kosong+token SYNERA, semua op desain, paralel per artboard, kunci konflik+expiry, token->elemen, komponen+instans, grup/layout/prototype, undo/redo persisten, capture SVG, ekspor HTML/CSS/JS+React+Tailwind+tokens+SVG nyata, integrasi workspace design_* bersama');
 } finally { fs.rmSync(dir, {recursive:true, force:true}); }
})().catch(e => { console.error(e); process.exitCode = 1; });
