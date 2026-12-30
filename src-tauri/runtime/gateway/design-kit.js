'use strict';
// Ready made interface parts and size variants for the shared canvas.
// Everything produced here is ordinary editable elements using design tokens.
const {textMetrics,textWidth,labelled}=require('./design-render');
const {inside}=require('./design-audit');
const INK={color:'$colors.text'},SOFT={color:'$colors.muted'};
const box=(name,x,y,w,h,style={},extra={})=>({type:'frame',name,x,y,w,h,style:{fill:'$colors.background',border:'$colors.border',borderWidth:1,radius:'$radius.md',...style},...extra});
const label=(name,text,x,y,w,size=16,style={})=>({type:'text',name,text,x,y,w,h:Math.ceil(size*1.3)+4,style:{...INK,fontSize:size,fontWeight:400,...style}});
const button=(name,text,x,y,w,h=48,kind='primary')=>({type:'shape',shape:'rectangle',name,text,x,y,w,h,style:{radius:'$radius.md',fontSize:16,fontWeight:600,borderWidth:kind==='primary'?0:1,...(kind==='primary'?{fill:'$colors.primary',color:'#ffffff'}:{fill:'$colors.background',color:'$colors.text',border:'$colors.border'})}});
const field=(name,text,x,y,w)=>[label('Label '+name,name,x,y,w,14,{fontWeight:600}),{...box('Input '+name,x,y+26,w,48),text:''},label('Isi '+name,text,x+14,y+38,w-28,16,SOFT)];
// name: {w: natural width, min: smallest sensible width, make(w,texts)}.
// The first element is the holder; the others become its children.
const BLOCKS={
 button:{w:180,min:88,make:(w,t)=>[button('Button',t[0]||'Simpan',0,0,w)]},
 'button-secondary':{w:180,min:88,make:(w,t)=>[button('Button secondary',t[0]||'Batal',0,0,w,48,'plain')]},
 input:{w:320,min:180,make:(w,t)=>[box('Field',0,0,w,78,{fill:'transparent',borderWidth:0,radius:0}),...field(t[0]||'Nama',t[1]||'Tulis nama lengkap',0,2,w)]},
 search:{w:360,min:180,make:(w,t)=>[box('Search field',0,0,w,48,{radius:'$radius.full'}),label('Search text',t[0]||'Cari produk',22,13,w-44,16,SOFT)]},
 card:{w:320,min:220,make:(w,t)=>[box('Card',0,0,w,212,{radius:'$radius.lg'}),label('Card title',t[0]||'Judul kartu',20,20,w-40,20,{fontWeight:700}),{...label('Card text',t[1]||'Jelaskan isi kartu ini dalam satu atau dua kalimat pendek.',20,56,w-40,16,SOFT),h:66},button('Card button',t[2]||'Buka',20,144,Math.min(140,w-40))]},
 'stat-card':{w:260,min:180,make:(w,t)=>[box('Stat card',0,0,w,128,{radius:'$radius.lg'}),label('Stat label',t[0]||'Penjualan hari ini',20,18,w-40,14,SOFT),label('Stat value',t[1]||'Rp 0',20,44,w-40,28,{fontWeight:700}),label('Stat note',t[2]||'Dibanding kemarin',20,92,w-40,14,SOFT)]},
 navbar:{w:1440,min:320,full:true,make:(w,t)=>w<620?[box('Navbar',0,0,w,60,{radius:0}),label('Brand',t[0]||'Merek',16,17,w-100,18,{fontWeight:700}),...[0,1,2].map(i=>({type:'shape',shape:'line',name:'Menu line '+(i+1),x:w-42,y:22+i*7,w:24,h:2,style:{fill:'$colors.text',radius:0}}))]:[box('Navbar',0,0,w,72,{radius:0}),label('Brand',t[0]||'Merek',32,22,180,20,{fontWeight:700}),...['Beranda','Produk','Bantuan'].map((d,i)=>label('Menu '+(i+1),t[i+1]||d,w-520+i*104,25,96,16)),button('Navbar button',t[4]||'Masuk',w-172,14,140,44)]},
 sidebar:{w:240,min:200,tall:true,make:(w,t,h)=>[box('Sidebar',0,0,w,h||640,{radius:0,fill:'$colors.surface'}),label('Sidebar brand',t[0]||'Merek',24,26,w-48,20,{fontWeight:700}),...['Ringkasan','Pesanan','Produk','Pelanggan','Laporan'].flatMap((d,i)=>{const on=i===0;return [{...box('Menu item '+(i+1),12,80+i*52,w-24,44,on?{fill:'$colors.primary',borderWidth:0}:{fill:'transparent',borderWidth:0})},label('Menu text '+(i+1),t[i+1]||d,28,91+i*52,w-56,16,on?{color:'#ffffff',fontWeight:600}:{})];})]},
 hero:{w:1200,min:320,make:(w,t)=>{const big=w>=760,s=big?48:30,tw=Math.min(w-48,760),title=t[0]||'Satu kalimat yang menjelaskan manfaat utama',th=Math.ceil(textMetrics({type:'text',text:title,w:tw,h:10,style:{fontSize:s,fontWeight:700}}).height)+4,y=big?72:32;const sub=t[1]||'Tambahkan satu kalimat pendukung yang singkat dan jelas.',sh=Math.ceil(textMetrics({type:'text',text:sub,w:tw,h:10,style:{fontSize:18}}).height)+4;return [box('Hero',0,0,w,y+th+16+sh+28+52+y,{radius:0,fill:'$colors.surface',borderWidth:0}),{...label('Hero title',title,24,y,tw,s,{fontWeight:700}),h:th},{...label('Hero text',sub,24,y+th+16,tw,18,SOFT),h:sh},button('Hero button',t[2]||'Mulai sekarang',24,y+th+16+sh+28,190,52)];}},
 table:{w:760,min:480,make:(w,t)=>{const cols=4,slim=w<460,pad=slim?10:16,cw=(w-pad*2)/cols,rows=[t.slice(0,4),t.slice(4,8),t.slice(8,12),t.slice(12,16)],def=[['Nama','Kategori','Status','Harga'],['Kopi susu','Minuman','Aktif','Rp 18.000'],['Roti bakar','Makanan','Aktif','Rp 22.000'],['Teh tarik','Minuman','Habis','Rp 15.000']];return [box('Table',0,0,w,4*52,{radius:'$radius.md'}),{...box('Table head',0,0,w,52,{fill:'$colors.surface'})},...rows.flatMap((r,i)=>[...(i>1?[{type:'shape',shape:'line',name:'Row line '+i,x:0,y:i*52,w,h:1,style:{fill:'$colors.border',radius:0}}]:[]),...def[i].map((d,k)=>label('Cell '+(i+1)+'.'+(k+1),r[k]||d,pad+k*cw,(slim?16:14)+i*52,cw-(slim?6:12),slim?13:16,i?{}:{fontWeight:600}))])];}},
 list:{w:358,min:240,make:(w,t)=>[box('List',0,0,w,216),...[0,1,2].flatMap(i=>[...(i?[{type:'shape',shape:'line',name:'List line '+i,x:16,y:i*72,w:w-32,h:1,style:{fill:'$colors.border',radius:0}}]:[]),label('List title '+(i+1),t[i*2]||'Baris '+(i+1),16,14+i*72,w-32,16,{fontWeight:600}),label('List note '+(i+1),t[i*2+1]||'Keterangan singkat',16,38+i*72,w-32,14,SOFT)])]},
 form:{w:420,min:280,make:(w,t)=>[box('Form',0,0,w,344,{radius:'$radius.lg'}),label('Form title',t[0]||'Masuk ke akun',24,24,w-48,24,{fontWeight:700}),...field(t[1]||'Email',t[2]||'nama@contoh.com',24,76,w-48),...field(t[3]||'Kata sandi',t[4]||'Minimal 8 karakter',24,166,w-48),button('Form button',t[5]||'Lanjut',24,268,w-48,52)]},
 modal:{w:440,min:300,make:(w,t)=>{const bw=(w-60)/2;return [box('Modal',0,0,w,216,{radius:'$radius.lg',shadow:'lg'}),label('Modal title',t[0]||'Hapus data ini?',24,24,w-48,20,{fontWeight:700}),{...label('Modal text',t[1]||'Data yang dihapus tidak bisa dikembalikan.',24,60,w-48,16,SOFT),h:48},button('Modal button cancel',t[2]||'Batal',24,140,bw,48,'plain'),button('Modal button confirm',t[3]||'Hapus',36+bw,140,bw)];}},
 tabbar:{w:390,min:320,full:true,bottom:true,make:(w,t)=>{const c=w/4;return [box('Tab bar',0,0,w,64,{radius:0}),...['Beranda','Cari','Pesanan','Akun'].flatMap((d,i)=>[{type:'shape',shape:'ellipse',name:'Tab icon '+(i+1),x:i*c+c/2-9,y:12,w:18,h:18,style:{fill:i?'$colors.border':'$colors.primary',radius:0}},{...label('Tab text '+(i+1),t[i]||d,i*c,36,c,13,{textAlign:'center',...(i?SOFT:{color:'$colors.primary',fontWeight:600})})}])];}},
 footer:{w:1440,min:320,full:true,bottom:true,make:(w,t)=>[box('Footer',0,0,w,96,{radius:0,fill:'$colors.surface'}),label('Footer brand',t[0]||'Merek',24,18,w-48,16,{fontWeight:700}),label('Footer text',t[1]||'Alamat, kontak, dan hak cipta.',24,46,w-48,14,SOFT)]}
};
const BLOCK_NAMES=Object.keys(BLOCKS);
function buildBlock(name,{board,x=null,y=null,w=null,texts=[]}={}){
 const b=BLOCKS[name];if(!b)throw Error('Komponen siap pakai tidak dikenal: '+String(name).slice(0,40)+'. Pilihan: '+BLOCK_NAMES.join(', '));
 const t=(Array.isArray(texts)?texts:[]).slice(0,20).map(v=>v==null?'':String(v).slice(0,300));
 const room=Math.max(40,board.w-(b.full||w?0:32)),width=Math.round(Math.max(Math.min(b.min,room),Math.min(room,w||(b.full?board.w:b.w))));
 const els=b.make(width,t,b.tall?board.h:undefined),h=els[0].h;
 const px=x==null?(b.full||b.tall?0:Math.round((board.w-width)/2)):x,py=y==null?(b.bottom?Math.max(0,board.h-h):0):y;
 return {els:els.map(e=>({...e,x:Math.round(e.x+px),y:Math.round(e.y+py),w:Math.max(1,Math.round(e.w)),h:Math.max(1,Math.round(e.h))})),w:width,h};
}
// ---- Copy an artboard to another size -------------------------------------
// A layout starting point made from geometry. It keeps every element and text;
// it does not understand the page, so the owner or an agent still reviews it.
const holder=e=>['frame','shape','rect','ellipse'].includes(e.type)&&e.shape!=='line';
function tree(els){
 const nodes=els.map(e=>({e:{...e},kids:[]})),roots=[];
 nodes.forEach((n,i)=>{
  let best=null;
  for(let k=0;k<i;k++){const p=nodes[k].e;if(holder(p)&&p.w*p.h>n.e.w*n.e.h*1.02&&inside(n.e,p,2)&&(!best||p.w*p.h<=best.e.w*best.e.h))best=nodes[k];}
  (best?best.kids:roots).push(n);
 });
 return roots;
}
const shift=(n,dx,dy)=>{n.e.x+=dx;n.e.y+=dy;n.kids.forEach(k=>shift(k,dx,dy));};
function fitText(e,ratio){
 if(!e.text||e.type==='image')return;
 const s=e.style=e.style||{},size=parseFloat(s.fontSize)||16;
 if(ratio<.75&&size>24)s.fontSize=Math.max(22,Math.round(size*Math.max(.55,Math.min(1,ratio*1.7))));
 const need=Math.ceil(textMetrics(e).height)+(labelled(e)?8:0);
 if(e.type==='text')e.h=Math.max(Math.min(e.h,need+2),need);else e.h=Math.max(e.h,need);
}
function rows(nodes){
 const out=[];
 for(const n of [...nodes].sort((a,b)=>a.e.y-b.e.y)){
  const r=out.at(-1);
  if(r&&n.e.y<r.bottom-Math.min(n.e.h,r.bottom-r.top)*.35){r.items.push(n);r.bottom=Math.max(r.bottom,n.e.y+n.e.h);}
  else out.push({top:n.e.y,bottom:n.e.y+n.e.h,items:[n]});
 }
 return out;
}
function resize(n,w,ratio,pad){
 const old={x:n.e.x,y:n.e.y,w:n.e.w,h:n.e.h};n.e.w=Math.max(1,Math.round(w));fitText(n.e,ratio);
 if(!n.kids.length)return;
 const bottom=Math.max(...n.kids.map(k=>k.e.y+k.e.h)),rest=Math.max(0,old.y+old.h-bottom);
 const end=flow(n.kids,old,{x:n.e.x,y:n.e.y,w:n.e.w},pad,ratio,true);
 n.e.h=Math.ceil(end-old.y+Math.min(rest,24));
}
// Lay the nodes of one container out again; returns the bottom edge.
function flow(nodes,src,dst,maxPad,ratio,nested=false){
 const local=dst.w/src.w;let y=dst.y,last=src.y;
 for(const r of rows(nodes)){
  // Inside a card the content keeps the inset it had, up to the page margin.
  const inset=Math.max(0,Math.min(...r.items.map(k=>k.e.x))-src.x),pad=nested?Math.min(inset,maxPad):maxPad,avail=Math.max(24,dst.w-pad*2);
  const gap=Math.max(0,r.top-last),g=Math.min(gap,ratio<.75?Math.max(8,Math.round(gap*.6)):gap);y+=g;last=r.bottom;
  const items=[...r.items].sort((a,b)=>a.e.x-b.e.x||a.e.y-b.e.y);
  const small=k=>k.e.w<=avail&&(k.e.type==='text'?textWidth(k.e.text,k.e.style?.fontSize,k.e.style?.fontWeight)<=k.e.w&&k.e.w<=avail*.5:k.e.w<=avail*.45);
  if(items.length===1){
   const k=items[0],bar=k.e.w>=src.w*.97&&k.e.type!=='text',wide=k.e.w>=src.w*.6,centred=Math.abs(k.e.x+k.e.w/2-(src.x+src.w/2))<src.w*.03;
   const w=bar?dst.w*Math.min(1,k.e.w/src.w):wide&&centred?avail:small(k)?k.e.w:Math.min(avail,Math.max(k.e.w*ratio,Math.min(k.e.w,avail)));
   const right=!centred&&k.e.x+k.e.w>src.x+src.w*.85&&small(k);
   const nx=bar?dst.x+Math.max(0,(k.e.x-src.x)*local):centred?dst.x+(dst.w-w)/2:right?dst.x+dst.w-pad-w:dst.x+pad;
   shift(k,nx-k.e.x,y-k.e.y);resize(k,w,ratio,maxPad);y=k.e.y+k.e.h;continue;
  }
  // Cells of a table row or a menu: scale the columns while every text fits.
  if(local<1&&items.every(k=>k.e.type==='text'&&!String(k.e.text).includes('\n')&&textWidth(k.e.text,k.e.style?.fontSize,k.e.style?.fontWeight)<=k.e.w*local-2)&&items.every((k,i)=>!i||k.e.x>=items[i-1].e.x+items[i-1].e.w-2)){
   let deep=y;for(const k of items){const top=k.e.y-r.top;shift(k,dst.x+(k.e.x-src.x)*local-k.e.x,y+top-k.e.y);k.e.w=Math.floor(k.e.w*local);deep=Math.max(deep,k.e.y+k.e.h);}
   y=deep;continue;
  }
  const total=items.reduce((s,k)=>s+k.e.w,0),stacked=items.some((k,i)=>items.slice(i+1).some(m=>k.e.x<m.e.x+m.e.w-2&&m.e.x<k.e.x+k.e.w-2));
  if(!stacked&&total+8*(items.length-1)<=avail&&(ratio>=.75||items.every(small))){
   // Everything still fits side by side: keep the order, share the free space.
   const x0=items[0].e.x,x1=items.at(-1).e.x+items.at(-1).e.w,span=Math.max(1,x1-x0),left=dst.x+Math.max(pad,(x0-src.x)*local),end=Math.min(dst.x+dst.w-pad,dst.x+(x1-src.x)*local),free=Math.max(8*(items.length-1),end-left-total),holes=Math.max(1,span-total);
   let x=total+free>dst.x+dst.w-pad-left?dst.x+pad:left;const base=y;let deep=y;
   items.forEach((k,i)=>{if(i){const hole=Math.max(0,k.e._x-items[i-1].e._r);x+=Math.max(8,free*hole/holes);}const top=k.e.y-r.top,w=k.e.w;shift(k,x-k.e.x,base+top-k.e.y);fitText(k.e,ratio);x+=w;deep=Math.max(deep,k.e.y+k.e.h);});
   y=deep;continue;
  }
  // Too wide: read column by column, small things sit next to each other.
  const cols=[];for(const k of items){const c=cols.find(c=>k.e.x<c.r-2&&k.e.x+k.e.w>c.l+2);if(c){c.items.push(k);c.l=Math.min(c.l,k.e.x);c.r=Math.max(c.r,k.e.x+k.e.w);}else cols.push({l:k.e.x,r:k.e.x+k.e.w,items:[k]});}
  let x=dst.x+pad,line=0;
  for(const c of cols)for(const k of c.items.sort((a,b)=>Math.abs(a.e.y-b.e.y)<Math.min(a.e.h,b.e.h)/2?a.e.x-b.e.x:a.e.y-b.e.y)){
   const w=small(k)?k.e.w:avail;
   if(x>dst.x+pad&&x+w>dst.x+dst.w-pad+.5){y+=line+12;x=dst.x+pad;line=0;}
   shift(k,x-k.e.x,y-k.e.y);resize(k,w,ratio,maxPad);x+=w+12;line=Math.max(line,k.e.h);
  }
  y+=line;
 }
 return y;
}
function adaptBoard(board,elements,target){
 const src=elements.filter(e=>e.artboardId===board.id),plain=src.filter(e=>e.type!=='group');
 const W=target.w,H=target.h,ratio=W/board.w,roots=tree(plain.map(e=>JSON.parse(JSON.stringify(e))));
 const mark=n=>{n.e._x=n.e.x;n.e._r=n.e.x+n.e.w;n.kids.forEach(mark);};roots.forEach(mark);
 const flat=n=>[n.e,...n.kids.flatMap(flat)];
 // A picture or colour covering the whole page is a background, not content.
 const back=roots.filter(n=>n.e.w>=board.w*.95&&n.e.h>=board.h*.95&&!n.e.text),content=[...roots.filter(n=>!back.includes(n)),...back.flatMap(n=>n.kids.splice(0))];
 let height=H;
 if(ratio>=1){
  const dx=(W-board.w)/2;for(const n of content){const bar=n.e.w>=board.w*.95;shift(n,dx,0);if(bar){n.e.x=0;n.e.w=W;}}
  height=Math.max(H,...content.map(n=>n.e.y+n.e.h));
 }else{
  const pinned=content.filter(n=>n.e.w>=board.w*.9&&n.e.y+n.e.h>=board.h-2&&n.e.h<=board.h*.2),side=ratio<.75?content.filter(n=>n.e.h>=board.h*.8&&n.e.w<=board.w*.35&&n.kids.length):[];
  const main=content.filter(n=>!pinned.includes(n)&&!side.includes(n)),pad=W<=480?16:24;
  const sl=side.filter(n=>n.e.x<board.w/2).reduce((m,n)=>Math.max(m,n.e.x+n.e.w),0),sr=side.filter(n=>n.e.x>=board.w/2).reduce((m,n)=>Math.min(m,n.e.x),board.w);
  let y=main.length?flow(main,{x:sl,y:0,w:sr-sl},{x:0,y:0,w:W},pad,W/(sr-sl)):0;
  for(const n of side){shift(n,-n.e.x,y+24-n.e.y);const kids=n.kids;const was={...n.e};n.e.w=W;for(const k of kids)if(k.e.w>=was.w*.7)k.e.w=W-(was.w-k.e.w);const b=Math.max(...kids.map(k=>k.e.y+k.e.h));n.e.h=b-n.e.y+24;y=n.e.y+n.e.h;}
  const ph=pinned.map(n=>{shift(n,-n.e.x,0);const kids=n.kids;resize(n,W,ratio,16);return n.e.h;}).reduce((a,b)=>a+b,0);
  height=Math.max(H,Math.ceil(y+(ph?ph+16:pad)));let b=height;for(const n of pinned){shift(n,0,b-n.e.h-n.e.y);b=n.e.y;}
 }
 for(const n of back){n.e.x=0;n.e.y=0;n.e.w=W;n.e.h=height;}
 const placed=new Map([...back,...content].flatMap(flat).map(e=>[e.id,e]));
 const out=plain.map(e=>{const p=placed.get(e.id);delete p._x;delete p._r;for(const k of ['x','y','w','h'])p[k]=Math.round(p[k]);return p;});
 // Groups are rebuilt around the elements that belonged to them.
 const all=new Map(out.map(e=>[e.id,e]));
 const groups=src.filter(e=>e.type==='group').map(g=>({...JSON.parse(JSON.stringify(g))}));
 const members=id=>[...all.values()].filter(e=>e.parentId===id).concat(groups.filter(g=>g.parentId===id).flatMap(g=>members(g.id)));
 for(const g of groups){const m=members(g.id);if(!m.length)continue;g.x=Math.min(...m.map(e=>e.x));g.y=Math.min(...m.map(e=>e.y));g.w=Math.max(...m.map(e=>e.x+e.w))-g.x;g.h=Math.max(...m.map(e=>e.y+e.h))-g.y;all.set(g.id,g);}
 return {w:W,h:Math.round(height),elements:src.map(e=>all.get(e.id)||groups.find(g=>g.id===e.id))};
}
module.exports={BLOCKS,BLOCK_NAMES,buildBlock,adaptBoard};
