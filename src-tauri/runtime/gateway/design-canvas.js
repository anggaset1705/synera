'use strict';
// SYNERA Design Studio — mesin kanvas bersama sisi gateway.
// Satu DesignCanvas = satu file state JSON (tulis atomik tmp+rename).
// Seluruh anggota (Muse/ChatGPT/Gemini/Claude/pengguna) mengedit elemen
// nyata lewat apply(member, op, args); tidak ada mouse fisik, tidak ada
// simulasi. Koordinat elemen relatif terhadap artboard-nya; koordinat
// artboard absolut di kanvas tak terbatas. Kunci per elemen (lockedBy +
// expiry) mencegah anggota saling menimpa; token yang berubah diterapkan
// ke semua elemen yang mereferensikannya. export_design menghasilkan kode
// nyata (HTML/CSS/JS, React .tsx, Tailwind, tokens.json, SVG per artboard)
// dari struktur elemen — bukan screenshot. PNG dirender renderer dari SVG.
const fs = require('fs'), path = require('path'), crypto = require('crypto');

const {NEW_OPS,NOTE_OPS,HANDLERS,normalizeComments} = require('./design-ops');
const {textMetrics,shadowCss,gradientCss,labelled,LINE} = require('./design-render');

const DESIGN_OPS = ['create_page','create_artboard','create_frame','create_text','create_shape','create_component','create_image','update_element','move_element','resize_element','delete_element','group_elements','ungroup_elements','set_layout','set_style','create_design_token','get_canvas_state','inspect_element','capture_artboard','export_design','duplicate_element','undo','redo','create_element','create_elements','update_elements','delete_elements','delete_page','update_artboard','delete_artboard','add_asset','set_token','set_paused','replace_state','reorder_element',...NEW_OPS];
const READ_OPS = new Set(['get_canvas_state','inspect_element','capture_artboard','export_design','audit_design']);
const LABELS = {create_page:'Creating page',create_artboard:'Creating artboard',create_frame:'Creating frame',create_text:'Adding text',create_shape:'Adding shape',create_component:'Creating component',create_image:'Adding image',update_element:'Updating element',move_element:'Moving element',resize_element:'Resizing element',delete_element:'Deleting element',group_elements:'Grouping elements',ungroup_elements:'Ungrouping elements',set_layout:'Updating layout',set_style:'Updating style',create_design_token:'Updating design token',get_canvas_state:'Reviewing design',inspect_element:'Inspecting element',capture_artboard:'Capturing artboard',export_design:'Exporting design',duplicate_element:'Duplicating element',undo:'Undo',redo:'Redo',create_block:'Adding ready-made component',duplicate_artboard:'Copying artboard',align_elements:'Aligning elements',distribute_elements:'Spacing elements',audit_design:'Checking design',add_comment:'Commenting',resolve_comment:'Resolving comment'};
const PRESETS = {desktop:{w:1440,h:900},web:{w:1440,h:900},landing:{w:1440,h:1024},dashboard:{w:1440,h:900},tablet:{w:768,h:1024},mobile:{w:390,h:844},app:{w:390,h:844},component:{w:480,h:360},'design-system':{w:1440,h:1024},custom:{w:800,h:600}};
const PALETTE = ['#2563eb','#db2777','#059669','#d97706','#7c3aed','#0891b2','#dc2626','#65a30d','#9333ea','#0d9488','#ea580c','#4f46e5'];
const TOKEN_CATEGORIES = ['colors','typography','spacing','radius','shadows','breakpoints'];
const DEFAULT_TOKENS = {
 colors:{primary:'#2563eb',accent:'#38bdf8',background:'#ffffff',surface:'#f8fafc',text:'#0f172a',muted:'#64748b',border:'#e2e8f0',success:'#16a34a',warning:'#d97706',danger:'#dc2626'},
 typography:{fontFamily:"Inter, system-ui, -apple-system, 'Segoe UI', sans-serif",display:40,heading:28,subheading:20,body:16,small:13,weightNormal:400,weightMedium:500,weightBold:700},
 spacing:{xs:4,sm:8,md:16,lg:24,xl:32,xxl:48},
 radius:{sm:8,md:12,lg:16,xl:24,full:999},
 shadows:{sm:'0 1px 2px rgba(15,23,42,.06)',md:'0 8px 24px rgba(15,23,42,.10)',lg:'0 20px 48px rgba(15,23,42,.16)'},
 breakpoints:{mobile:390,tablet:768,desktop:1440}
};
const clone = v => v == null ? v : JSON.parse(JSON.stringify(v));
const now = () => new Date().toISOString();
const uid = p => p + '-' + crypto.randomUUID().slice(0, 8);
const esc = s => String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
const escAttr = s => esc(s).replace(/"/g,'&quot;');
const slug = s => String(s || 'artboard').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,60) || 'artboard';
const pascal = s => slug(s).split('-').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join('') || 'Design';
function colorFor(name){ let h = 0; for (const c of String(name)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return PALETTE[h % PALETTE.length]; }
function str(v, max = 200){ if (v == null) return ''; if (typeof v !== 'string' && typeof v !== 'number') throw Error('Nilai teks tidak valid.'); return String(v).slice(0, max); }
function num(v, fallback, min = -100000, max = 100000){
 if (v == null || v === '') return fallback;
 const n = Number(v); if (!Number.isFinite(n)) throw Error('Nilai angka tidak valid: ' + v);
 return Math.min(max, Math.max(min, Math.round(n * 100) / 100));
}
// Nilai CSS dari anggota masuk ke ekspor; tolak yang bisa menyuntik markup/script.
function cssVal(v, max = 500){
 const s = str(v, max).trim();
 if (/[;{}<>]|url\s*\(|expression\s*\(|javascript:/i.test(s)) throw Error('Nilai style tidak aman: ' + s.slice(0, 60));
 return s;
}
function defaultState(){
 return {version:1, revision:0, project:{name:'Design Studio'}, pages:[], artboards:[], elements:[],
  tokens:clone(DEFAULT_TOKENS), components:[], assets:[], activity:[], history:[], comments:[], cursors:{}};
}
function normalizeState(raw){
 const s = Object.assign(defaultState(), raw && typeof raw === 'object' ? raw : {});
 s.project = Object.assign({name:'Design Studio'}, s.project || {});
 for (const k of ['pages','artboards','elements','components','assets','activity','history']) if (!Array.isArray(s[k])) s[k] = [];
 s.tokens = Object.assign(clone(DEFAULT_TOKENS), s.tokens || {});
 for (const c of TOKEN_CATEGORIES) s.tokens[c] = Object.assign(clone(DEFAULT_TOKENS[c]), s.tokens[c] || {});
 s.comments = normalizeComments(s.comments);
 if (!s.cursors || typeof s.cursors !== 'object') s.cursors = {}; s.revision=Number.isSafeInteger(s.revision)&&s.revision>=0?s.revision:0;
 return s;
}

class DesignCanvas {
 constructor(filePath, opts = {}){
  if (!filePath || typeof filePath !== 'string') throw Error('DesignCanvas memerlukan filePath.');
  this.filePath = path.resolve(filePath);
  this.lockMs = Number(opts.lockMs) > 0 ? Number(opts.lockMs) : 45000;
  this._redo = [];
  this._stamp = null;
  this.data = this._load();
 }
 _load(){
  try {
   const st = fs.statSync(this.filePath);
   const raw = JSON.parse(fs.readFileSync(this.filePath, 'utf8'));
   this._stamp = st.mtimeMs + ':' + st.size;
   if (Array.isArray(raw._redo)) this._redo = raw._redo;
   delete raw._redo;
   return normalizeState(raw);
  } catch (e) {
   if (e.code !== 'ENOENT') throw Error('Design document unreadable; original file preserved: '+e.message);
   this._stamp = null;
   return defaultState();
  }
 }
 // Renderer/pengguna bisa menulis file yang sama; muat ulang bila berubah di luar.
 _maybeReload(){
  try {
   const st = fs.statSync(this.filePath);
   const stamp = st.mtimeMs + ':' + st.size;
   if (stamp !== this._stamp) { this.data = this._load(); }
  } catch(e) { if(e.code!=='ENOENT')throw e; if(this._stamp)throw Error('Design document removed externally; reopen or restore backup.'); }
 }
 _save(){
  fs.mkdirSync(path.dirname(this.filePath), {recursive:true});
  const tmp = this.filePath + '.tmp-' + crypto.randomUUID().slice(0, 8);
  const payload = JSON.stringify({...this.data, _redo:this._redo.slice(-50)}, null, 2);
  const fd = fs.openSync(tmp, 'w');
  try { fs.writeSync(fd, payload); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  require('./atomic-replace').replaceFile(tmp, this.filePath);
  try { const st = fs.statSync(this.filePath); this._stamp = st.mtimeMs + ':' + st.size; } catch {}
 }
 _clearExpiredLocks(state){
  const t = Date.now();
  for (const el of state.elements) if (el.lockedBy && (!el.lockExpiresAt || Date.parse(el.lockExpiresAt) <= t)) { el.lockedBy = null; el.lockExpiresAt = null; }
 }
 state(){
  this._maybeReload();
  const s = clone(this.data);
  this._clearExpiredLocks(s);
  for (const h of s.history) delete h.snapshot; s.redoCount=this._redo.length;
  return s;
 }
 _member(member){
  const name = str(typeof member === 'string' ? member : (member && (member.name || member.id)), 100).trim() || 'Pengguna';
  const explicit = member && typeof member === 'object' && typeof member.color === 'string' && /^#[0-9a-f]{3,8}$/i.test(member.color);
  return {name, color:explicit ? member.color : colorFor(name), explicitColor:!!explicit};
 }
 _cursor(member, op, x, y, artboardId){
  const prev = this.data.cursors[member.name];
  if (!member.explicitColor && prev && prev.color) member.color = prev.color;
  this.data.cursors[member.name] = {x:Math.round(x || 0), y:Math.round(y || 0), color:member.color, action:LABELS[op] || op, op, artboardId:artboardId||null, at:now()};
 }
 _activity(member, op, targetId, detail){
  this.data.activity.push({id:uid('act'), at:now(), member:member.name, color:member.color, op, action:LABELS[op] || op, targetId:targetId || null, detail:str(detail, 300)});
  this.data.activity = this.data.activity.slice(-500);
 }
 _snapshot(){
  const {project,pages,artboards,elements,tokens,components,assets} = this.data;
  return clone({project,pages,artboards,elements,tokens,components,assets});
 }
 _restore(snap){
  const s = clone(snap);
  Object.assign(this.data, {project:s.project, pages:s.pages, artboards:s.artboards, elements:s.elements, tokens:s.tokens, components:s.components, assets:s.assets});
 }
 _element(id){
  const el = this.data.elements.find(e => e.id === id);
  if (!el) throw Error('Elemen tidak ditemukan: ' + id);
  return el;
 }
 _artboard(id){
  const a = this.data.artboards.find(x => x.id === id);
  if (!a) throw Error('Artboard tidak ditemukan: ' + id);
  return a;
 }
 _checkLocks(member, elements){
  this._clearExpiredLocks(this.data);if(this._ownerTakeover===true&&member.name==="user")return;
  for (const el of elements) if (el.lockedBy && el.lockedBy !== member.name)
   throw Error('Elemen "' + el.name + '" sedang dikunci ' + el.lockedBy + ' sampai ' + el.lockExpiresAt + '. Kerjakan elemen/artboard lain dulu.');
 }
 _lock(member, elements){
  const exp = new Date(Date.now() + this.lockMs).toISOString();
  for (const el of elements) { el.lockedBy = member.name; el.lockExpiresAt = exp; }
 }
 _descendants(id){
  const out = [], queue = [id];
  while (queue.length) { const cur = queue.shift(); for (const e of this.data.elements) if (e.parentId === cur) { out.push(e); queue.push(e.id); } }
  return out;
 }
 _tokenValue(tokenPath){
  const [cat, ...rest] = String(tokenPath).split('.');
  const name = rest.join('.');
  if (!TOKEN_CATEGORIES.includes(cat) || !(name in (this.data.tokens[cat] || {}))) throw Error('Design token tidak ditemukan: ' + tokenPath);
  return this.data.tokens[cat][name];
 }
 // Style boleh mereferensikan token: "$colors.primary" / "token:colors.primary",
 // atau tokenRefs eksplisit {fill:'colors.primary'}. Referensi dicatat supaya
 // perubahan token diterapkan ke elemen ini.
 _resolveStyle(styleIn, tokenRefsIn){
  const style = {}, tokenRefs = {};
  const applyRef = (prop, tokenPath) => {
   const v = this._tokenValue(tokenPath);
   style[prop] = (v && typeof v === 'object') ? (prop in v ? v[prop] : style[prop]) : v;
   tokenRefs[prop] = tokenPath;
  };
  for (const [k, v] of Object.entries(styleIn || {})) {
   if (typeof v === 'string' && /^\$?(?:token:)?(colors|typography|spacing|radius|shadows|breakpoints)\.[\w-]+$/.test(v.trim()) && (v.trim().startsWith('$') || v.trim().startsWith('token:'))) applyRef(k, v.trim().replace(/^\$?(?:token:)?/, ''));
   else style[k] = v;
  }
  for (const [prop, tokenPath] of Object.entries(tokenRefsIn || {})) applyRef(prop, String(tokenPath).replace(/^\$?(?:token:)?/, ''));
  return {style, tokenRefs};
 }
 _cleanStyle(style){
  const out = {};
  const s = style || {};
  for (const k of ['fill','color','fontFamily','border','shadow']) if (s[k] != null && s[k] !== '') out[k] = cssVal(s[k]);
  if(s.gradient&&typeof s.gradient==='object'){out.gradient={from:cssVal(s.gradient.from||'#3b82f6'),to:cssVal(s.gradient.to||'#8b5cf6'),angle:num(s.gradient.angle,135,0,360)};}else if(typeof s.gradient==='string'&&s.gradient)out.gradient=cssVal(s.gradient); if (s.fontSize != null) out.fontSize = num(s.fontSize, 16, 6, 400);
  if (s.fontWeight != null) out.fontWeight = typeof s.fontWeight === 'string' && /^[a-z]+$/i.test(s.fontWeight) ? s.fontWeight : num(s.fontWeight, 400, 100, 900);
  if (s.radius != null) out.radius = num(s.radius, 0, 0, 9999);
  if (s.borderWidth != null) out.borderWidth = num(s.borderWidth, 0, 0, 100);
  if (s.opacity != null) { let o = num(s.opacity, 1, 0, 100); if (o > 1) o = o / 100; out.opacity = o; }
  if (s.lineHeight != null) out.lineHeight = num(s.lineHeight, 1.4, 0.5, 4);
  if (s.textAlign != null && ['left','center','right'].includes(s.textAlign)) out.textAlign = s.textAlign;
  return out;
 }
 _newElement(member, type, args, defaults){
  let artboardId = args.artboardId || args.artboard || null;
  if (!artboardId) {
   if (!this.data.artboards.length) throw Error('Belum ada artboard. Buat dulu dengan design_create_artboard.');
   artboardId = this.data.artboards[this.data.artboards.length - 1].id;
  }
  const artboard = this._artboard(artboardId);
  let parentId = args.parentId || null;
  if (parentId) { const p = this._element(parentId); if (p.artboardId !== artboardId) throw Error('Parent berada di artboard lain.'); }
  const siblings = this.data.elements.filter(e => e.artboardId === artboardId).length;
  const {style, tokenRefs} = this._resolveStyle({...defaults.style, ...(args.style || {})}, args.tokenRefs);
  const id = args.id && /^[\w-]{1,80}$/.test(args.id) ? String(args.id) : uid('el');
  if (this.data.elements.some(e => e.id === id)) throw Error('ID elemen sudah dipakai: ' + id);
  const el = {
   id, artboardId, parentId, type,
   name:str(args.name, 200) || defaults.name,
   x:num(args.x, 24 + (siblings % 8) * 16), y:num(args.y, 24 + (siblings % 8) * 16),
   w:num(args.w ?? args.width, defaults.w, 1, 20000), h:num(args.h ?? args.height, defaults.h, 1, 20000),
   text:args.text != null ? str(args.text, 5000) : (defaults.text || ''),
   style:this._cleanStyle(style),
   layout:args.layout && typeof args.layout === 'object' ? this._cleanLayout(args.layout) : null,
   prototype:{target:args.prototype && typeof args.prototype === 'object' ? (args.prototype.target || null) : (args.target || null)},
   componentId:args.componentId || null, tokenRefs,
   owner:member.name, updatedAt:now(), lockedBy:null, lockExpiresAt:null
  };
  if(args.rotation!=null)el.rotation=num(args.rotation,0,-360,360); if (args.shape || defaults.shape) el.shape = ['rectangle','ellipse','line'].includes(args.shape || defaults.shape) ? (args.shape || defaults.shape) : 'rectangle';
  if (args.src || args.url) el.src = str(args.src || args.url, 1500000);
  this.data.elements.push(el);
  this._lock(member, [el]);
  return {el, artboard};
 }
 _cleanLayout(l){
  const out = {};
  const direction=l.direction||l.mode;if(['row','column','none'].includes(direction)){out.direction=direction;out.mode=direction;}if(['left','right','center','stretch','top','bottom'].includes(l.constraint))out.constraint=l.constraint;
  if (l.gap != null) out.gap = num(l.gap, 8, 0, 500);
  if (l.padding != null) out.padding = num(l.padding, 16, 0, 500);
  if (['start','center','end','stretch'].includes(l.align)) out.align = l.align;
  if (['start','center','end','space-between'].includes(l.justify)) out.justify = l.justify;
  if (l.wrap != null) out.wrap = !!l.wrap;
  return out;
 }
 _touch(member, el){ el.owner = el.owner || member.name; el.updatedAt = now(); this._lock(member, [el]); }
 _cursorAtElement(member, op, el){
  const a = this.data.artboards.find(x => x.id === el.artboardId);
  this._cursor(member, op, (a ? a.x : 0) + el.x + el.w / 2, (a ? a.y : 0) + el.y + el.h / 2,el.artboardId);
 }

 // Only the trusted owner checkpoint handler invokes this method, after
 // all agents have settled and the exact revision has been verified.
 applyOwnerTakeover(op,args){
  if(this._ownerTakeover||!args||args.expectedRevision!==this.state().revision||['set_paused','undo','redo','replace_state','export_design','get_canvas_state','inspect_element','capture_artboard','audit_design'].includes(op)||NOTE_OPS.has(op)||!DESIGN_OPS.includes(op))throw Error('Invalid owner takeover edit');
  this._ownerTakeover=true;
  try{return this.apply('user',op,args)}finally{this._ownerTakeover=false;}
 }
 apply(memberIn, opIn, argsIn){
  this._maybeReload();
  const member = this._member(memberIn);
  const op = String(opIn || '').trim().toLowerCase().replace(/[\s-]+/g, '_').replace(/^design_/, '');
  if (!DESIGN_OPS.includes(op)) throw Error('Operasi desain tidak dikenal: ' + opIn + '. Pilihan: ' + DESIGN_OPS.map(o => 'design_' + o).join(', '));
  const args = (argsIn && typeof argsIn === 'object' && !Array.isArray(argsIn)) ? argsIn : {};
  if(args.expectedRevision!==undefined&&args.expectedRevision!==this.data.revision)throw Error('Design revision conflict; reload before editing.'); const completeBefore=clone(this.data),redoBefore=clone(this._redo); const before = this._snapshot();
  const mutating = !READ_OPS.has(op) && !NOTE_OPS.has(op) && op !== 'undo' && op !== 'redo';
  try {
   const result = this._dispatch(member, op, args);
   if (mutating) {
    this.data.history.push({id:uid('hist'), at:now(), member:member.name, op, label:(LABELS[op] || op) + (result && result.detail ? ': ' + result.detail : ''), snapshot:before});
    this.data.history = this.data.history.slice(-50);
    this._redo = [];
   }
   if(!READ_OPS.has(op)&&!NOTE_OPS.has(op))this.data.revision++; this._save();
   return {ok:true, op, ...result};
  } catch (e) {
   this.data=completeBefore;this._redo=redoBefore;
   throw e;
  }
 }

 _dispatch(member, op, args){
  const D = this.data;
  if (HANDLERS[op]) return HANDLERS[op](this, member, args, {PRESETS});
  if (op==='create_artboard' && args.artboard) args={...args.artboard};
  if (op==='create_page' && args.page) args={...args.page};
  if (op==='create_component' && args.component) args={...args, ...args.component, elementId:args.elementId||args.component.elementId};
  if (op==='group_elements' && args.group) args={...args, ...args.group, ids:args.ids||args.group.ids};
  if (op==='create_element' || op==='create_elements') {
   const list = op==='create_element' ? [args.element||args] : (args.elements||[]);
   const made=[];
   for (const el of list) {
    const t=['rect','ellipse','line'].includes(el.type)?'shape':(['frame','text','shape','image','group'].includes(el.type)?el.type:'frame');
    if(t==='group'){const x=this._newElement(member,'group',el,{name:'Group',w:100,h:100,style:{}}).el;this._cursorAtElement(member,op,x);this._activity(member,op,x.id,x.name);made.push(clone(x));}else made.push(this._dispatch(member,'create_'+t,{...el, shape:el.shape||(el.type==='ellipse'?'ellipse':el.type==='line'?'line':'rectangle')}).element);
   }
   return {elements:made, element:made[0], detail:made.length+' elemen'};
  }
  if (op==='update_elements') { const out=[]; for(const u of (args.updates||[])) out.push(this._dispatch(member,'update_element',{...(u.patch||{}),id:u.id,elementId:u.id}).element); return {elements:out, detail:out.length+' elemen'}; }
  if (op==='delete_elements') { for(const id of (args.ids||[])) this._dispatch(member,'delete_element',{id}); return {detail:(args.ids||[]).length+' elemen dihapus'}; }
  if (op==='delete_page') { if(!D.pages.some(p=>p.id===args.id))throw Error('Page not found');this._checkLocks(member,D.elements.filter(e=>D.artboards.some(a=>a.id===e.artboardId&&a.pageId===args.id))); D.pages=D.pages.filter(x=>x.id!==args.id); const ab=D.artboards.filter(a=>a.pageId===args.id).map(a=>a.id); D.artboards=D.artboards.filter(a=>a.pageId!==args.id); D.elements=D.elements.filter(e=>!ab.includes(e.artboardId)); this._activity(member,op,args.id,'Halaman dihapus'); return {detail:'halaman dihapus'}; }
  if (op==='update_artboard') { const a=this._artboard(args.id); this._checkLocks(member,D.elements.filter(e=>e.artboardId===a.id)); const p=args.patch||{}; for(const k of ['x','y','w','h'])if(p[k]!=null)a[k]=num(p[k],a[k],k==='w'||k==='h'?50:-100000,k==='w'||k==='h'?20000:100000);if(p.name!=null)a.name=str(p.name,200);if(p.bg!=null)a.bg=cssVal(p.bg);if(p.kind!=null)a.kind=str(p.kind,40); this._cursor(member,op,a.x+a.w/2,a.y+40,a.id); this._activity(member,op,a.id,a.name); return {artboard:clone(a),detail:a.name}; }
  if (op==='delete_artboard') { this._artboard(args.id);this._checkLocks(member,D.elements.filter(e=>e.artboardId===args.id)); D.artboards=D.artboards.filter(a=>a.id!==args.id); D.elements=D.elements.filter(e=>e.artboardId!==args.id); this._activity(member,op,args.id,'Artboard dihapus'); return {detail:'artboard dihapus'}; }
  if (op==='add_asset') { const asset={id:(args.asset&&args.asset.id)||uid('asset'),...(args.asset||args),owner:member.name,at:now()}; D.assets.push(asset); this._activity(member,op,asset.id,asset.name||'Aset'); return {asset:clone(asset),detail:asset.name||'aset'}; }
  if (op==='set_token') { return this._dispatch(member,'create_design_token',{category:args.group||args.category,name:args.name,value:args.value}); }
  if (op==='set_paused') { D.paused=D.paused||{}; D.paused[args.member||member.name]=!!args.paused; if(args.paused&&args.takeover)for(const el of D.elements)if(el.lockedBy===args.member){el.lockedBy=null;el.lockExpiresAt=null;} this._activity(member,op,args.member||member.name,args.paused?'Dijeda':'Dilanjutkan'); return {paused:D.paused,detail:(args.member||member.name)+(args.paused?' dijeda':' dilanjutkan')}; }
  if (op==='replace_state') { const st=args.state||{}; for(const k of ['project','pages','artboards','elements','tokens','components','assets','paused']) if(st[k]!==undefined) D[k]=clone(st[k]); this._activity(member,op,null,'Undo/redo'); return {detail:'state dipulihkan'}; }
  if (op==='reorder_element') { const i=D.elements.findIndex(e=>e.id===args.id); if(i<0) throw Error('Elemen tidak ditemukan'); this._checkLocks(member,[D.elements[i]]); const [el]=D.elements.splice(i,1); if(args.dir==='front'||args.dir==='forward') D.elements.push(el); else D.elements.unshift(el); this._activity(member,op,el.id,el.name); return {element:clone(el),detail:el.name}; }

  switch (op) {
  case 'create_page': {
   const name = str(args.name, 200) || 'Halaman ' + (D.pages.length + 1);
   const page = {id:args.id && /^[\w-]{1,80}$/.test(args.id) ? String(args.id) : uid('page'), name};
   if (D.pages.some(p => p.id === page.id)) throw Error('ID halaman sudah dipakai: ' + page.id);
   D.pages.push(page);
   if (args.projectName) D.project.name = str(args.projectName, 200);
   this._cursor(member, op, 0, 0); this._activity(member, op, page.id, name);
   return {page:clone(page), detail:name};
  }
  case 'create_artboard': {
   let pageId = args.pageId || args.page || null;
   if (!pageId) {
    if (!D.pages.length) D.pages.push({id:uid('page'), name:'Halaman 1'});
    pageId = D.pages[D.pages.length - 1].id;
   }
   if (!D.pages.some(p => p.id === pageId)) throw Error('Halaman tidak ditemukan: ' + pageId);
   const kind = str(args.kind || args.device || 'desktop', 40).toLowerCase() || 'desktop';
   const preset = PRESETS[kind] || PRESETS.desktop;
   const right = D.artboards.reduce((m, a) => Math.max(m, a.x + a.w), -80);
   const artboard = {
    id:args.id && /^[\w-]{1,80}$/.test(args.id) ? String(args.id) : uid('ab'),
    pageId, name:str(args.name, 200) || (kind.charAt(0).toUpperCase() + kind.slice(1) + ' ' + (D.artboards.length + 1)),
    kind, x:num(args.x, right + 80), y:num(args.y, 0),
    w:num(args.w ?? args.width, preset.w, 50, 20000), h:num(args.h ?? args.height, preset.h, 50, 20000),
    bg:args.bg ? cssVal(args.bg) : (args.background ? cssVal(args.background) : '#ffffff'),
    owner:member.name
   };
   if (D.artboards.some(a => a.id === artboard.id)) throw Error('ID artboard sudah dipakai: ' + artboard.id);
   D.artboards.push(artboard);
   this._cursor(member, op, artboard.x + artboard.w / 2, artboard.y + 40,artboard.id);
   this._activity(member, op, artboard.id, artboard.name + ' (' + artboard.w + 'x' + artboard.h + ')');
   return {artboard:clone(artboard), detail:artboard.name};
  }
  case 'create_frame': case 'create_text': case 'create_shape': case 'create_image': {
   const kind = op.slice(7);
   const defaults = {
    frame:{name:'Frame', w:320, h:200, style:{fill:'#ffffff', radius:12, border:'#e2e8f0', borderWidth:1}},
    text:{name:'Teks', w:280, h:36, text:'Teks', style:{color:'#0f172a', fontSize:16, fontFamily:D.tokens.typography.fontFamily, fontWeight:400}},
    shape:{name:'Shape', w:160, h:120, shape:'rectangle', style:{fill:D.tokens.colors.primary, radius:12}},
    image:{name:'Gambar', w:320, h:220, style:{radius:12}}
   }[kind];
   if (kind === 'shape' && args.shape === 'line') { defaults.h = 2; defaults.style.radius = 0; }
   if (kind === 'image' && !(args.src || args.url)) throw Error('design_create_image memerlukan src (URL/data URI/path aset).');
   if (kind === 'image' && /^\s*javascript:/i.test(String(args.src || args.url))) throw Error('src gambar tidak aman.');
   const {el} = this._newElement(member, kind, args, defaults);
   if (kind === 'image') D.assets.push({id:uid('asset'), name:el.name, src:el.src, owner:member.name, at:now()});
   this._cursorAtElement(member, op, el);
   this._activity(member, op, el.id, el.name);
   return {element:clone(el), detail:el.name};
  }
  case 'create_component': {
   // Instansiasi komponen yang sudah ada ke artboard.
   if (args.componentId && args.artboardId && !args.elementId) {
    const comp = D.components.find(c => c.id === args.componentId);
    if (!comp) throw Error('Komponen tidak ditemukan: ' + args.componentId);
    const src = comp.element || {};
    const {el} = this._newElement(member, src.type || 'frame',
     {...args, name:args.name || comp.name, text:args.text ?? src.text, style:{...(src.style || {}), ...(args.style || {})},
      w:args.w ?? src.w, h:args.h ?? src.h, shape:src.shape, src:src.src, tokenRefs:src.tokenRefs},
     {name:comp.name, w:src.w || 200, h:src.h || 80, style:{}});
    el.componentId = comp.id;
    this._cursorAtElement(member, op, el);
    this._activity(member, op, el.id, 'Instans ' + comp.name);
    return {element:clone(el), component:clone(comp), detail:comp.name};
   }
   let elementSnap, sourceEl = null;
   if (args.elementId || args.id && D.elements.some(e => e.id === args.id)) {
    sourceEl = this._element(args.elementId || args.id);
    this._checkLocks(member, [sourceEl]);
    elementSnap = clone(sourceEl);
   } else {
    const {style, tokenRefs} = this._resolveStyle(args.style || {fill:'#ffffff', radius:12, border:'#e2e8f0', borderWidth:1}, args.tokenRefs);
    elementSnap = {id:uid('el'), artboardId:args.artboardId || null, parentId:null, type:args.type || 'frame',
     name:str(args.name, 200) || 'Komponen', x:0, y:0, w:num(args.w, 240, 1, 20000), h:num(args.h, 96, 1, 20000),
     text:str(args.text, 5000), style:this._cleanStyle(style), layout:args.layout ? this._cleanLayout(args.layout) : null,
     prototype:{target:null}, componentId:null, tokenRefs, owner:member.name, updatedAt:now()};
    if (args.artboardId) { // sekalian tempatkan di kanvas
     const placed = this._newElement(member, elementSnap.type, {...args, style:elementSnap.style, tokenRefs}, {name:elementSnap.name, w:elementSnap.w, h:elementSnap.h, style:{}});
     sourceEl = placed.el; elementSnap = clone(sourceEl);
    }
   }
   const comp = {id:uid('comp'), name:str(args.name, 200) || elementSnap.name || 'Komponen', variant:str(args.variant, 100) || 'default', element:elementSnap};
   elementSnap.componentId = comp.id;
   D.components.push(comp);
   if (sourceEl) { sourceEl.componentId = comp.id; this._touch(member, sourceEl); this._cursorAtElement(member, op, sourceEl); }
   else this._cursor(member, op, 0, 0);
   this._activity(member, op, comp.id, comp.name + ' (' + comp.variant + ')');
   return {component:clone(comp), element:sourceEl ? clone(sourceEl) : null, detail:comp.name};
  }
  case 'update_element': case 'move_element': case 'resize_element': case 'set_layout': case 'set_style': {
   const el = this._element(args.elementId || args.id);
   this._checkLocks(member, [el]);
   if (op === 'move_element') {
    const from = {x:el.x, y:el.y};
    el.x = args.dx != null ? el.x + num(args.dx, 0) : num(args.x, el.x);
    el.y = args.dy != null ? el.y + num(args.dy, 0) : num(args.y, el.y);
    // A group is only a frame around its parts: moving it moves them too.
    if (el.type === 'group') { const parts = this._descendants(el.id); this._checkLocks(member, parts); for (const c of parts) { c.x += el.x - from.x; c.y += el.y - from.y; this._touch(member, c); } }
   } else if (op === 'resize_element') {
    el.w = num(args.w ?? args.width, el.w, 1, 20000);
    el.h = num(args.h ?? args.height, el.h, 1, 20000);
    if (args.x != null) el.x = num(args.x, el.x);
    if (args.y != null) el.y = num(args.y, el.y);
   } else if (op === 'set_style') {
    const {style, tokenRefs} = this._resolveStyle(args.style || args, args.tokenRefs);
    el.style = this._cleanStyle({...el.style, ...style});
    el.tokenRefs = {...(el.tokenRefs || {}), ...tokenRefs};
   } else if (op === 'set_layout') {
    el.layout = {...(el.layout || {}), ...this._cleanLayout(args.layout || args)};
    if (args.apply !== false && el.layout.direction && el.layout.direction !== 'none') {this._checkLocks(member,this._descendants(el.id));this._reflow(el);}
   } else {
    const patch = args.patch && typeof args.patch === 'object' ? {...args, ...args.patch} : args;
    if(patch.rotation!=null)el.rotation=num(patch.rotation,el.rotation||0,-360,360); if (patch.name != null) el.name = str(patch.name, 200);
    if (patch.text != null) el.text = str(patch.text, 5000);
    if (patch.x != null) el.x = num(patch.x, el.x);
    if (patch.y != null) el.y = num(patch.y, el.y);
    if (patch.w != null || patch.width != null) el.w = num(patch.w ?? patch.width, el.w, 1, 20000);
    if (patch.h != null || patch.height != null) el.h = num(patch.h ?? patch.height, el.h, 1, 20000);
    if (patch.src != null || patch.url != null) { const src = str(patch.src ?? patch.url, 1500000); if (/^\s*javascript:/i.test(src)) throw Error('src gambar tidak aman.'); el.src = src; }
    if (patch.shape && ['rectangle','ellipse','line'].includes(patch.shape)) el.shape = patch.shape;
    if (patch.style || patch.tokenRefs) {
     const {style, tokenRefs} = this._resolveStyle(patch.style || {}, patch.tokenRefs);
     el.style = this._cleanStyle({...el.style, ...style});
     el.tokenRefs = {...(el.tokenRefs || {}), ...tokenRefs};
    }
    if (patch.layout) el.layout = {...(el.layout || {}), ...this._cleanLayout(patch.layout)};
    if (patch.prototype || patch.target !== undefined) el.prototype = {target:(patch.prototype && patch.prototype.target) ?? patch.target ?? null};
    if (patch.parentId !== undefined) {
     if (patch.parentId) { const p = this._element(patch.parentId); if (p.artboardId !== el.artboardId) throw Error('Parent berada di artboard lain.'); if (patch.parentId === el.id || this._descendants(el.id).some(d => d.id === patch.parentId)) throw Error('Parent melingkar.'); }
     el.parentId = patch.parentId || null;
    }
    if (patch.artboardId && patch.artboardId !== el.artboardId) { this._artboard(patch.artboardId); el.artboardId = patch.artboardId; el.parentId = null; }
   }
   this._touch(member, el);
   this._cursorAtElement(member, op, el);
   this._activity(member, op, el.id, el.name);
   return {element:clone(el), detail:el.name};
  }
  case 'delete_element': {
   const id = args.elementId || args.id;
   const artboard = D.artboards.find(a => a.id === id);
   if (artboard && !D.elements.some(e => e.id === id)) {
    const els = D.elements.filter(e => e.artboardId === id);
    this._checkLocks(member, els);
    D.elements = D.elements.filter(e => e.artboardId !== id);
    D.artboards = D.artboards.filter(a => a.id !== id);
    this._cursor(member, op, artboard.x, artboard.y);
    this._activity(member, op, id, 'Artboard ' + artboard.name);
    return {deleted:[id, ...els.map(e => e.id)], detail:artboard.name};
   }
   const el = this._element(id);
   const tree = [el, ...this._descendants(id)];
   this._checkLocks(member, tree);
   const ids = new Set(tree.map(e => e.id));
   D.elements = D.elements.filter(e => !ids.has(e.id));
   this._cursorAtElement(member, op, el);
   this._activity(member, op, id, el.name);
   return {deleted:[...ids], detail:el.name};
  }
  case 'duplicate_element': {
   const el = this._element(args.elementId || args.id);
   const tree = [el, ...this._descendants(el.id)];
   const idMap = new Map(tree.map(e => [e.id, uid('el')]));
   const dx = num(args.dx, 24), dy = num(args.dy, 24);
   const copies = tree.map(e => {
    const c = clone(e);
    c.id = idMap.get(e.id);
    c.parentId = e.parentId && idMap.has(e.parentId) ? idMap.get(e.parentId) : e.parentId;
    if (e.id === el.id) { c.x += dx; c.y += dy; c.name = str(args.name, 200) || (e.name + ' salinan'); }
    c.owner = member.name; c.updatedAt = now();
    return c;
   });
   D.elements.push(...copies);
   this._lock(member, copies);
   this._cursorAtElement(member, op, copies[0]);
   this._activity(member, op, copies[0].id, copies[0].name);
   return {element:clone(copies[0]), elements:clone(copies), detail:copies[0].name};
  }
  case 'group_elements': {
   const ids = Array.isArray(args.elementIds) ? args.elementIds : (Array.isArray(args.ids) ? args.ids : []);
   if (ids.length < 2) throw Error('design_group_elements memerlukan minimal 2 elementIds.');
   const els = ids.map(id => this._element(id));
   if (new Set(els.map(e => e.artboardId)).size > 1) throw Error('Elemen grup harus satu artboard.');
   this._checkLocks(member, els);
   const x = Math.min(...els.map(e => e.x)), y = Math.min(...els.map(e => e.y));
   const w = Math.max(...els.map(e => e.x + e.w)) - x, h = Math.max(...els.map(e => e.y + e.h)) - y;
   const groupId=args.id&&/^[\w-]{1,80}$/.test(args.id)?args.id:uid('el');if(D.elements.some(e=>e.id===groupId))throw Error('Group ID already used'); const group = {id:groupId, artboardId:els[0].artboardId, parentId:els[0].parentId || null, type:'group',
    name:str(args.name, 200) || 'Grup', x, y, w, h, text:'', style:{}, layout:null,
    prototype:{target:null}, componentId:null, tokenRefs:{}, owner:member.name, updatedAt:now(), lockedBy:null, lockExpiresAt:null};
   D.elements.push(group);
   for (const e of els) { e.parentId = group.id; e.updatedAt = now(); }
   this._lock(member, [group, ...els]);
   this._cursorAtElement(member, op, group);
   this._activity(member, op, group.id, group.name + ' (' + els.length + ' elemen)');
   return {element:clone(group), group:clone(group), detail:group.name};
  }
  case 'ungroup_elements': {
   if(Array.isArray(args.ids)){const freed=[];for(const id of args.ids)freed.push(...this._dispatch(member,'ungroup_elements',{id}).ungrouped);return {ungrouped:freed,detail:'Groups removed'};} const id = args.elementId || args.groupId || args.id || (Array.isArray(args.elementIds) && args.elementIds[0]);
   let group = D.elements.find(e => e.id === id);
   if (group && group.type !== 'group' && group.parentId) group = D.elements.find(e => e.id === group.parentId);
   if (!group || group.type !== 'group') throw Error('Grup tidak ditemukan: ' + id);
   const children = D.elements.filter(e => e.parentId === group.id);
   this._checkLocks(member, [group, ...children]);
   for (const c of children) { c.parentId = group.parentId || null; c.updatedAt = now(); }
   D.elements = D.elements.filter(e => e.id !== group.id);
   this._lock(member, children);
   this._cursorAtElement(member, op, group);
   this._activity(member, op, group.id, group.name);
   return {ungrouped:children.map(c => c.id), detail:group.name};
  }
  case 'create_design_token': {
   let category = args.category, name = args.name, value = args.value;
   const tokenPath = args.path || args.token;
   if (tokenPath && typeof tokenPath === 'string') { const [c, ...rest] = tokenPath.split('.'); category = category || c; name = name || rest.join('.'); }
   if (!category && !name) { // bentuk {colors:{primary:'#...'}} 
    for (const c of TOKEN_CATEGORIES) if (args[c] && typeof args[c] === 'object') { const entries = Object.entries(args[c]); if (entries.length) { category = c; [name, value] = entries[0]; } break; }
   }
   if (!TOKEN_CATEGORIES.includes(category)) throw Error('Kategori token harus salah satu: ' + TOKEN_CATEGORIES.join(', '));
   if (!name || !/^[\w-]{1,60}$/.test(String(name))) throw Error('Nama token tidak valid.');
   if (value == null || (typeof value === 'object' && Array.isArray(value))) throw Error('design_create_design_token memerlukan value.');
   if (typeof value === 'string') value = cssVal(value);
   if (typeof value === 'number' && !Number.isFinite(value)) throw Error('Nilai token tidak valid.');
   D.tokens[category][name] = value;
   const full = category + '.' + name;
   const updated = [];
   const applyTo = el => {
    let changed = false;
    for (const [prop, ref] of Object.entries(el.tokenRefs || {})) if (ref === full) {
     el.style = el.style || {};
     el.style[prop] = (value && typeof value === 'object') ? (prop in value ? value[prop] : el.style[prop]) : value;
     changed = true;
    }
    if (changed) { el.style = this._cleanStyle(el.style); el.updatedAt = now(); }
    return changed;
   };
   for (const el of D.elements) if (applyTo(el)) updated.push(el.id);
   for (const comp of D.components) if (comp.element) applyTo(comp.element);
   this._cursor(member, op, 0, 0);
   this._activity(member, op, full, full + ' = ' + JSON.stringify(value) + ' (' + updated.length + ' elemen diperbarui)');
   return {token:{path:full, category, name, value}, updatedElements:updated, detail:full};
  }
  case 'get_canvas_state': {
   this._cursor(member, op, num(args.x, 0), num(args.y, 0));
   this._activity(member, op, null, 'Melihat kanvas');
   const s = this.state();
   const comments = s.comments.filter(x => !x.resolved);
   if (args.summary) return {summary:{project:s.project, pages:s.pages, artboards:s.artboards.map(a => ({id:a.id, name:a.name, kind:a.kind, x:a.x, y:a.y, w:a.w, h:a.h, owner:a.owner, elements:s.elements.filter(e => e.artboardId === a.id).length})),
    elements:s.elements.map(e => ({id:e.id, artboardId:e.artboardId, parentId:e.parentId, type:e.type, name:e.name, x:e.x, y:e.y, w:e.w, h:e.h, owner:e.owner, lockedBy:e.lockedBy})),
    tokens:s.tokens, comments, components:s.components.map(c => ({id:c.id, name:c.name, variant:c.variant})),
    cursors:s.cursors, activity:s.activity.slice(-20)}};
   return {state:s};
  }
  case 'inspect_element': {
   const el = this._element(args.elementId || args.id);
   this._cursorAtElement(member, op, el);
   this._activity(member, op, el.id, el.name);
   return {element:clone(el), children:clone(D.elements.filter(e => e.parentId === el.id)),
    artboard:clone(D.artboards.find(a => a.id === el.artboardId) || null)};
  }
  case 'capture_artboard': {
   const artboard = this._artboard(args.artboardId || args.id || (D.artboards[0] && D.artboards[0].id));
   const svg = this._svg(artboard);
   this._cursor(member, op, artboard.x + artboard.w / 2, artboard.y + artboard.h / 2);
   this._activity(member, op, artboard.id, artboard.name);
   return {artboard:clone(artboard), format:'svg', svg,
    dataUri:'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64'),
    png:null, note:'PNG dirender renderer dari SVG ini; gateway menghasilkan SVG vektor dari elemen nyata.'};
  }
  case 'export_design': {
   const out = this._export(args);
   this._cursor(member, op, 0, 0);
   this._activity(member, op, null, Object.keys(out.files).join(', '));
   return {...out, detail:Object.keys(out.files).length + ' file'};
  }
  case 'undo': case 'redo': {
   if (op === 'undo') {
    const entry = D.history.pop();
    if (!entry || !entry.snapshot) throw Error('Tidak ada perubahan yang bisa di-undo.');
    this._redo.push({label:entry.label, snapshot:this._snapshot()});
    this._restore(entry.snapshot);
    this._cursor(member, op, 0, 0);
    this._activity(member, op, null, entry.label);
    return {undone:entry.label, counts:this._counts()};
   }
   const entry = this._redo.pop();
   if (!entry) throw Error('Tidak ada perubahan yang bisa di-redo.');
   D.history.push({id:uid('hist'), at:now(), member:member.name, op:'redo', label:'Redo: ' + entry.label, snapshot:this._snapshot()});
   D.history = D.history.slice(-50);
   this._restore(entry.snapshot);
   this._cursor(member, op, 0, 0);
   this._activity(member, op, null, entry.label);
   return {redone:entry.label, counts:this._counts()};
  }
  default: throw Error('Operasi desain tidak dikenal: ' + op);
  }
 }
 _counts(){ const D = this.data; return {pages:D.pages.length, artboards:D.artboards.length, elements:D.elements.length, components:D.components.length}; }
 _reflow(parent){
  const children = this.data.elements.filter(e => e.parentId === parent.id);
  if (!children.length) return;
  const l = parent.layout, pad = l.padding ?? 16, gap = l.gap ?? 8;
  let cx = parent.x + pad, cy = parent.y + pad, rowH = 0;
  for (const c of children) {
   if (l.direction === 'row') {
    if (l.wrap && cx + c.w > parent.x + parent.w - pad && cx > parent.x + pad) { cx = parent.x + pad; cy += rowH + gap; rowH = 0; }
    c.x = cx; c.y = l.align === 'center' ? parent.y + (parent.h - c.h) / 2 : cy;
    cx += c.w + gap; rowH = Math.max(rowH, c.h);
   } else {
    c.x = l.align === 'center' ? parent.x + (parent.w - c.w) / 2 : parent.x + pad;
    c.y = cy; cy += c.h + gap;
   }
   c.updatedAt = now();
  }
 }

 // ---- Render SVG / ekspor kode dari elemen nyata ----
 _elsOf(artboardId){ return this.data.elements.filter(e => e.artboardId === artboardId); }
 _svg(artboard){
  const defs = [];
  const parts = ['<rect width="100%" height="100%" fill="' + escAttr(artboard.bg || '#ffffff') + '"/>'];
  for (const el of this._elsOf(artboard.id)) {
   if (el.type === 'group') continue;
   const s = el.style || {}; if(el.rotation)parts.push('<g transform="rotate('+el.rotation+' '+(el.x+el.w/2)+' '+(el.y+el.h/2)+')">');
   let fill = s.fill || 'none';
   if (s.gradient) {
    const colors = (typeof s.gradient==='object'?String(s.gradient.from)+' '+String(s.gradient.to):String(s.gradient)).match(/#[0-9a-f]{3,8}/gi) || ['#2563eb', '#38bdf8'];
    const gid = 'g-' + el.id.replace(/[^\w-]/g, '');
    // CSS angle: 0 points up, 90 to the right.
    const angle = typeof s.gradient==='object' ? num(s.gradient.angle,135,0,360) : (/(-?\d+)deg/.exec(s.gradient)||[])[1] ?? 135, rad = (angle - 90) * Math.PI / 180, gx = Math.cos(rad) / 2, gy = Math.sin(rad) / 2, r4 = v => Math.round(v * 1e4) / 1e4;
    defs.push('<linearGradient id="' + gid + '" x1="' + r4(.5 - gx) + '" y1="' + r4(.5 - gy) + '" x2="' + r4(.5 + gx) + '" y2="' + r4(.5 + gy) + '">' +
     colors.map((c, i) => '<stop offset="' + (colors.length === 1 ? 0 : i / (colors.length - 1)) + '" stop-color="' + c + '"/>').join('') + '</linearGradient>');
    fill = 'url(#' + gid + ')';
   }
   let op = s.opacity != null ? ' opacity="' + s.opacity + '"' : '';
   const shade = s.shadow && s.shadow !== 'none' ? /(-?[\d.]+)(?:px)?\s+(-?[\d.]+)(?:px)?\s+([\d.]+)(?:px)?(?:\s+-?[\d.]+(?:px)?)?\s+(rgba?\([^)]*\)|#[0-9a-f]{3,8})/i.exec(shadowCss(s.shadow)) : null;
   if (shade && el.type !== 'text' && el.shape !== 'line') {
    const sid = 's-' + el.id.replace(/[^\w-]/g, '');
    defs.push('<filter id="' + sid + '" x="-50%" y="-50%" width="200%" height="200%"><feDropShadow dx="' + shade[1] + '" dy="' + shade[2] + '" stdDeviation="' + Number(shade[3]) / 2 + '" flood-color="' + escAttr(shade[4]) + '"/></filter>');
    op += ' filter="url(#' + sid + ')"';
   }
   const stroke = s.border && !(s.borderWidth === 0) ? ' stroke="' + escAttr(s.border) + '" stroke-width="' + (s.borderWidth || 1) + '"' : '';
   if (el.type === 'image' && el.src) {
    parts.push('<image x="' + el.x + '" y="' + el.y + '" width="' + el.w + '" height="' + el.h + '" href="' + escAttr(el.src) + '" preserveAspectRatio="xMidYMid slice"' + op + '/>');
   } else if (el.type === 'shape' && el.shape === 'ellipse') {
    parts.push('<ellipse cx="' + (el.x + el.w / 2) + '" cy="' + (el.y + el.h / 2) + '" rx="' + el.w / 2 + '" ry="' + el.h / 2 + '" fill="' + escAttr(fill) + '"' + stroke + op + '/>');
   } else if (el.type === 'shape' && el.shape === 'line') {
    parts.push('<line x1="' + el.x + '" y1="' + (el.y + el.h / 2) + '" x2="' + (el.x + el.w) + '" y2="' + (el.y + el.h / 2) + '" stroke="' + escAttr(s.fill || '#0f172a') + '" stroke-width="' + Math.max(1, el.h) + '"' + op + '/>');
   } else if (el.type === 'text') {
    const fs2 = s.fontSize || 16;
    const lines = textMetrics(el).lines, step = fs2 * (s.lineHeight || LINE);
    const anchor = s.textAlign === 'center' ? 'middle' : s.textAlign === 'right' ? 'end' : 'start';
    const tx = anchor === 'middle' ? el.x + el.w / 2 : anchor === 'end' ? el.x + el.w : el.x;
    parts.push('<text x="' + tx + '" y="' + Math.round((el.y + step / 2 + fs2 * .35) * 100) / 100 + '" font-family="' + escAttr(s.fontFamily || 'Inter, Segoe UI, sans-serif') + '" font-size="' + fs2 +
     '" font-weight="' + (s.fontWeight || 400) + '" fill="' + escAttr(s.color || '#0f172a') + '" text-anchor="' + anchor + '"' + op + '>' +
     lines.map((ln, i) => '<tspan x="' + tx + '" dy="' + (i === 0 ? 0 : step) + '">' + esc(ln) + '</tspan>').join('') + '</text>');
   } else {
    parts.push('<rect x="' + el.x + '" y="' + el.y + '" width="' + el.w + '" height="' + el.h + '" rx="' + Math.min(s.radius || 0, el.w / 2, el.h / 2) + '" fill="' + escAttr(fill) + '"' + stroke + op + '/>');
   }
   if (labelled(el) && el.shape !== 'line') {
    const fs2 = s.fontSize || 16, step = fs2 * (s.lineHeight || LINE), lines = textMetrics(el).lines, tx = el.x + el.w / 2, ty = el.y + el.h / 2 - (lines.length - 1) * step / 2 + fs2 * .35;
    parts.push('<text x="' + tx + '" y="' + Math.round(ty * 100) / 100 + '" font-family="' + escAttr(s.fontFamily || 'Inter, Segoe UI, sans-serif') + '" font-size="' + fs2 + '" font-weight="' + (s.fontWeight || 400) + '" fill="' + escAttr(s.color || '#111827') + '" text-anchor="middle"' + (s.opacity != null ? ' opacity="' + s.opacity + '"' : '') + '>' +
     lines.map((ln, i) => '<tspan x="' + tx + '" dy="' + (i === 0 ? 0 : step) + '">' + esc(ln) + '</tspan>').join('') + '</text>');
   }
   if(el.rotation)parts.push('</g>');
  }
  return '<svg xmlns="http://www.w3.org/2000/svg" width="' + artboard.w + '" height="' + artboard.h + '" viewBox="0 0 ' + artboard.w + ' ' + artboard.h + '">' +
   (defs.length ? '<defs>' + defs.join('') + '</defs>' : '') + parts.join('') + '</svg>';
 }
 _cssFor(el){
  const s = el.style || {}, d = ['position:absolute', 'left:' + el.x + 'px', 'top:' + el.y + 'px', 'width:' + el.w + 'px', 'height:' + el.h + 'px', 'box-sizing:border-box'];
  if (s.gradient) d.push('background:' + gradientCss(s.gradient));
  else if (s.fill && el.type !== 'text') d.push('background:' + s.fill);
  if(el.rotation)d.push('transform:rotate('+el.rotation+'deg)'); if (s.color) d.push('color:' + s.color);
  if (s.fontSize) d.push('font-size:' + s.fontSize + 'px');
  if (s.fontFamily) d.push('font-family:' + s.fontFamily);
  if (s.fontWeight) d.push('font-weight:' + s.fontWeight);
  if (s.lineHeight || el.text) d.push('line-height:' + (s.lineHeight || LINE));
  if (s.textAlign) d.push('text-align:' + s.textAlign);
  if (el.type === 'shape' && el.shape === 'ellipse') d.push('border-radius:50%');
  else if (s.radius) d.push('border-radius:' + s.radius + 'px');
  if (s.border && s.borderWidth !== 0) d.push('border:' + (s.borderWidth || 1) + 'px solid ' + s.border);
  else if (el.type !== 'text') d.push('border:0');
  if (s.opacity != null) d.push('opacity:' + s.opacity);
  if (s.shadow && s.shadow !== 'none') d.push('box-shadow:' + shadowCss(s.shadow));
  if (el.type === 'image') d.push('object-fit:cover');
  if (el.type === 'text') d.push('margin:0', 'white-space:pre-wrap', 'overflow-wrap:anywhere');
  if (labelled(el)) d.push('display:flex', 'align-items:center', 'justify-content:center', 'text-align:center', 'padding:4px 10px', 'white-space:pre-wrap', 'overflow-wrap:anywhere');
  return d.join(';');
 }
 _tagFor(el){
  if (el.type === 'image') return 'img';
  if (el.type === 'text') { const fs2 = (el.style || {}).fontSize || 16; return fs2 >= 32 ? 'h1' : fs2 >= 24 ? 'h2' : fs2 >= 19 ? 'h3' : 'p'; }
  if (el.prototype && el.prototype.target) return 'a';
  if (/button|tombol|cta/i.test(el.name)) return 'button';
  return 'div';
 }
 _targetHref(target){
  if (!target) return null;
  const a = this.data.artboards.find(x => x.id === target || x.name === target);
  return a ? '#artboard-' + slug(a.name) + '-' + a.id.slice(-4) : (String(target).startsWith('#') ? target : null);
 }
 _export(args){
  const D = this.data;
  const boards = args.artboardId ? [this._artboard(args.artboardId)] : D.artboards;
  const files = {};
  // HTML + CSS + JS
  const css = ['*{box-sizing:border-box}body{margin:0;font-family:' + D.tokens.typography.fontFamily + ';background:#e8edf5;color:' + D.tokens.colors.text + '}',
   '.artboard{position:relative;margin:32px auto;overflow:hidden;box-shadow:' + D.tokens.shadows.md + '}'];
  const sections = [];
  for (const a of boards) {
   const els = this._elsOf(a.id).filter(e => e.type !== 'group');
   const inner = els.map(el => {
    const cls = 'el-' + el.id.replace(/[^\w-]/g, '');
    css.push('.' + cls + '{' + this._cssFor(el) + '}');
    const tag = this._tagFor(el);
    const href = this._targetHref(el.prototype && el.prototype.target);
    const proto = href ? ' data-prototype="' + escAttr(href) + '"' : '';
    if (tag === 'img') return '    <img class="' + cls + '" src="' + escAttr(el.src || '') + '" alt="' + escAttr(el.name) + '"' + proto + '>';
    const text = esc(el.text || '');
    if (tag === 'a') return '    <a class="' + cls + '" href="' + escAttr(href || '#') + '"' + proto + '>' + text + '</a>';
    return '    <' + tag + ' class="' + cls + '"' + proto + '>' + text + '</' + tag + '>';
   }).join('\n');
   sections.push('  <section class="artboard" id="artboard-' + slug(a.name) + '-' + a.id.slice(-4) + '" data-name="' + escAttr(a.name) +
    '" style="width:' + a.w + 'px;height:' + a.h + 'px;background:' + escAttr(a.bg || '#fff') + '">\n' + inner + '\n  </section>');
  }
  files['index.html'] = '<!doctype html>\n<html lang="id">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width,initial-scale=1">\n<title>' +
   esc(D.project.name) + ' — SYNERA Design Studio</title>\n<link rel="stylesheet" href="styles.css">\n</head>\n<body>\n' + sections.join('\n') +
   '\n<script src="app.js"></script>\n</body>\n</html>\n';
  files['styles.css'] = css.join('\n') + '\n';
  files['app.js'] = '// Dihasilkan SYNERA Design Studio dari elemen kanvas nyata.\n' +
   "document.querySelectorAll('[data-prototype]').forEach(function(el){\n  el.addEventListener('click',function(ev){\n    var target=document.querySelector(el.getAttribute('data-prototype'));\n    if(target){ev.preventDefault();target.scrollIntoView({behavior:'smooth',block:'start'});}\n  });\n});\n";
  // React .tsx per artboard
  for (const a of boards) {
   const name = pascal(a.name);
   const jsx = this._elsOf(a.id).filter(e => e.type !== 'group').map(el => {
    const styleObj = {};
    for (const part of this._cssFor(el).split(';')) {
     const i = part.indexOf(':'); if (i < 0) continue;
     const key = part.slice(0, i).trim().replace(/-([a-z])/g, (_, c) => c.toUpperCase());
     let val = part.slice(i + 1).trim();
     styleObj[key] = /^-?\d+(\.\d+)?px$/.test(val) && !['fontSize'].includes(key) ? Number(val.slice(0, -2)) : val;
     if (key === 'fontSize' && /px$/.test(val)) styleObj[key] = Number(val.slice(0, -2));
     if (key === 'opacity' || key === 'fontWeight' || key === 'lineHeight') { const n = Number(val); if (Number.isFinite(n)) styleObj[key] = n; }
    }
    const tag = this._tagFor(el);
    const style = 'style={' + JSON.stringify(styleObj) + '}';
    if (tag === 'img') return '      <img ' + style + ' src=' + JSON.stringify(el.src || '') + ' alt=' + JSON.stringify(el.name) + ' />';
    const text = String(el.text || '').replace(/\{/g, "{'{' }").replace(/\}/g, "{'}'}");
    const href = tag === 'a' ? ' href=' + JSON.stringify(this._targetHref(el.prototype && el.prototype.target) || '#') : '';
    return '      <' + tag + ' ' + style + href + '>' + text + '</' + tag + '>';
   }).join('\n');
   files['react/' + name + '.tsx'] = '// Dihasilkan SYNERA Design Studio dari artboard "' + a.name + '" (' + a.w + 'x' + a.h + ').\n' +
    'export default function ' + name + '() {\n  return (\n    <section style={{position:\'relative\',width:' + a.w + ',height:' + a.h +
    ',background:' + JSON.stringify(a.bg || '#ffffff') + ',overflow:\'hidden\',fontFamily:' + JSON.stringify(D.tokens.typography.fontFamily) + '}}>\n' + jsx + '\n    </section>\n  );\n}\n';
  }
  // Tailwind classes version
  const twSections = boards.map(a => {
   const inner = this._elsOf(a.id).filter(e => e.type !== 'group').map(el => {
    const s = el.style || {};
    const cls = ['absolute', 'left-[' + el.x + 'px]', 'top-[' + el.y + 'px]', 'w-[' + el.w + 'px]', 'h-[' + el.h + 'px]'];
    if (s.gradient) cls.push('bg-[' + gradientCss(s.gradient).replace(/\s+/g, '_') + ']');
    else if (s.fill && el.type !== 'text') cls.push('bg-[' + s.fill + ']');
    if (s.color) cls.push('text-[' + s.color + ']');
    if (s.fontSize) cls.push('text-[' + s.fontSize + 'px]');
    if (s.fontWeight) cls.push('font-[' + s.fontWeight + ']');
    if (el.type === 'shape' && el.shape === 'ellipse') cls.push('rounded-full');
    else if (s.radius) cls.push('rounded-[' + s.radius + 'px]');
    if (s.border && s.borderWidth !== 0) cls.push('border-[' + (s.borderWidth || 1) + 'px]', 'border-[' + s.border + ']');
    if (s.opacity != null) cls.push('opacity-[' + s.opacity + ']');
    if (labelled(el)) cls.push('flex', 'items-center', 'justify-center', 'text-center', 'px-[10px]', 'py-[4px]');
    if (s.shadow && s.shadow !== 'none') cls.push('shadow-[' + shadowCss(s.shadow).replace(/\s+/g, '_') + ']');
    if (el.type === 'image') cls.push('object-cover');
    const tag = this._tagFor(el);
    if (tag === 'img') return '    <img class="' + escAttr(cls.join(' ')) + '" src="' + escAttr(el.src || '') + '" alt="' + escAttr(el.name) + '">';
    const href = tag === 'a' ? ' href="' + escAttr(this._targetHref(el.prototype && el.prototype.target) || '#') + '"' : '';
    return '    <' + tag + ' class="' + escAttr(cls.join(' ')) + '"' + href + '>' + esc(el.text || '') + '</' + tag + '>';
   }).join('\n');
   return '  <section class="relative mx-auto my-8 overflow-hidden w-[' + a.w + 'px] h-[' + a.h + 'px] bg-[' + (a.bg || '#ffffff') + ']" data-name="' + escAttr(a.name) + '">\n' + inner + '\n  </section>';
  }).join('\n');
  files['tailwind.html'] = '<!doctype html>\n<html lang="id">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width,initial-scale=1">\n<title>' +
   esc(D.project.name) + ' — Tailwind</title>\n<script src="https://cdn.tailwindcss.com"></script>\n</head>\n<body class="bg-slate-200">\n' + twSections + '\n</body>\n</html>\n';
  files['tokens.json'] = JSON.stringify(D.tokens, null, 2) + '\n'; files['design.synera.json']=JSON.stringify({version:2,document:this._snapshot()},null,2)+'\n';
  for (const a of boards) files['artboards/' + slug(a.name) + '-' + a.id.slice(-4) + '.svg'] = this._svg(a) + '\n';

  const format = str(args.format, 40).toLowerCase();
  let selected = files;
  if (format) {
   const keep = {
    html:['index.html','styles.css','app.js'], css:['styles.css'], js:['app.js'], javascript:['app.js'],
    react:Object.keys(files).filter(f => f.endsWith('.tsx')), tsx:Object.keys(files).filter(f => f.endsWith('.tsx')),
    tailwind:['tailwind.html'], tokens:['tokens.json'], json:['tokens.json'],project:['design.synera.json'],
    svg:Object.keys(files).filter(f => f.endsWith('.svg')),
    png:Object.keys(files).filter(f => f.endsWith('.svg'))
   }[format];
   if (!keep) throw Error('Format ekspor tidak dikenal: ' + format + ' (html/react/tailwind/tokens/svg/png).');
   selected = {}; for (const k of keep) selected[k] = files[k];
  }
  const written = [];
  const outDir = args.outDir || args.outputDir || args.dir;
  if (outDir) {
   const root = path.resolve(String(outDir));
   for (const [rel, content] of Object.entries(selected)) {
    const dest = path.join(root, rel);
    if (!dest.startsWith(root + path.sep) && dest !== root) throw Error('Path ekspor keluar folder tujuan.');
    fs.mkdirSync(path.dirname(dest), {recursive:true});
    const tmp = dest + '.tmp-' + crypto.randomUUID().slice(0, 8);
    fs.writeFileSync(tmp, content); require('./atomic-replace').replaceFile(tmp, dest);
    written.push(dest);
   }
  }
  return {files:selected, written, format:format || 'all',
   note:format === 'png' ? 'Gateway menghasilkan SVG vektor; PNG dirender renderer dari SVG tersebut.' : undefined};
 }
}

module.exports = {DesignCanvas, DESIGN_OPS, READ_OPS, LABELS, PRESETS, DEFAULT_TOKENS, defaultState, normalizeState};
