/* SYNERA Design Studio — editor kanvas tak terbatas (infinite canvas).
   Kontrak: window.SYNERA_DS = { page(ctx), mount(ctx) }
   ctx = { team, room, projectName, projectPath, api, e, icon, badge, button,
           notify, uiLang, uiMode, goChat }
   api.designState() -> {ok,state}
   api.designApply({member,op,args}) -> {ok,state,result}
   api.designExport({format,room}) -> {ok,files,path,url}
   Koordinat: artboard x/y = dunia kanvas; elemen x/y = relatif artboard-nya.
   ID dibuat di klien dan dikirim utuh; gateway diharapkan mempertahankannya. */
(function () {
'use strict';

var PALETTE = ['#2563eb', '#7c3aed', '#d97706', '#ea580c', '#16a34a', '#db2777', '#0891b2', '#65a30d'];
var KINDS = { desktop:[1440,900], tablet:[834,1112], mobile:[390,844], poster:[1080,1350], story:[1080,1920], square:[1080,1080], slide:[1920,1080], custom:[800,600] };
var SHADOWS = {
  none: 'none',
  sm: '0 1px 3px rgba(15,23,42,.18)',
  md: '0 8px 24px rgba(15,23,42,.18)',
  lg: '0 18px 50px rgba(15,23,42,.28)'
};

var L = {
  id: {
    studio: 'Design Studio', membersWorking: 'anggota bekerja barengan', saved: 'Tersimpan',
    saving: 'Menyimpan…', saveErr: 'Belum tersimpan', localOnly: 'Gateway desain belum terhubung — pengeditan dinonaktifkan',
    chat: 'Buka chat', undo: 'Urungkan (Ctrl+Z)', redo: 'Ulangi (Ctrl+Y)', prototype: 'Prototipe',
    project: 'Proyek', pages: 'Halaman', layers: 'Lapisan', artboards: 'Artboard',
    components: 'Komponen', assets: 'Aset', addPage: 'Halaman baru', noPages: 'Belum ada halaman',
    noLayers: 'Pilih artboard untuk melihat lapisan', noComponents: 'Belum ada komponen',
    noAssets: 'Belum ada aset — impor gambar/SVG', importAsset: 'Impor gambar/SVG',
    newArtboard: 'Artboard baru', desktop: 'Desktop', tablet: 'Tablet', mobile: 'Mobile',
    emptyTitle: 'Kanvas masih kosong',
    emptyBody: 'Belum ada garapan di ruang ini. Buat artboard pertama, atau beri instruksi ke anggota lewat chat dan lihat mereka bekerja di kanvas ini.',
    hint: 'Seret untuk geser · roda mouse untuk zoom · klik elemen untuk memilih · Shift untuk banyak',
    protoHint: 'Mode prototipe: klik elemen untuk berpindah ke artboard tujuan',
    properties: 'Properti', agents: 'Agen bekerja', handoff: 'Serah terima', activity: 'Aktivitas',
    noActivity: 'Belum ada aktivitas', name: 'Nama', position: 'Posisi & ukuran', layout: 'Layout',
    autoLayout: 'Auto-layout', typography: 'Tipografi', fill: 'Isi (fill)', gradient: 'Gradasi',
    border: 'Garis tepi', radius: 'Sudut membulat', opacity: 'Opasitas', shadow: 'Bayangan',
    alignment: 'Perataan', protoTarget: 'Tujuan prototipe', tokens: 'Design token', exportT: 'Ekspor',
    selectSomething: 'Pilih artboard atau elemen di kanvas untuk mengubah propertinya.',
    font: 'Huruf', size: 'Ukuran', weight: 'Ketebalan', textColor: 'Warna teks', text: 'Teks',
    bg: 'Latar artboard', kind: 'Jenis', constraint: 'Jangkar', gap: 'Jarak', padding: 'Padding',
    mode: 'Mode', none: 'Tidak ada', row: 'Baris', column: 'Kolom', applyToken: 'Pakai',
    pause: 'Jeda', resume: 'Lanjutkan', takeover: 'Ambil alih', working: 'Bekerja',
    paused: 'Dijeda', idle: 'Standby', reviewing: 'Meninjau',
    makeComponent: 'Jadikan komponen', insert: 'Sisipkan', duplicate: 'Duplikat', group: 'Grup',
    ungroup: 'Lepas grup', del: 'Hapus', bringFront: 'Ke depan', sendBack: 'Ke belakang',
    colors: 'Warna', spacing: 'Spacing', shadows: 'Bayangan', breakpoints: 'Breakpoint',
    addToken: 'Token baru', exportDone: 'Ekspor selesai', exportFail: 'Ekspor gagal',
    downloadedLocal: 'gateway gagal, berkas diunduh lokal', pauseFail: 'Jeda anggota ditolak gateway',
    pausedMsg: 'dijeda', resumedMsg: 'dilanjutkan', takeoverMsg: 'diambil alih — pekerjaannya dijeda, lanjutkan dari kanvas/chat',
    pageName: 'Nama halaman', deletePage: 'Hapus halaman', deleteArtboard: 'Hapus artboard',
    elements: 'elemen', fit: 'Pas layar', zoomIn: 'Perbesar', zoomOut: 'Perkecil',
    tools: { select: 'Pilih (V)', hand: 'Geser kanvas (H)', frame: 'Frame/artboard (F)', rect: 'Kotak (R)', ellipse: 'Elips (O)', line: 'Garis (L)', text: 'Teks (T)', image: 'Gambar (I)', zoom: 'Zoom (Z)' },
    align: { left: 'Rata kiri', center: 'Tengah mendatar', right: 'Rata kanan', top: 'Rata atas', middle: 'Tengah tegak', bottom: 'Rata bawah', distH: 'Bagi jarak mendatar', distV: 'Bagi jarak tegak' },
    noTarget: '— tanpa tujuan —', variant: 'Varian', owner: 'Pemilik'
  },
  en: {
    studio: 'Design Studio', membersWorking: 'members working in parallel', saved: 'Saved',
    saving: 'Saving…', saveErr: 'Not saved yet', localOnly: 'Design gateway not connected — changes stay on this screen',
    chat: 'Open chat', undo: 'Undo (Ctrl+Z)', redo: 'Redo (Ctrl+Y)', prototype: 'Prototype',
    project: 'Project', pages: 'Pages', layers: 'Layers', artboards: 'Artboards',
    components: 'Components', assets: 'Assets', addPage: 'New page', noPages: 'No pages yet',
    noLayers: 'Select an artboard to see its layers', noComponents: 'No components yet',
    noAssets: 'No assets yet — import an image/SVG', importAsset: 'Import image/SVG',
    newArtboard: 'New artboard', desktop: 'Desktop', tablet: 'Tablet', mobile: 'Mobile',
    emptyTitle: 'The canvas is empty',
    emptyBody: 'Nothing has been designed in this room yet. Create the first artboard, or instruct the members in chat and watch them work on this canvas.',
    hint: 'Drag to pan · mouse wheel to zoom · click an element to select · Shift for multiple',
    protoHint: 'Prototype mode: click an element to jump to its target artboard',
    properties: 'Properties', agents: 'Agents working', handoff: 'Handoffs', activity: 'Activity',
    noActivity: 'No activity yet', name: 'Name', position: 'Position & size', layout: 'Layout',
    autoLayout: 'Auto-layout', typography: 'Typography', fill: 'Fill', gradient: 'Gradient',
    border: 'Border', radius: 'Corner radius', opacity: 'Opacity', shadow: 'Shadow',
    alignment: 'Alignment', protoTarget: 'Prototype target', tokens: 'Design tokens', exportT: 'Export',
    selectSomething: 'Select an artboard or element on the canvas to edit its properties.',
    font: 'Font', size: 'Size', weight: 'Weight', textColor: 'Text color', text: 'Text',
    bg: 'Artboard background', kind: 'Kind', constraint: 'Anchor', gap: 'Gap', padding: 'Padding',
    mode: 'Mode', none: 'None', row: 'Row', column: 'Column', applyToken: 'Apply',
    pause: 'Pause', resume: 'Resume', takeover: 'Take over', working: 'Working',
    paused: 'Paused', idle: 'Standby', reviewing: 'Reviewing',
    makeComponent: 'Make component', insert: 'Insert', duplicate: 'Duplicate', group: 'Group',
    ungroup: 'Ungroup', del: 'Delete', bringFront: 'Bring to front', sendBack: 'Send to back',
    colors: 'Colors', spacing: 'Spacing', shadows: 'Shadows', breakpoints: 'Breakpoints',
    addToken: 'New token', exportDone: 'Export finished', exportFail: 'Export failed',
    downloadedLocal: 'gateway failed, file downloaded locally', pauseFail: 'Gateway refused to pause the member',
    pausedMsg: 'paused', resumedMsg: 'resumed', takeoverMsg: 'taken over — their work is paused, continue from canvas/chat',
    pageName: 'Page name', deletePage: 'Delete page', deleteArtboard: 'Delete artboard',
    elements: 'elements', fit: 'Fit to screen', zoomIn: 'Zoom in', zoomOut: 'Zoom out',
    tools: { select: 'Select (V)', hand: 'Pan canvas (H)', frame: 'Frame/artboard (F)', rect: 'Rectangle (R)', ellipse: 'Ellipse (O)', line: 'Line (L)', text: 'Text (T)', image: 'Image (I)', zoom: 'Zoom (Z)' },
    align: { left: 'Align left', center: 'Center horizontally', right: 'Align right', top: 'Align top', middle: 'Center vertically', bottom: 'Align bottom', distH: 'Distribute horizontally', distV: 'Distribute vertically' },
    noTarget: '— no target —', variant: 'Variant', owner: 'Owner'
  },
  zh: {
    studio: 'Design Studio', membersWorking: '位成员并行工作中', saved: '已保存',
    saving: '保存中…', saveErr: '尚未保存', localOnly: '设计网关未连接 — 更改仅保留在此屏幕',
    chat: '打开聊天', undo: '撤销 (Ctrl+Z)', redo: '重做 (Ctrl+Y)', prototype: '原型',
    project: '项目', pages: '页面', layers: '图层', artboards: '画板',
    components: '组件', assets: '素材', addPage: '新建页面', noPages: '尚无页面',
    noLayers: '选择画板以查看其图层', noComponents: '尚无组件',
    noAssets: '尚无素材 — 导入图片/SVG', importAsset: '导入图片/SVG',
    newArtboard: '新建画板', desktop: '桌面', tablet: '平板', mobile: '移动',
    emptyTitle: '画布是空的',
    emptyBody: '本房间尚未设计任何内容。创建第一个画板，或在聊天中指示成员并观看他们在此画布上工作。',
    hint: '拖动平移 · 鼠标滚轮缩放 · 点击元素选择 · Shift 多选',
    protoHint: '原型模式：点击元素跳转到目标画板',
    properties: '属性', agents: '正在工作的 Agent', handoff: '交接', activity: '活动',
    noActivity: '暂无活动', name: '名称', position: '位置与大小', layout: '布局',
    autoLayout: '自动布局', typography: '排版', fill: '填充', gradient: '渐变',
    border: '边框', radius: '圆角半径', opacity: '不透明度', shadow: '阴影',
    alignment: '对齐', protoTarget: '原型目标', tokens: '设计 token', exportT: '导出',
    selectSomething: '选择画布上的画板或元素以编辑其属性。',
    font: '字体', size: '大小', weight: '字重', textColor: '文本颜色', text: '文本',
    bg: '画板背景', kind: '类型', constraint: '锚点', gap: '间距', padding: '内边距',
    mode: '模式', none: '无', row: '行', column: '列', applyToken: '应用',
    pause: '暂停', resume: '继续', takeover: '接管', working: '工作中',
    paused: '已暂停', idle: '待命', reviewing: '审查中',
    makeComponent: '创建组件', insert: '插入', duplicate: '复制', group: '编组',
    ungroup: '取消编组', del: '删除', bringFront: '移到最前', sendBack: '移到最后',
    colors: '颜色', spacing: '间距', shadows: '阴影', breakpoints: '断点',
    addToken: '新建 token', exportDone: '导出完成', exportFail: '导出失败',
    downloadedLocal: '网关失败，文件已下载到本地', pauseFail: '网关拒绝暂停该成员',
    pausedMsg: '已暂停', resumedMsg: '已继续', takeoverMsg: '已接管 — 其工作已暂停，从画布/聊天继续',
    pageName: '页面名称', deletePage: '删除页面', deleteArtboard: '删除画板',
    elements: '个元素', fit: '适应屏幕', zoomIn: '放大', zoomOut: '缩小',
    tools: { select: '选择 (V)', hand: '平移画布 (H)', frame: '画框/画板 (F)', rect: '矩形 (R)', ellipse: '椭圆 (O)', line: '线条 (L)', text: '文本 (T)', image: '图片 (I)', zoom: '缩放 (Z)' },
    align: { left: '左对齐', center: '水平居中', right: '右对齐', top: '顶对齐', middle: '垂直居中', bottom: '底对齐', distH: '水平分布', distV: '垂直分布' },
    noTarget: '— 无目标 —', variant: '变体', owner: '所有者'
  }
};

var ICONS = {
  select: '<path d="M6 3l13 9-7.5 1.5L8 21z"/>',
  hand: '<path d="M8 12V5.5a1.5 1.5 0 013 0V11m0-6.5v-1a1.5 1.5 0 013 0V11m0-6a1.5 1.5 0 013 0v7m0-4a1.5 1.5 0 013 0v5a7 7 0 01-7 7h-1.6a7 7 0 01-5.8-3.2L4 14.6a1.6 1.6 0 012.7-1.6L8 14.5"/>',
  frame: '<path d="M4 8h16M4 16h16M8 4v16M16 4v16"/>',
  rect: '<rect x="4" y="6" width="16" height="12" rx="1.5"/>',
  ellipse: '<circle cx="12" cy="12" r="8"/>',
  line: '<path d="M4 20L20 4"/>',
  text: '<path d="M5 6V4h14v2M12 4v16M9 20h6"/>',
  image: '<rect x="3.5" y="5" width="17" height="14" rx="2"/><circle cx="9" cy="10" r="1.8"/><path d="M4 18l5-5 3.5 3.5L16 13l4 4"/>',
  zoom: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l5 5M11 8.5v5M8.5 11h5"/>',
  undo: '<path d="M8.5 6L4 10.5 8.5 15M4 10.5h9a6 6 0 016 6v.5"/>',
  redo: '<path d="M15.5 6L20 10.5 15.5 15M20 10.5h-9a6 6 0 00-6 6v.5"/>',
  play: '<path d="M7 4.5l12 7.5-12 7.5z"/>',
  desktop: '<rect x="3" y="4.5" width="18" height="12.5" rx="2"/><path d="M9 21h6M12 17v4"/>',
  tablet: '<rect x="5.5" y="3" width="13" height="18" rx="2"/><path d="M10.5 17.8h3"/>',
  mobile: '<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M10.5 18.5h3"/>',
  alignL: '<path d="M4 3v18M7 7h9v4H7zM7 14h6v4H7z"/>',
  alignC: '<path d="M12 3v18M7 7h10v4H7zM8.5 14h7v4h-7z"/>',
  alignR: '<path d="M20 3v18M8 7h9v4H8zM11 14h6v4h-6z"/>',
  alignT: '<path d="M3 4h18M7 7h4v9H7zM14 7h4v6h-4z"/>',
  alignM: '<path d="M3 12h18M7 7h4v10H7zM14 8.5h4v7h-4z"/>',
  alignB: '<path d="M3 20h18M7 8h4v9H7zM14 11h4v6h-4z"/>',
  distH: '<path d="M4 4v16M20 4v16M8 8h3v8H8zM13 8h3v8h-3z"/>',
  distV: '<path d="M4 4h16M4 20h16M8 8h8v3H8zM8 13h8v3H8z"/>',
  fit: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  panelLeft:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/>',
  panelRight:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M15 4v16"/>',
  spark:'<path d="M12 2l2.5 7.5L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5z"/>',
  export:'<path d="M12 3v12m-4-4 4 4 4-4M4 16v4h16v-4"/>',
  chat:'<path d="M20 11a8 8 0 0 1-8 8H5l1.5-4A8 8 0 1 1 20 11z"/>'
};
function svgIcon(name) {
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICONS[name] || '') + '</svg>';
}

var S = null; /* sesi editor aktif */

function t(key) { var d = L[(S && L[S.lang]) ? S.lang : 'id']; return d[key] || key; }
function esc(s) {
  if (S && S.ctx && typeof S.ctx.e === 'function') return S.ctx.e(s);
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}
function uid(p) { return (p || 'id') + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
function clone(o) { return o == null ? o : JSON.parse(JSON.stringify(o)); }
function num(v, d) { var n = parseFloat(v); return isFinite(n) ? n : (d || 0); }
function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }
function snap8(v) { return Math.round(v / 8) * 8; }
function memberColor(name) {
  var team = (S && S.ctx.team) || [];
  for (var i = 0; i < team.length; i++) if (team[i].name === name && team[i].color) return team[i].color;
  var h = 0, s = String(name || '?');
  for (var j = 0; j < s.length; j++) h = (h * 31 + s.charCodeAt(j)) >>> 0;
  return PALETTE[h % PALETTE.length];
}
function roleLabel(r){return String(r||'').replace(/\bBackned\b/gi,'Backend').replace(/\bFronted\b/gi,'Frontend');}
function initials(name) { return String(name || '?').trim().slice(0, 1).toUpperCase() || '?'; }
function isColor(v) { return typeof v === 'string' && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v.trim()); }
function colorVal(v, d) {
  if (!isColor(v)) return d || '#3b82f6';
  v = v.trim();
  if (v.length === 4) v = '#' + v[1] + v[1] + v[2] + v[2] + v[3] + v[3];
  return v;
}

/* ---------- normalisasi state dari gateway ---------- */
function emptyState(ctx) {
  return {
    project: { name: (ctx && ctx.projectName) || 'SYNERA' },
    revision: 0, history: [], redoCount: 0, pages: [], artboards: [], elements: [],
    tokens: { colors: {}, typography: {}, spacing: {}, radius: {}, shadows: {}, breakpoints: {} },
    components: [], assets: [], activity: [], cursors: {}, paused: {}
  };
}
function tokenGroup(g) {
  var out = {};
  if (Array.isArray(g)) g.forEach(function (it) {
    if (it && it.name != null) out[it.name] = it.value != null ? it.value : it;
  });
  else if (g && typeof g === 'object') Object.keys(g).forEach(function (k) {
    var v = g[k]; out[k] = (v && typeof v === 'object' && v.value != null) ? v.value : v;
  });
  return out;
}
function normalize(raw, ctx) {
  var st = emptyState(ctx); st.revision=0; st.history=[];st.redoCount=0;
  if (!raw || typeof raw !== 'object') return st;
  st.project = raw.project || st.project; st.revision=Number(raw.revision)||0;st.history=Array.isArray(raw.history)?raw.history:[];st.redoCount=Number(raw.redoCount)||0;
  st.pages = Array.isArray(raw.pages) ? raw.pages : [];
  st.artboards = Array.isArray(raw.artboards) ? raw.artboards : [];
  st.elements = Array.isArray(raw.elements) ? raw.elements : [];
  st.components = Array.isArray(raw.components) ? raw.components : [];
  st.assets = Array.isArray(raw.assets) ? raw.assets : [];
  st.activity = Array.isArray(raw.activity) ? raw.activity : [];
  st.cursors = (raw.cursors && typeof raw.cursors === 'object') ? raw.cursors : {};
  st.paused = (raw.paused && typeof raw.paused === 'object') ? raw.paused : {};
  var tk = raw.tokens || {};
  ['colors', 'typography', 'spacing', 'radius', 'shadows', 'breakpoints'].forEach(function (g) {
    st.tokens[g] = tokenGroup(tk[g]);
  });
  st.artboards.forEach(function (a) {
    a.x = num(a.x); a.y = num(a.y); a.w = num(a.w, 800); a.h = num(a.h, 600);
    a.bg = a.bg || '#ffffff'; a.kind = a.kind || 'custom'; a.name = a.name || 'Artboard';
  });
  st.elements.forEach(function (el) {
    el.x = num(el.x); el.y = num(el.y); el.w = num(el.w, 120); el.h = num(el.h, 80);
    el.type = el.type || 'rect'; el.name = el.name || el.type;
    el.style = el.style || {}; el.layout = el.layout || {}; el.prototype = el.prototype || {};
    el.tokenRefs = el.tokenRefs || {};
  });
  return st;
}
function designSlice(st) {
  return clone({ project: st.project, pages: st.pages, artboards: st.artboards, elements: st.elements,
    tokens: st.tokens, components: st.components, assets: st.assets });
}

/* ---------- akses state ---------- */
function pageArtboards() { return S.state.artboards.filter(function (a) { return a.pageId === S.pageId; }); }
function artById(id) { return S.state.artboards.filter(function (a) { return a.id === id; })[0] || null; }
function elById(id) { return S.state.elements.filter(function (e) { return e.id === id; })[0] || null; }
function artElements(artId) { return S.state.elements.filter(function (e) { return e.artboardId === artId; }); }
function selEls() { return S.state.elements.filter(function (e) { return S.sel[e.id]; }); }
function worldRect(el) {
  var a = artById(el.artboardId);
  return { x: (a ? a.x : 0) + el.x, y: (a ? a.y : 0) + el.y, w: el.w, h: el.h };
}
function resolveToken(group, name) {
  var g = S.state.tokens[group];
  return g && name != null ? g[name] : undefined;
}
function elStyle(el) {
  var st = clone(el.style || {}), refs = el.tokenRefs || {};
  if (refs.fill && resolveToken('colors', refs.fill) != null) st.fill = resolveToken('colors', refs.fill);
  if (refs.color && resolveToken('colors', refs.color) != null) st.color = resolveToken('colors', refs.color);
  if (refs.radius && resolveToken('radius', refs.radius) != null) st.radius = num(resolveToken('radius', refs.radius), st.radius);
  if (refs.shadow && resolveToken('shadows', refs.shadow) != null) st.shadow = resolveToken('shadows', refs.shadow);
  if (refs.fontSize && resolveToken('typography', refs.fontSize) != null) st.fontSize = num(resolveToken('typography', refs.fontSize), st.fontSize);
  return st;
}
function gradientCss(g) {
  if (!g) return '';
  if (typeof g === 'string') return g;
  return 'linear-gradient(' + num(g.angle, 135) + 'deg,' + (g.from || '#3b82f6') + ',' + (g.to || '#8b5cf6') + ')';
}
function shadowCss(v) {
  if (!v || v === 'none') return 'none';
  return SHADOWS[v] || v;
}
function assetSrc(el) {
  if (el.src) return el.src;
  if (el.assetId) {
    var a = S.state.assets.filter(function (x) { return x.id === el.assetId; })[0];
    if (a) return a.src || a.dataUrl || a.url || '';
  }
  return (el.style && el.style.src) || '';
}

/* ---------- page / mount ---------- */
function page(ctx) {
  ctx = ctx || {};
  var mode = ctx.uiMode === 'dark' ? 'dark' : 'light';
  var loading = ctx.uiLang === 'zh' ? '正在加载 Design Studio…' : ctx.uiLang === 'en' ? 'Loading Design Studio…' : 'Memuat Design Studio…';
  return '<div class="ds" data-mode="' + mode + '" tabindex="0" aria-label="Design Studio">' +
    '<div class="ds-loading">' + esc(loading) + '</div></div>';
}

function mount(ctx) {
  ctx = ctx || {};
  var root = document.querySelector('.ds');
  if (!root) return;
  if (S && S.poll) clearInterval(S.poll);
  S = {
    ctx: ctx, root: root, lang: ['en','zh'].includes(ctx.uiLang) ? ctx.uiLang : 'id',
    state: emptyState(ctx), pageId: null, sel: {}, selArt: null,
    tool: 'select', proto: false, view: { x: 40, y: 40, k: 0.6 }, revision:0,saveTail:Promise.resolve(),queueError:false,job:null,brief:'',jobSelection:{},rightTab:'design',layerQuery:'',editSelected:false,
    undo: [], redo: [], clip: [], pending: 0, saveErr: false, gatewayOk: null,
    pausedLocal: {}, drag: null, guides: [], marquee: null, drawBox: null,
    exportResult: '', fitted: false, poll: null, space: false, openSecs: {}, panels:{left:true,right:true}, cursorNodes:new Map(), follow:true
  };
  root.setAttribute('data-mode', ctx.uiMode === 'dark' ? 'dark' : 'light');
  renderSkeleton();
  bindEvents();
  loadState(true);
  S.poll = setInterval(pollTick, 650);
}

/* ---------- kerangka & render ---------- */
function secAttr(name, def) {
  var open = S.openSecs && S.openSecs[name] != null ? S.openSecs[name] : def;
  return ' data-sec="' + name + '"' + (open ? ' open' : '');
}
function renderSkeleton() {
  var tools = ['select', 'hand', 'frame', 'rect', 'ellipse', 'line', 'text', 'image', 'zoom'];
  S.root.innerHTML =
    '<header class="ds-top" data-region="top"></header>' +
    '<div class="ds-body">' +
      '<aside class="ds-left" data-region="left"></aside>' +
      '<main class="ds-stage" data-region="stage">' +
        '<div class="ds-world" data-region="world"></div><div class="ds-world ds-cursor-world" data-region="cursors"></div>' +
        '<div class="ds-overlay" data-region="overlay"></div>' +
        '<div data-region="stage-ui"></div>' +
        '<nav class="ds-tools">' + tools.map(function (tl) {
          return '<button type="button" data-ds-act="tool" data-tool="' + tl + '" title="' + esc(t('tools')[tl]) + '" aria-label="' + esc(t('tools')[tl]) + '">' + svgIcon(tl) + '</button>';
        }).join('') + '</nav>' +
        '<div class="ds-minimap"><canvas width="168" height="112" data-region="minimap"></canvas></div>' +
        '<div class="ds-hint" data-region="hint"></div>' +
        '<div class="ds-zoom">' +
          '<button type="button" data-ds-act="zoom-out" title="' + esc(t('zoomOut')) + '">−</button>' +
          '<span class="zv" data-region="zoomval">60%</span>' +
          '<button type="button" data-ds-act="zoom-in" title="' + esc(t('zoomIn')) + '">+</button>' +
          '<button type="button" data-ds-act="fit" title="' + esc(t('fit')) + '">' + svgIcon('fit') + '</button>' +
        '</div>' +
        '<input type="file" accept="image/*,.svg" data-region="file" hidden>' +
      '</main>' +
      '<aside class="ds-right" data-region="right"></aside>' +
    '</div>';
  S.el = {};
  ['top', 'left', 'stage', 'world', 'cursors', 'overlay', 'stage-ui', 'hint', 'zoomval', 'minimap', 'file', 'right'].forEach(function (r) {
    S.el[r] = S.root.querySelector('[data-region="' + r + '"]');
  });
  renderAll();
}
function renderAll() { renderChrome(); renderTop(); renderLeft(); renderCanvas(); renderRight(); }
function renderChrome(){
  S.root.dataset.left=S.panels.left?'open':'closed';
  S.root.dataset.right=S.panels.right?'open':'closed';
}
function togglePanel(side){
  if(side!=='left'&&side!=='right')return;
  S.panels[side]=!S.panels[side];renderChrome();renderTop();renderCanvas();
}
function showInspector(tab){S.panels.right=true;S.rightTab=tab;renderChrome();renderTop();renderRight();renderCanvas();}
function teamList() { return Array.isArray(S.ctx.team) ? S.ctx.team : []; }
function studioText(id,en,zh){return S.lang==='zh'?(zh??en):S.lang==='en'?en:id;}
function jobWorker(name){return S.job?.workers?.find(w=>w.name===name)||null;}
function jobStatus(s){return ({running:studioText('Berjalan','Running','运行中'),working:studioText('Bekerja','Working','工作中'),queued:studioText('Antrean','Queued','排队中'),planned:studioText('Rencana siap','Plan ready','计划就绪'),paused:studioText('Dijeda','Paused','已暂停'),done:studioText('Selesai','Done','已完成'),blocked:studioText('Terhalang','Blocked','已阻塞'),stopping:studioText('Menghentikan','Stopping','正在停止'),stopped:studioText('Dihentikan','Stopped','已停止')})[s]||studioText('Siap','Ready','就绪');}
function agentPromptHtml(){
 var team=teamList().filter(m=>m.connected),job=S.job,running=!!job?.running;
 var names=team.map(function(m){return '<label class="ds-agent-choice"><input type="checkbox" data-job-member="'+esc(m.accountId||m.id)+'" '+(S.jobSelection[m.accountId||m.id]?'checked ':'')+(running?'disabled':'')+'><span class="ds-av" style="background:'+esc(memberColor(m.name))+'">'+esc(initials(m.name))+'</span><span class="ds-choice-label"><b>'+esc(m.name)+'</b><small>'+esc(m.role||m.service||'')+'</small></span></label>';}).join('');
 var disabled=running||S.starting||!team.length||S.gatewayOk!==true||!!S.ctx.legacy;
 var rows=job?.workers?.map(w=>'<div class="ds-job-worker"><span class="ds-dot" style="background:'+esc(memberColor(w.name))+'"></span><span class="ds-worker-info"><b>'+esc(w.name)+'</b><small>'+esc(w.detail||'')+'</small></span><span class="ds-worker-count">'+w.operations+'</span><span class="ds-worker-status">'+esc(jobStatus(w.status))+'</span></div>').join('')||'';
 return '<section class="ds-agent-command"><div class="ds-kicker">'+studioText('DESIGN AGENTS','DESIGN AGENTS','设计 AGENT')+'</div><h3>'+studioText('Kerjakan bersama AI','Design with AI','与 AI 一起设计')+'</h3><p>'+studioText('Pilih anggota yang terhubung dan beri instruksi. Untuk tim, pilih satu Muse Master Orchestrator. Perubahan akan tersimpan sebagai elemen yang dapat diedit.','Choose connected agents and give a brief. For a team, select one Muse Master Orchestrator. Changes are saved as editable elements.','选择已连接的 Agent 并给出简报。团队协作时，选择一位 Muse 主协调者。更改将保存为可编辑元素。')+'</p><textarea class="ds-in ds-brief" data-design-brief placeholder="'+esc(studioText('Contoh: buat dashboard kasir modern...','Example: design a modern POS dashboard...','例如：设计一个现代 POS 仪表盘...'))+'" maxlength="6000" '+(running?'disabled':'')+'>'+esc(S.brief)+'</textarea><div class="ds-job-options">'+(names||'<small>'+studioText('Tidak ada anggota terhubung di ruang ini.','No connected members in this room.','本房间没有已连接成员。')+'</small>')+'</div><label class="ds-check"><input type="checkbox" data-edit-selected '+(S.editSelected?'checked ':'')+(running||!S.selArt?'disabled':'')+'>'+studioText('Ubah artboard terpilih (1 agent)','Edit selected artboard (1 agent)','编辑所选画板（1 位 Agent）')+'</label><div class="ds-btnrow"><button class="ds-btn ds-primary" data-ds-act="start-design" '+(disabled?'disabled':'')+'>'+studioText('Mulai desain','Start design','开始设计')+'</button>'+(running?'<button class="ds-btn danger" data-ds-act="stop-design">'+studioText('Stop','Stop','停止')+'</button>':'')+'</div></section>'+(job?'<section class="ds-job-card"><div class="ds-kicker">'+studioText('TUGAS DESAIN','DESIGN TASK','设计任务')+' · '+esc(jobStatus(job.status))+'</div><p>'+esc(job.task)+'</p>'+rows+(job.error?'<p class="ds-error">'+esc(job.error)+'</p>':'')+'</section>':'');
}
async function startDesignJob(){
 var session=S,a=api(),members=teamList().filter(m=>m.connected&&S.jobSelection[m.accountId||m.id]);
 if(!S.brief.trim()||!members.length){notify(studioText('Isi brief dan pilih anggota.','Enter a brief and select agents.','输入简报并选择 Agent。'));return;}
 if(S.job?.running||S.starting||S.pending||S.gatewayOk!==true||typeof a.designStart!=='function')return;
 if(S.editSelected&&(!S.selArt||members.length!==1)){notify(studioText('Pilih satu anggota dan satu artboard.','Select one agent and an artboard.','选择一位 Agent 和一个画板。'));return;}
 S.starting=true;renderRight();
 try{var r=await a.designStart({room:session.ctx.room||'global',task:session.brief,members:members.map(m=>({accountId:m.accountId||m.id,dmRoom:m.dmRoom,name:m.name,role:m.role,service:m.service||m.provider,model:m.model,models:m.models,reasoning:m.reasoning})),artboardId:session.editSelected?session.selArt:null});if(S!==session)return;if(!r?.ok)notify(r?.error||studioText('Tugas ditolak','Task rejected','任务被拒绝'));else{S.job=r.job;S.rightTab='agents';S.follow=true;}}
 catch(e){if(S===session)notify(String(e.message||e));}finally{if(S===session){S.starting=false;renderAll();}}
}
async function stopDesignJob(){var session=S;if(typeof api().designStop!=='function')return;try{var r=await api().designStop({room:session.ctx.room||'global'});if(S!==session)return;if(r?.ok){S.job=r.job;renderAll();}else notify(r?.error||'Stop failed');}catch(e){if(S===session)notify(String(e.message||e));}}
function refresh(ctx){if(!S||!S.root.isConnected)return false;if(!S.ctx.legacy&&S.ctx.room!==ctx.room)return false;S.ctx=Object.assign({},S.ctx,S.ctx.legacy?{uiLang:ctx.uiLang,uiMode:ctx.uiMode}:ctx);var oldLang=S.lang;S.lang=['en','zh'].includes(ctx.uiLang)?ctx.uiLang:'id';S.root.setAttribute('data-mode',ctx.uiMode==='dark'?'dark':'light');S.refreshing=true;if(oldLang!==S.lang){renderAll();S.root.querySelectorAll('[data-tool]').forEach(b=>{b.title=t('tools')[b.dataset.tool];b.setAttribute('aria-label',b.title);});}else{renderTop();renderRight();}S.refreshing=false;return true;}
function isPaused(name) {
  if (S.pausedLocal[name] != null) return !!S.pausedLocal[name];
  return !!(S.state.paused && S.state.paused[name]);
}
var ACTION_FRESH_MS = 90000;
function freshAt(at) { var t = typeof at === 'number' ? at : Date.parse(at); return isFinite(t) && Date.now() - t < ACTION_FRESH_MS; }
function memberAction(name) {
  /* Bekerja hanya bila aktivitas kanvas benar-benar baru berjalan;
     aktivitas lama yang tersimpan tidak boleh menggantung jadi status. */
  var c = S.state.cursors[name];
  if (c && c.action && freshAt(c.at)) return c.action;
  var acts = S.state.activity.filter(function (a) { return a.member === name && freshAt(a.at); });
  return acts.length ? acts[acts.length - 1].action : '';
}
function saveLabel() {
  if (S.gatewayOk !== true) return '<span class="ds-save err">' + esc(t('localOnly')) + '</span>';
  if (S.pending > 0) return '<span class="ds-save">' + esc(t('saving')) + '</span>';
  if (S.saveErr) return '<span class="ds-save err">' + esc(t('saveErr')) + '</span>';
  return '<span class="ds-save">' + esc(t('saved')) + '</span>';
}
function renderTop() {
  if (!S.el.top) return;
  var team = teamList();
  var projName = (S.state.project && S.state.project.name) || S.ctx.projectName || 'SYNERA';
  var tabs = pageArtboards().map(function (a) {
    return '<button type="button" class="ds-tab' + (S.selArt === a.id ? ' on' : '') + '" data-ds-act="tab-art" data-id="' + esc(a.id) + '" title="' + esc(a.name) + '">' + esc(a.name) + '</button>';
  }).join('');
  var rooms=(S.ctx.rooms||[]).slice();if(!rooms.some(r=>r.id==='global'))rooms.push({id:'global',name:studioText('Design Studio lama','Legacy design canvas','旧版设计画布')});var chooser='<select class="ds-room-select" data-design-room aria-label="'+esc(studioText('Ruang desain','Design room','设计房间'))+'">'+rooms.map(r=>'<option value="'+esc(r.id)+'" '+(r.id===S.ctx.room?'selected':'')+'>'+esc(r.name||r.label||r.id)+'</option>').join('')+'</select>'; var active=S.job?.running?(S.job.workers||[]).filter(w=>w.status==='working').length:0; S.el.top.innerHTML =
    '<div class="ds-doc-identity"><div><b>Design Studio</b>'+chooser+'</div></div><nav class="ds-tabs" aria-label="' + esc(projName) + '">' + tabs + '</nav>' +
    '<div class="ds-topbtns"><button type="button" class="ds-tbtn ds-panel-toggle" data-ds-act="panel" data-side="left" aria-pressed="'+S.panels.left+'" title="'+esc(studioText('Panel dokumen','Document panel','文档面板'))+'" aria-label="'+esc(studioText('Panel dokumen','Document panel','文档面板'))+'">'+svgIcon('panelLeft')+'</button><button type="button" class="ds-tbtn ds-panel-toggle" data-ds-act="panel" data-side="right" aria-pressed="'+S.panels.right+'" title="'+esc(studioText('Panel properti','Inspector panel','检查器面板'))+'" aria-label="'+esc(studioText('Panel properti','Inspector panel','检查器面板'))+'">'+svgIcon('panelRight')+'</button>' + saveLabel() + '<button class="ds-tbtn ds-live" data-ds-act="right-tab" data-tab="agents"><i class="'+(active?'running':'')+'"></i>'+svgIcon('spark')+esc(active?active+' '+studioText('aktif','active','活跃'):S.job?.running?jobStatus(S.job.status):studioText('Agent','Agents','Agent'))+'</button>' +
      '<button type="button" class="ds-tbtn" data-ds-act="undo" title="' + esc(t('undo')) + '"' + (S.state.history.length&&!S.pending&&!S.job?.running ? '' : ' disabled') + '>' + svgIcon('undo') + '</button>' +
      '<button type="button" class="ds-tbtn" data-ds-act="redo" title="' + esc(t('redo')) + '"' + (S.state.redoCount&&!S.pending&&!S.job?.running ? '' : ' disabled') + '>' + svgIcon('redo') + '</button>' +
      '<button type="button" class="ds-tbtn' + (S.proto ? ' on' : '') + '" data-ds-act="proto" title="' + esc(t('prototype')) + '">' + svgIcon('play') + esc(t('prototype')) + '</button>' +
      '<div class="ds-avatars">' + team.map(function (m) {
        return '<span class="ds-av" style="background:' + esc(m.color || memberColor(m.name)) + '" title="' + esc(m.name) + (m.role ? ' · ' + esc(roleLabel(m.role)) : '') + '">' + esc(initials(m.name)) + '</span>';
      }).join('') + '</div>' +
      '<button type="button" class="ds-tbtn" data-ds-act="right-tab" data-tab="export">'+svgIcon('export')+esc(t('exportT'))+'</button><button type="button" class="ds-chatbtn" data-ds-act="go-chat">' + svgIcon('chat')+esc(t('chat')) + '</button>' +
    '</div>';
}

function kindBtns() {
  return '<div class="ds-kindbtns">' + ['desktop','mobile','tablet','poster','story','square','slide'].map(function (k) {
    return '<button type="button" class="ds-chip" data-ds-act="new-art" data-kind="' + k + '">' + svgIcon(KINDS[k]&&['desktop','mobile','tablet'].includes(k)?k:'frame') + '<span class="ds-kind-label"><b>'+esc(({poster:'Poster',story:'Story',square:'Square',slide:'Slide'})[k]||t(k))+'</b><small>'+KINDS[k][0]+'×'+KINDS[k][1]+'</small></span></button>';
  }).join('') + '</div>';
}
function projNameForRoom(){return (S.state.project?.name||'SYNERA');} function renderLeft() {
  if (!S.el.left) return; if(S.fromPoll&&document.activeElement?.hasAttribute('data-layer-search')&&S.el.left.contains(document.activeElement))return;
  var st = S.state;
  var pages = st.pages.map(function (p) {
    var n = st.artboards.filter(function (a) { return a.pageId === p.id; }).length;
    return '<button type="button" class="ds-row' + (S.pageId === p.id ? ' on' : '') + '" data-ds-act="page" data-id="' + esc(p.id) + '">' +
      '<span class="ell">' + esc(p.name || 'Page') + '</span><small>' + n + '</small>' +
      '<span class="ds-x" data-ds-act="del-page" data-id="' + esc(p.id) + '" title="' + esc(t('deletePage')) + '">×</span></button>';
  }).join('') || '<div class="ds-empty-note">' + esc(t('noPages')) + '</div>';

  var arts = pageArtboards().map(function (a) {
    return '<button type="button" class="ds-row' + (S.selArt === a.id ? ' on' : '') + '" data-ds-act="tab-art" data-id="' + esc(a.id) + '">' +
      (a.owner ? '<span class="ds-dot" style="background:' + esc(memberColor(a.owner)) + '"></span>' : '') +
      '<span class="ell">' + esc(a.name) + '</span><small>' + Math.round(a.w) + '×' + Math.round(a.h) + '</small>' +
      '<span class="ds-x" data-ds-act="del-art" data-id="' + esc(a.id) + '" title="' + esc(t('deleteArtboard')) + '">×</span></button>';
  }).join('') || '<div class="ds-empty-note">—</div>';

  var layers;
  var selA = artById(S.selArt);
  if (selA) {
    var els = artElements(selA.id).slice().reverse();
    layers = els.map(function (el) {
      var depth=0,p=el.parentId,visited={};while(p&&!visited[p]&&depth<8){visited[p]=true;depth++;p=elById(p)?.parentId;}
      return '<button type="button" class="ds-row' + (S.sel[el.id] ? ' on' : '') + '" style="padding-left:' + (8 + depth * 16) + 'px" data-ds-act="layer" '+(S.layerQuery&&!String(el.name+' '+el.type).toLowerCase().includes(S.layerQuery.toLowerCase())?'hidden ':'')+'data-id="' + esc(el.id) + '">' +
        (el.owner ? '<span class="ds-dot" style="background:' + esc(memberColor(el.owner)) + '"></span>' : '') +
        '<span class="ell">' + esc(el.name) + '</span><small>' + esc(el.type) + '</small></button>';
    }).join('') || '<div class="ds-empty-note">—</div>';
  } else layers = '<div class="ds-empty-note">' + esc(t('noLayers')) + '</div>';

  var comps = st.components.map(function (c) {
    return '<div class="ds-row"><span class="ell">' + esc(c.name) + (c.variant ? ' · ' + esc(c.variant) : '') + '</span>' +
      '<button type="button" class="ds-chip" data-ds-act="insert-comp" data-id="' + esc(c.id) + '">' + esc(t('insert')) + '</button></div>';
  }).join('') || '<div class="ds-empty-note">' + esc(t('noComponents')) + '</div>';

  var assets = st.assets.map(function (a) {
    var src = a.src || a.dataUrl || a.url || '';
    return '<button type="button" class="ds-asset" data-ds-act="insert-asset" data-id="' + esc(a.id) + '">' +
      (src ? '<img src="' + esc(src) + '" alt="">' : '') +
      '<span class="ell">' + esc(a.name || 'Asset') + '</span></button>';
  }).join('') || '<div class="ds-empty-note">' + esc(t('noAssets')) + '</div>';

  S.el.left.innerHTML =
    '<div class="ds-panel-heading"><b>'+studioText('Dokumen','Document','文档')+'</b><small>'+esc(S.ctx.roomLabel||projNameForRoom())+'</small></div><div class="ds-h">' + esc(t('project')) + '</div>' +
    '<div class="ds-row"><span class="ell" title="' + esc(S.ctx.projectPath || '') + '">' + esc((st.project && st.project.name) || S.ctx.projectName || 'SYNERA') + '</span></div>' +
    '<details class="ds-sec"' + secAttr('pages', true) + '><summary>' + esc(t('pages')) +
      '<span class="ds-add" data-ds-act="new-page" title="' + esc(t('addPage')) + '">+</span></summary>' + pages + '</details>' +
    '<details class="ds-sec"' + secAttr('artboards', true) + '><summary>' + esc(t('artboards')) + '</summary>' + arts +
      '<div class="ds-h">' + esc(t('newArtboard')) + '</div>' + kindBtns() + '</details>' +
    '<details class="ds-sec"' + secAttr('layers', true) + '><summary>' + esc(t('layers')) + '</summary><input class="ds-in ds-layer-search" data-layer-search placeholder="'+esc(studioText('Cari layer','Search layers','搜索图层'))+'" value="'+esc(S.layerQuery)+'">' + layers + '</details>' +
    '<details class="ds-sec"' + secAttr('components', true) + '><summary>' + esc(t('components')) + '</summary>' + comps + '</details>' +
    '<details class="ds-sec"' + secAttr('assets', true) + '><summary>' + esc(t('assets')) +
      '<span class="ds-add" data-ds-act="import" title="' + esc(t('importAsset')) + '">+</span></summary>' + assets +
      '<div class="ds-btnrow"><button type="button" class="ds-btn" data-ds-act="import">' + esc(t('importAsset')) + '</button></div></details>';
}

/* ---------- kanvas ---------- */
function elHtml(el) {
  var st = elStyle(el);
  var css = (el.rotation?'transform:rotate('+num(el.rotation)+'deg);':'')+'left:' + el.x + 'px;top:' + el.y + 'px;width:' + Math.max(1, el.w) + 'px;height:' + Math.max(1, el.h) + 'px;';
  css += 'opacity:' + (st.opacity != null ? clamp(num(st.opacity, 1), 0, 1) : 1) + ';';
  css += 'border-radius:' + ((el.type === 'ellipse'||el.shape==='ellipse') ? '50%' : num(st.radius, 0) + 'px') + ';';
  if (el.type !== 'text' && el.type !== 'image' && el.type !== 'group') {
    css += 'background:' + (st.gradient ? gradientCss(st.gradient) : (st.fill || '#e5e7eb')) + ';';
  }
  if (num(st.borderWidth, 0) > 0) css += 'border:' + num(st.borderWidth) + 'px solid ' + (st.border || '#9ca3af') + ';';
  if (st.shadow && st.shadow !== 'none') css += 'box-shadow:' + shadowCss(st.shadow) + ';';
  var inner = '';
  if (el.type === 'image') {
    var src = assetSrc(el);
    inner = src ? '<img src="' + esc(src) + '" alt="' + esc(el.name) + '" draggable="false">' : '';
    if (!src) css += 'background:#e5e7eb;';
  } else if (el.type === 'text' || el.text) {
    css += 'color:' + (st.color || '#111827') + ';font-size:' + num(st.fontSize, 16) + 'px;' +
      'font-family:' + (st.fontFamily || 'Inter,"Segoe UI",sans-serif') + ';' +
      'font-weight:' + (st.fontWeight || 400) + ';line-height:1.3;';
    if (el.type !== 'text' && (st.fill || st.gradient)) {
      css += 'display:flex;align-items:center;justify-content:center;text-align:center;padding:4px 10px;';
    }
    inner = '<span class="ds-el-text">' + esc(el.text || '') + '</span>';
  }
  return '<div class="ds-el" data-el="' + esc(el.id) + '" style="' + esc(css) + '">' + inner + '</div>';
}
function renderCanvas() {
  if (!S.el.world) return;
  var arts = pageArtboards();
  var inv = 1 / S.view.k;
  var html = arts.map(function (a) {
    var els = artElements(a.id).map(elHtml).join('');
    var label = '<div class="ds-art-label" data-art-label="' + esc(a.id) + '" style="left:' + a.x + 'px;top:' + a.y +
      'px;font-size:' + (12 * inv) + 'px">' + esc(a.name) + ' · ' + Math.round(a.w) + '×' + Math.round(a.h) +
      (a.owner ? ' <span class="who" style="background:' + esc(memberColor(a.owner)) + ';font-size:' + (11 * inv) + 'px">' + esc(a.owner) + '</span>' : '') + '</div>';
    return label + '<section class="ds-art" data-art="' + esc(a.id) + '" style="left:' + a.x + 'px;top:' + a.y +
      'px;width:' + a.w + 'px;height:' + a.h + 'px;background:' + esc(a.bg || '#ffffff') + '">' + els + '</section>';
  }).join('');
  S.el.world.innerHTML = html;
  var seen=new Set();
  Object.keys(S.state.cursors).forEach(function(name){
    var c=S.state.cursors[name],worker=jobWorker(name);
    if(!c||name==='user'||c.x==null||c.y==null||!freshAt(c.at)||!c.artboardId||!arts.some(a=>a.id===c.artboardId)||isPaused(name)||['get_canvas_state','inspect_element','capture_artboard','export_design'].includes(c.op)||(worker&&(!S.job?.running||worker.status!=='working')))return;
    seen.add(name);
    var node=S.cursorNodes.get(name);
    if(!node){node=document.createElement('div');node.className='ds-cursor';node.dataset.member=name;node.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3l14 8-7.5 1.6L9 20z"/></svg><span class="tag"></span>';S.el.cursors.appendChild(node);S.cursorNodes.set(name,node);}
    var col=isColor(c.color)?c.color:memberColor(name);
    node.style.left=num(c.x)+'px';node.style.top=num(c.y)+'px';node.style.fontSize=(11*inv)+'px';
    var svg=node.querySelector('svg');svg.style.width=(16*inv)+'px';svg.style.height=(16*inv)+'px';svg.style.fill=col;
    var tag=node.querySelector('.tag');tag.style.background='#23352b';tag.style.borderLeft=(3*inv)+'px solid '+col;tag.style.fontSize=(11*inv)+'px';tag.textContent=name+(c.action?' · '+c.action:'');tag.style.marginLeft=(11*inv)+'px';tag.style.padding=(3*inv)+'px '+(6*inv)+'px';tag.style.maxWidth=(220*inv)+'px';
  });
  S.cursorNodes.forEach((node,name)=>{if(!seen.has(name)){node.remove();S.cursorNodes.delete(name);}});
  renderOverlay();
  renderStageUi(arts);
  applyView();
}
function disengageFollow(){if(S.job?.running&&S.follow){S.follow=false;renderStageUi(pageArtboards());}}
function renderStageUi(arts) {
  var ui = '';
  if (S.gatewayOk === false) ui += '<div class="ds-banner">' + esc(t('localOnly')) + '</div>';
  if (!arts.length) {
    ui += '<div class="ds-empty"><div class="ds-empty-card"><div class="ds-empty-symbol">'+svgIcon('frame')+'</div><h3>' + esc(t('emptyTitle')) + '</h3><p>' +
      esc(t('emptyBody')) + '</p><div class="ds-empty-actions"><button class="ds-btn ds-primary" data-ds-act="right-tab" data-tab="agents">'+svgIcon('spark')+esc(studioText('Desain dengan AI','Design with AI','与 AI 一起设计'))+'</button></div><div class="ds-empty-divider">'+esc(studioText('Atau mulai sendiri','Or start with an artboard','或从画板开始'))+'</div>' + kindBtns() + '</div></div>';
  }
  if(S.job?.running){
 var workers=S.job.workers||[],done=workers.filter(w=>w.status==='done').length;
 ui+='<div class="ds-stage-status" role="status"><span class="ds-live-dot"></span><span><b>'+esc(jobStatus(S.job.status))+'</b><small>'+esc(studioText('Agen selesai','Agents done','Agent 已完成'))+' '+done+'/'+workers.length+'</small></span><button type="button" class="ds-btn" data-ds-act="right-tab" data-tab="agents">'+esc(studioText('Lihat tugas','View task','查看任务'))+'</button><button type="button" class="ds-btn ds-follow" data-ds-act="follow" aria-pressed="'+S.follow+'">'+esc(studioText('Ikuti agen','Follow agents','跟随 Agent'))+'</button><button type="button" class="ds-btn danger" data-ds-act="stop-design">'+esc(studioText('Stop','Stop','停止'))+'</button></div>';
}
 S.el['stage-ui'].innerHTML = ui;
  S.el.hint.textContent = S.proto ? t('protoHint') : t('hint');
  S.root.querySelectorAll('.ds-tools button').forEach(function (b) {
    var chosen=b.getAttribute('data-tool')===S.tool;b.classList.toggle('on',chosen);b.setAttribute('aria-pressed',String(chosen));
  });
  S.el.stage.className = 'ds-stage' + (!arts.length?' ds-no-art':'') + ((S.tool === 'hand' || S.space) ? ' hand' : '') +
    (['frame', 'rect', 'ellipse', 'line', 'text'].indexOf(S.tool) >= 0 ? ' draw' : '');
}
function renderOverlay() {
  if (!S.el.overlay) return;
  var inv = 1 / S.view.k, html = '';
  var sel = selEls();
  sel.forEach(function (el) {
    var r = worldRect(el);
    html += '<div class="ds-selbox" style="left:' + r.x + 'px;top:' + r.y + 'px;width:' + r.w + 'px;height:' + r.h + 'px"></div>';
  });
  var box = null;
  if (sel.length) {
    var rs = sel.map(worldRect);
    var x0 = Math.min.apply(null, rs.map(function (r) { return r.x; }));
    var y0 = Math.min.apply(null, rs.map(function (r) { return r.y; }));
    var x1 = Math.max.apply(null, rs.map(function (r) { return r.x + r.w; }));
    var y1 = Math.max.apply(null, rs.map(function (r) { return r.y + r.h; }));
    box = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    if (sel.length > 1) html += '<div class="ds-selbox" style="left:' + box.x + 'px;top:' + box.y + 'px;width:' + box.w + 'px;height:' + box.h + 'px"></div>';
  } else if (S.selArt && artById(S.selArt)) {
    var a = artById(S.selArt);
    box = { x: a.x, y: a.y, w: a.w, h: a.h };
    html += '<div class="ds-selbox art" style="left:' + box.x + 'px;top:' + box.y + 'px;width:' + box.w + 'px;height:' + box.h + 'px"></div>';
  }
  if (box && !S.proto) {
    var hs = 9 * inv;
    var pts = { nw: [box.x, box.y], n: [box.x + box.w / 2, box.y], ne: [box.x + box.w, box.y],
      e: [box.x + box.w, box.y + box.h / 2], se: [box.x + box.w, box.y + box.h],
      s: [box.x + box.w / 2, box.y + box.h], sw: [box.x, box.y + box.h], w: [box.x, box.y + box.h / 2] };
    var curs = { nw: 'nwse-resize', se: 'nwse-resize', ne: 'nesw-resize', sw: 'nesw-resize', n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize' };
    Object.keys(pts).forEach(function (k) {
      html += '<div class="ds-handle" data-handle="' + k + '" style="left:' + pts[k][0] + 'px;top:' + pts[k][1] +
        'px;width:' + hs + 'px;height:' + hs + 'px;cursor:' + curs[k] + '"></div>';
    });
  }
  /* garis tujuan prototipe dari elemen terpilih */
  if (S.proto) sel.forEach(function (el) {
    var tgt = el.prototype && artById(el.prototype.target);
    if (!tgt) return;
    var r = worldRect(el);
    var x0 = Math.min(r.x + r.w, tgt.x), y0 = Math.min(r.y + r.h / 2, tgt.y + tgt.h / 2);
    html += '<div class="ds-proto-link" style="left:' + x0 + 'px;top:' + y0 + 'px;width:' +
      Math.abs(tgt.x - (r.x + r.w)) + 'px;height:' + Math.abs((tgt.y + tgt.h / 2) - (r.y + r.h / 2)) + 'px"></div>';
  });
  S.guides.forEach(function (g) {
    if (g.axis === 'x') html += '<div class="ds-guide" style="left:' + g.at + 'px;top:' + g.from + 'px;width:' + (1.5 * inv) + 'px;height:' + (g.to - g.from) + 'px"></div>';
    else html += '<div class="ds-guide" style="left:' + g.from + 'px;top:' + g.at + 'px;height:' + (1.5 * inv) + 'px;width:' + (g.to - g.from) + 'px"></div>';
  });
  if (S.marquee) html += '<div class="ds-marquee" style="left:' + S.marquee.x + 'px;top:' + S.marquee.y + 'px;width:' + S.marquee.w + 'px;height:' + S.marquee.h + 'px"></div>';
  if (S.drawBox) html += '<div class="ds-drawbox" style="left:' + S.drawBox.x + 'px;top:' + S.drawBox.y + 'px;width:' + S.drawBox.w + 'px;height:' + S.drawBox.h + 'px"></div>';
  S.el.overlay.innerHTML = html;
}
function applyView() {
  if (!S.el.world) return;
  var v = S.view;
  S.el.world.style.transform = 'translate(' + v.x + 'px,' + v.y + 'px) scale(' + v.k + ')';
  S.el.overlay.style.transform = S.el.world.style.transform; S.el.cursors.style.transform=S.el.world.style.transform;
  S.el.stage.style.backgroundSize = (22 * v.k) + 'px ' + (22 * v.k) + 'px';
  S.el.stage.style.backgroundPosition = v.x + 'px ' + v.y + 'px';
  S.el.zoomval.textContent = Math.round(v.k * 100) + '%';
  drawMinimap();
}
function stageSize() {
  var r = S.el.stage.getBoundingClientRect();
  return { w: Math.max(50, r.width), h: Math.max(50, r.height) };
}
function fitView(onlyArt) {
  var arts = onlyArt ? [onlyArt] : pageArtboards();
  if (!arts.length) { S.view = { x: 40, y: 40, k: 0.6 }; applyView(); renderCanvas(); return; }
  var x0 = Math.min.apply(null, arts.map(function (a) { return a.x; }));
  var y0 = Math.min.apply(null, arts.map(function (a) { return a.y; }));
  var x1 = Math.max.apply(null, arts.map(function (a) { return a.x + a.w; }));
  var y1 = Math.max.apply(null, arts.map(function (a) { return a.y + a.h; }));
  var sz = stageSize(), pad = 56;
  var k = clamp(Math.min((sz.w - pad * 2) / Math.max(1, x1 - x0), (sz.h - pad * 2) / Math.max(1, y1 - y0)), 0.05, 1.5);
  S.view.k = k;
  S.view.x = (sz.w - (x1 - x0) * k) / 2 - x0 * k;
  S.view.y = (sz.h - (y1 - y0) * k) / 2 - y0 * k;
  renderCanvas();
}
function centerArt(a) { if (a) fitView(a); }
function drawMinimap() {
  var cv = S.el.minimap;
  if (!cv || !cv.getContext) return;
  var ctx2 = cv.getContext('2d');
  if (!ctx2) return;
  var W = cv.width, H = cv.height;
  var dark = S.root.getAttribute('data-mode') === 'dark';
  ctx2.clearRect(0, 0, W, H);
  ctx2.fillStyle = dark ? '#202822' : '#eef2ee';
  ctx2.fillRect(0, 0, W, H);
  var arts = pageArtboards();
  if (!arts.length) return;
  var x0 = Math.min.apply(null, arts.map(function (a) { return a.x; })) - 120;
  var y0 = Math.min.apply(null, arts.map(function (a) { return a.y; })) - 120;
  var x1 = Math.max.apply(null, arts.map(function (a) { return a.x + a.w; })) + 120;
  var y1 = Math.max.apply(null, arts.map(function (a) { return a.y + a.h; })) + 120;
  var k = Math.min(W / (x1 - x0), H / (y1 - y0));
  S.mini = { x0: x0, y0: y0, k: k };
  arts.forEach(function (a) {
    ctx2.fillStyle = a.bg || '#fff';
    ctx2.strokeStyle = S.selArt === a.id ? (dark?'#a5d4b5':'#386451') : (dark ? '#607368' : '#b8c3ba');
    ctx2.lineWidth = S.selArt === a.id ? 2 : 1;
    ctx2.fillRect((a.x - x0) * k, (a.y - y0) * k, a.w * k, a.h * k);
    ctx2.strokeRect((a.x - x0) * k, (a.y - y0) * k, a.w * k, a.h * k);
  });
  var sz = stageSize();
  ctx2.strokeStyle = '#3b82f6'; ctx2.lineWidth = 1.5;
  ctx2.strokeRect((-S.view.x / S.view.k - x0) * k, (-S.view.y / S.view.k - y0) * k,
    (sz.w / S.view.k) * k, (sz.h / S.view.k) * k);
}

/* ---------- panel kanan ---------- */
function numField(label, prop, val, step) {
  return '<div class="ds-num"><span>' + esc(label) + '</span><input class="ds-in" type="number" step="' + (step || 1) +
    '" data-prop="' + prop + '" value="' + Math.round(num(val) * 100) / 100 + '"></div>';
}
function colorField(label, prop, val) {
  return '<div class="ds-field"><label>' + esc(label) + '</label><div class="ds-color">' +
    '<input type="color" data-prop="' + prop + '" value="' + colorVal(val) + '">' +
    '<input class="ds-in" type="text" data-prop="' + prop + '" value="' + esc(val || '') + '" spellcheck="false"></div></div>';
}
function renderRight() {
  if(!S.el.right)return;
  var active=document.activeElement;if((S.fromPoll||S.refreshing)&&active&&S.el.right.contains(active)&&/INPUT|TEXTAREA|SELECT/.test(active.tagName))return;
  var tabs=[['design',studioText('Desain','Design','设计')],['prototype',studioText('Prototipe','Prototype','原型')],['agents',studioText('Agen','Agents','Agent')],['export',studioText('Ekspor','Export','导出')]];
  var html='<nav class="ds-inspector-tabs">'+tabs.map(x=>'<button type="button" data-ds-act="right-tab" data-tab="'+x[0]+'" class="'+(S.rightTab===x[0]?'on':'')+'">'+esc(x[1])+'</button>').join('')+'</nav><div class="ds-inspector-content">';
  var sel=selEls(),art=artById(S.selArt);
  if(S.rightTab==='agents')html+=agentPromptHtml()+agentsHtml()+activityHtml();
  else if(S.rightTab==='export')html+=exportHtml()+'<div class="ds-export-note">'+studioText('Ekspor proyek menyimpan dokumen editable dalam format SYNERA JSON.','Project export saves editable SYNERA JSON.','项目导出会保存可编辑的 SYNERA JSON。')+'</div>';
  else if(S.rightTab==='prototype'){
    html+='<div class="ds-panel-heading"><b>'+studioText('Prototype interaktif','Interactive prototype','交互式原型')+'</b><small>'+studioText('Hubungkan elemen ke artboard tujuan.','Link elements to a destination artboard.','将元素链接到目标画板。')+'</small></div>';
    if(sel.length===1)html+='<div class="ds-field"><label>'+esc(sel[0].name)+'</label><select class="ds-in" data-prop="prototype.target"><option value="">'+esc(t('noTarget'))+'</option>'+S.state.artboards.map(a=>'<option value="'+esc(a.id)+'" '+(sel[0].prototype?.target===a.id?'selected':'')+'>'+esc(a.name)+'</option>').join('')+'</select></div>';
    else html+='<p class="ds-empty-note">'+esc(t('selectSomething'))+'</p>';
    html+='<button class="ds-btn ds-primary" data-ds-act="proto">'+(S.proto?studioText('Keluar preview','Exit preview','退出预览'):studioText('Jalankan preview','Run preview','运行预览'))+'</button>';
  }else{
    html+='<details class="ds-sec"'+secAttr('properties',true)+'><summary>'+esc(t('properties'))+'</summary>';
    if(sel.length===1)html+=elProps(sel[0]);else if(sel.length>1)html+=multiProps(sel);else if(art)html+=artProps(art);else html+='<div class="ds-empty-note">'+esc(t('selectSomething'))+'</div>';
    html+='</details>'+tokensHtml();
  }
  S.el.right.innerHTML=html+'</div>';
}function alignBtns() {
  var defs = [['left', 'alignL'], ['center', 'alignC'], ['right', 'alignR'], ['top', 'alignT'],
    ['middle', 'alignM'], ['bottom', 'alignB'], ['distH', 'distH'], ['distV', 'distV']];
  return '<div class="ds-field"><label>' + esc(t('alignment')) + '</label><div class="ds-align">' +
    defs.map(function (d) {
      return '<button type="button" data-ds-act="align" data-align="' + d[0] + '" title="' + esc(t('align')[d[0]]) + '">' + svgIcon(d[1]) + '</button>';
    }).join('') + '</div></div>';
}
function elProps(el) {
  var st = el.style || {}, lay = el.layout || {};
  var fonts = ['Inter', 'Segoe UI', 'Arial', 'Georgia', 'ui-monospace', 'system-ui'];
  var weights = [300, 400, 500, 600, 700, 800];
  var grad = (st.gradient && typeof st.gradient === 'object') ? st.gradient : null;
  var h = '';
  h += '<div class="ds-field"><label>' + esc(t('name')) + ' · ' + esc(el.type) +
    (el.owner ? ' · ' + esc(t('owner')) + ' ' + esc(el.owner) : '') + '</label>' +
    '<input class="ds-in" type="text" data-prop="name" value="' + esc(el.name) + '"></div>';
  h += '<div class="ds-field"><label>' + esc(t('position')) + '</label><div class="ds-grid4">' +
    numField('X', 'x', el.x) + numField('Y', 'y', el.y) + numField('W', 'w', el.w) + numField('H', 'h', el.h) + numField('Deg','rotation',el.rotation||0) + '</div></div>';
  h += alignBtns();
  if (el.type === 'text' || el.text != null) {
    h += '<div class="ds-field"><label>' + esc(t('text')) + '</label>' +
      '<textarea class="ds-in" data-prop="text">' + esc(el.text || '') + '</textarea></div>';
  }
  h += '<div class="ds-h">' + esc(t('typography')) + '</div><div class="ds-grid2">' +
    '<div class="ds-field"><label>' + esc(t('font')) + '</label><select class="ds-in" data-prop="style.fontFamily">' +
    fonts.map(function (f) { return '<option' + (st.fontFamily === f ? ' selected' : '') + '>' + esc(f) + '</option>'; }).join('') + '</select></div>' +
    '<div class="ds-field"><label>' + esc(t('size')) + '</label><input class="ds-in" type="number" min="6" max="400" data-prop="style.fontSize" value="' + num(st.fontSize, 16) + '"></div>' +
    '<div class="ds-field"><label>' + esc(t('weight')) + '</label><select class="ds-in" data-prop="style.fontWeight">' +
    weights.map(function (w) { return '<option' + (String(st.fontWeight || 400) === String(w) ? ' selected' : '') + '>' + w + '</option>'; }).join('') + '</select></div>' +
    '</div>' + colorField(t('textColor'), 'style.color', st.color || '#111827');
  h += '<div class="ds-h">' + esc(t('fill')) + '</div>' + colorField(t('fill'), 'style.fill', st.fill || '#ffffff');
  h += '<label class="ds-check"><input type="checkbox" data-prop="gradient.on"' + (grad ? ' checked' : '') + '> ' + esc(t('gradient')) + '</label>';
  if (grad) {
    h += colorField(t('gradient') + ' A', 'gradient.from', grad.from || '#3b82f6');
    h += colorField(t('gradient') + ' B', 'gradient.to', grad.to || '#8b5cf6');
    h += '<div class="ds-field"><label>' + esc(t('gradient')) + ' °</label><input class="ds-in" type="number" min="0" max="360" data-prop="gradient.angle" value="' + num(grad.angle, 135) + '"></div>';
  }
  h += '<div class="ds-h">' + esc(t('border')) + '</div>' + colorField(t('border'), 'style.border', st.border || '#9ca3af');
  h += '<div class="ds-grid2">' +
    '<div class="ds-field"><label>' + esc(t('border')) + ' px</label><input class="ds-in" type="number" min="0" max="40" data-prop="style.borderWidth" value="' + num(st.borderWidth, 0) + '"></div>' +
    '<div class="ds-field"><label>' + esc(t('radius')) + '</label><input class="ds-in" type="number" min="0" max="400" data-prop="style.radius" value="' + num(st.radius, 0) + '"></div></div>';
  var op = st.opacity != null ? clamp(num(st.opacity, 1), 0, 1) : 1;
  h += '<div class="ds-field"><label>' + esc(t('opacity')) + '</label><div class="ds-range">' +
    '<input type="range" min="0" max="100" data-prop="style.opacity" value="' + Math.round(op * 100) + '"><b>' + Math.round(op * 100) + '%</b></div></div>';
  h += '<div class="ds-field"><label>' + esc(t('shadow')) + '</label><select class="ds-in" data-prop="style.shadow">' +
    Object.keys(SHADOWS).map(function (k) {
      return '<option value="' + k + '"' + ((st.shadow || 'none') === k ? ' selected' : '') + '>' + k + '</option>';
    }).join('') + '</select></div>';
  h += '<div class="ds-h">' + esc(t('layout')) + '</div>';
  h += '<div class="ds-field"><label>' + esc(t('constraint')) + '</label><select class="ds-in" data-prop="layout.constraint">' +
    ['left', 'right', 'center', 'stretch', 'top', 'bottom'].map(function (c) {
      return '<option' + ((lay.constraint || 'left') === c ? ' selected' : '') + '>' + c + '</option>';
    }).join('') + '</select></div>';
  if (el.type === 'frame' || el.type === 'group') {
    h += '<div class="ds-field"><label>' + esc(t('autoLayout')) + ' · ' + esc(t('mode')) + '</label><select class="ds-in" data-prop="layout.mode">' +
      [['none', t('none')], ['row', t('row')], ['column', t('column')]].map(function (m) {
        return '<option value="' + m[0] + '"' + ((lay.mode || 'none') === m[0] ? ' selected' : '') + '>' + esc(m[1]) + '</option>';
      }).join('') + '</select></div><div class="ds-grid2">' +
      '<div class="ds-field"><label>' + esc(t('gap')) + '</label><input class="ds-in" type="number" min="0" max="200" data-prop="layout.gap" value="' + num(lay.gap, 12) + '"></div>' +
      '<div class="ds-field"><label>' + esc(t('padding')) + '</label><input class="ds-in" type="number" min="0" max="200" data-prop="layout.padding" value="' + num(lay.padding, 16) + '"></div></div>';
  }
  h += '<div class="ds-h">' + esc(t('protoTarget')) + '</div>' +
    '<div class="ds-field"><select class="ds-in" data-prop="prototype.target"><option value="">' + esc(t('noTarget')) + '</option>' +
    S.state.artboards.map(function (a) {
      return '<option value="' + esc(a.id) + '"' + ((el.prototype && el.prototype.target) === a.id ? ' selected' : '') + '>' + esc(a.name) + '</option>';
    }).join('') + '</select></div>';
  h += '<div class="ds-btnrow">' +
    '<button type="button" class="ds-btn" data-ds-act="duplicate">' + esc(t('duplicate')) + '</button>' +
    '<button type="button" class="ds-btn" data-ds-act="front">' + esc(t('bringFront')) + '</button>' +
    '<button type="button" class="ds-btn" data-ds-act="back">' + esc(t('sendBack')) + '</button>' +
    (el.type === 'group' ? '<button type="button" class="ds-btn" data-ds-act="ungroup">' + esc(t('ungroup')) + '</button>' : '') +
    '<button type="button" class="ds-btn" data-ds-act="make-comp">' + esc(t('makeComponent')) + '</button>' +
    '<button type="button" class="ds-btn danger" data-ds-act="delete">' + esc(t('del')) + '</button></div>';
  return h;
}
function multiProps(sel) {
  return '<div class="ds-empty-note">' + sel.length + ' ' + esc(t('elements')) + '</div>' + alignBtns() +
    '<div class="ds-btnrow">' +
    '<button type="button" class="ds-btn" data-ds-act="group">' + esc(t('group')) + '</button>' +
    '<button type="button" class="ds-btn" data-ds-act="duplicate">' + esc(t('duplicate')) + '</button>' +
    '<button type="button" class="ds-btn danger" data-ds-act="delete">' + esc(t('del')) + '</button></div>';
}
function artProps(a) {
  var h = '<div class="ds-field"><label>' + esc(t('name')) + ' · ' + esc(t('artboards')) +
    (a.owner ? ' · ' + esc(t('owner')) + ' ' + esc(a.owner) : '') + '</label>' +
    '<input class="ds-in" type="text" data-artprop="name" value="' + esc(a.name) + '"></div>';
  h += '<div class="ds-field"><label>' + esc(t('position')) + '</label><div class="ds-grid4">' +
    ['x', 'y', 'w', 'h'].map(function (p) {
      return '<div class="ds-num"><span>' + p.toUpperCase() + '</span><input class="ds-in" type="number" data-artprop="' + p + '" value="' + Math.round(a[p]) + '"></div>';
    }).join('') + '</div></div>';
  h += '<div class="ds-field"><label>' + esc(t('kind')) + '</label><select class="ds-in" data-artprop="kind">' +
    Object.keys(KINDS).map(function (k) { return '<option' + (a.kind === k ? ' selected' : '') + '>' + k + '</option>'; }).join('') + '</select></div>';
  h += '<div class="ds-field"><label>' + esc(t('bg')) + '</label><div class="ds-color">' +
    '<input type="color" data-artprop="bg" value="' + colorVal(a.bg, '#ffffff') + '">' +
    '<input class="ds-in" type="text" data-artprop="bg" value="' + esc(a.bg || '#ffffff') + '" spellcheck="false"></div></div>';
  h += '<div class="ds-empty-note">' + artElements(a.id).length + ' ' + esc(t('elements')) + '</div>';
  h += '<div class="ds-btnrow"><button type="button" class="ds-btn" data-ds-act="fit-art">' + esc(t('fit')) + '</button>' +
    '<button type="button" class="ds-btn danger" data-ds-act="del-art" data-id="' + esc(a.id) + '">' + esc(t('deleteArtboard')) + '</button></div>';
  return h;
}
function tokensHtml() {
  var groups = [['colors', t('colors')], ['typography', t('typography')], ['spacing', t('spacing')],
    ['radius', t('radius')], ['shadows', t('shadows')], ['breakpoints', t('breakpoints')]];
  var sel = selEls();
  var h = '<details class="ds-sec"' + secAttr('tokens', false) + '><summary>' + esc(t('tokens')) + '</summary>';
  groups.forEach(function (g) {
    var entries = Object.keys(S.state.tokens[g[0]] || {});
    h += '<div class="ds-h">' + esc(g[1]) + '</div>';
    if (!entries.length) h += '<div class="ds-empty-note">—</div>';
    entries.forEach(function (name) {
      var v = S.state.tokens[g[0]][name];
      h += '<div class="ds-token"><span class="tn" title="' + esc(name) + '">' + esc(name) + '</span>' +
        (g[0] === 'colors' && isColor(String(v))
          ? '<input type="color" data-token="' + esc(g[0]) + '|' + esc(name) + '" value="' + colorVal(String(v)) + '">'
          : '') +
        '<input class="ds-in" type="text" data-token="' + esc(g[0]) + '|' + esc(name) + '" value="' + esc(v) + '" spellcheck="false">' +
        (g[0] === 'colors' && sel.length === 1
          ? '<button type="button" class="ds-apply" data-ds-act="apply-token" data-name="' + esc(name) + '">' + esc(t('applyToken')) + '</button>'
          : '') + '</div>';
    });
    h += '<div class="ds-btnrow"><button type="button" class="ds-btn" data-ds-act="new-token" data-group="' + g[0] + '">+ ' + esc(t('addToken')) + '</button></div>';
  });
  return h + '</details>';
}
function agentsHtml() {
  var team = teamList();
  var h = '<details class="ds-sec"' + secAttr('agents', true) + '><summary>' + esc(t('agents')) + '</summary>';
  if (!team.length) h += '<div class="ds-empty-note">—</div>';
  team.forEach(function (m) {
    var paused = isPaused(m.name);
    var action = memberAction(m.name);
    var worker=jobWorker(m.name);var working=!!(S.job?.running&&worker?.status==='working');
    var status = paused ? t('paused') : (working ? t('working') : t('idle'));
    var cls = paused ? 'wait' : (working ? '' : 'wait');
    h += '<div class="ds-agent"><span class="ds-av" style="background:' + esc(m.color || memberColor(m.name)) + '">' + esc(initials(m.name)) + '</span>' +
      '<div class="who"><div class="nm">' + esc(m.name) + '</div><div class="rl">' +
      esc(action || roleLabel(m.role)) + '</div></div>' +
      '<span class="ds-st ' + cls + '">' + esc(status) + '</span></div>' +
      '<div class="ds-agent-btns" style="margin:-2px 0 9px 39px">' +
      (paused
        ? '<button type="button" data-ds-act="resume" data-member="' + esc(m.name) + '">' + esc(t('resume')) + '</button>'
        : '<button type="button" data-ds-act="pause" data-member="' + esc(m.name) + '">' + esc(t('pause')) + '</button>') +
      '<button type="button" data-ds-act="takeover" data-member="' + esc(m.name) + '">' + esc(t('takeover')) + '</button></div>';
  });
  return h + '</details>';
}
function fmtTime(at) {
  if (at == null) return '';
  var d = typeof at === 'number' ? new Date(at) : new Date(at);
  if (isNaN(d.getTime())) return String(at).slice(0, 16);
  return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
}
function activityHtml() {
  var acts = S.state.activity.slice(-14).reverse();
  var h = '<details class="ds-sec"' + secAttr('activity', true) + '><summary>' + esc(t('handoff')) + ' · ' + esc(t('activity')) + '</summary>';
  if (!acts.length) h += '<div class="ds-empty-note">' + esc(t('noActivity')) + '</div>';
  acts.forEach(function (a) {
    h += '<div class="ds-act"><span class="ds-dot" style="background:' + esc(memberColor(a.member)) + '"></span>' +
      '<b title="' + esc(a.member || '') + '">' + esc(a.member || '') + '</b>' +
      '<span title="' + esc(a.action || '') + '">' + esc(a.action || '') + '</span>' +
      '<time>' + esc(fmtTime(a.at)) + '</time></div>';
  });
  return h + '</details>';
}
function exportHtml() {
  var fmts = [['project','SYNERA JSON'],['html','HTML/CSS'],['react','React'],['tailwind','Tailwind'],['svg','SVG'],['png','PNG'],['jpg','JPG'],['pdf','PDF (raster)'],['tokens','Tokens JSON']];
  return '<details class="ds-sec"' + secAttr('export', true) + '><summary>' + esc(t('exportT')) + '</summary><div class="ds-btnrow">' +
    fmts.map(function (f) {
      return '<button type="button" class="ds-btn" data-ds-act="export" data-format="' + f[0] + '">' + f[1] + '</button>';
    }).join('') + '</div>' +
    (S.exportResult ? '<div class="ds-export-result">' + S.exportResult + '</div>' : '') + '</details>';
}

/* ---------- gateway: muat, polling, apply ---------- */
function notify(msg) { if (typeof S.ctx.notify === 'function') S.ctx.notify(msg); }
function api() { return S.ctx.api || {}; }
function adoptState(raw, force) {
  var next = normalize(raw, S.ctx);
  if(next.revision<S.revision)return false; S.revision=next.revision; var changed = next.revision!==S.state.revision||next.redoCount!==S.state.redoCount||JSON.stringify(designSlice(next)) !== JSON.stringify(designSlice(S.state)) ||
    JSON.stringify(next.cursors) !== JSON.stringify(S.state.cursors) ||
    JSON.stringify(next.activity) !== JSON.stringify(S.state.activity);
  if (!changed && !force) return false;
  var previousBoards=new Set(pageArtboards().map(a=>a.id));S.state = next;
  if (!S.pageId || !next.pages.some(function (p) { return p.id === S.pageId; })) {
    S.pageId = next.pages.length ? next.pages[0].id : null;
  }
  if (S.selArt && !artById(S.selArt)) S.selArt = null;
  Object.keys(S.sel).forEach(function (id) { if (!elById(id)) delete S.sel[id]; });
  if ((!S.fitted||S.follow&&S.job?.running&&pageArtboards().some(a=>!previousBoards.has(a.id))) && pageArtboards().length) { S.fitted = true; fitView(); }
  renderAll();
  return true;
}
function loadState(first) {
  var a = api();
  if (typeof a.designState !== 'function') { S.gatewayOk = false; renderAll(); return; }
  var session=S; session.polling=true; Promise.resolve(a.designState(S.ctx.room || "global")).then(function (r) { if(S!==session||!session.root.isConnected)return;
    if (r && r.ok && r.state) { S.gatewayOk = true; S.job=r.job||null; adoptState(r.state, first); renderTop(); }
    else { S.gatewayOk = false; renderAll(); }
  }).catch(function () { if(S!==session||!session.root.isConnected)return;S.gatewayOk = false; renderAll(); }).finally(function(){session.polling=false;});
}
function pollTick() {
  if (!S || !S.root.isConnected) { if (S && S.poll) clearInterval(S.poll); return; }
  if (document.hidden || S.polling) return;
  var a = api();
  if (typeof a.designState !== 'function') return;
  var session=S; session.polling=true; Promise.resolve(a.designState(S.ctx.room || "global")).then(function (r) { if(S!==session||!session.root.isConnected)return;
    if (!S || !S.root.isConnected || !r || !r.ok || !r.state) return;
    S.gatewayOk = true;
    var jobChanged=JSON.stringify(S.job)!==JSON.stringify(r.job||null);S.job=r.job||null; S.fromPoll = true;
    if (S.drag || S.pending > 0) {
      /* jangan timpa garapan lokal yang sedang berjalan; kursor+aktivitas tetap hidup */
      var next = normalize(r.state, S.ctx);
      S.state.cursors = next.cursors;
      S.state.activity = next.activity;
      S.state.paused = next.paused;
      renderRight();
      S.fromPoll = false;
      return;
    }
    if (!adoptState(r.state, false)) {if(jobChanged){renderTop();renderRight();renderCanvas();}
      /* status/kursor yang baru kedaluwarsa harus hilang walau state tak berubah */
      var sig = teamList().map(function (m) { return m.name + ':' + memberAction(m.name) + ':' + (m.status || ''); }).join('|');
      if (sig !== S.statusSig) { S.statusSig = sig; renderCanvas(); renderRight(); }
    } else {
      S.statusSig = teamList().map(function (m) { return m.name + ':' + memberAction(m.name) + ':' + (m.status || ''); }).join('|');
    }
    S.fromPoll = false;
  }).catch(function () { /* polling berikutnya mencoba lagi */ }).finally(function(){session.polling=false;});
}
/* Kirim operasi ke gateway. State lokal sudah diubah duluan (optimistis);
   jawaban gateway diadopsi bila tidak ada garapan lokal yang lebih baru. */
function apply(op, args) {
  var a=api(),session=S,room=session.ctx.room||'global',payload=clone(args||{});
  if(typeof a.designApply!=='function'||session.gatewayOk!==true){session.gatewayOk=false;session.saveErr=true;renderTop();notify(t('localOnly'));return Promise.resolve(null);}
  if(session.pending===0)session.queueError=false;
  session.pending++;renderTop();
  var result=session.saveTail.then(async function(){
    if(session.queueError)return {ok:false,skipped:true,error:'Previous design edit was rejected'};
    try{
      var r=await a.designApply({room:room,op:op,args:payload,expectedRevision:session.revision});
      if(!r||!r.ok){session.queueError=true;return r||{ok:false,error:'No save response'};}
      if(r.state)session.revision=Number(r.state.revision)||0;
      return r;
    }catch(err){session.queueError=true;return {ok:false,error:String(err.message||err)};}
  });
  session.saveTail=result.then(function(){});
  return result.then(async function(r){
    session.pending--;
    if(S!==session||!session.root.isConnected)return r;
    if(r.ok){session.gatewayOk=true;session.saveErr=false;if(r.job)session.job=r.job;}
    else{session.saveErr=true;if(!r.skipped)notify(t('saveErr')+': '+(r.error||'Conflict'));}
    if(session.pending===0&&!session.drag){
      // Re-read on a conflict; never silently leave rejected optimistic objects.
      var actual=r.state&&r.ok?{ok:true,state:r.state,job:r.job}:await a.designState(room).catch(function(){return null;});
      if(S!==session||!session.root.isConnected)return r;
      if(session.pending===0&&!session.drag&&actual&&actual.ok&&actual.state){session.job=actual.job||session.job;adoptState(actual.state,true);}
    }
    renderTop();return r;
  });
}
function pushUndo() {
  // History is persisted and controlled by the gateway, not stale UI snapshots.
  S.undo.push(S.state.revision);if(S.undo.length>60)S.undo.shift();
}
function doUndo() { if(S.pending||S.job?.running||!S.state.history.length)return;apply('undo',{}); }
function doRedo() { if(S.pending||S.job?.running||!S.state.redoCount)return;apply('redo',{}); }
/* ---------- mutasi desain ---------- */
function ensurePage() {
  if (S.pageId && S.state.pages.some(function (p) { return p.id === S.pageId; })) return S.pageId;
  var p = { id: uid('page'), name: (S.lang === 'zh' ? '页面 ' : S.lang === 'en' ? 'Page ' : 'Halaman ') + (S.state.pages.length + 1) };
  S.state.pages.push(p); S.pageId = p.id;
  apply('create_page', { page: clone(p) });
  return p.id;
}
function createPage() {
  pushUndo();
  var p = { id: uid('page'), name: (S.lang === 'zh' ? '页面 ' : S.lang === 'en' ? 'Page ' : 'Halaman ') + (S.state.pages.length + 1) };
  S.state.pages.push(p); S.pageId = p.id; S.sel = {}; S.selArt = null;
  renderAll();
  apply('create_page', { page: clone(p) });
}
function deletePage(id) {
  pushUndo();
  var artIds = S.state.artboards.filter(function (a) { return a.pageId === id; }).map(function (a) { return a.id; });
  S.state.pages = S.state.pages.filter(function (p) { return p.id !== id; });
  S.state.artboards = S.state.artboards.filter(function (a) { return a.pageId !== id; });
  S.state.elements = S.state.elements.filter(function (e) { return artIds.indexOf(e.artboardId) < 0; });
  if (S.pageId === id) S.pageId = S.state.pages.length ? S.state.pages[0].id : null;
  S.sel = {}; S.selArt = null;
  renderAll();
  apply('delete_page', { id: id });
}
function nextArtPos(w) {
  var arts = pageArtboards();
  if (!arts.length) return { x: 0, y: 0 };
  var maxX = Math.max.apply(null, arts.map(function (a) { return a.x + a.w; }));
  var minY = Math.min.apply(null, arts.map(function (a) { return a.y; }));
  return { x: maxX + 120, y: minY };
}
function createArtboard(kind, at) {
  pushUndo();
  ensurePage();
  var size = KINDS[kind] || KINDS.custom;
  var pos = at || nextArtPos(size[0]);
  var names = {desktop:'Desktop',tablet:'Tablet',mobile:'Mobile',poster:'Poster',story:'Story',square:'Social',slide:'Slide',custom:'Frame'};
  var n = pageArtboards().filter(function (a) { return a.kind === kind; }).length + 1;
  var a = { id: uid('art'), pageId: S.pageId, name: names[kind] + ' ' + n, kind: kind,
    x: snap8(pos.x), y: snap8(pos.y), w: size[0], h: size[1], bg: '#ffffff', owner: 'user' };
  S.state.artboards.push(a);
  S.selArt = a.id; S.sel = {};
  renderAll(); centerArt(a);
  apply('create_artboard', { artboard: clone(a) });
  return a;
}
function deleteArtboard(id) {
  pushUndo();
  S.state.artboards = S.state.artboards.filter(function (a) { return a.id !== id; });
  S.state.elements = S.state.elements.filter(function (e) { return e.artboardId !== id; });
  if (S.selArt === id) S.selArt = null;
  S.sel = {};
  renderAll();
  apply('delete_artboard', { id: id });
}
function defaultStyle(type) {
  if (type === 'text') return { fill: 'transparent', color: '#111827', fontSize: 24, fontFamily: 'Inter', fontWeight: 600, radius: 0, border: '#9ca3af', borderWidth: 0, opacity: 1, shadow: 'none' };
  if (type === 'ellipse') return { fill: '#8b5cf6', color: '#ffffff', fontSize: 16, fontFamily: 'Inter', fontWeight: 600, radius: 0, border: '#9ca3af', borderWidth: 0, opacity: 1, shadow: 'none' };
  if (type === 'line') return { fill: '#6b7280', color: '#111827', fontSize: 16, fontFamily: 'Inter', fontWeight: 400, radius: 2, border: '#9ca3af', borderWidth: 0, opacity: 1, shadow: 'none' };
  if (type === 'frame') return { fill: '#f6f7f9', color: '#111827', fontSize: 16, fontFamily: 'Inter', fontWeight: 600, radius: 12, border: '#e2e5ec', borderWidth: 1, opacity: 1, shadow: 'none' };
  if (type === 'image') return { fill: '#e5e7eb', color: '#111827', fontSize: 16, fontFamily: 'Inter', fontWeight: 400, radius: 8, border: '#9ca3af', borderWidth: 0, opacity: 1, shadow: 'none' };
  return { fill: '#3b82f6', color: '#ffffff', fontSize: 16, fontFamily: 'Inter', fontWeight: 600, radius: 8, border: '#9ca3af', borderWidth: 0, opacity: 1, shadow: 'none' };
}
function createElement(type, art, rect, extra) {
  var names = { rect: 'Rectangle', ellipse: 'Ellipse', line: 'Line', text: 'Text', frame: 'Frame', image: 'Image', group: 'Group' };
  var el = Object.assign({
    id: uid('el'), artboardId: art.id, parentId: null, type: type,
    name: names[type] || type, x: rect.x, y: rect.y, w: rect.w, h: rect.h,
    text: type === 'text' ? (S.lang === 'zh' ? '双击编辑' : S.lang === 'en' ? 'Double-click to edit' : 'Klik dua kali untuk ubah') : '',
    style: defaultStyle(type), layout: { mode: 'none', gap: 12, padding: 16, constraint: 'left' },
    prototype: { target: null }, componentId: null, tokenRefs: {}, owner: 'user'
  }, extra || {});
  S.state.elements.push(el);
  return el;
}
function addElement(type, art, rect, extra) {
  pushUndo();
  var el = createElement(type, art, rect, extra);
  S.sel = {}; S.sel[el.id] = true; S.selArt = art.id;
  renderAll();
  apply('create_element', { element: clone(el) });
  return el;
}
function updateElements(updates, op) {
  /* updates: [{el, patch}] — state lokal sudah diubah pemanggil */
  apply(op || 'update_elements', {
    updates: updates.map(function (u) { return { id: u.el.id, patch: clone(u.patch) }; })
  });
}
function deleteSelected() {
  var sel = selEls();
  if (!sel.length) { if (S.selArt) deleteArtboard(S.selArt); return; }
  pushUndo();
  var ids = {};
  sel.forEach(function (el) { ids[el.id] = true; });
  /* anak grup ikut terhapus */
  S.state.elements.forEach(function (el) { if (el.parentId && ids[el.parentId]) ids[el.id] = true; });
  S.state.elements = S.state.elements.filter(function (e) { return !ids[e.id]; });
  S.sel = {};
  renderAll();
  apply('delete_elements', { ids: Object.keys(ids) });
}
function cloneElements(list, dx, dy) {
  var idMap = {}, out = [];
  list.forEach(function (el) { idMap[el.id] = uid('el'); });
  list.forEach(function (el) {
    var c = clone(el);
    c.id = idMap[el.id];
    if (c.parentId && idMap[c.parentId]) c.parentId = idMap[c.parentId];
    c.x += dx; c.y += dy;
    out.push(c);
  });
  return out;
}
function withChildren(sel) {
  var ids = {};
  sel.forEach(function (el) { ids[el.id] = true; });
  var out = sel.slice();
  S.state.elements.forEach(function (el) {
    if (el.parentId && ids[el.parentId] && !ids[el.id]) { out.push(el); ids[el.id] = true; }
  });
  return out;
}
function duplicateSelected() {
  var sel = selEls();
  if (!sel.length) return;
  pushUndo();
  var copies = cloneElements(withChildren(sel), 24, 24);
  copies.forEach(function (c) { S.state.elements.push(c); });
  S.sel = {};
  copies.forEach(function (c) { if (!c.parentId || !copies.some(function (o) { return o.id === c.parentId; })) S.sel[c.id] = true; });
  renderAll();
  apply('create_elements', { elements: clone(copies) });
}
function copySelected() {
  var sel = selEls();
  if (sel.length) S.clip = clone(withChildren(sel));
}
function pasteClipboard() {
  if (!S.clip.length) return;
  pushUndo();
  var art = artById(S.selArt) || pageArtboards()[0];
  var copies = cloneElements(S.clip, 24, 24);
  copies.forEach(function (c) { if (art) c.artboardId = art.id; S.state.elements.push(c); });
  S.sel = {};
  copies.forEach(function (c) { S.sel[c.id] = true; });
  if (art) S.selArt = art.id;
  renderAll();
  apply('create_elements', { elements: clone(copies) });
}
function groupSelected() {
  var sel = selEls().filter(function (e) { return !e.parentId; });
  if (sel.length < 2) return;
  pushUndo();
  var art = artById(sel[0].artboardId);
  var x0 = Math.min.apply(null, sel.map(function (e) { return e.x; }));
  var y0 = Math.min.apply(null, sel.map(function (e) { return e.y; }));
  var x1 = Math.max.apply(null, sel.map(function (e) { return e.x + e.w; }));
  var y1 = Math.max.apply(null, sel.map(function (e) { return e.y + e.h; }));
  var g = createElement('group', art, { x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
  g.style.fill = 'transparent';
  sel.forEach(function (el) { el.parentId = g.id; });
  S.sel = {}; S.sel[g.id] = true;
  renderAll();
  apply('group_elements', { group: clone(g), ids: sel.map(function (e) { return e.id; }) });
}
function ungroupSelected() {
  var sel = selEls().filter(function (e) { return e.type === 'group'; });
  if (!sel.length) return;
  pushUndo();
  var freed = [];
  sel.forEach(function (g) {
    S.state.elements.forEach(function (el) {
      if (el.parentId === g.id) { el.parentId = null; freed.push(el.id); }
    });
  });
  var gids = sel.map(function (g) { return g.id; });
  S.state.elements = S.state.elements.filter(function (e) { return gids.indexOf(e.id) < 0; });
  S.sel = {}; freed.forEach(function (id) { S.sel[id] = true; });
  renderAll();
  apply('ungroup_elements', { ids: gids, freed: freed });
}
function alignSelected(mode) {
  var sel = selEls();
  if (!sel.length) return;
  pushUndo();
  var art = artById(sel[0].artboardId);
  var x0 = Math.min.apply(null, sel.map(function (e) { return e.x; }));
  var y0 = Math.min.apply(null, sel.map(function (e) { return e.y; }));
  var x1 = Math.max.apply(null, sel.map(function (e) { return e.x + e.w; }));
  var y1 = Math.max.apply(null, sel.map(function (e) { return e.y + e.h; }));
  var single = sel.length === 1 && art;
  var bx0 = single ? 0 : x0, by0 = single ? 0 : y0;
  var bx1 = single ? art.w : x1, by1 = single ? art.h : y1;
  var updates = [];
  function move(el, nx, ny) {
    var dx = nx - el.x, dy = ny - el.y;
    el.x = nx; el.y = ny;
    updates.push({ el: el, patch: { x: el.x, y: el.y } });
    if (el.type === 'group') S.state.elements.forEach(function (c) {
      if (c.parentId === el.id) { c.x += dx; c.y += dy; updates.push({ el: c, patch: { x: c.x, y: c.y } }); }
    });
  }
  if (mode === 'distH' || mode === 'distV') {
    if (sel.length < 3) return;
    var sorted = sel.slice().sort(function (a, b) { return mode === 'distH' ? a.x - b.x : a.y - b.y; });
    var total = sorted.reduce(function (s, e) { return s + (mode === 'distH' ? e.w : e.h); }, 0);
    var span = mode === 'distH' ? (x1 - x0) : (y1 - y0);
    var gap = (span - total) / (sorted.length - 1);
    var cur = mode === 'distH' ? x0 : y0;
    sorted.forEach(function (el) {
      if (mode === 'distH') { move(el, Math.round(cur), el.y); cur += el.w + gap; }
      else { move(el, el.x, Math.round(cur)); cur += el.h + gap; }
    });
  } else {
    sel.forEach(function (el) {
      var nx = el.x, ny = el.y;
      if (mode === 'left') nx = bx0;
      if (mode === 'center') nx = Math.round((bx0 + bx1 - el.w) / 2);
      if (mode === 'right') nx = bx1 - el.w;
      if (mode === 'top') ny = by0;
      if (mode === 'middle') ny = Math.round((by0 + by1 - el.h) / 2);
      if (mode === 'bottom') ny = by1 - el.h;
      move(el, nx, ny);
    });
  }
  renderAll();
  updateElements(updates);
}
function reorderSelected(dir) {
  var sel = selEls();
  if (sel.length !== 1) return;
  pushUndo();
  var idx = S.state.elements.indexOf(sel[0]);
  S.state.elements.splice(idx, 1);
  if (dir > 0) S.state.elements.push(sel[0]); else S.state.elements.unshift(sel[0]);
  renderAll();
  apply('reorder_element', { id: sel[0].id, dir: dir });
}
function reflowAutoLayout(parent) {
  var lay = parent.layout || {};
  if (!lay.mode || lay.mode === 'none') return [];
  var kids = S.state.elements.filter(function (e) { return e.parentId === parent.id; });
  var pad = num(lay.padding, 16), gap = num(lay.gap, 12), updates = [];
  var cur = (lay.mode === 'row' ? parent.x : parent.y) + pad;
  kids.forEach(function (k) {
    if (lay.mode === 'row') { k.x = cur; k.y = parent.y + pad; cur += k.w + gap; }
    else { k.y = cur; k.x = parent.x + pad; cur += k.h + gap; }
    updates.push({ el: k, patch: { x: k.x, y: k.y } });
  });
  return updates;
}
function makeComponent() {
  var sel = selEls();
  if (sel.length !== 1) return;
  pushUndo();
  var el = sel[0];
  var comp = { id: uid('comp'), name: el.name, variant: 'default', element: clone(el) };
  S.state.components.push(comp);
  el.componentId = comp.id;
  renderAll();
  apply('create_component', { component: clone(comp), elementId: el.id });
}
function insertComponent(id) {
  var comp = S.state.components.filter(function (c) { return c.id === id; })[0];
  var art = artById(S.selArt) || pageArtboards()[0];
  if (!comp || !art) { if (!art) notify(t('emptyTitle')); return; }
  pushUndo();
  var el;
  if (comp.element) {
    el = clone(comp.element);
    el.id = uid('el'); el.artboardId = art.id; el.parentId = null;
    el.x = snap8(art.w / 2 - el.w / 2); el.y = snap8(art.h / 2 - el.h / 2);
    el.componentId = comp.id;
    S.state.elements.push(el);
  } else {
    el = createElement('frame', art, { x: 80, y: 80, w: 280, h: 160 },
      { name: comp.name, text: comp.name, componentId: comp.id });
  }
  S.sel = {}; S.sel[el.id] = true; S.selArt = art.id;
  renderAll();
  apply('create_element', { element: clone(el) });
}
function insertAsset(id, at) {
  var asset = S.state.assets.filter(function (a) { return a.id === id; })[0];
  var art = artById(S.selArt) || pageArtboards()[0];
  if (!asset || !art) { if (!art) notify(t('emptyTitle')); return; }
  var rect = at || { x: snap8(art.w / 2 - 160), y: snap8(art.h / 2 - 120), w: 320, h: 240 };
  addElement('image', art, rect, { name: asset.name || 'Image', assetId: asset.id, src: asset.src || asset.dataUrl || asset.url || '' });
}

/* ---------- jeda / lanjut / ambil alih anggota ---------- */
function setPaused(member, paused, takeover) {
  S.pausedLocal[member] = paused;
  renderRight();
  apply('set_paused', { member: member, paused: paused, takeover:!!takeover }).then(function (r) {
    if (r && r.ok) {
      notify(member + ' ' + (takeover ? t('takeoverMsg') : (paused ? t('pausedMsg') : t('resumedMsg'))));
    } else {
      /* jujur: gateway menolak / belum ada — kembalikan tampilan */
      delete S.pausedLocal[member];
      renderRight();
      notify(t('pauseFail') + (r && r.error ? ': ' + r.error : ''));
    }
  });
  if (takeover) {
    var mine = S.state.elements.filter(function (e) { return e.owner === member; });
    if (mine.length) {
      var last = mine[mine.length - 1];
      S.sel = {}; S.sel[last.id] = true; S.selArt = last.artboardId;
      var a = artById(last.artboardId);
      if (a) centerArt(a);
    } else {
      var arts = S.state.artboards.filter(function (a) { return a.owner === member; });
      if (arts.length) { S.selArt = arts[0].id; S.sel = {}; centerArt(arts[0]); }
    }
    renderAll();
  }
}

/* ---------- peristiwa klik / ubah ---------- */
function bindEvents() {
  var root = S.root, stage = S.el.stage;
  root.addEventListener('click', onClick);
  root.addEventListener('toggle', function (ev) {
    var d = ev.target;
    if (d && d.getAttribute && d.getAttribute('data-sec')) S.openSecs[d.getAttribute('data-sec')] = d.open;
  }, true);
  root.addEventListener('change', onChange);
  root.addEventListener('input', onInput);
  root.addEventListener('keydown', onKey);
  root.addEventListener('keyup', function (ev) {
    if (ev.code === 'Space') { S.space = false; renderStageUi(pageArtboards()); }
  });
  stage.addEventListener('pointerdown', onPointerDown);
  stage.addEventListener('pointermove', onPointerMove);
  stage.addEventListener('pointerup', onPointerUp);
  stage.addEventListener('pointercancel', onPointerUp);
  stage.addEventListener('wheel', onWheel, { passive: false });
  stage.addEventListener('dblclick', onDblClick);
  S.el.file.addEventListener('change', onFile);
  S.el.minimap.addEventListener('pointerdown', onMinimap);
}
function onClick(ev) {
  var btn = ev.target.closest('[data-ds-act]');
  if (!btn || !S.root.contains(btn)) return;
  var act = btn.getAttribute('data-ds-act');
  var id = btn.getAttribute('data-id');
  ev.stopPropagation();
  if(act==='follow'){S.follow=!S.follow;if(S.follow)fitView();else renderStageUi(pageArtboards());return;}if(act==='panel'){togglePanel(btn.getAttribute('data-side'));return;}if(act==='right-tab'){showInspector(btn.getAttribute('data-tab'));return;}if(act==='start-design'){startDesignJob();return;}if(act==='stop-design'){stopDesignJob();return;} if(S.gatewayOk!==true&&!['go-chat','fit','zoom-in','zoom-out','page','tab-art','layer'].includes(act)){notify(t('localOnly'));return;} if (act === 'tool') { S.tool = btn.getAttribute('data-tool'); if (S.tool === 'image') S.el.file.click(); renderStageUi(pageArtboards()); }
  else if (act === 'go-chat') { if (typeof S.ctx.goChat === 'function') S.ctx.goChat(); }
  else if (act === 'undo') doUndo();
  else if (act === 'redo') doRedo();
  else if (act === 'proto') { S.proto = !S.proto; renderAll(); }
  else if (act === 'zoom-in') {disengageFollow();zoomBy(1.2);}
  else if (act === 'zoom-out') {disengageFollow();zoomBy(1 / 1.2);}
  else if (act === 'fit') fitView();
  else if (act === 'fit-art') {disengageFollow();centerArt(artById(S.selArt));}
  else if (act === 'page') { S.pageId = id; S.sel = {}; S.selArt = null; renderAll(); fitView(); }
  else if (act === 'new-page') createPage();
  else if (act === 'del-page') deletePage(id);
  else if (act === 'new-art') createArtboard(btn.getAttribute('data-kind'));
  else if (act === 'tab-art') {disengageFollow();
    var a = artById(id);
    if (a) { S.pageId = a.pageId; S.selArt = a.id; S.sel = {}; renderAll(); centerArt(a); }
  }
  else if (act === 'del-art') deleteArtboard(id);
  else if (act === 'layer') {
    var el = elById(id);
    if (el) {
      if (ev.shiftKey) { if (S.sel[id]) delete S.sel[id]; else S.sel[id] = true; }
      else { S.sel = {}; S.sel[id] = true; }
      S.selArt = el.artboardId; renderAll();
    }
  }
  else if (act === 'import') { S.importAt = null; S.el.file.click(); }
  else if (act === 'insert-asset') insertAsset(id);
  else if (act === 'insert-comp') insertComponent(id);
  else if (act === 'align') alignSelected(btn.getAttribute('data-align'));
  else if (act === 'duplicate') duplicateSelected();
  else if (act === 'delete') deleteSelected();
  else if (act === 'group') groupSelected();
  else if (act === 'ungroup') ungroupSelected();
  else if (act === 'front') reorderSelected(1);
  else if (act === 'back') reorderSelected(-1);
  else if (act === 'make-comp') makeComponent();
  else if (act === 'apply-token') {
    var sel = selEls();
    if (sel.length === 1) {
      pushUndo();
      sel[0].tokenRefs = sel[0].tokenRefs || {};
      sel[0].tokenRefs.fill = btn.getAttribute('data-name');
      renderAll();
      updateElements([{ el: sel[0], patch: { tokenRefs: clone(sel[0].tokenRefs) } }]);
    }
  }
  else if (act === 'new-token') {
    var group = btn.getAttribute('data-group');
    pushUndo();
    var base = group === 'colors' ? 'color' : group.slice(0, -1) || 'token';
    var name = base + '-' + (Object.keys(S.state.tokens[group]).length + 1);
    var val = group === 'colors' ? '#3b82f6' : group === 'shadows' ? SHADOWS.md : '16';
    S.state.tokens[group][name] = val;
    renderAll();
    apply('set_token', { group: group, name: name, value: val });
  }
  else if (act === 'pause') setPaused(btn.getAttribute('data-member'), true, false);
  else if (act === 'resume') setPaused(btn.getAttribute('data-member'), false, false);
  else if (act === 'takeover') setPaused(btn.getAttribute('data-member'), true, true);
  else if (act === 'export') doExport(btn.getAttribute('data-format'));
}
function setPath(obj, path, val) {
  var parts = path.split('.'), cur = obj;
  for (var i = 0; i < parts.length - 1; i++) { cur[parts[i]] = cur[parts[i]] || {}; cur = cur[parts[i]]; }
  cur[parts[parts.length - 1]] = val;
}
function onChange(ev) {
  var inp=ev.target;
  if(inp.hasAttribute?.('data-design-room')){
    if(S.pending||S.drag){notify(studioText('Selesaikan penyimpanan terlebih dahulu.','Wait for edits to save first.','请先等待编辑保存。'));renderTop();return;}
    var key=inp.value;if(key===S.ctx.room)return;
    if(key==='global'&&!(S.ctx.rooms||[]).some(r=>r.id==='global')){mount({...S.ctx,room:'global',roomLabel:studioText('Desain lama','Legacy design','旧版设计'),legacy:true,team:[]});return;}
    if(typeof S.ctx.chooseRoom==='function')S.ctx.chooseRoom(key);return;
  }
  if(inp.hasAttribute?.('data-job-member')){S.jobSelection[inp.getAttribute('data-job-member')]=inp.checked;return;}
  if(inp.hasAttribute?.('data-edit-selected')){S.editSelected=inp.checked;return;}
  if(S.gatewayOk!==true)return;
  if (inp.hasAttribute && inp.hasAttribute('data-token')) {
    var parts = inp.getAttribute('data-token').split('|');
    pushUndo();
    var v = inp.value;
    if (['spacing', 'radius', 'breakpoints', 'typography'].indexOf(parts[0]) >= 0 && isFinite(parseFloat(v))) v = parseFloat(v);
    S.state.tokens[parts[0]][parts[1]] = v;
    renderAll();
    apply('set_token', { group: parts[0], name: parts[1], value: v });
    return;
  }
  if (inp.hasAttribute && inp.hasAttribute('data-artprop')) {
    var a = artById(S.selArt);
    if (!a) return;
    pushUndo();
    var p = inp.getAttribute('data-artprop');
    a[p] = ['x', 'y', 'w', 'h'].indexOf(p) >= 0 ? num(inp.value, a[p]) : inp.value;
    if (p === 'kind' && KINDS[inp.value]) { a.w = KINDS[inp.value][0]; a.h = KINDS[inp.value][1]; }
    renderAll();
    apply('update_artboard', { id: a.id, patch: clone(a) });
    return;
  }
  if (!inp.hasAttribute || !inp.hasAttribute('data-prop')) return;
  var sel = selEls();
  if (sel.length !== 1) return;
  var el = sel[0], prop = inp.getAttribute('data-prop');
  pushUndo();
  if (prop === 'gradient.on') {
    el.style.gradient = inp.checked ? { from: '#3b82f6', to: '#8b5cf6', angle: 135 } : null;
  } else if (prop.indexOf('gradient.') === 0) {
    el.style.gradient = (el.style.gradient && typeof el.style.gradient === 'object')
      ? el.style.gradient : { from: '#3b82f6', to: '#8b5cf6', angle: 135 };
    var gk = prop.split('.')[1];
    el.style.gradient[gk] = gk === 'angle' ? num(inp.value, 135) : inp.value;
  } else if (['x', 'y', 'w', 'h'].indexOf(prop) >= 0) {
    var old = { x: el.x, y: el.y };
    el[prop] = Math.max(prop === 'w' || prop === 'h' ? 1 : -100000, num(inp.value, el[prop]));
    if (el.type === 'group' && (prop === 'x' || prop === 'y')) {
      var dx = el.x - old.x, dy = el.y - old.y;
      S.state.elements.forEach(function (c) { if (c.parentId === el.id) { c.x += dx; c.y += dy; } });
    }
  } else if (prop === 'rotation') {el.rotation=clamp(num(inp.value),-360,360);} else if (prop === 'name' || prop === 'text') {
    el[prop] = inp.value;
  } else if (prop === 'prototype.target') {
    el.prototype = el.prototype || {};
    el.prototype.target = inp.value || null;
  } else {
    var val = inp.value;
    if (/fontSize|borderWidth|radius|gap|padding/.test(prop)) val = num(val);
    if (prop === 'style.opacity') val = clamp(num(val, 100) / 100, 0, 1);
    setPath(el, prop, val);
  }
  var updates = [{ el: el, patch: clone(el) }];
  if (prop.indexOf('layout.') === 0) updates = updates.concat(reflowAutoLayout(el));
  renderAll();
  updateElements(updates);
}
function onInput(ev) {
  var inp=ev.target;
  if(inp.hasAttribute?.('data-design-brief')){S.brief=inp.value;return;}
  if(inp.hasAttribute?.('data-layer-search')){
    S.layerQuery=inp.value;S.el.left.querySelectorAll('[data-ds-act="layer"]').forEach(b=>{b.hidden=!!S.layerQuery&&!b.textContent.toLowerCase().includes(S.layerQuery.toLowerCase());});return;
  }
  if(S.gatewayOk!==true)return;
  if (!inp.hasAttribute) return;
  /* warna & opasitas: pratinjau hidup tanpa menggambar ulang panel kanan */
  if (inp.type === 'color' && inp.hasAttribute('data-prop')) {
    var sel = selEls();
    if (sel.length === 1) { setPath(sel[0], inp.getAttribute('data-prop'), inp.value); renderCanvas(); }
  } else if (inp.type === 'color' && inp.hasAttribute('data-artprop')) {
    var a = artById(S.selArt);
    if (a) { a.bg = inp.value; renderCanvas(); }
  } else if (inp.type === 'range' && inp.getAttribute('data-prop') === 'style.opacity') {
    var s2 = selEls();
    if (s2.length === 1) { s2[0].style.opacity = clamp(num(inp.value, 100) / 100, 0, 1); renderCanvas(); }
  }
}
function onFile(ev) { var session=S;if(S.gatewayOk!==true)return;
  var file = ev.target.files && ev.target.files[0];
  ev.target.value = '';
  if (!file) return;if(file.size>1000000){notify(studioText('Aset maksimum 1 MB untuk versi ini.','Asset limit is 1 MB in this version.','此版本素材上限为 1 MB。'));return;}
  var reader = new FileReader();
  reader.onload = function () { if(S!==session||!session.root.isConnected)return;
    var dataUrl = String(reader.result || '');
    pushUndo();
    var asset = { id: uid('asset'), name: file.name, type: file.type || 'image', src: dataUrl };
    S.state.assets.push(asset);
    apply('add_asset', { asset: clone(asset) });
    var art = (S.importAt && S.importAt.art) || artById(S.selArt) || pageArtboards()[0];
    if (art) {
      var rect = S.importAt && S.importAt.rect ? S.importAt.rect
        : { x: snap8(art.w / 2 - 160), y: snap8(art.h / 2 - 120), w: 320, h: 240 };
      var el = createElement('image', art, rect, { name: file.name, assetId: asset.id, src: dataUrl });
      S.sel = {}; S.sel[el.id] = true; S.selArt = art.id;
      renderAll();
      apply('create_element', { element: clone(el) });
    } else {
      renderAll();
      notify(t('emptyTitle'));
    }
    S.importAt = null;
  };
  reader.readAsDataURL(file);
}
function onMinimap(ev) {
  if (!S.mini) return;
  var r = S.el.minimap.getBoundingClientRect();
  var wx = S.mini.x0 + (ev.clientX - r.left) / S.mini.k;
  var wy = S.mini.y0 + (ev.clientY - r.top) / S.mini.k;
  var sz = stageSize();
  S.view.x = sz.w / 2 - wx * S.view.k;
  S.view.y = sz.h / 2 - wy * S.view.k;
  renderCanvas();
}
function zoomBy(f, cx, cy) {
  var sz = stageSize();
  cx = cx == null ? sz.w / 2 : cx; cy = cy == null ? sz.h / 2 : cy;
  var k0 = S.view.k;
  var k1 = clamp(k0 * f, 0.05, 4);
  S.view.x = cx - (cx - S.view.x) * (k1 / k0);
  S.view.y = cy - (cy - S.view.y) * (k1 / k0);
  S.view.k = k1;
  renderCanvas();
}
function onWheel(ev) {
  if(ev.target.closest('.ds-empty-card,.ds-stage-status,.ds-tools,.ds-zoom,.ds-minimap'))return;disengageFollow();
  ev.preventDefault();
  var r = S.el.stage.getBoundingClientRect();
  zoomBy(ev.deltaY < 0 ? 1.12 : 1 / 1.12, ev.clientX - r.left, ev.clientY - r.top);
}
function toWorld(ev) {
  var r = S.el.stage.getBoundingClientRect();
  return {
    x: (ev.clientX - r.left - S.view.x) / S.view.k,
    y: (ev.clientY - r.top - S.view.y) / S.view.k,
    sx: ev.clientX - r.left, sy: ev.clientY - r.top
  };
}
function artAt(p) {
  var arts = pageArtboards();
  for (var i = arts.length - 1; i >= 0; i--) {
    var a = arts[i];
    if (p.x >= a.x && p.x <= a.x + a.w && p.y >= a.y && p.y <= a.y + a.h) return a;
  }
  return null;
}

function onPointerDown(ev) {
  if (S.gatewayOk!==true || ev.target.closest('.ds-tools,.ds-zoom,.ds-minimap,.ds-empty-card,.ds-banner,.ds-stage-status')) return;
  disengageFollow();S.root.focus();
  var p = toWorld(ev);
  var handle = ev.target.closest('[data-handle]');
  var elNode = ev.target.closest('[data-el]');
  var artNode = ev.target.closest('[data-art],[data-art-label]');

  if (S.proto) {
    if (elNode) {
      var pel = elById(elNode.getAttribute('data-el'));
      if (pel) {
        S.sel = {}; S.sel[pel.id] = true; S.selArt = pel.artboardId;
        var tgt = pel.prototype && artById(pel.prototype.target);
        renderAll();
        if (tgt) { S.pageId = tgt.pageId; S.selArt = tgt.id; renderAll(); centerArt(tgt); }
      }
    }
    return;
  }
  if (S.tool === 'zoom') { zoomBy(ev.altKey ? 1 / 1.4 : 1.4, p.sx, p.sy); return; }
  if (S.tool === 'image') {
    var ia = artAt(p);
    S.importAt = ia ? { art: ia, rect: { x: snap8(p.x - ia.x - 160), y: snap8(p.y - ia.y - 120), w: 320, h: 240 } } : null;
    S.el.file.click();
    return;
  }
  try { S.el.stage.setPointerCapture(ev.pointerId); } catch (e) { /* abaikan */ }

  if (S.tool === 'hand' || S.space || ev.button === 1) {
    S.drag = { kind: 'pan', sx: ev.clientX, sy: ev.clientY, vx: S.view.x, vy: S.view.y };
    return;
  }
  if (['frame', 'rect', 'ellipse', 'line', 'text'].indexOf(S.tool) >= 0) {
    S.drag = { kind: 'draw', tool: S.tool, start: p, moved: false };
    return;
  }
  /* alat pilih */
  if (handle) {
    var sel = selEls();
    var box, targets;
    if (sel.length) {
      var rs = sel.map(worldRect);
      box = { x: Math.min.apply(null, rs.map(function (r) { return r.x; })),
        y: Math.min.apply(null, rs.map(function (r) { return r.y; })),
        w: 0, h: 0 };
      box.w = Math.max.apply(null, rs.map(function (r) { return r.x + r.w; })) - box.x;
      box.h = Math.max.apply(null, rs.map(function (r) { return r.y + r.h; })) - box.y;
      targets = withChildren(sel).map(function (el) {
        return { el: el, x: el.x, y: el.y, w: el.w, h: el.h, art: artById(el.artboardId) };
      });
    } else if (artById(S.selArt)) {
      var a0 = artById(S.selArt);
      box = { x: a0.x, y: a0.y, w: a0.w, h: a0.h };
      targets = [{ art: a0, x: a0.x, y: a0.y, w: a0.w, h: a0.h }];
    } else return;
    pushUndo();
    S.drag = { kind: 'resize', handle: handle.getAttribute('data-handle'), start: p, box: box, targets: targets, moved: false };
    return;
  }
  if (elNode) {
    var el = elById(elNode.getAttribute('data-el'));
    if (!el) return;
    /* klik anak grup memilih grupnya, kecuali anak itu sudah terpilih (via lapisan) */
    if (el.parentId && !S.sel[el.id]) {
      var parent = elById(el.parentId);
      if (parent) el = parent;
    }
    if (ev.shiftKey) {
      if (S.sel[el.id]) delete S.sel[el.id]; else S.sel[el.id] = true;
      S.selArt = el.artboardId; renderAll(); return;
    }
    if (!S.sel[el.id]) { S.sel = {}; S.sel[el.id] = true; }
    S.selArt = el.artboardId;
    var movers = withChildren(selEls()).map(function (m) { return { el: m, x: m.x, y: m.y }; });
    S.drag = { kind: 'move', start: p, movers: movers, moved: false, undoPushed: false };
    renderAll();
    return;
  }
  if (artNode) {
    var aid = artNode.getAttribute('data-art') || artNode.getAttribute('data-art-label');
    var art = artById(aid);
    if (art) {
      S.selArt = art.id; S.sel = {};
      S.drag = { kind: 'move-art', start: p, art: art, x: art.x, y: art.y, moved: false, undoPushed: false };
      renderAll();
      return;
    }
  }
  /* ruang kosong: marquee (atau klik = lepas pilihan) */
  S.drag = { kind: 'marquee', start: p, moved: false, additive: ev.shiftKey };
}
function computeGuides(movers) {
  S.guides = [];
  var sel = selEls();
  if (sel.length !== 1) return null;
  var el = sel[0], art = artById(el.artboardId);
  if (!art) return null;
  var thr = 6 / S.view.k;
  var xs = [0, art.w / 2, art.w], ys = [0, art.h / 2, art.h];
  artElements(art.id).forEach(function (o) {
    if (o.id === el.id || o.parentId === el.id) return;
    xs.push(o.x, o.x + o.w / 2, o.x + o.w);
    ys.push(o.y, o.y + o.h / 2, o.y + o.h);
  });
  var snapX = null, snapY = null;
  [el.x, el.x + el.w / 2, el.x + el.w].forEach(function (v, i) {
    xs.forEach(function (g) {
      if (Math.abs(v - g) <= thr && snapX == null) {
        snapX = g - [0, el.w / 2, el.w][i];
        S.guides.push({ axis: 'x', at: art.x + g, from: art.y - 24, to: art.y + art.h + 24 });
      }
    });
  });
  [el.y, el.y + el.h / 2, el.y + el.h].forEach(function (v, i) {
    ys.forEach(function (g) {
      if (Math.abs(v - g) <= thr && snapY == null) {
        snapY = g - [0, el.h / 2, el.h][i];
        S.guides.push({ axis: 'y', at: art.y + g, from: art.x - 24, to: art.x + art.w + 24 });
      }
    });
  });
  return { x: snapX, y: snapY };
}
function onPointerMove(ev) {
  var d = S.drag;
  if (!d) return;
  var p = toWorld(ev);
  if (d.kind === 'pan') {
    S.view.x = d.vx + ev.clientX - d.sx;
    S.view.y = d.vy + ev.clientY - d.sy;
    applyView();
    return;
  }
  var dx = p.x - d.start.x, dy = p.y - d.start.y;
  if (Math.abs(dx) + Math.abs(dy) > 1 / S.view.k) d.moved = true;
  if (d.kind === 'move') {
    if (!d.moved) return;
    if (!d.undoPushed) { pushUndo(); d.undoPushed = true; }
    d.movers.forEach(function (m) { m.el.x = m.x + dx; m.el.y = m.y + dy; });
    if (!ev.altKey) {
      var sel = selEls();
      var g = computeGuides(d.movers);
      if (sel.length === 1) {
        var el = sel[0];
        var nx = g && g.x != null ? g.x : snap8(el.x);
        var ny = g && g.y != null ? g.y : snap8(el.y);
        var ddx = nx - el.x, ddy = ny - el.y;
        d.movers.forEach(function (m) { m.el.x += ddx; m.el.y += ddy; });
      } else {
        var first = d.movers[0];
        if (first) {
          var sx = snap8(first.el.x) - first.el.x, sy = snap8(first.el.y) - first.el.y;
          d.movers.forEach(function (m) { m.el.x += sx; m.el.y += sy; });
        }
      }
    } else S.guides = [];
    renderCanvas();
  } else if (d.kind === 'move-art') {
    if (!d.moved) return;
    if (!d.undoPushed) { pushUndo(); d.undoPushed = true; }
    d.art.x = ev.altKey ? d.x + dx : snap8(d.x + dx);
    d.art.y = ev.altKey ? d.y + dy : snap8(d.y + dy);
    renderCanvas();
  } else if (d.kind === 'resize') {
    if (!d.moved) return;
    var b = d.box, hnd = d.handle;
    var nx0 = b.x, ny0 = b.y, nx1 = b.x + b.w, ny1 = b.y + b.h;
    if (hnd.indexOf('e') >= 0) nx1 = b.x + b.w + dx;
    if (hnd.indexOf('w') >= 0) nx0 = b.x + dx;
    if (hnd.indexOf('s') >= 0) ny1 = b.y + b.h + dy;
    if (hnd.indexOf('n') >= 0) ny0 = b.y + dy;
    if (!ev.altKey) { nx0 = snap8(nx0); ny0 = snap8(ny0); nx1 = snap8(nx1); ny1 = snap8(ny1); }
    if (nx1 - nx0 < 8) nx1 = nx0 + 8;
    if (ny1 - ny0 < 8) ny1 = ny0 + 8;
    var fx = (nx1 - nx0) / Math.max(1, b.w), fy = (ny1 - ny0) / Math.max(1, b.h);
    d.targets.forEach(function (tg) {
      if (tg.el) {
        var wx = (tg.art ? tg.art.x : 0) + tg.x, wy = (tg.art ? tg.art.y : 0) + tg.y;
        tg.el.x = Math.round(nx0 + (wx - b.x) * fx - (tg.art ? tg.art.x : 0));
        tg.el.y = Math.round(ny0 + (wy - b.y) * fy - (tg.art ? tg.art.y : 0));
        tg.el.w = Math.max(1, Math.round(tg.w * fx));
        tg.el.h = Math.max(1, Math.round(tg.h * fy));
      } else if (tg.art) {
        tg.art.x = nx0; tg.art.y = ny0; tg.art.w = nx1 - nx0; tg.art.h = ny1 - ny0;
      }
    });
    renderCanvas();
  } else if (d.kind === 'marquee') {
    S.marquee = { x: Math.min(d.start.x, p.x), y: Math.min(d.start.y, p.y),
      w: Math.abs(dx), h: Math.abs(dy) };
    renderOverlay();
  } else if (d.kind === 'draw') {
    S.drawBox = { x: Math.min(d.start.x, p.x), y: Math.min(d.start.y, p.y),
      w: Math.abs(dx), h: Math.abs(dy) };
    renderOverlay();
  }
}
function onPointerUp(ev) {
  var d = S.drag;
  S.drag = null; S.guides = [];
  if (!d) return;
  var p = toWorld(ev);
  if (d.kind === 'move' && d.moved) {
    d.movers.forEach(function (m) { m.el.x = Math.round(m.el.x); m.el.y = Math.round(m.el.y); });
    renderAll();
    updateElements(d.movers.map(function (m) { return { el: m.el, patch: { x: m.el.x, y: m.el.y } }; }));
  } else if (d.kind === 'move-art' && d.moved) {
    renderAll();
    apply('update_artboard', { id: d.art.id, patch: { x: d.art.x, y: d.art.y } });
  } else if (d.kind === 'resize' && d.moved) {
    renderAll();
    var els = d.targets.filter(function (tg) { return tg.el; });
    if (els.length) updateElements(els.map(function (tg) {
      return { el: tg.el, patch: { x: tg.el.x, y: tg.el.y, w: tg.el.w, h: tg.el.h } };
    }));
    d.targets.filter(function (tg) { return !tg.el && tg.art; }).forEach(function (tg) {
      apply('update_artboard', { id: tg.art.id, patch: { x: tg.art.x, y: tg.art.y, w: tg.art.w, h: tg.art.h } });
    });
  } else if (d.kind === 'resize' && !d.moved) {
    S.undo.pop(); renderTop();
  } else if (d.kind === 'marquee') {
    var mq = S.marquee; S.marquee = null;
    if (d.moved && mq) {
      if (!d.additive) S.sel = {};
      S.state.elements.forEach(function (el) {
        var a = artById(el.artboardId);
        if (!a || a.pageId !== S.pageId) return;
        var r = worldRect(el);
        if (r.x < mq.x + mq.w && r.x + r.w > mq.x && r.y < mq.y + mq.h && r.y + r.h > mq.y) {
          S.sel[el.id] = true; S.selArt = el.artboardId;
        }
      });
    } else if (!d.additive) { S.sel = {}; S.selArt = null; }
    renderAll();
  } else if (d.kind === 'draw') {
    var box = S.drawBox; S.drawBox = null;
    finishDraw(d, box, p);
  } else {
    renderCanvas();
  }
}
function finishDraw(d, box, p) {
  if (d.tool === 'frame') {
    if (d.moved && box && box.w >= 40 && box.h >= 40) {
      pushUndo(); ensurePage();
      var a = { id: uid('art'), pageId: S.pageId, name: 'Frame ' + (pageArtboards().length + 1),
        kind: 'custom', x: snap8(box.x), y: snap8(box.y), w: snap8(box.w), h: snap8(box.h),
        bg: '#ffffff', owner: 'user' };
      S.state.artboards.push(a); S.selArt = a.id; S.sel = {};
      renderAll();
      apply('create_artboard', { artboard: clone(a) });
    } else {
      createArtboard('desktop', { x: p.x - KINDS.desktop[0] / 2, y: p.y - KINDS.desktop[1] / 2 });
    }
    S.tool = 'select'; renderStageUi(pageArtboards());
    return;
  }
  var art = artAt(d.start) || artById(S.selArt) || pageArtboards()[0];
  if (!art) { notify(t('emptyTitle')); renderCanvas(); return; }
  var defaults = { rect: [240, 160], ellipse: [160, 160], line: [240, 4], text: [320, 48] };
  var rect;
  if (d.moved && box && box.w >= 8 && box.h >= 4) {
    rect = { x: snap8(box.x - art.x), y: snap8(box.y - art.y), w: snap8(box.w), h: Math.max(4, snap8(box.h)) };
  } else {
    var sz = defaults[d.tool] || [200, 120];
    rect = { x: snap8(d.start.x - art.x - sz[0] / 2), y: snap8(d.start.y - art.y - sz[1] / 2), w: sz[0], h: sz[1] };
  }
  addElement(d.tool, art, rect);
  S.tool = 'select'; renderStageUi(pageArtboards());
}
function onDblClick(ev) {
  var elNode = ev.target.closest('[data-el]');
  if (!elNode) return;
  var el = elById(elNode.getAttribute('data-el'));
  if (el && el.type === 'group') {
    /* klik dua kali masuk grup: cari anak berteks di titik klik */
    var p = toWorld(ev);
    var kids = S.state.elements.filter(function (c) {
      if (c.parentId !== el.id || (c.type !== 'text' && !c.text)) return false;
      var r = worldRect(c);
      return p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
    });
    el = kids[kids.length - 1] || el;
  }
  if (!el || (el.type !== 'text' && el.text == null)) return;
  var r = worldRect(el);
  var ta = document.createElement('textarea');
  ta.className = 'ds-textedit';
  ta.value = el.text || '';
  ta.style.left = (S.view.x + r.x * S.view.k) + 'px';
  ta.style.top = (S.view.y + r.y * S.view.k) + 'px';
  ta.style.width = Math.max(120, r.w * S.view.k) + 'px';
  ta.style.height = Math.max(40, r.h * S.view.k) + 'px';
  ta.style.fontSize = Math.max(12, num(el.style.fontSize, 16) * S.view.k) + 'px';
  S.el.stage.appendChild(ta);
  ta.focus(); ta.select();
  var done = false;
  function commit() {
    if (done) return; done = true;
    pushUndo();
    el.text = ta.value;
    ta.remove();
    renderAll();
    updateElements([{ el: el, patch: { text: el.text } }]);
  }
  ta.addEventListener('blur', commit);
  ta.addEventListener('keydown', function (e2) {
    e2.stopPropagation();
    if (e2.key === 'Escape') { done = true; ta.remove(); }
    if (e2.key === 'Enter' && (e2.ctrlKey || e2.metaKey)) commit();
  });
}
function onKey(ev) { if(S.gatewayOk!==true)return;
  var tag = (ev.target.tagName || '').toUpperCase();
  var typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || ev.target.isContentEditable;
  if (ev.code === 'Space' && !typing) { S.space = true; renderStageUi(pageArtboards()); ev.preventDefault(); return; }
  if (typing) return;
  var mod = ev.ctrlKey || ev.metaKey;
  var k = ev.key.toLowerCase();
  if (mod && k === 'z' && !ev.shiftKey) { ev.preventDefault(); doUndo(); }
  else if (mod && (k === 'y' || (k === 'z' && ev.shiftKey))) { ev.preventDefault(); doRedo(); }
  else if (mod && k === 'd') { ev.preventDefault(); duplicateSelected(); }
  else if (mod && k === 'c') copySelected();
  else if (mod && k === 'v') pasteClipboard();
  else if (mod && k === 'g' && !ev.shiftKey) { ev.preventDefault(); groupSelected(); }
  else if (mod && k === 'g' && ev.shiftKey) { ev.preventDefault(); ungroupSelected(); }
  else if (k === 'delete' || k === 'backspace') { ev.preventDefault(); deleteSelected(); }
  else if (k === 'escape') { S.sel = {}; S.proto = false; S.tool = 'select'; renderAll(); }
  else if (k.indexOf('arrow') === 0) {
    ev.preventDefault();
    var sel = selEls();
    if (!sel.length) return;
    var step = ev.shiftKey ? 8 : 1;
    var dx = k === 'arrowleft' ? -step : k === 'arrowright' ? step : 0;
    var dy = k === 'arrowup' ? -step : k === 'arrowdown' ? step : 0;
    if (!S.nudgeUndo) { pushUndo(); S.nudgeUndo = true; setTimeout(function () { S.nudgeUndo = false; }, 600); }
    var movers = withChildren(sel);
    movers.forEach(function (el) { el.x += dx; el.y += dy; });
    renderCanvas();
    updateElements(movers.map(function (el) { return { el: el, patch: { x: el.x, y: el.y } }; }));
  }
  else if (!mod) {
    var map = { v: 'select', h: 'hand', f: 'frame', r: 'rect', o: 'ellipse', l: 'line', t: 'text', i: 'image', z: 'zoom' };
    if (map[k]) { S.tool = map[k]; if (S.tool === 'image') S.el.file.click(); renderStageUi(pageArtboards()); }
  }
}

/* ---------- ekspor ---------- */
function download(name, content, type) {
  var blob = content instanceof Blob ? content : new Blob([content], { type: type || 'text/plain' });
  var url = URL.createObjectURL(blob);
  var a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
}
function cssFor(el, art) {
  var st = elStyle(el);
  var parts = ['position:absolute', 'left:' + el.x + 'px', 'top:' + el.y + 'px',
    'width:' + el.w + 'px', 'height:' + el.h + 'px',
    'border-radius:' + ((el.type === 'ellipse'||el.shape==='ellipse') ? '50%' : num(st.radius, 0) + 'px'),
    'opacity:' + (st.opacity != null ? clamp(num(st.opacity, 1), 0, 1) : 1)];
  if (el.type !== 'text' && el.type !== 'group') {
    parts.push('background:' + (st.gradient ? gradientCss(st.gradient) : (st.fill || 'transparent')));
  }
  if (num(st.borderWidth, 0) > 0) parts.push('border:' + num(st.borderWidth) + 'px solid ' + (st.border || '#9ca3af'));
  if (st.shadow && st.shadow !== 'none') parts.push('box-shadow:' + shadowCss(st.shadow));
  if (el.text) {
    parts.push('color:' + (st.color || '#111827'), 'font-size:' + num(st.fontSize, 16) + 'px',
      'font-family:' + (st.fontFamily || 'Inter,sans-serif'), 'font-weight:' + (st.fontWeight || 400),
      'display:flex', 'align-items:center', 'justify-content:center', 'text-align:center');
  }
  return parts.join(';');
}
function exportArts() {
  var a = artById(S.selArt);
  return a ? [a] : pageArtboards();
}
function genHtml() {
  var body = exportArts().map(function (a) {
    var els = artElements(a.id).map(function (el) {
      if (el.type === 'group') return '';
      if (el.type === 'image') return '<img alt="' + esc(el.name) + '" src="' + esc(assetSrc(el)) + '" style="' + cssFor(el, a) + ';object-fit:cover">';
      return '<div style="' + cssFor(el, a) + '">' + esc(el.text || '') + '</div>';
    }).join('\n');
    return '<section style="position:relative;width:' + a.w + 'px;height:' + a.h + 'px;background:' + esc(a.bg || '#fff') +
      ';overflow:hidden;margin:0 auto 32px" aria-label="' + esc(a.name) + '">\n' + els + '\n</section>';
  }).join('\n');
  return '<!doctype html><html><head><meta charset="utf-8"><title>' +
    esc((S.state.project && S.state.project.name) || 'SYNERA Design') +
    '</title></head><body style="margin:0;background:#eef0f4;font-family:Inter,system-ui,sans-serif">\n' + body + '\n</body></html>';
}
function genReact() {
  function styleObj(el) {
    var st = elStyle(el);
    var o = { position: 'absolute', left: el.x, top: el.y, width: el.w, height: el.h,
      borderRadius: (el.type === 'ellipse'||el.shape==='ellipse') ? '50%' : num(st.radius, 0),
      opacity: st.opacity != null ? clamp(num(st.opacity, 1), 0, 1) : 1 };
    if (el.type !== 'text' && el.type !== 'group') o.background = st.gradient ? gradientCss(st.gradient) : (st.fill || 'transparent');
    if (num(st.borderWidth, 0) > 0) o.border = num(st.borderWidth) + 'px solid ' + (st.border || '#9ca3af');
    if (st.shadow && st.shadow !== 'none') o.boxShadow = shadowCss(st.shadow);
    if (el.text) {
      o.color = st.color || '#111827'; o.fontSize = num(st.fontSize, 16);
      o.fontFamily = st.fontFamily || 'Inter,sans-serif'; o.fontWeight = st.fontWeight || 400;
      o.display = 'flex'; o.alignItems = 'center'; o.justifyContent = 'center'; o.textAlign = 'center';
    }
    return JSON.stringify(o);
  }
  var body = exportArts().map(function (a) {
    var els = artElements(a.id).filter(function (el) { return el.type !== 'group'; }).map(function (el) {
      if (el.type === 'image') return '      <img alt="' + esc(el.name) + '" src="' + esc(assetSrc(el)) + '" style={' + styleObj(el) + '} />';
      return '      <div style={' + styleObj(el) + '}>' + esc(el.text || '') + '</div>';
    }).join('\n');
    return '    <section style={{position:"relative",width:' + a.w + ',height:' + a.h + ',background:"' +
      esc(a.bg || '#ffffff') + '",overflow:"hidden",margin:"0 auto 32px"}}>\n' + els + '\n    </section>';
  }).join('\n');
  return 'export default function Design() {\n  return (\n    <main style={{background:"#eef0f4",fontFamily:"Inter,system-ui,sans-serif"}}>\n' +
    body + '\n    </main>\n  );\n}\n';
}
function genTailwind() {
  var body = exportArts().map(function (a) {
    var els = artElements(a.id).filter(function (el) { return el.type !== 'group'; }).map(function (el) {
      var st = elStyle(el);
      var cls = 'absolute left-[' + Math.round(el.x) + 'px] top-[' + Math.round(el.y) + 'px] w-[' +
        Math.round(el.w) + 'px] h-[' + Math.round(el.h) + 'px] rounded-[' +
        ((el.type === 'ellipse'||el.shape==='ellipse') ? '50%' : num(st.radius, 0) + 'px') + ']';
      var style = '';
      if (el.type !== 'text') style += 'background:' + (st.gradient ? gradientCss(st.gradient) : (st.fill || 'transparent')) + ';';
      if (el.text) style += 'color:' + (st.color || '#111827') + ';font-size:' + num(st.fontSize, 16) +
        'px;font-weight:' + (st.fontWeight || 400) + ';display:flex;align-items:center;justify-content:center;text-align:center;';
      if (el.type === 'image') return '  <img alt="' + esc(el.name) + '" src="' + esc(assetSrc(el)) + '" class="' + cls + ' object-cover" style="' + style + '">';
      return '  <div class="' + cls + '" style="' + style + '">' + esc(el.text || '') + '</div>';
    }).join('\n');
    return '<section class="relative overflow-hidden mx-auto mb-8" style="width:' + a.w + 'px;height:' + a.h +
      'px;background:' + esc(a.bg || '#ffffff') + '">\n' + els + '\n</section>';
  }).join('\n');
  return '<!-- Tailwind CSS (arbitrary values) — hasil ekspor SYNERA Design Studio -->\n' + body + '\n';
}
function genSvg() {
  var a = exportArts()[0];
  if (!a) return '<svg xmlns="http://www.w3.org/2000/svg"></svg>';
  var els = artElements(a.id).map(function (el) {
    var st = elStyle(el);
    var fill = st.gradient ? '#3b82f6' : (st.fill || 'transparent');
    var op = st.opacity != null ? clamp(num(st.opacity, 1), 0, 1) : 1;
    if (el.type === 'ellipse') return '<ellipse cx="' + (el.x + el.w / 2) + '" cy="' + (el.y + el.h / 2) +
      '" rx="' + el.w / 2 + '" ry="' + el.h / 2 + '" fill="' + esc(fill) + '" opacity="' + op + '"/>';
    if (el.type === 'image') return '<image x="' + el.x + '" y="' + el.y + '" width="' + el.w + '" height="' + el.h +
      '" href="' + esc(assetSrc(el)) + '" opacity="' + op + '"/>';
    var rect = el.type === 'text' ? '' : '<rect x="' + el.x + '" y="' + el.y + '" width="' + el.w + '" height="' + el.h +
      '" rx="' + num(st.radius, 0) + '" fill="' + esc(fill) + '" opacity="' + op + '"/>';
    var txt = el.text ? '<text x="' + (el.x + el.w / 2) + '" y="' + (el.y + el.h / 2) +
      '" text-anchor="middle" dominant-baseline="middle" fill="' + esc(st.color || '#111827') +
      '" font-size="' + num(st.fontSize, 16) + '" font-weight="' + esc(st.fontWeight || 400) +
      '" font-family="' + esc(st.fontFamily || 'Inter,sans-serif') + '">' + esc(el.text) + '</text>' : '';
    return rect + txt;
  }).join('\n');
  return '<svg xmlns="http://www.w3.org/2000/svg" width="' + a.w + '" height="' + a.h + '" viewBox="0 0 ' + a.w + ' ' + a.h + '">' +
    '<rect width="100%" height="100%" fill="' + esc(a.bg || '#ffffff') + '"/>\n' + els + '\n</svg>';
}
function genTokens() {
  return JSON.stringify(S.state.tokens, null, 2);
}
async function exportPng(format) {
 var session=S,a=exportArts()[0],gateway=api(),url=null;
 if(!a){notify(t('emptyTitle'));return;}
 if(S.pending||S.drag||S.gatewayOk!==true){notify(t('saving'));return;}
 if(typeof gateway.designCapture!=='function'||typeof gateway.designSaveRendered!=='function'){notify(t('exportFail'));return;}
 try{
  var r=await gateway.designCapture({room:session.ctx.room||'global',artboardId:a.id});
  if(!r?.ok)throw Error(r?.error||'Capture failed');
  var board=r.artboard,scale=Math.min(2,4096/Math.max(board.w,board.h));
  var cv=document.createElement('canvas');cv.width=Math.max(1,Math.round(board.w*scale));cv.height=Math.max(1,Math.round(board.h*scale));
  var c=cv.getContext('2d'),img=new Image();
  url=URL.createObjectURL(new Blob([r.svg],{type:'image/svg+xml'}));img.src=url;await img.decode();
  c.fillStyle=board.bg||'#ffffff';c.fillRect(0,0,cv.width,cv.height);c.drawImage(img,0,0,cv.width,cv.height);
  var blob=await new Promise((resolve,reject)=>cv.toBlob(b=>b?resolve(b):reject(Error('Image rendering failed')),format==='png'?'image/png':'image/jpeg',0.95));
  var data=await new Promise((resolve,reject)=>{var reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=reject;reader.readAsDataURL(blob)});
  var saved=await gateway.designSaveRendered({room:session.ctx.room||'global',artboardId:board.id,revision:r.revision,format:format,base64:data});
  if(!saved?.ok)throw Error(saved?.error||'Export not saved');
  if(S!==session)return;
  S.exportResult=esc(t('exportDone'))+' · '+esc(saved.files.join(', '))+'<br>'+esc(saved.path);renderRight();notify(t('exportDone')+': '+format.toUpperCase());
 }catch(e){if(S===session){S.exportResult=esc(t('exportFail'))+': '+esc(e.message||e);renderRight();notify(t('exportFail')+': '+String(e.message||e));}}
 finally{if(url)URL.revokeObjectURL(url);}
}
function localExport(format) {
  var name = ((S.state.project && S.state.project.name) || 'synera-design').replace(/\s+/g, '-').toLowerCase();
  if (format === 'html') download(name + '.html', genHtml(), 'text/html');
  else if (format === 'react') download('Design.jsx', genReact(), 'text/plain');
  else if (format === 'tailwind') download(name + '-tailwind.html', genTailwind(), 'text/html');
  else if (format === 'svg') download(name + '.svg', genSvg(), 'image/svg+xml');
  else if (format === 'tokens') download('design-tokens.json', genTokens(), 'application/json'); else if(format==='project')download('design.synera.json',JSON.stringify({version:2,document:designSlice(S.state)},null,2),'application/json');
}
function doExport(format) {
  if (format === 'png'||format==='jpg'||format==='pdf') { exportPng(format); return; }
  var a = api();
  if (typeof a.designExport !== 'function') {
    localExport(format);
    S.exportResult = esc(t('exportDone')) + ' · ' + esc(format) + ' (' + esc(t('downloadedLocal')) + ')';
    renderRight();
    notify(t('exportDone') + ': ' + format);
    return;
  }
  Promise.resolve(a.designExport({ format: format, room: S.ctx.room||'global', artboardId:format==='project'?null:S.selArt })).then(function (r) {
    if (r && r.ok) {
      var bits = [];
      if (r.path) bits.push(esc(r.path));
      if (r.url) bits.push('<a href="' + esc(r.url) + '" target="_blank" rel="noopener">' + esc(r.url) + '</a>');
      if (Array.isArray(r.files) && r.files.length) bits.push(r.files.map(function (f) { return esc(f); }).join('<br>'));
      S.exportResult = esc(t('exportDone')) + ' · ' + esc(format) + (bits.length ? '<br>' + bits.join('<br>') : '');
      renderRight();
      notify(t('exportDone') + ': ' + format);
    } else {
      localExport(format);
      S.exportResult = esc(t('exportFail')) + (r && r.error ? ': ' + esc(r.error) : '') + ' — ' + esc(t('downloadedLocal'));
      renderRight();
      notify(t('exportFail') + ': ' + format + ' — ' + t('downloadedLocal'));
    }
  }).catch(function (err) {
    localExport(format);
    S.exportResult = esc(t('exportFail')) + ': ' + esc(err && err.message ? err.message : '') + ' — ' + esc(t('downloadedLocal'));
    renderRight();
  });
}

window.SYNERA_DS = { page: page, mount: mount, refresh:refresh };
})();
