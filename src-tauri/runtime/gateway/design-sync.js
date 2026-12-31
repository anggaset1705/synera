'use strict';
// 0.19.0: one design, one page of code, kept the same in both directions.
// An artboard is linked to an HTML page and a stylesheet. Elements are matched
// by data-synera-id. What both sides looked like when they last agreed is saved,
// so SYNERA knows which side changed, and never overwrites a change unasked.
const fs=require('fs/promises'),path=require('path'),{randomUUID}=require('crypto');
const P=require('./design-page'),R=require('./design-render');
const {safePath}=require('./workspace'),{atomicSave}=require('./persistent-task'),{replaceFile}=require('./atomic-replace');
const {roomKey,roomName}=require('./rooms');
const BOARD_ID='@board',GEO=['x','y','w','h'],MAX_ELEMENTS=600,KEEP=5;
const FAMILY='Inter,"Segoe UI",sans-serif';

// ---------- one way to write every value, so both sides can be compared ----------
const COLORS={transparent:'0,0,0,0',black:'0,0,0,1',white:'255,255,255,1',red:'255,0,0,1',green:'0,128,0,1',blue:'0,0,255,1',yellow:'255,255,0,1',orange:'255,165,0,1',purple:'128,0,128,1',pink:'255,192,203,1',gray:'128,128,128,1',grey:'128,128,128,1',silver:'192,192,192,1',navy:'0,0,128,1',teal:'0,128,128,1',maroon:'128,0,0,1',lime:'0,255,0,1',aqua:'0,255,255,1',cyan:'0,255,255,1',magenta:'255,0,255,1',fuchsia:'255,0,255,1',olive:'128,128,0,1',gold:'255,215,0,1',brown:'165,42,42,1',beige:'245,245,220,1',ivory:'255,255,240,1',crimson:'220,20,60,1',coral:'255,127,80,1',tomato:'255,99,71,1',salmon:'250,128,114,1',indigo:'75,0,130,1',violet:'238,130,238,1',whitesmoke:'245,245,245,1',lightgray:'211,211,211,1',lightgrey:'211,211,211,1',darkgray:'169,169,169,1',darkgrey:'169,169,169,1',slategray:'112,128,144,1',royalblue:'65,105,225,1',skyblue:'135,206,235,1',turquoise:'64,224,208,1',khaki:'240,230,140,1',lavender:'230,230,250,1'};
const two=v=>Math.round(v*100)/100,px=v=>two(parseFloat(v)||0);
function color(v){
 const s=String(v??'').trim().toLowerCase();if(COLORS[s])return COLORS[s];
 let m=/^#([0-9a-f]{3,8})$/.exec(s);
 if(m&&[3,4,6,8].includes(m[1].length)){const h=m[1].length<5?[...m[1]].map(c=>c+c).join(''):m[1],n=[0,2,4].map(i=>parseInt(h.slice(i,i+2),16));return n.join()+','+(h.length===8?two(parseInt(h.slice(6),16)/255):1);}
 m=/^(rgb|hsl)a?\(([^)]*)\)$/.exec(s);if(!m)return null;
 const p=m[2].split(/[\s,/]+/).filter(Boolean),a=p[3]==null?1:two(p[3].endsWith('%')?parseFloat(p[3])/100:parseFloat(p[3]));if(p.length<3||p.length>4||p.some(x=>!Number.isFinite(parseFloat(x))))return null;
 if(m[1]==='rgb')return p.slice(0,3).map(x=>Math.round(x.endsWith('%')?parseFloat(x)*2.55:parseFloat(x))).join()+','+a;
 const h=((parseFloat(p[0])%360)+360)%360,sat=parseFloat(p[1])/100,l=parseFloat(p[2])/100,f=n=>{const k=(n+h/30)%12;return Math.round(255*(l-sat*Math.min(l,1-l)*Math.max(-1,Math.min(k-3,9-k,1))));};
 return [f(0),f(8),f(4)].join()+','+a;
}
const isClear=c=>/,0$/.test(c||'')&&c.split(',')[3]==='0';
function colorCss(c){const [r,g,b,a]=c.split(',').map(Number);return a===1?'#'+[r,g,b].map(x=>x.toString(16).padStart(2,'0')).join(''):a===0?'transparent':'rgba('+[r,g,b,a].join(', ')+')';}
const split=(s,sep)=>{const out=[];let d=0,at=0;for(let i=0;i<s.length;i++){if(s[i]==='(')d++;else if(s[i]===')')d--;else if(s[i]===sep&&!d){out.push(s.slice(at,i));at=i+1;}}out.push(s.slice(at));return out.map(x=>x.trim()).filter(Boolean);};
const COLOR_RE=/#[0-9a-f]{3,8}\b|(?:rgb|hsl)a?\([^)]*\)|\b[a-z]+\b/gi;
function gradient(v){
 const m=/^(?:repeating-)?(linear|radial|conic)-gradient\(([\s\S]*)\)$/i.exec(String(v||'').trim());if(!m)return null;
 let parts=split(m[2],',').map(x=>x.replace(COLOR_RE,c=>{const k=color(c);return k?'['+k+']':c.toLowerCase();}).replace(/\s+/g,' '));
 const DIR={'to top':'0deg','to right':'90deg','to bottom':'180deg','to left':'270deg'};
 if(m[1].toLowerCase()==='linear'){if(!/^(?:-?[\d.]+(?:deg|turn|rad)|to )/.test(parts[0]))parts=['180deg',...parts];parts[0]=DIR[parts[0]]||parts[0];}
 parts=parts.map((x,i)=>i===1||i===parts.length-1?x.replace(i===1?/ 0%$/:/ 100%$/,''):x);
 return m[1].toLowerCase()+':'+parts.join('|');
}
function shadow(v){
 const s=String(v||'').trim();if(!s||s==='none')return 'none';
 const out=split(s,',').map(one=>{let c=null;const inset=/\binset\b/.test(one);const rest=one.replace(/\binset\b/,'').replace(COLOR_RE,x=>{const k=color(x);if(k&&!c){c=k;return ' ';}return x;}).trim().split(/\s+/);if(rest.length<2||rest.length>4||rest.some(x=>!/^-?[\d.]+(?:px)?$/.test(x)))return null;const n=rest.map(px);while(n.length<4)n.push(0);return (inset?'inset ':'')+n.join(' ')+' '+(c||'0,0,0,1');});
 if(out.some(x=>x===null))return null;const seen=out.filter(x=>!x.endsWith(',0'));return seen.length?seen.join(' / '):'none';
}
const shadowBack=v=>{for(const k of ['sm','md','lg'])if(shadow(R.SHADOWS[k])===v)return k;return v==='none'?'none':v.split(' / ').map(one=>{const inset=one.startsWith('inset '),p=one.replace('inset ','').split(' ');return (inset?'inset ':'')+p.slice(0,4).map(x=>x+'px').join(' ')+' '+colorCss(p[4]);}).join(', ');};
const weight=v=>v==='bold'?700:v==='normal'||v==null||v===''?400:Number(v)||400;
const face=v=>String(v||'').split(',')[0].replace(/["']/g,'').trim().toLowerCase();
const same=(prop,a,b)=>{
 if(a===b)return true;if(a==null||b==null)return false;
 if(typeof a==='number'&&typeof b==='number')return Math.abs(a-b)<=(GEO.includes(prop)?.6:prop==='opacity'||prop==='lineHeight'?.011:.06);
 if(['color','fill','bg'].includes(prop)&&/^[\d,.]+$/.test(a)&&/^[\d,.]+$/.test(b)){const x=a.split(',').map(Number),y=b.split(',').map(Number);return x[3]===0&&y[3]===0||x.every((v,i)=>Math.abs(v-y[i])<=(i===3?.011:1));}
 return false;
};

// ---------- the design side ----------
const filled=el=>!['text','image','group'].includes(el.type);
const round=el=>el.shape==='ellipse'||el.type==='ellipse';
function imageKey(src){const s=String(src||''),m=/^data:([^;,]+)(;base64)?,([\s\S]*)$/.exec(s);return m?P.sha(m[2]?Buffer.from(m[3],'base64'):Buffer.from(decodeURIComponent(m[3]))).slice(0,24):s;}
function designProps(el,hrefFor=()=>null){
 const s=el.style||{},v={x:two(el.x),y:two(el.y),w:Math.max(1,two(el.w)),h:Math.max(1,two(el.h)),rotation:two(el.rotation||0)};
 v.opacity=s.opacity==null?1:two(s.opacity);v.radius=round(el)?'ellipse':two(s.radius||0);
 v.border=parseFloat(s.borderWidth)>0?two(s.borderWidth)+' '+color(s.border||'#9ca3af'):'none';v.shadow=shadow(R.shadowCss(s.shadow));
 if(filled(el))v.fill=s.gradient?gradient(R.gradientCss(s.gradient)):color(s.fill||'#e5e7eb');
 if(el.type==='image')v.src=imageKey(el.src);
 else{
  v.text=P.trimLines(el.text);
  if(el.type==='text'||el.text){v.color=color(s.color||'#111827');v.fontSize=two(parseFloat(s.fontSize)||16);v.fontWeight=weight(s.fontWeight);v.fontFamily=face(s.fontFamily||FAMILY);v.lineHeight=two(parseFloat(s.lineHeight)||R.LINE);if(!R.labelled(el))v.textAlign=s.textAlign||'left';}
 }
 if(el.prototype?.target){const href=hrefFor(el.prototype.target);if(href)v.link=href;}
 return v;
}
const CSS={
 x:v=>['left',v+'px'],y:v=>['top',v+'px'],w:v=>['width',v+'px'],h:v=>['height',v+'px'],rotation:v=>['transform',v?'rotate('+v+'deg)':'none'],
 opacity:v=>['opacity',String(v)],radius:v=>['border-radius',v==='ellipse'?'50%':v+'px'],shadow:(v,el)=>['box-shadow',R.shadowCss(el.style?.shadow)],
 border:(v,el)=>['border',v==='none'?'0':two(el.style.borderWidth)+'px solid '+(el.style.border||'#9ca3af')],
 fill:(v,el)=>['background',el.style?.gradient?R.gradientCss(el.style.gradient):el.style?.fill||'#e5e7eb'],
 color:(v,el)=>['color',el.style?.color||'#111827'],fontSize:v=>['font-size',v+'px'],fontWeight:v=>['font-weight',String(v)],fontFamily:(v,el)=>['font-family',el.style?.fontFamily||FAMILY],lineHeight:v=>['line-height',String(v)],textAlign:v=>['text-align',v]
};
const rule=id=>'['+P.ID+'="'+id+'"]',boardRule=id=>'['+P.BOARD+'="'+id+'"]';
function tagFor(el){
 if(el.type==='image')return 'img';if(el.prototype?.target)return 'a';
 if(el.type==='text'){const z=parseFloat(el.style?.fontSize)||16;return z>=32?'h1':z>=24?'h2':z>=19?'h3':'p';}
 return /button|tombol|cta/i.test(el.name||'')&&el.text?'button':'div';
}
function cssFor(el,props){
 const out={position:'absolute'};for(const [k,v] of Object.entries(props))if(CSS[k]&&v!=null){if(k==='rotation'&&!v||k==='opacity'&&v===1||k==='shadow'&&v==='none')continue;const [n,x]=CSS[k](v,el);out[n]=x;}
 if(R.labelled(el))Object.assign(out,{display:'flex','align-items':'center','justify-content':'center','text-align':'center',padding:'4px 10px'});
 if(el.type==='image')out['object-fit']='cover';return out;
}
function tagHtml(el,props,src){
 const tag=tagFor(el),id=' '+P.ID+'="'+P.escAttr(el.id)+'"';
 if(tag==='img')return '<img'+id+' src="'+P.escAttr(src)+'" alt="'+P.escAttr(el.name||'')+'">';
 return '<'+tag+id+(tag==='a'?' href="'+P.escAttr(props.link||'#')+'"':tag==='button'?' type="button"':'')+'>'+P.esc(el.text||'')+'</'+tag+'>';
}
// ---------- the code side ----------
function codeProps(page,node,m,pageMode,assets,els={}){
 const solid=x=>{const k=els[x.n];return !!k&&k.display!=='inline'&&(!isClear(color(k.bg))||k.image!=='none'||k.bs.some((s,i)=>s!=='none'&&px(k.bw[i])>0));};
 const v={},t=P.textOf(page,node,solid),pre=/^(?:pre|break-spaces)/.test(m.ws);
 v.opacity=two(m.opacity);const r=m.radius;v.radius=r.every(x=>x===r[0])?(r[0]==='50%'?'ellipse':/px$/.test(r[0])?px(r[0]):null):null;
 const flat=m.bw.every(x=>x===m.bw[0])&&m.bs.every(x=>x===m.bs[0])&&m.bc.every(x=>x===m.bc[0]);
 v.border=m.bs.every((x,i)=>x==='none'||px(m.bw[i])===0||isClear(color(m.bc[i])))?'none':flat?px(m.bw[0])+' '+color(m.bc[0]):null;v.shadow=shadow(m.shadow);
 v.fill=m.image&&m.image!=='none'?gradient(m.image):color(m.bg);
 if(node.tag==='img'){const src=P.attr(node,'src')||'';v.src=/^(?:data:|https?:)/i.test(src)?imageKey(src):assets.get(src)?.key??src;}
 if(t){v.text=P.textValue(t,pre);v.at=t.at;v.pre=pre;v.direct=t.direct;}
 v.color=color(m.color);v.fontSize=px(m.size);v.fontWeight=weight(m.weight);v.fontFamily=face(m.family);v.family=String(m.family).slice(0,300);
 v.lineHeight=m.line==='normal'?null:two(px(m.line)/(px(m.size)||1));v.textAlign={start:'left',end:'right','-webkit-center':'center',justify:'left'}[m.align]||m.align;
 const tr=/^matrix\(([^)]*)\)$/.exec(m.transform||''),n=tr?tr[1].split(',').map(Number):[1,0,0,1,0,0];v.rotation=two(Math.atan2(n[1],n[0])*180/Math.PI);
 if(m.abs&&!pageMode)[v.x,v.y,v.w,v.h]=m.box.map(two);
 if(node.tag==='a')v.link=P.attr(node,'href')||'#';
 v.box=m.box;v.pad=m.pad;v.shown=m.shown;return v;
}
const TEXT_PROPS=['color','fontSize','fontWeight','fontFamily'];
// Only what both sides really have is compared. Positions count only where the
// page places the element absolutely, as the design does.
function comparable(el,d,c){
 const out=['opacity','radius','border','shadow'];if('fill' in d)out.push('fill');if('src' in d&&'src' in c)out.push('src');
 if('text' in d&&c.text!=null&&(d.text||c.direct||'x' in c)){out.push('text');if(d.text&&c.text)out.push(...TEXT_PROPS);}
 if('x' in c){out.push(...GEO,'rotation');if(d.text&&c.text&&'lineHeight' in d&&c.lineHeight!=null)out.push('lineHeight',...('textAlign' in d?['textAlign']:[]));}
 if('link' in d&&'link' in c)out.push('link');
 return out.filter(p=>d[p]!=null&&c[p]!=null);
}
function toDesign(prop,c,el){
 if(GEO.includes(prop))return {[prop]:c};if(prop==='rotation')return {rotation:c};if(prop==='text')return {text:c};
 const style={};
 if(prop==='fill'){const g=/^linear:(-?[\d.]+)deg\|\[([^\]]+)\]\|\[([^\]]+)\]$/.exec(c);if(g)style.gradient={angle:((+g[1]%360)+360)%360,from:colorCss(g[2]),to:colorCss(g[3])};else if(/^\w+:/.test(c)){style.gradient=c.replace(/^(\w+):([\s\S]*)$/,(_,k,b)=>k+'-gradient('+b.split('|').join(', ').replace(/\[([^\]]+)\]/g,(_,x)=>colorCss(x))+')');}else{style.fill=colorCss(c);style.gradient='';}}
 else if(prop==='color')style.color=colorCss(c);
 else if(prop==='border'){if(c==='none')style.borderWidth=0;else{const [w,k]=c.split(' ');style.borderWidth=+w;style.border=colorCss(k);}}
 else if(prop==='shadow')style.shadow=shadowBack(c);
 else if(prop==='radius'){if(c==='ellipse')return el.type==='shape'?{shape:'ellipse'}:null;style.radius=c;if(round(el))return {shape:'rectangle',style};}
 else if(['opacity','fontSize','fontWeight','fontFamily','lineHeight','textAlign'].includes(prop))style[prop]=c;
 else return null;
 return {style};
}

class DesignSync{
 constructor({dir,canvasFor,rootFor,open,guard=()=>{},onChange=()=>{},log=()=>{}}){Object.assign(this,{dir,canvasFor,rootFor,open,guard,onChange,log});this.rooms=new Map();this.tails=new Map();this.active=new Map();this.looks=new WeakMap();}
 // ---------- saved links ----------
 file(room){return path.join(this.dir,roomKey(roomName(room))+'.json');}
 load(room){
  const k=roomKey(roomName(room));if(!this.rooms.has(k)){let v=null;try{v=JSON.parse(require('fs').readFileSync(this.file(room),'utf8'));}catch(e){if(e.code!=='ENOENT')throw Error('Data tautan desain dan kode tidak terbaca; file dibiarkan apa adanya.');}
   this.rooms.set(k,{schema:1,adopted:v?.adopted||null,links:Array.isArray(v?.links)?v.links.filter(l=>l&&typeof l.artboardId==='string'&&typeof l.page==='string'):[]});}
  return this.rooms.get(k);
 }
 save(room){atomicSave(this.file(room),this.load(room));}
 // Links of this project folder whose artboard still exists.
 links(room){const root=this.rootFor(room),all=this.load(room).links.filter(l=>l.root===root);if(!all.length)return all;const boards=new Set(this.canvasFor(room).state().artboards.map(a=>a.id));return all.filter(l=>boards.has(l.artboardId));}
 link(room,artboardId){const l=this.links(room).find(l=>l.artboardId===artboardId);if(!l)throw Error('Artboard ini belum punya halaman kode.');return l;}
 root(room){const r=this.rootFor(room);if(!r)throw Error('Pilih folder proyek ruang ini dahulu.');return r;}
 board(state,id){const b=state.artboards.find(a=>a.id===id);if(!b)throw Error('Artboard tidak ditemukan.');return b;}
 // One action at a time for a room; a failed one never blocks the next.
 run(room,label,fn){
  const k=roomKey(roomName(room)),prev=this.tails.get(k)||Promise.resolve();
  const next=prev.catch(()=>{}).then(async()=>{this.active.set(k,label);try{return await fn();}finally{this.active.delete(k);this.onChange(room);}});this.tails.set(k,next);next.catch(()=>{});return next;
 }
 busy(room){return this.active.get(roomKey(roomName(room)))||null;}
 async read(root,rel){const file=await safePath(root,rel),st=await fs.stat(file);if(!st.isFile())throw Error('Bukan file: '+rel);if(st.size>P.MAX_PAGE)throw Error(rel+' terlalu besar untuk disinkronkan.');const raw=await fs.readFile(file,'utf8');if(raw.includes('\ufffd'))throw Error(rel+' bukan teks UTF-8.');return raw;}
 async put(root,rel,data){const file=await safePath(root,rel,true),tmp=file+'.'+randomUUID()+'.tmp';try{await fs.writeFile(tmp,data,{flag:'wx'});replaceFile(tmp,file);}finally{await fs.rm(tmp,{force:true}).catch(()=>{});}}
 async mark(root,l){const one=async rel=>{if(!rel)return null;try{const s=await fs.stat(await safePath(root,rel));return Math.round(s.mtimeMs)+':'+s.size;}catch{return 'missing';}};return (await one(l.page))+'|'+(await one(l.css));}
 size(board){return {width:Math.max(320,Math.min(1920,Math.round(board.w))),height:Math.max(240,Math.min(1200,Math.round(board.h)))};}

 // ---------- compare ----------
 async measure(root,l,board,html,files={}){return P.show({root,rel:l.page,html,files,open:this.open,...this.size(board)});}
 async assets(root,l,page,files={}){
  const out=new Map(),dir=path.posix.dirname(l.page);
  for(const x of page.nodes){if(x.tag!=='img')continue;const src=P.attr(x,'src')||'';if(!src||/^(?:[a-z][\w+.-]*:|\/\/)/i.test(src)||out.has(src))continue;
   try{const rel=src.startsWith('/')?src.slice(1):path.posix.normalize(path.posix.join(dir,decodeURIComponent(src.split(/[?#]/)[0])));let b=files[rel];if(b==null){const file=await safePath(root,rel);if((await fs.stat(file)).size>1024*1024)continue;b=await fs.readFile(file);}out.set(src,{key:P.sha(b).slice(0,24),bytes:b,type:P.MIME[path.extname(rel).toLowerCase()]||''});}catch{}}
  return out;
 }
 hrefFor(room,l){return target=>{const to=this.links(room).find(x=>x.artboardId===target);return to?path.posix.relative(path.posix.dirname(l.page),to.page)||path.posix.basename(to.page):null;};}
 // What the page looks like now: mapped elements, and new ones on its board.
 async codeSide(root,l,board,html,files){
  const m=await this.measure(root,l,board,html,files),{page}=m,assets=await this.assets(root,l,page,files),els=new Map(),twice=new Set(),fresh=[],pageMode=l.mode!=='board';
  for(const x of page.nodes){const id=P.attr(x,P.ID);if(id==null||!m.els[x.n])continue;if(els.has(id)){twice.add(id);continue;}els.set(id,{node:x,...codeProps(page,x,m.els[x.n],pageMode,assets,m.els)});}
  const box=page.nodes.find(x=>P.attr(x,P.BOARD)!=null);
  if(box&&!pageMode)for(const x of box.children)if(P.attr(x,P.ID)==null&&m.els[x.n]?.shown&&!P.RAW.has(x.tag))fresh.push({node:x,...codeProps(page,x,m.els[x.n],false,assets,m.els),m:m.els[x.n]});
  const bx=box&&m.els[box.n],bodyBg=m.view.bodyImage!=='none'?gradient(m.view.bodyImage):isClear(color(m.view.body))?(isClear(color(m.view.html))?'255,255,255,1':color(m.view.html)):color(m.view.body);
  const own=bx&&(bx.image!=='none'?gradient(bx.image):color(bx.bg));
  return {page,els,twice,fresh,box,assets,board:{bg:own&&!isClear(own)?own:bodyBg,...(bx&&!pageMode?{w:two(bx.box[2]),h:two(bx.box[3])}:{})}};
 }
 compare(room,l,state,code){
  const board=this.board(state,l.artboardId),els=state.elements.filter(e=>e.artboardId===board.id&&e.type!=='group'),base=l.base||{},items=[],next={},href=this.hrefFor(room,l);let equal=0;
  const add=(id,name,prop,kind,d,c,more={})=>items.push({key:id+'|'+prop,id,name:String(name||id).slice(0,80),prop,kind,design:d??null,code:c??null,...more});
  const judge=(id,name,prop,d,c,more)=>{
   const old=base[id]?.[prop];(next[id]||={});
   if(same(prop,d,c)){next[id][prop]=[d,c];equal++;return;}
   if(old)next[id][prop]=old;else next[id][prop]=[d,c];
   const dMoved=!!old&&!same(prop,old[0],d),cMoved=!!old&&!same(prop,old[1],c);
   add(id,name,prop,dMoved&&cMoved?'conflict':dMoved?'toCode':cMoved?'toDesign':'known',d,c,more);
  };
  const b={bg:color(board.bg||'#ffffff'),w:two(board.w),h:two(board.h)};for(const p of ['bg','w','h'])if(code.board[p]!=null&&b[p]!=null)judge(BOARD_ID,board.name,p,b[p],code.board[p]);
  for(const el of els){
   const c=code.els.get(el.id),d=designProps(el,href);
   if(!c){if(base[el.id]){next[el.id]=base[el.id];add(el.id,el.name,'exists','goneCode','ada',null);}else add(el.id,el.name,'exists','newDesign','ada',null,{agent:l.mode!=='board'});continue;}
   if(code.twice.has(el.id)){add(el.id,el.name,'exists','twice','ada','ganda');if(base[el.id])next[el.id]=base[el.id];continue;}
   next[el.id]={};for(const p of comparable(el,d,c))judge(el.id,el.name,p,d[p],c[p],p==='text'&&!c.at?{agent:true}:p==='link'?{oneWay:true}:{});
  }
  const ids=new Set(state.elements.map(e=>e.id));
  for(const [id,c] of code.els)if(!ids.has(id)){if(base[id]){next[id]=base[id];add(id,c.text||id,'exists','goneDesign',null,'ada');}else add(id,c.text||id,'exists','newCode',null,'ada');}
  code.fresh.forEach(c=>add('#'+c.node.n,c.text||c.node.tag,'exists','newCode',null,'ada'));
  return {items,next,equal};
 }
 report(l,state,code,{items,next,equal}){
  l.base=next;l.report={at:new Date().toISOString(),revision:state.revision,mark:l.mark,equal,matched:[...code.els.keys()].filter(id=>state.elements.some(e=>e.id===id)).length,total:state.elements.filter(e=>e.artboardId===l.artboardId&&e.type!=='group').length,items:items.slice(0,400),more:Math.max(0,items.length-400),error:null};
 }
 async snapshot(room,l){
  const root=this.root(room),state=this.canvasFor(room).state(),board=this.board(state,l.artboardId),mark=await this.mark(root,l),html=await this.read(root,l.page),css=l.css?await this.read(root,l.css):'';
  return {root,state,board,mark,html,css,hash:P.sha(html)+P.sha(css)};
 }
 async check(room,artboardId){const l=this.link(room,artboardId);return this.run(room,'check',()=>this.checkNow(room,l));}
 async checkNow(room,l){
  try{const s=await this.snapshot(room,l),code=await this.codeSide(s.root,l,s.board,s.html),r=this.compare(room,l,s.state,code);l.mark=s.mark;this.report(l,s.state,code,r);this.save(room);return l.report;}
  catch(e){l.report={...(l.report||{items:[],equal:0,matched:0,total:0}),at:new Date().toISOString(),error:e.code==='ENOENT'?'File '+l.page+(l.css?' atau '+l.css:'')+' tidak ada lagi di folder proyek.':String(e.message||e),revision:null};this.save(room);throw Error(l.report.error);}
 }

 // ---------- make both sides the same ----------
 static side(item,direction,choices){
  if(choices)return choices[item.key]||null;const k=item.kind;
  if(k==='twice')return null;if(k==='newDesign')return direction==='code'?null:'design';if(k==='newCode')return direction==='design'?null:'code';
  if(k==='goneDesign'||k==='goneCode')return null;
  if(direction==='both')return k==='toCode'?'design':k==='toDesign'?'code':null;return direction;
 }
 async sync(room,artboardId,{direction='both',choices=null,by='owner'}={}){
  if(!['both','design','code'].includes(direction))throw Error('Arah sinkron tidak dikenal.');
  if(choices&&(typeof choices!=='object'||!Object.values(choices).every(v=>['design','code'].includes(v))))throw Error('Pilihan tidak valid.');
  const l=this.link(room,artboardId);return this.run(room,'sync',()=>this.syncNow(room,l,{direction,choices,by}));
 }
 async syncNow(room,l,{direction,choices,by}){
  this.guard(room);const s=await this.snapshot(room,l),canvas=this.canvasFor(room),code=await this.codeSide(s.root,l,s.board,s.html),first=this.compare(room,l,s.state,code);
  const byId=new Map(s.state.elements.map(e=>[e.id,e])),href=this.hrefFor(room,l),edits=[],css={},patches=new Map(),creates=[],deletes=[],drop=[],files={},skipped=[],did={toCode:0,toDesign:0},watch=[];let boardPatch=null;
  const cssOf=id=>css[id]||={};
  for(const it of first.items){
   const side=DesignSync.side(it,direction,choices);if(!side)continue;const c=it.id===BOARD_ID?null:code.els.get(it.id),el=byId.get(it.id);
   if(it.prop==='exists'){
    if(side==='design'&&el&&!c){if(l.mode!=='board'){skipped.push({...it,why:'agent'});continue;}await this.insert(s.root,l,code,el,designProps(el,href),s.state,edits,css,files);did.toCode++;watch.push(it);}
    else if(side==='design'&&!el&&c){if([...code.els.values()].some(x=>x!==c&&P.inTree(x.node.parent,y=>y===c.node))){skipped.push({...it,why:'children'});continue;}let a=c.node.start;while(a>0&&/[ \t]/.test(s.html[a-1]))a--;const lead=a===0||s.html[a-1]==='\n';let z=c.node.closeEnd;if(lead)z+=/^[ \t]*\r?\n/.exec(s.html.slice(z))?.[0].length||0;edits.push({start:lead?a:c.node.start,end:z,text:''});drop.push(it.id);did.toCode++;}
    else if(side==='code'&&el&&!c){deletes.push(it.id);did.toDesign++;}
    else if(side==='code'&&!el){const x=c||code.fresh.find(f=>'#'+f.node.n===it.id),made=x&&this.adopt(l,code,x,byId,creates);if(!made){skipped.push({...it,why:'agent'});continue;}if(made.id!==it.id)edits.push(P.setAttr(x.node,P.ID,made.id));creates.push(made);did.toDesign++;}
    continue;
   }
   if(it.id===BOARD_ID){
    if(side==='design'){const sel=l.mode==='board'?'@board':'@body';cssOf(sel)[it.prop==='bg'?'background':it.prop==='w'?'width':'height']=it.prop==='bg'?s.board.bg||'#ffffff':s.board[it.prop]+'px';did.toCode++;watch.push(it);}
    else if(it.prop==='bg'&&!/^[\d,.]+$/.test(it.code))skipped.push({...it,why:'agent'});else{(boardPatch||={})[it.prop]=it.prop==='bg'?colorCss(it.code):it.code;did.toDesign++;}
    continue;
   }
   if(side==='design'){
    if(it.prop==='text'){if(!c.at){skipped.push({...it,why:'agent'});continue;}edits.push({start:c.at[0],end:c.at[1],text:P.htmlText(el.text,c.pre)});
     // A box that gets its first label also needs how the design shows labels.
     if(!c.text&&'x' in c)for(const [n,v] of Object.entries(cssFor(el,designProps(el,href))))if(/^(?:display|align-items|justify-content|text-align|padding|color|font-|line-height)/.test(n))cssOf(it.id)[n]=v;}
    else if(it.prop==='link')edits.push(P.setAttr(c.node,'href',it.design));
    else if(it.prop==='src')edits.push(P.setAttr(c.node,'src',this.asset(l,el,files)));
    else{const [n,v]=CSS[it.prop](it.design,el);cssOf(it.id)[n]=v;}
    did.toCode++;watch.push(it);
   }else{
    let patch=null;if(it.prop==='src'){const a=code.assets.get(P.attr(c.node,'src'));if(a&&/^image\//.test(a.type))patch={src:'data:'+a.type.split(';')[0]+';base64,'+a.bytes.toString('base64')};else if(/^https?:/i.test(P.attr(c.node,'src')))patch={src:P.attr(c.node,'src')};}
    else patch=toDesign(it.prop,it.prop==='fontFamily'?c.family:it.code,el);
    if(it.prop==='text'&&!P.trimLines(el.text))patch.style=Object.assign({},...[...TEXT_PROPS,'lineHeight'].filter(k=>c[k]!=null).map(k=>toDesign(k,k==='fontFamily'?c.family:c[k],el).style));
    if(!patch){skipped.push({...it,why:'agent'});continue;}
    const p=patches.get(it.id)||{};patches.set(it.id,{...p,...patch,...(p.style||patch.style?{style:{...p.style,...patch.style}}:{})});did.toDesign++;
   }
  }
  let out=await this.compose(s,l,code,edits,css,drop,files,watch,false),final=code,stuck=[];
  if(out.html!==s.html||out.css!==s.css||Object.keys(files).length){
   const test=async o=>{const c=await this.codeSide(s.root,l,s.board,o.html,{...files,...(l.css||o.cssPath?{[l.css||o.cssPath]:o.css}:{})});const now=this.compare(room,{...l,base:{}},s.state,c).items;return {c,left:watch.filter(w=>now.some(i=>i.key===w.key&&i.kind!=='newCode'))};};
   let t=await test(out);
   if(t.left.some(w=>w.prop!=='text'&&w.prop!=='exists')){out=await this.compose(s,l,code,edits,css,drop,files,t.left,true);t=await test(out);}
   final=t.c;stuck=t.left;
  }
  // Nothing was written so far. Both sides must still be what was compared.
  this.guard(room);const now=await this.snapshot(room,l);
  if(now.hash!==s.hash||now.state.revision!==s.state.revision)throw Error('Desain atau kodenya baru saja berubah. Tidak ada yang ditimpa; periksa lagi.');
  const undo={at:new Date().toISOString(),files:[],ops:0,revision:null,base:JSON.stringify(l.base||{})};
  const write=async(rel,data,old)=>{await this.put(s.root,rel,data);undo.files.push({rel,before:old,after:P.sha(data)});};
  try{
   // An image file carries its content in its name, so an existing one is right.
   for(const [rel,data] of Object.entries(files))if(!await fs.lstat(path.join(s.root,rel)).catch(()=>null))await write(rel,data,null);
   if(out.css!==s.css)await write(l.css||out.cssPath,out.css,l.css?s.css:null);
   if(out.html!==s.html)await write(l.page,out.html,s.html);
   let rev=s.state.revision;const op=(name,args)=>{canvas.apply('user',name,{...args,expectedRevision:rev});rev=canvas.state().revision;undo.ops++;};
   try{
    if(patches.size)op('update_elements',{updates:[...patches].map(([id,patch])=>({id,patch}))});if(creates.length)op('create_elements',{elements:creates.map(e=>({...e,artboardId:l.artboardId}))});
    if(deletes.length)op('delete_elements',{ids:deletes});if(boardPatch)op('update_artboard',{id:l.artboardId,patch:boardPatch});
   }catch(e){while(undo.ops){canvas.apply('user','undo',{});undo.ops--;}throw e;}
   undo.revision=rev;
  }catch(e){for(const f of undo.files.reverse())await this.restore(s.root,f).catch(x=>this.log('design sync restore: '+x.message));throw e;}
  if(!l.css&&out.cssPath&&out.css!==s.css){l.css=out.cssPath;undo.newCss=true;}
  // After our own writes: measured again, and only what really agrees is equal.
  const state=canvas.state();if(creates.length||deletes.length)final=await this.codeSide(s.root,l,this.board(state,l.artboardId),out.html);
  for(const id of drop)delete l.base?.[id];for(const id of deletes)delete l.base?.[id];
  const wrote=undo.files.length||undo.ops,r=this.compare(room,l,state,final);l.mark=await this.mark(s.root,l);
  for(const i of r.items){if(stuck.some(w=>w.key===i.key))i.stuck=true;const k=skipped.find(x=>x.key===i.key);if(k)i.why=k.why;}
  this.report(l,state,final,r);const left=r.items.length;
  l.last={at:undo.at,by,direction:choices?'choice':direction,...did,toCode:did.toCode-stuck.length,stuck:stuck.length,skipped:skipped.length,left,files:undo.files.map(f=>f.rel)};
  if(wrote)l.undo=[...(l.undo||[]),undo].slice(-KEEP);this.save(room);return {...l.last,report:l.report};
 }
 // The new text of page and stylesheet. Rules go to SYNERA's own selector; one
 // that loses against the page's other rules is written again, stronger.
 async compose(s,l,code,edits,css,drop,files,watch,strong){
  const all=[...edits];let sheet=s.css;const need=new Set(watch.map(w=>w.id));let cssPath=l.css;
  const text=Object.entries(css).map(([id,values])=>{
   const c=code.els.get(id),st=c&&c.node.attrs.find(a=>a.name==='style');if(st){const r=P.setInline(st.value,values);if(r.changed)all.push(P.setAttr(c.node,'style',r.style));values=r.left;}
   return [id,values];
  }).filter(([,v])=>Object.keys(v).length);
  for(const id of drop)sheet=P.dropRules(sheet,k=>k.startsWith(P.key(rule(id))));
  for(const [id,values] of text){const sel=id==='@board'?boardRule(l.artboardId):id==='@body'?'body':rule(id);sheet=P.setRule(sheet,sel,values);if(strong&&need.has(id==='@board'||id==='@body'?BOARD_ID:id)&&id[0]!=='@')sheet=P.setRule(sheet,':root '+sel+sel+sel+sel,values);}
  if(!l.css&&sheet!==s.css){
   cssPath=await this.free(s.root,l.page.replace(/\.html?$/i,''),'.css');const head=code.page.nodes.find(x=>x.tag==='head'),at=head?head.closeStart:0;
   all.push({start:at,end:at,text:'<link rel="stylesheet" href="'+P.escAttr(path.posix.basename(cssPath))+'">\n'});
  }
  return {html:P.applyEdits(s.html,all),css:sheet,cssPath};
 }
 asset(l,el,files){
  const m=/^data:image\/(png|jpeg|webp|gif|svg\+xml);base64,([\s\S]*)$/i.exec(el.src||'');if(!m)return el.src||'';
  const bytes=Buffer.from(m[2],'base64'),kind=m[1].toLowerCase(),ext={jpeg:'jpg','svg+xml':'svg'}[kind]||kind,name='assets/'+String(el.id).replace(/[^\w-]/g,'')+'-'+P.sha(bytes).slice(0,8)+'.'+ext,rel=path.posix.join(path.posix.dirname(l.page),name);
  files[rel]=bytes;return name;
 }
 async insert(root,l,code,el,props,state,edits,css,files){
  const order=state.elements.filter(e=>e.artboardId===l.artboardId&&e.type!=='group'),after=order.slice(order.indexOf(el)+1).map(e=>code.els.get(e.id)).find(Boolean),box=code.box;if(!box)throw Error('Halaman tidak punya papan SYNERA lagi.');
  const src=el.type==='image'?this.asset(l,el,files):'';let at=after&&after.node.parent===box?after.node.start:box.closeStart;const html=code.page.src;while(at>0&&/[ \t]/.test(html[at-1]))at--;
  const eol=/\r\n/.test(html)?'\r\n':'\n';edits.push({start:at,end:at,text:(at>0&&html[at-1]!=='\n'?eol:'')+'    '+tagHtml(el,props,src)+eol});css[el.id]=cssFor(el,props);
 }
 // A tag found in the page becomes an editable element, with what was measured.
 adopt(l,code,c,byId,made){
  let [x,y,w,h]=c.box||[];const tag=c.node.tag;if(!(w>0&&h>0)||x<-20000||y<-20000)return null;
  const old=P.attr(c.node,P.ID),taken=id=>byId.has(id)||made.some(e=>e.id===id),id=old&&/^[\w-]{1,80}$/.test(old)&&!taken(old)?old:'el-'+randomUUID().slice(0,8);
  const text=c.text||'',boxed=c.fill&&!isClear(c.fill)||c.border&&c.border!=='none'||c.shadow&&c.shadow!=='none',type=tag==='img'?'image':text&&!boxed?'text':'frame',style={};
  const put=(p,v)=>{const r=v==null?null:toDesign(p,v,{type,style:{}});if(r?.style)Object.assign(style,r.style);};
  if(type==='frame')put('fill',c.fill||'0,0,0,0');for(const p of ['radius','border','shadow'])if(c[p]!=='ellipse')put(p,c[p]);if(type==='frame'&&style.border==null){style.border='#e2e8f0';style.borderWidth=0;}if(c.opacity!==1)style.opacity=c.opacity;
  if(text)for(const p of [...TEXT_PROPS,'lineHeight','textAlign'])put(p,c[p]);if(text)style.fontFamily=c.family;
  if(text&&!('x' in c)){
   // In a flowing page only the look counts: leave out padding, and give the
   // words the room they had, so the design does not wrap or cut them.
   const [t=0,r=0,b=0,q=0]=c.pad||[];if(type==='text'){x+=q;y+=t;w=Math.max(1,w-q-r);h=Math.max(1,h-t-b);}if(style.lineHeight==null)style.lineHeight=h<c.fontSize*2?two(Math.max(1,Math.min(1.3,h/c.fontSize))):1.2;w=Math.ceil(w)+2;h=Math.ceil(h)+1;
   if(type==='frame'&&h<c.fontSize*3.2){const room=Math.ceil(R.textWidth(text,c.fontSize,c.fontWeight)*1.08)+24-w;if(room>0){w+=room;x-=room/2;}}
  }
  if(type==='image'){const src=P.attr(c.node,'src')||'',a=code.assets.get(src);const data=a?'data:'+a.type.split(';')[0]+';base64,'+a.bytes.toString('base64'):/^(?:https?:|data:image\/)/i.test(src)?src:null;if(!data)return null;return {id,type,name:(P.attr(c.node,'alt')||'Gambar').slice(0,80),x,y,w,h,src:data,style};}
  return {id,type:c.radius==='ellipse'?'ellipse':type,...(c.radius==='ellipse'?{shape:'ellipse'}:{}),name:(text||P.attr(c.node,'aria-label')||P.attr(c.node,'class')||tag).replace(/\s+/g,' ').slice(0,60),x:two(x),y:two(y),w:two(w),h:two(h),text,rotation:c.rotation||undefined,style};
 }
 async restore(root,f){const file=await safePath(root,f.rel);if(P.sha(await fs.readFile(file))!==f.after)throw Error(f.rel+' sudah diubah lagi sesudah sinkron.');if(f.before==null)await fs.rm(file);else await this.put(root,f.rel,f.before);}
 async undo(room,artboardId){
  const l=this.link(room,artboardId);return this.run(room,'undo',async()=>{
   this.guard(room);const root=this.root(room),u=(l.undo||[]).at(-1),canvas=this.canvasFor(room);if(!u)throw Error('Belum ada sinkron yang bisa dibatalkan.');
   if(u.ops&&canvas.state().revision!==u.revision)throw Error('Desain sudah berubah lagi sesudah sinkron itu, jadi tidak dibatalkan otomatis.');
   for(const f of u.files)if(P.sha(await fs.readFile(await safePath(root,f.rel)))!==f.after)throw Error(f.rel+' sudah berubah lagi sesudah sinkron itu, jadi tidak dibatalkan otomatis.');
   for(const f of [...u.files].reverse())await this.restore(root,f);for(let i=0;i<u.ops;i++)canvas.apply('user','undo',{});
   l.undo.pop();if(u.newCss)l.css=null;if(u.base)l.base=JSON.parse(u.base);l.auto=false;l.last={at:new Date().toISOString(),by:'owner',direction:'undo',toCode:0,toDesign:0,stuck:0,skipped:0,files:u.files.map(f=>f.rel)};this.save(room);return this.checkNow(room,l);
  });
 }

 // ---------- create, connect and remove a link ----------
 async free(root,stem,ext){for(let i=1;i<100;i++){const rel=stem+(i>1?'-'+i:'')+ext;try{await fs.lstat(path.join(root,rel));}catch(e){if(e.code==='ENOENT')return rel;throw e;}}throw Error('Nama file sudah dipakai semua.');}
 page(value){const rel=String(value||'').trim().replace(/\\/g,'/').replace(/^\.\//,'');if(!/\.html?$/i.test(rel))throw Error('Pilih file halaman .html di folder proyek.');return rel;}
 async generate(room,artboardId,target=''){
  const have=this.links(room).find(l=>l.artboardId===artboardId);if(have)throw Error('Artboard ini sudah terhubung ke '+have.page+'.');
  return this.run(room,'generate',async()=>{
   this.guard(room);const root=this.root(room),state=this.canvasFor(room).state(),board=this.board(state,artboardId),els=state.elements.filter(e=>e.artboardId===board.id&&e.type!=='group');if(!els.length)throw Error('Artboard masih kosong.');
   const slug=String(board.name||'halaman').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,60)||'halaman';
   let page;if(target){page=this.page(target);if(await fs.lstat(path.join(root,page)).catch(()=>null))throw Error(page+' sudah ada. Hubungkan file itu, atau pakai nama lain.');}else page=await this.free(root,slug,'.html');
   const css=await this.free(root,page.replace(/\.html?$/i,''),'.css'),l={artboardId,root,page,css,mode:'board',auto:false,base:{}},files={},href=this.hrefFor(room,l);
   let sheet='/* '+String(board.name).replace(/\*\//g,'')+'. Dibuat SYNERA dari desain; boleh diubah, lalu sinkronkan. */\n* { box-sizing: border-box; }\nbody {\n  margin: 0;\n  background: '+(board.bg||'#ffffff')+';\n}\n'+boardRule(board.id)+' {\n  position: relative;\n  width: '+board.w+'px;\n  height: '+board.h+'px;\n  margin: 0 auto;\n  overflow: hidden;\n  background: '+(board.bg||'#ffffff')+';\n}\n'+boardRule(board.id)+' > * {\n  margin: 0;\n  padding: 0;\n  overflow: hidden;\n  white-space: pre-wrap;\n  overflow-wrap: anywhere;\n  text-decoration: none;\n}\n';
   const tags=[];for(const el of els){const props=designProps(el,href);tags.push('    '+tagHtml(el,props,el.type==='image'?this.asset(l,el,files):''));sheet=P.setRule(sheet,rule(el.id),cssFor(el,props));}
   const html='<!doctype html>\n<html lang="id">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>'+P.esc(board.name)+'</title>\n<link rel="stylesheet" href="'+P.escAttr(path.posix.basename(css))+'">\n</head>\n<body>\n  <main '+P.BOARD+'="'+P.escAttr(board.id)+'">\n'+tags.join('\n')+'\n  </main>\n</body>\n</html>\n';
   const code=await this.codeSide(root,l,board,html,{...files,[css]:sheet}),r=this.compare(room,l,state,code);
   this.guard(room);if(this.canvasFor(room).state().revision!==state.revision)throw Error('Desain berubah saat halaman dibuat. Coba lagi.');
   const done=[];try{for(const [rel,data] of [...Object.entries(files),[css,sheet],[page,html]]){if(await fs.lstat(path.join(root,rel)).catch(()=>null)){if(!files[rel])throw Error(rel+' baru saja dibuat pihak lain.');continue;}await this.put(root,rel,data);done.push(rel);}}catch(e){for(const rel of done)await fs.rm(path.join(root,rel),{force:true}).catch(()=>{});throw e;}
   l.mark=await this.mark(root,l);this.report(l,state,code,r);this.load(room).links.push(l);l.last={at:new Date().toISOString(),by:'owner',direction:'generate',toCode:els.length,toDesign:0,stuck:0,skipped:0,left:r.items.length,files:[page,css,...Object.keys(files)]};this.save(room);return {page,css,report:l.report};
  });
 }
 sheet(page,rel){const dir=path.posix.dirname(rel);for(const x of page.nodes.filter(x=>x.tag==='link'&&/\bstylesheet\b/i.test(P.attr(x,'rel')||'')).reverse()){const h=(P.attr(x,'href')||'').split(/[?#]/)[0];if(!h||/^(?:[a-z][\w+.-]*:|\/\/)/i.test(h))continue;return h.startsWith('/')?h.slice(1):path.posix.normalize(path.posix.join(dir,h));}return null;}
 // Connect an existing page. Elements without an id are matched by words that
 // occur exactly once on both sides; everything else stays unmatched.
 async connect(room,artboardId,target,{by='owner'}={}){
  const page=this.page(target);if(this.links(room).some(l=>l.artboardId===artboardId))throw Error('Artboard ini sudah terhubung.');if(this.links(room).some(l=>l.page===page))throw Error(page+' sudah terhubung ke artboard lain.');
  return this.run(room,'connect',async()=>{
   this.guard(room);const root=this.root(room),state=this.canvasFor(room).state(),board=this.board(state,artboardId),html=await this.read(root,page),doc=P.readHtml(html);
   let css=this.sheet(doc,page);if(css)try{await this.read(root,css);}catch{css=null;}
   const els=state.elements.filter(e=>e.artboardId===board.id&&e.type!=='group'),has=new Set(doc.nodes.map(x=>P.attr(x,P.ID)).filter(Boolean)),edits=[],words=new Map();
   for(const x of doc.nodes){if(P.attr(x,P.ID)!=null||P.inTree(x,y=>y.tag==='head'))continue;const t=P.textOf(doc,x);if(!t?.direct)continue;const v=P.textValue(t,false).toLowerCase();if(v)words.set(v,words.has(v)?null:x);}
   for(const el of els){const v=P.trimLines(el.text).toLowerCase();if(!v||has.has(el.id)||els.filter(e=>P.trimLines(e.text).toLowerCase()===v).length>1)continue;const x=words.get(v);if(x)edits.push(P.setAttr(x,P.ID,el.id));}
   const next=P.applyEdits(html,edits),n=els.filter(e=>has.has(e.id)).length+edits.length;if(!n)throw Error('Tidak ada bagian '+page+' yang cocok dengan desain ini. Teksnya harus sama, atau minta agent menandainya.');
   const own=doc.nodes.some(x=>P.attr(x,P.BOARD)===board.id),l={artboardId,root,page,css,mode:own?'board':'page',auto:false,base:{}},code=await this.codeSide(root,l,board,next),r=this.compare(room,l,state,code);
   this.guard(room);if(P.sha(await this.read(root,page))!==P.sha(html))throw Error(page+' baru saja berubah. Coba lagi.');
   if(edits.length)await this.put(root,page,next);l.mark=await this.mark(root,l);this.report(l,state,code,r);this.load(room).links.push(l);l.last={at:new Date().toISOString(),by,direction:'connect',toCode:0,toDesign:0,matched:n,stuck:0,skipped:0,left:r.items.length,files:edits.length?[page]:[]};
   if(edits.length)l.undo=[];this.save(room);return {page,css,matched:n,total:els.length,report:l.report};
  });
 }
 // A new artboard from a page that already exists.
 async importPage(room,target,width=1440){
  const page=this.page(target);if(this.links(room).some(l=>l.page===page))throw Error(page+' sudah terhubung ke artboard lain.');width=Math.max(320,Math.min(1920,Math.round(+width||1440)));
  return this.run(room,'import',async()=>{
   this.guard(room);const root=this.root(room),canvas=this.canvasFor(room),state=canvas.state(),html=await this.read(root,page),doc=P.readHtml(html);let css=this.sheet(doc,page);if(css)try{await this.read(root,css);}catch{css=null;}
   const l={artboardId:null,root,page,css,mode:'page',auto:false,base:{}};
   const m=await P.show({root,rel:page,html,open:this.open,width,height:900}),all=doc.nodes.filter(x=>m.els[x.n]?.shown&&!P.inTree(x,y=>['head','svg'].includes(y.tag))),assets=await this.assets(root,l,doc);
   const byId=new Map(state.elements.map(e=>[e.id,e])),made=[],edits=[],inText=new Set();
   for(const x of all){
    if(x.tag==='html'||x.tag==='body'||made.length>=MAX_ELEMENTS||P.inTree(x.parent,y=>inText.has(y)))continue;
    const c=codeProps(doc,x,m.els[x.n],true,assets,m.els),box=c.fill&&!isClear(c.fill)||c.border&&c.border!=='none'||c.shadow&&c.shadow!=='none';if(!c.text&&!box&&x.tag!=='img')continue;
    if(c.text==null&&m.els[x.n].image!=='none'&&!c.fill)c.fill='0,0,0,0';c.node=x;
    const el=this.adopt(l,{assets},c,byId,made);if(!el)continue;if(c.text)inText.add(x);made.push(el);if(P.attr(x,P.ID)!==el.id)edits.push(P.setAttr(x,P.ID,el.id));
   }
   if(!made.some(e=>e.text||e.type==='image')&&made.length<3)throw Error('Halaman ini baru digambar oleh JavaScript atau masih kosong, jadi belum bisa dibaca sebagai desain. Minta agent yang mengerjakannya.');
   const height=Math.max(200,Math.min(20000,Math.round(Math.max(m.view.h,...made.map(e=>e.y+e.h))))),bg=m.view.bodyImage==='none'?[m.view.body,m.view.html].map(color).find(c=>c&&!isClear(c))||'255,255,255,1':'255,255,255,1',next=P.applyEdits(html,edits);
   this.guard(room);if(P.sha(await this.read(root,page))!==P.sha(html)||canvas.state().revision!==state.revision)throw Error('Desain atau halamannya baru saja berubah. Coba lagi.');
   const title=doc.nodes.find(x=>x.tag==='title'),name=(title&&P.decode(html.slice(title.end,title.closeStart)).trim()||path.posix.basename(page)).slice(0,80);
   let ops=0,rev=state.revision;const op=(n,a)=>{const r=canvas.apply('user',n,{...a,expectedRevision:rev});rev=canvas.state().revision;ops++;return r;};
   try{
    const right=state.artboards.length?Math.max(...state.artboards.map(a=>a.x+a.w))+80:undefined,b=op('create_artboard',{name,kind:width<600?'mobile':'desktop',w:width,h:height,bg:colorCss(bg),...(right!=null?{x:right,y:Math.min(...state.artboards.map(a=>a.y))}:{})}).artboard;l.artboardId=b.id;
    op('create_elements',{elements:made.map(e=>({...e,artboardId:b.id}))});if(edits.length)await this.put(root,page,next);
   }catch(e){while(ops-->0)canvas.apply('user','undo',{});throw e;}
   const now=canvas.state(),code=await this.codeSide(root,l,this.board(now,l.artboardId),next),r=this.compare(room,l,now,code);l.mark=await this.mark(root,l);this.report(l,now,code,r);this.load(room).links.push(l);
   l.last={at:new Date().toISOString(),by:'owner',direction:'import',toCode:0,toDesign:made.length,stuck:0,skipped:0,left:r.items.length,files:edits.length?[page]:[]};this.save(room);return {page,css,artboardId:l.artboardId,elements:made.length,capped:made.length>=MAX_ELEMENTS,report:l.report};
  });
 }
 unlink(room,artboardId){const l=this.link(room,artboardId);if(this.busy(room))throw Error('Sinkron masih berjalan.');const s=this.load(room);s.links=s.links.filter(x=>x!==l);this.save(room);this.onChange(room);return {page:l.page};}
 setAuto(room,artboardId,on){const l=this.link(room,artboardId);l.auto=on===true;this.save(room);this.onChange(room);return l.auto;}
 // Pages an agent just finished, when they carry the ids of a design.
 async adoptPages(room,paths,by=''){
  const out=[],root=this.rootFor(room);if(!root)return out;
  for(const rel of [...new Set(paths)].filter(p=>/\.html?$/i.test(p)).slice(0,20))try{
   const have=this.links(room).find(l=>l.page===rel);if(have){await this.check(room,have.artboardId);out.push({page:rel,artboardId:have.artboardId,known:true});continue;}
   const doc=P.readHtml(await this.read(root,rel)),ids=new Set(doc.nodes.map(x=>P.attr(x,P.ID)).filter(Boolean)),state=this.canvasFor(room).state(),count=new Map();
   for(const e of state.elements)if(ids.has(e.id))count.set(e.artboardId,(count.get(e.artboardId)||0)+1);const best=[...count].sort((a,b)=>b[1]-a[1])[0];
   if(!best||this.links(room).some(l=>l.artboardId===best[0]))continue;const r=await this.connect(room,best[0],rel,{by});out.push({page:rel,artboardId:best[0],matched:r.matched,total:r.total});
  }catch(e){this.log('design sync adopt '+rel+': '+String(e.message||e));}
  return out;
 }

 // ---------- what others see ----------
 async stale(room,l){const root=this.rootFor(room),r=l.report;return !r||r.revision!==this.canvasFor(room).state().revision||l.mark!==await this.mark(root,l);}
 // Automatic links: work is due when a side changed, or a known difference can
 // still travel (an earlier check may have seen it first), and nothing moved
 // since the previous look. What failed is left alone until something changes.
 async due(room,l){
  if(this.busy(room))return false;const r=l.report,open=!!r&&!r.error&&r.items.some(i=>!i.why&&!i.stuck&&(['toDesign','newCode'].includes(i.kind)||['toCode','newDesign'].includes(i.kind)&&!i.agent));
  if(!open&&!await this.stale(room,l))return false;const now=this.canvasFor(room).state().revision+'|'+await this.mark(this.rootFor(room),l),old=this.looks.get(l);
  if(old?.now!==now){this.looks.set(l,{now});return false;}return !old.failed;
 }
 giveUp(l){const x=this.looks.get(l);if(x)x.failed=true;}
 async view(room){
  const root=this.rootFor(room),names=new Map(this.canvasFor(room).state().artboards.map(a=>[a.id,a.name]));if(!root)return {root:false,busy:null,links:[]};
  return {root:true,busy:this.busy(room),links:await Promise.all(this.links(room).map(async l=>({artboardId:l.artboardId,name:names.get(l.artboardId)||null,page:l.page,css:l.css,mode:l.mode,auto:!!l.auto,mark:await this.mark(root,l),stale:await this.stale(room,l),last:l.last||null,canUndo:!!l.undo?.length,report:l.report?{...l.report,items:l.report.items.slice(0,80),count:l.report.items.length+(l.report.more||0),conflicts:l.report.items.filter(i=>i.kind==='conflict').length}:null})))};
 }
 // Context for agents: which file is which screen, and what is not the same yet.
 brief(room,artboardIds=null){
  let links;try{links=this.links(room).filter(l=>!artboardIds||artboardIds.includes(l.artboardId));}catch{return '';}if(!links.length)return '';
  const state=this.canvasFor(room).state();
  return 'DESIGN AND CODE ARE LINKED. In the page every tag that shows a design element carries '+P.ID+'="<element id>"; keep these attributes on the same elements, and give a tag for a new design element its element id.\n'+links.slice(0,12).map(l=>{const b=state.artboards.find(a=>a.id===l.artboardId),n=l.report?.items?.length||0;return '- artboard '+JSON.stringify(b?.name||l.artboardId)+' (id '+l.artboardId+') = '+l.page+(l.css?' + '+l.css:'')+(n?'; '+n+' differences at the last check'+(l.report.items.slice(0,4).map(i=>' ['+i.name.slice(0,30)+': '+i.prop+']').join('')):'; the same at the last check');}).join('\n');
 }
 // For developers who receive a finished design.
 handoff(room,state){
  const b=this.brief(room);return (b?b+'\n':'')+'Put '+P.ID+'="<element id from the canvas>" on the HTML tag that shows each design element (texts, buttons, images, cards). SYNERA uses it to keep the design and the code the same afterwards. In React or Vue write the same attribute in the markup.';
 }
 async picture(room,artboardId,stamp){
  const l=this.link(room,artboardId),s=await this.snapshot(room,l),v=R.viewport(s.board,R.STRIP);
  const files=await P.show({root:s.root,rel:l.page,html:s.html,open:this.open.picture||this.open,width:v.width,height:v.height,stamp:{...stamp,strip:R.STRIP,w:s.board.w,h:s.board.h,scale:v.scale}});
  return {files,view:v,board:{id:s.board.id,name:s.board.name,w:s.board.w,h:s.board.h},page:l.page};
 }
}
module.exports={DesignSync,BOARD_ID,color,gradient,shadow,designProps,toDesign,same};
