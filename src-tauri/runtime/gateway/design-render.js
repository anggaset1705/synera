'use strict';
// One description of how a saved canvas looks. The Studio, the exported files
// and the pictures sent to the chat must agree, so text measuring, wrapping,
// shadows and the picture page live here. Nothing here talks to a provider.
const SHADOWS={none:'none',sm:'0 1px 3px rgba(15,23,42,.18)',md:'0 8px 24px rgba(15,23,42,.18)',lg:'0 18px 50px rgba(15,23,42,.28)'};
const LINE=1.3;
const esc=s=>String(s??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const n=(v,d=0)=>{const x=parseFloat(v);return Number.isFinite(x)?x:d;};
const shadowCss=v=>!v||v==='none'?'none':SHADOWS[v]||v;
const gradientCss=g=>!g?'':typeof g==='string'?g:'linear-gradient('+n(g.angle,135)+'deg,'+(g.from||'#3b82f6')+','+(g.to||'#8b5cf6')+')';
// Average advance widths of a common UI sans font, in em. An estimate: good
// enough to say that a label does not fit, never used as a pixel measurement.
function charEm(c){
 if(/[\u1100-\u11ff\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uff60]/.test(c)||c.codePointAt(0)>0x1f000)return 1;
 if(/[iljI.,:;'|!()[\]`]/.test(c))return .28;if(/[ftr\-\s"\/]/.test(c))return c===' '?.27:.36;
 if(/[mwMW@%]/.test(c))return .86;if(/[A-Z&]/.test(c))return .66;if(/[0-9$#€£+=]/.test(c))return .58;return .55;
}
function textWidth(text,size=16,weight=400){
 let em=0;for(const c of String(text))em+=charEm(c);
 const heavy=weight==='bold'||n(weight,400)>=600;return em*n(size,16)*(heavy?1.05:1);
}
function wrapText(text,size,weight,width){
 const lines=[];const max=Math.max(1,width);
 for(const para of String(text??'').split('\n')){
  let line='';
  for(let word of para.split(/(\s+)/)){
   if(!word)continue;
   if(textWidth(line+word,size,weight)<=max){line+=word;continue;}
   if(/^\s+$/.test(word)){lines.push(line.trimEnd());line='';continue;}
   if(line.trim()){lines.push(line.trimEnd());line='';}
   // A word wider than the box breaks like the canvas does (anywhere).
   while(textWidth(word,size,weight)>max&&[...word].length>1){let part='';for(const c of word){if(part&&textWidth(part+c,size,weight)>max)break;part+=c;}lines.push(part);word=word.slice(part.length);}
   line=word;
  }
  lines.push(line.trimEnd());
 }
 return lines;
}
// The label of a filled element is centred with a small inset, like the canvas.
const labelled=el=>el.type!=='text'&&el.type!=='image'&&el.type!=='group'&&!!el.text;
function textBox(el){const inset=labelled(el)?20:0;return {w:Math.max(1,el.w-inset),h:Math.max(1,el.h-(labelled(el)?8:0))};}
function textMetrics(el){
 const s=el.style||{},size=n(s.fontSize,16),box=textBox(el),lines=wrapText(el.text,size,s.fontWeight,box.w);
 return {lines,height:lines.length*size*n(s.lineHeight,LINE),width:Math.max(0,...lines.map(l=>textWidth(l,size,s.fontWeight))),box,size};
}
function elementCss(el){
 const s=el.style||{},d=['position:absolute','box-sizing:border-box','overflow:hidden','left:'+n(el.x)+'px','top:'+n(el.y)+'px','width:'+Math.max(1,n(el.w,1))+'px','height:'+Math.max(1,n(el.h,1))+'px'];
 if(el.rotation)d.push('transform:rotate('+n(el.rotation)+'deg)');
 if(s.opacity!=null)d.push('opacity:'+Math.min(1,Math.max(0,n(s.opacity,1))));
 d.push('border-radius:'+(el.shape==='ellipse'||el.type==='ellipse'?'50%':n(s.radius)+'px'));
 if(!['text','image','group'].includes(el.type))d.push('background:'+(s.gradient?gradientCss(s.gradient):s.fill||'#e5e7eb'));
 if(n(s.borderWidth)>0)d.push('border:'+n(s.borderWidth)+'px solid '+(s.border||'#9ca3af'));
 if(s.shadow&&s.shadow!=='none')d.push('box-shadow:'+shadowCss(s.shadow));
 if(el.type==='text'||el.text){
  d.push('color:'+(s.color||'#111827'),'font-size:'+n(s.fontSize,16)+'px','font-family:'+(s.fontFamily||'Inter,"Segoe UI",sans-serif'),'font-weight:'+(s.fontWeight||400),'line-height:'+n(s.lineHeight,LINE));
  if(s.textAlign)d.push('text-align:'+s.textAlign);
  if(labelled(el))d.push('display:flex','align-items:center','justify-content:center','text-align:center','padding:4px 10px');
 }
 return d.join(';');
}
const localImage=src=>/^data:image\/(?:png|jpeg|webp|gif|svg\+xml);base64,[a-z0-9+/=]+$/i.test(String(src||''))?src:null;
// Self-contained page for the picture. Remote images stay a grey box: taking a
// picture must not make the app fetch addresses written into a design.
const VIEW={minW:320,maxW:1920,minH:240,maxH:1200},STRIP=44;
// strip = room above the artboard for the code of a review picture.
function viewport(board,strip=0){
 const k=Math.min(1,VIEW.maxW/board.w,(VIEW.maxH-strip)/board.h),w=Math.max(1,Math.round(board.w*k)),h=Math.max(1,Math.round(board.h*k));
 return {scale:k,width:Math.max(VIEW.minW,w),height:Math.max(VIEW.minH,h+strip),boardW:w,boardH:h,strip};
}
// stamp = {label,code}: the picture an agent must judge. The code is written only
// in the picture, so repeating it shows that the picture was really opened.
function boardPage(board,elements,stamp=null){
 const v=viewport(board,stamp?STRIP:0);
 const body=elements.filter(e=>e.artboardId===board.id&&e.type!=='group').map(e=>{
  const src=e.type==='image'?localImage(e.src):null;
  return '<div style="'+esc(elementCss(e)+(e.type==='image'&&!src?';background:#e5e7eb':''))+'">'+(src?'<img src="'+esc(src)+'" alt="">':e.text&&e.type!=='image'?'<span>'+esc(e.text)+'</span>':'')+'</div>';
 }).join('');
 return '<!doctype html><html><head><meta charset="utf-8"><title>SYNERA design</title><style>html,body{margin:0;height:100%;background:#e8edf5;overflow:hidden}body{'+(stamp?'':'display:grid;place-items:center')+'}img{width:100%;height:100%;object-fit:cover;display:block}span{display:block;max-width:100%;white-space:pre-wrap;overflow-wrap:anywhere}</style></head><body>'+(stamp?'<div style="box-sizing:border-box;height:'+STRIP+'px;padding:0 12px;background:#0b1220;color:#ffffff;font:700 24px/'+STRIP+'px Consolas,monospace;white-space:pre;overflow:hidden">'+esc(stamp.label)+'  '+esc(stamp.code)+'</div>':'')+'<div style="width:'+v.boardW+'px;height:'+v.boardH+'px;overflow:hidden"><main style="position:relative;overflow:hidden;transform-origin:0 0;transform:scale('+v.scale+');width:'+board.w+'px;height:'+board.h+'px;background:'+esc(board.bg||'#ffffff')+'">'+body+'</main></div></body></html>';
}
module.exports={SHADOWS,LINE,STRIP,shadowCss,gradientCss,textWidth,wrapText,textMetrics,labelled,elementCss,viewport,boardPage,localImage};
