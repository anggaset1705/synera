'use strict';
// Advanced Design Studio operations (0.17.0). Each function works on the open
// DesignCanvas inside its transaction: a thrown error leaves the file as it was.
const crypto=require('crypto');
const {buildBlock,adaptBoard}=require('./design-kit');
const {audit}=require('./design-audit');
const uid=p=>p+'-'+crypto.randomUUID().slice(0,8),now=()=>new Date().toISOString(),clone=v=>JSON.parse(JSON.stringify(v));
const int=(v,name)=>{if(v==null||v==='')return null;const n=Number(v);if(!Number.isFinite(n)||Math.abs(n)>100000)throw Error('Nilai '+name+' tidak valid.');return Math.round(n);};
const line=(v,max)=>{if(typeof v!=='string')throw Error('Teks tidak valid.');const s=v.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g,' ').trim();if(!s)throw Error('Teks kosong.');if([...s].length>max)throw Error('Teks terlalu panjang (maksimal '+max+' karakter).');return s;};
const NEW_OPS=['create_block','duplicate_artboard','align_elements','distribute_elements','audit_design','add_comment','resolve_comment'];
// Comments are talk about the design, not a change to it: they do not move the
// revision, so a handoff or a saved checkpoint of the same design stays valid.
const NOTE_OPS=new Set(['add_comment','resolve_comment']);
const MAX_COMMENTS=300;
const bounds=els=>{const x=Math.min(...els.map(e=>e.x)),y=Math.min(...els.map(e=>e.y));return {x,y,w:Math.max(...els.map(e=>e.x+e.w))-x,h:Math.max(...els.map(e=>e.y+e.h))-y};};
function pick(canvas,member,args,min){
 const ids=args.elementIds||args.ids;
 if(!Array.isArray(ids)||ids.length<min||ids.length>60||new Set(ids).size!==ids.length)throw Error('Pilih '+min+'–60 elemen yang berbeda.');
 let els=ids.map(id=>canvas._element(id));
 if(new Set(els.map(e=>e.artboardId)).size!==1)throw Error('Elemen harus berada di artboard yang sama.');
 // A child that travels with a selected group must not move twice.
 els=els.filter(e=>!ancestors(canvas,e).some(id=>ids.includes(id)));
 if(els.length<min)throw Error('Pilih elemen yang bukan bagian dari grup terpilih yang sama.');
 canvas._checkLocks(member,els.flatMap(e=>[e,...carried(canvas,e)]));return els;
}
function ancestors(canvas,e){const out=[];let p=e.parentId;while(p&&!out.includes(p)){out.push(p);p=canvas.data.elements.find(x=>x.id===p)?.parentId;}return out;}
const carried=(canvas,e)=>e.type==='group'?canvas._descendants(e.id):[];
function moveBy(canvas,member,e,dx,dy){for(const x of [e,...carried(canvas,e)]){x.x=Math.round((x.x+dx)*100)/100;x.y=Math.round((x.y+dy)*100)/100;canvas._touch(member,x);}}
const HANDLERS={
 create_block(c,member,args){
  const D=c.data,name=String(args.block||args.kind||args.name||'').trim().toLowerCase().replace(/[\s_]+/g,'-');
  const board=args.artboardId?c._artboard(args.artboardId):D.artboards.at(-1);if(!board)throw Error('Belum ada artboard. Buat dulu dengan design_create_artboard.');
  const built=buildBlock(name,{board,x:int(args.x,'x'),y:int(args.y,'y'),w:int(args.w??args.width,'w'),texts:args.texts});
  const made=built.els.map(e=>{const el=c._dispatch(member,'create_'+e.type,{...e,artboardId:board.id}).element;return D.elements.find(x=>x.id===el.id);});
  let group=null;
  if(made.length>1)group=c._dispatch(member,'group_elements',{ids:made.map(e=>e.id),name:args.block&&args.name?String(args.name).slice(0,200):built.els[0].name}).group;
  c._cursorAtElement(member,'create_block',group||made[0]);c._activity(member,'create_block',(group||made[0]).id,name);
  return {block:name,group,elements:made.map(clone),element:clone(group||made[0]),detail:name};
 },
 duplicate_artboard(c,member,args,{PRESETS}){
  const D=c.data,src=c._artboard(args.id||args.artboardId),kind=args.kind?String(args.kind).toLowerCase():null;
  if(kind&&!PRESETS[kind])throw Error('Ukuran tujuan tidak dikenal: '+kind.slice(0,40));
  const w=int(args.w??args.width,'w')??(kind?PRESETS[kind].w:src.w),h=int(args.h??args.height,'h')??(kind?PRESETS[kind].h:src.h);
  if(w<200||w>4000||h<200||h>20000)throw Error('Ukuran artboard di luar batas (200–4000 lebar).');
  const sized=w!==src.w,own=D.elements.filter(e=>e.artboardId===src.id);
  const plan=sized?adaptBoard(src,own,{w,h}):{w,h:Math.max(h,sized?0:Math.min(src.h,h)),elements:own.map(clone)};
  if(D.elements.length+plan.elements.length>6000)throw Error('Dokumen desain sudah terlalu besar untuk disalin.');
  const right=D.artboards.filter(a=>a.pageId===src.pageId).reduce((m,a)=>Math.max(m,a.x+a.w),0);
  const title=args.name?line(String(args.name),200):src.name.slice(0,170)+(sized?' – '+(kind||w+'px'):' salinan');
  const board={...clone(src),id:uid('ab'),name:title,kind:kind||src.kind,x:right+80,y:src.y,w:plan.w,h:plan.h,owner:member.name,sourceArtboardId:src.id};
  const ids=new Map(plan.elements.map(e=>[e.id,uid('el')])),at=now();
  const copies=plan.elements.map(e=>({...e,id:ids.get(e.id),artboardId:board.id,parentId:ids.get(e.parentId)||null,owner:member.name,updatedAt:at,lockedBy:null,lockExpiresAt:null}));
  D.artboards.push(board);D.elements.push(...copies);c._lock(member,copies);
  c._cursor(member,'duplicate_artboard',board.x+board.w/2,board.y+40,board.id);c._activity(member,'duplicate_artboard',board.id,src.name+' → '+board.name);
  return {artboard:clone(board),from:src.id,adapted:sized,elements:copies.length,elementIds:copies.slice(0,120).map(e=>({id:e.id,name:e.name})),check:sized?audit(D,{artboardIds:[board.id]}):undefined,detail:board.name};
 },
 align_elements(c,member,args){
  const to=String(args.align||args.to||'');if(!['left','center','right','top','middle','bottom'].includes(to))throw Error('align harus left, center, right, top, middle, atau bottom.');
  const els=pick(c,member,args,1),board=c._artboard(els[0].artboardId),b=els.length===1||args.relativeTo==='artboard'?{x:0,y:0,w:board.w,h:board.h}:bounds(els);
  for(const e of els){const dx=to==='left'?b.x-e.x:to==='center'?b.x+(b.w-e.w)/2-e.x:to==='right'?b.x+b.w-e.w-e.x:0,dy=to==='top'?b.y-e.y:to==='middle'?b.y+(b.h-e.h)/2-e.y:to==='bottom'?b.y+b.h-e.h-e.y:0;moveBy(c,member,e,dx,dy);}
  c._cursorAtElement(member,'align_elements',els[0]);c._activity(member,'align_elements',els[0].id,to+' × '+els.length);
  return {elements:els.map(({id,x,y,w,h})=>({id,x,y,w,h})),detail:to};
 },
 distribute_elements(c,member,args){
  const axis=args.axis==='y'||args.axis==='vertical'?'y':args.axis==='x'||args.axis==='horizontal'||args.axis==null?'x':null;if(!axis)throw Error('axis harus x atau y.');
  const gap=int(args.gap,'gap'),els=pick(c,member,args,gap==null?3:2),size=axis==='x'?'w':'h',b=bounds(els),order=[...els].sort((p,q)=>p[axis]-q[axis]);
  const space=gap??(b[size]-els.reduce((s,e)=>s+e[size],0))/(els.length-1);let at=b[axis];
  for(const e of order){moveBy(c,member,e,axis==='x'?at-e.x:0,axis==='y'?at-e.y:0);at+=e[size]+space;}
  c._cursorAtElement(member,'distribute_elements',order[0]);c._activity(member,'distribute_elements',order[0].id,axis+' × '+els.length);
  return {elements:order.map(({id,x,y,w,h})=>({id,x,y,w,h})),gap:Math.round(space*100)/100,detail:axis};
 },
 audit_design(c,member,args){
  const ids=args.artboardIds||(args.artboardId||args.id?[args.artboardId||args.id]:null);if(ids)ids.forEach(id=>c._artboard(id));
  const report=audit(c.data,{artboardIds:ids});c._activity(member,'audit_design',ids?.[0]||null,report.errors+' / '+report.warnings);
  return {report,detail:report.errors+' masalah, '+report.warnings+' saran'};
 },
 add_comment(c,member,args){
  const D=c.data,el=args.elementId?c._element(args.elementId):null,board=c._artboard(el?el.artboardId:args.artboardId);
  const text=line(args.text,1000);if(D.comments.filter(x=>!x.resolved).length>=MAX_COMMENTS)throw Error('Terlalu banyak komentar terbuka. Selesaikan dulu sebagian.');
  const x=int(args.x,'x'),y=int(args.y,'y'),clamp=(v,max)=>Math.max(0,Math.min(max,v));
  const item={id:uid('cm'),artboardId:board.id,elementId:el?.id||null,x:clamp(x??(el?el.x+el.w:24),board.w),y:clamp(y??(el?el.y:24),board.h),text,author:member.name,at:now(),resolved:null};
  // The pin stays on the spot that was pointed at, also after the element moves.
  if(el){item.dx=Math.max(0,Math.min(el.w,item.x-el.x));item.dy=Math.max(0,Math.min(el.h,item.y-el.y));}
  D.comments.push(item);
  // Only finished talk is dropped when the list is long.
  while(D.comments.length>MAX_COMMENTS){const i=D.comments.findIndex(x=>x.resolved);if(i<0)break;D.comments.splice(i,1);}
  c._activity(member,'add_comment',el?.id||board.id,text.slice(0,200));return {comment:clone(item),detail:text.slice(0,60)};
 },
 resolve_comment(c,member,args){
  const item=c.data.comments.find(x=>x.id===(args.id||args.commentId));if(!item)throw Error('Komentar tidak ditemukan.');
  if(args.resolved===false)item.resolved=null;else item.resolved={by:member.name,at:now(),note:args.note?line(String(args.note),300):''};
  c._activity(member,'resolve_comment',item.elementId||item.artboardId,item.text.slice(0,200));return {comment:clone(item),detail:item.text.slice(0,60)};
 }
};
function normalizeComments(list){return (Array.isArray(list)?list:[]).filter(c=>c&&typeof c==='object'&&typeof c.id==='string'&&typeof c.text==='string'&&typeof c.artboardId==='string').slice(-MAX_COMMENTS*2);}
module.exports={NEW_OPS,NOTE_OPS,HANDLERS,normalizeComments};
