'use strict';
// Rule based design check. It reads saved geometry, text and colours only. It
// does not look at a rendered picture and never says a design is beautiful.
const {textMetrics,labelled}=require('./design-render');
const n=(v,d=0)=>{const x=parseFloat(v);return Number.isFinite(x)?x:d;};
function rgb(v){
 let s=String(v||'').trim().toLowerCase();
 if(s==='white')s='#ffffff';if(s==='black')s='#000000';
 let m=/^#([0-9a-f]{3,8})$/.exec(s);
 if(m){let h=m[1];if(h.length===3||h.length===4)h=[...h].map(c=>c+c).join('');if(h.length!==6&&h.length!==8)return null;return {r:parseInt(h.slice(0,2),16),g:parseInt(h.slice(2,4),16),b:parseInt(h.slice(4,6),16),a:h.length===8?parseInt(h.slice(6),16)/255:1};}
 m=/^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)(?:[\s,/]+([\d.]+)(%?))?\s*\)$/.exec(s);
 return m?{r:+m[1],g:+m[2],b:+m[3],a:m[4]==null?1:+m[4]/(m[5]?100:1)}:null;
}
const over=(top,under)=>({r:top.r*top.a+under.r*(1-top.a),g:top.g*top.a+under.g*(1-top.a),b:top.b*top.a+under.b*(1-top.a),a:1});
function luminance(c){const f=x=>{x/=255;return x<=.03928?x/12.92:((x+.055)/1.055)**2.4;};return .2126*f(c.r)+.7152*f(c.g)+.0722*f(c.b);}
function contrast(a,b){const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);}
const inside=(a,b,t=1)=>a.x>=b.x-t&&a.y>=b.y-t&&a.x+a.w<=b.x+b.w+t&&a.y+a.h<=b.y+b.h+t;
const overlap=(a,b)=>Math.max(0,Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x))*Math.max(0,Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y));
const solid=el=>['frame','shape','rect','ellipse'].includes(el.type)&&el.shape!=='line';
// Colours really behind an element: every earlier surface under its centre.
// Returns null when a picture or an unreadable colour decides it.
function backdrops(el,list,board){
 const cx=el.x+el.w/2,cy=el.y+el.h/2;let under=[rgb(board.bg||'#ffffff')||{r:255,g:255,b:255,a:1}];
 for(const e of list){
  if(e===el)break;
  if(cx<e.x||cx>e.x+e.w||cy<e.y||cy>e.y+e.h)continue;
  if(e.type==='image'){under=null;continue;}
  if(!solid(e))continue;
  const s=e.style||{},o=s.opacity==null?1:n(s.opacity,1);if(!s.fill&&!s.gradient||s.fill==='transparent'&&!s.gradient)continue;
  const raw=s.gradient?(typeof s.gradient==='object'?[s.gradient.from,s.gradient.to]:String(s.gradient).match(/#[0-9a-f]{3,8}/gi)||[]):[s.fill];
  const cs=raw.map(rgb);if(!cs.length||cs.some(c=>!c)){under=null;continue;}
  if(!under){if(cs.every(c=>c.a*o>=.99))under=cs;continue;}
  under=cs.flatMap(c=>under.map(u=>over({...c,a:c.a*o},u))).slice(0,6);
 }
 return under;
}
const BUTTON=/\b(?:button|btn|tombol|cta)\b/i,FIELD=/\b(?:input|field|kolom|search|cari)\b/i,FILLER=/^(?:teks|text|judul|title|lorem ipsum.*|klik dua kali untuk ubah|double-click to edit)$/i;
const touch=board=>/mobile|tablet|app/.test(board.kind||'')||board.w<=834;
// severity: error = the owner would see something broken; warn = worth a look.
function auditBoard(state,board){
 const els=state.elements.filter(e=>e.artboardId===board.id&&e.type!=='group'),out=[],page={x:0,y:0,w:board.w,h:board.h};
 const add=(severity,code,ids,data={})=>out.push({severity,code,artboardId:board.id,elementIds:ids,...data});
 if(!els.length){add('warn','EMPTY_BOARD',[]);return out;}
 const texts=[];
 for(const el of els){
  const s=el.style||{};if(s.opacity!=null&&n(s.opacity,1)===0)continue;
  if(!overlap(el,page))add('error','OUTSIDE',[el.id],{name:el.name});
  else if((el.type==='text'||el.text||el.type==='image')&&!inside(el,page,2))add('warn','CUT_BY_EDGE',[el.id],{name:el.name});
  if(el.type==='image'&&!el.src)add('error','NO_IMAGE',[el.id],{name:el.name});
  const label=String(el.text||'').trim();
  if(el.type==='text'&&!label)add('warn','EMPTY_TEXT',[el.id],{name:el.name});
  if(label&&el.type!=='image'){
   const m=textMetrics(el),box=m.box;
   // 12% tolerance: widths are estimates, so only clear overflow counts.
   if(m.height>box.h*1.12+4&&!(m.lines.length===1&&m.size<=el.h))add('error','TEXT_CUT',[el.id],{name:el.name,needH:Math.ceil(m.height+(el.h-box.h)),h:el.h});
   if(FILLER.test(label))add('warn','PLACEHOLDER',[el.id],{name:el.name,text:label.slice(0,40)});
   if(m.size<11)add('warn','TINY_TEXT',[el.id],{name:el.name,size:m.size});
   const col=rgb(s.color||(el.type==='text'?'#0f172a':'#111827'));
   let back=backdrops(el,els,board);
   if(el.type!=='text'&&(s.fill||s.gradient)){const i=els.indexOf(el);back=backdrops({...el,_:1},[...els.slice(0,i+1)],board);}
   if(col&&back?.length){const o=s.opacity==null?1:n(s.opacity,1);const ratio=Math.min(...back.map(b=>contrast(over({...col,a:col.a*o},b),b)));const heavy=n(s.fontWeight,400)>=700||s.fontWeight==='bold',need=m.size>=24||heavy&&m.size>=18.5?3:4.5;
    if(ratio<need)add(ratio<Math.min(3,need)-.5?'error':'warn','LOW_CONTRAST',[el.id],{name:el.name,ratio:Math.round(ratio*10)/10,need});}
   if(el.type==='text'&&!el.rotation)texts.push({el,box:{x:el.x+(s.textAlign==='center'?(el.w-m.width)/2:s.textAlign==='right'?el.w-m.width:0),y:el.y,w:Math.min(m.width,el.w),h:Math.min(m.height,el.h)}});
  }
  if(touch(board)&&solid(el)&&(BUTTON.test(el.name)||FIELD.test(el.name)||el.prototype?.target)&&Math.min(el.w,el.h)<40)add('warn','SMALL_TARGET',[el.id],{name:el.name,w:el.w,h:el.h});
 }
 for(let i=0;i<texts.length;i++)for(let k=i+1;k<texts.length;k++){
  const a=texts[i],b=texts[k],small=Math.min(a.box.w*a.box.h,b.box.w*b.box.h);
  if(small>0&&overlap(a.box,b.box)>small*.25)add('error','TEXT_OVERLAP',[a.el.id,b.el.id],{name:a.el.name,other:b.el.name});
 }
 // A label drawn as its own text on a button is easily left at the side. A
 // button that also holds an icon or a second text may be off centre on purpose.
 for(const b of els){
  if(!solid(b)||!BUTTON.test(b.name||'')||String(b.text||'').trim()||b.rotation||b.w>320||b.h>80)continue;
  const on=els.slice(els.indexOf(b)+1).filter(e=>overlap(e,b)>0),t=on.length===1&&texts.find(x=>x.el===on[0]);
  if(!t||!inside(t.box,b)||textMetrics(t.el).lines.length!==1)continue;
  const dx=t.box.x+t.box.w/2-b.x-b.w/2,dy=t.box.y+t.box.h/2-b.y-b.h/2;
  if(Math.abs(dx)>Math.max(6,b.w*.06)||Math.abs(dy)>Math.max(5,b.h*.12))add('warn','LABEL_OFF_CENTRE',[t.el.id,b.id],{name:t.el.name,other:b.name});
 }
 const sizes=new Set(els.filter(e=>String(e.text||'').trim()).map(e=>n(e.style?.fontSize,16)));
 if(sizes.size>7)add('warn','MANY_SIZES',[],{count:sizes.size});
 const fonts=new Set(els.filter(e=>String(e.text||'').trim()&&e.style?.fontFamily).map(e=>String(e.style.fontFamily).split(',')[0].replace(/["']/g,'').trim().toLowerCase()));
 if(fonts.size>3)add('warn','MANY_FONTS',[],{count:fonts.size});
 return out;
}
const MAX=60;
function audit(state,{artboardIds=null}={}){
 const boards=state.artboards.filter(a=>!artboardIds||artboardIds.includes(a.id));
 const all=boards.flatMap(b=>auditBoard(state,b)).sort((a,b)=>(a.severity==='error'?0:1)-(b.severity==='error'?0:1));
 return {revision:state.revision,boards:boards.length,errors:all.filter(f=>f.severity==='error').length,warnings:all.filter(f=>f.severity==='warn').length,findings:all.slice(0,MAX),hidden:Math.max(0,all.length-MAX),scope:'rules only, no picture was judged'};
}
const AGENT={OUTSIDE:f=>'element is completely outside its artboard',CUT_BY_EDGE:f=>'element crosses the artboard edge',NO_IMAGE:f=>'image element has no picture',EMPTY_TEXT:f=>'text element is empty',TEXT_CUT:f=>'text does not fit: needs about '+f.needH+'px height, has '+f.h+'px; enlarge the box, shorten the text or reduce fontSize',PLACEHOLDER:f=>'placeholder text still present: "'+f.text+'"',TINY_TEXT:f=>'fontSize '+f.size+' is hard to read, use 11 or more',LOW_CONTRAST:f=>'text contrast '+f.ratio+':1, needs '+f.need+':1',SMALL_TARGET:f=>'touch target '+f.w+'x'+f.h+', use at least 44x44',TEXT_OVERLAP:f=>'text overlaps "'+f.other+'"',LABEL_OFF_CENTRE:f=>'label is not centred on "'+f.other+'"; put the label in the text of the button shape itself and delete the separate text, or set textAlign center on a text box with the same x and w as the button',MANY_SIZES:f=>f.count+' different font sizes, reduce to a clear scale',MANY_FONTS:f=>f.count+' font families, use at most 3',EMPTY_BOARD:f=>'artboard has no elements'};
// Short lines for an agent prompt. Names come from the canvas and are data.
function forAgent(report,max=20){return report.findings.slice(0,max).map(f=>({severity:f.severity,artboardId:f.artboardId,elementIds:f.elementIds,name:f.name?String(f.name).slice(0,80):undefined,problem:AGENT[f.code]?.(f)||f.code}));}
module.exports={audit,auditBoard,forAgent,contrast,rgb,inside,overlap};
