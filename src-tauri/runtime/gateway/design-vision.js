'use strict';
// Looking at a design: what the picture must prove, what SYNERA measures in the
// picture itself, and how a judgement is read. An agent only counts as having
// seen a picture when it repeats a random code that exists nowhere but in that
// picture. Nothing here talks to a provider.
const fs=require('fs'),zlib=require('zlib'),{randomInt,createHash}=require('crypto');
const ALPHABET='ACDEFHJKLMNPRTUVWXY3479';
const MAX_PICTURES=5,MAX_FINDINGS=12;
function newCode(){let s='';for(let i=0;i<5;i++)s+=ALPHABET[randomInt(ALPHABET.length)];return s;}
const plainCode=v=>String(v||'').toUpperCase().replace(/[^A-Z0-9]/g,'');
const num=v=>{const x=Number(v);return Number.isFinite(x)?x:null;};
const short=(v,max)=>[...String(v||'').replace(/[\u0000-\u001f\u007f]+/g,' ').trim()].slice(0,max).join('');

// ---------- the picture itself ----------
// Reads the PNG written by the local preview: 8 bit RGB or RGBA, not interlaced.
// Anything else returns null: "not measured" is never reported as a problem.
function decodePng(buf){
 if(!Buffer.isBuffer(buf)||buf.length<57||buf.readUInt32BE(0)!==0x89504e47||buf.toString('latin1',12,16)!=='IHDR')return null;
 const w=buf.readUInt32BE(16),h=buf.readUInt32BE(20),type=buf[25],bpp=type===6?4:type===2?3:0;
 if(buf[24]!==8||!bpp||buf[28]!==0||!w||!h||w*h>40e6)return null;
 const idat=[];for(let p=8;p+12<=buf.length;){const n=buf.readUInt32BE(p),t=buf.toString('latin1',p+4,p+8);if(p+12+n>buf.length)return null;if(t==='IDAT')idat.push(buf.subarray(p+8,p+8+n));if(t==='IEND')break;p+=12+n;}
 const stride=w*bpp;let raw;try{raw=zlib.inflateSync(Buffer.concat(idat),{maxOutputLength:(stride+1)*h+1});}catch{return null;}
 if(raw.length<(stride+1)*h)return null;
 const out=Buffer.allocUnsafe(stride*h);
 for(let y=0;y<h;y++){
  const f=raw[y*(stride+1)],s=y*(stride+1)+1,d=y*stride;if(f>4)return null;
  for(let x=0;x<stride;x++){
   const a=x>=bpp?out[d+x-bpp]:0,b=y?out[d+x-stride]:0,c=y&&x>=bpp?out[d+x-stride-bpp]:0;let v=raw[s+x];
   if(f===1)v+=a;else if(f===2)v+=b;else if(f===3)v+=(a+b)>>1;else if(f===4){const p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c);v+=pa<=pb&&pa<=pc?a:pb<=pc?b:c;}
   out[d+x]=v&255;
  }
 }
 return {w,h,bpp,data:out};
}
const GRID=24;
// Measured facts about the artboard area (without the code strip). view = the
// layout the page was made with, in CSS pixels; board = its size in the design.
function measure(png,view,board){
 const img=decodePng(png);if(!img)return null;
 const k=img.w/view.width,x0=0,y0=Math.round(view.strip*k),w=Math.min(img.w,Math.floor(view.boardW*k)),h=Math.min(img.h-y0,Math.floor(view.boardH*k));
 if(w<8||h<8)return null;
 const {data,bpp}=img,stride=img.w*bpp,row=y=>data.subarray((y0+y)*stride+x0*bpp,(y0+y)*stride+(x0+w)*bpp);
 const flat=new Uint8Array(h),first=[];
 for(let y=0;y<h;y++){const r=row(y);let same=1;for(let i=bpp;i<r.length&&same;i+=bpp)for(let c=0;c<3;c++)if(Math.abs(r[i+c]-r[c])>2){same=0;break;}flat[y]=same;first.push(r[0]<<16|r[1]<<8|r[2]);}
 let band={y:0,h:0},start=-1;
 for(let y=0;y<=h;y++){
  if(y<h&&flat[y]&&start>=0&&first[y]===first[start])continue;
  if(start>=0&&y-start>band.h)band={y:start,h:y-start};
  start=y<h&&flat[y]?y:-1;
 }
 const cells=[];for(let gy=0;gy<GRID;gy++)for(let gx=0;gx<GRID;gx++){
  const m=createHash('sha1'),a=Math.floor(gx*w/GRID)*bpp,b=Math.max(a+bpp,Math.floor((gx+1)*w/GRID)*bpp);
  for(let y=Math.floor(gy*h/GRID);y<Math.max(Math.floor(gy*h/GRID)+1,Math.floor((gy+1)*h/GRID));y++)m.update(row(y).subarray(a,b));cells.push(m.digest('hex').slice(0,8));
 }
 const scale=board.h/h;
 return {blank:band.h>=h*.995,flatBand:{y:Math.round(band.y*scale),h:Math.round(band.h*scale),share:Math.round(band.h/h*100)/100},cells};
}
function changedShare(a,b){if(!a?.cells||!b?.cells||a.cells.length!==b.cells.length)return null;return Math.round(a.cells.filter((c,i)=>c!==b.cells[i]).length/a.cells.length*1000)/1000;}
// One line per picture for the prompt. "before" = the same artboard in the last review.
function factLine(p){
 const f=p.facts;if(!f)return p.label+': not measured';
 const s=[];if(f.blank)s.push('the picture is ONE flat colour although the artboard has elements');
 else if(f.flatBand.share>=.35)s.push('the largest completely empty band is y '+f.flatBand.y+' to '+(f.flatBand.y+f.flatBand.h)+' ('+Math.round(f.flatBand.share*100)+'% of the height)');
 if(p.changed===0)s.push('looks EXACTLY the same as in the previous review');else if(p.changed>0)s.push(Math.max(1,Math.round(p.changed*100))+'% of the picture changed since the previous review');
 return p.label+': '+(s.join('; ')||'nothing unusual measured');
}

// ---------- what an agent answers ----------
function readSeen(reply,pictures){
 if(reply?.cannot_see===true)return 'unseen';
 const seen=Array.isArray(reply?.seen)?reply.seen:[];
 return pictures.length&&pictures.every(p=>seen.some(s=>plainCode(s?.picture)===p.label&&plainCode(s?.code)===p.code))?'verified':'mismatch';
}
function area(v,board){
 if(v&&!Array.isArray(v)&&typeof v==='object')v=[v.x,v.y,v.w??v.width,v.h??v.height];
 if(!Array.isArray(v)||v.length!==4)return null;const n=v.map(num);if(n.some(x=>x===null)||n[2]<=0||n[3]<=0)return null;
 const x=Math.max(0,Math.min(board.w,n[0])),y=Math.max(0,Math.min(board.h,n[1])),w=Math.min(board.w-x,n[2]),h=Math.min(board.h-y,n[3]);
 return w>0&&h>0?[x,y,w,h].map(Math.round):null;
}
// Elements a marked area is about: small things inside it, or what surrounds it.
function elementsAt(state,artboardId,box,max=4){
 if(!box)return [];const [x,y,w,h]=box,board=state.artboards.find(a=>a.id===artboardId),full=board?board.w*board.h*.85:Infinity;
 return state.elements.filter(e=>e.artboardId===artboardId&&e.type!=='group'&&e.w>0&&e.h>0&&(e.w*e.h<full||w*h>=full)).map(e=>{
  const i=Math.max(0,Math.min(x+w,e.x+e.w)-Math.max(x,e.x))*Math.max(0,Math.min(y+h,e.y+e.h)-Math.max(y,e.y));
  return {id:e.id,size:e.w*e.h,fit:Math.max(i/(e.w*e.h)>=.5?1:0,i/(w*h)>=.6?.5:0)};
 }).filter(e=>e.fit).sort((a,b)=>b.fit-a.fit||a.size-b.size).slice(0,max).map(e=>e.id);
}
// Findings are data from an agent: bounded, placed on a pictured artboard, and
// linked to elements by SYNERA. Throws only for a shape that must be corrected.
function readFindings(reply,pictures,state){
 if(reply.findings==null)return [];
 if(!Array.isArray(reply.findings))throw Error('"findings" must be a list');
 return reply.findings.slice(0,MAX_FINDINGS).map(f=>{
  const problem=short(f?.problem,400),p=pictures.find(p=>p.label===plainCode(f?.picture))||(pictures.length===1?pictures[0]:null);
  if(problem.length<4)throw Error('Every finding needs a "problem"');if(!p)throw Error('Every finding needs the "picture" it was seen in, such as "P1"');
  const box=area(f.area,p.board);return {artboardId:p.artboardId,name:p.board.name,area:box,elementIds:elementsAt(state,p.artboardId,box),severity:/^(?:must|error|high|critical)$/i.test(f.severity)?'must':'could',problem};
 });
}
const ANSWER='"seen":[{"picture":"P1","code":"the 5 characters written in the dark strip at the top of that picture"}] with one entry per picture, "findings":[{"picture":"P1","area":[x,y,w,h],"severity":"must"|"could","problem":"what looks wrong and how to improve it, in the owner\'s language"}]';
const HOW='Really look at each attached picture: overall layout and balance, empty or crowded areas, alignment and spacing, hierarchy, whether every text is complete and readable, colours, and whether it looks like what the owner asked for. area is in artboard pixels (the same coordinates as the elements), without the dark strip; the strip is not part of the design. severity "must" is only for something the owner would call broken or missing; matters of taste are "could". Never guess a code: if you cannot open a picture, answer "cannot_see":true and "seen":[] instead, and do not describe how it looks.';
function pictureText(pictures){return pictures.map(p=>p.label+(p.fromCode?' = web page of artboard ':' = artboard ')+JSON.stringify(p.board.name)+' (id '+p.artboardId+', '+p.board.w+'x'+p.board.h+' px, shown at '+Math.round(p.view.scale*100)+'%)').join('; ')+'\nMeasured by SYNERA in the pictures: '+pictures.map(factLine).join(' | ');}
// Validation used while an answer is read. A wrong code gets one correction;
// a second one is recorded as unproven instead of stopping saved work.
function seenGate(shot){let wrong=0;return reply=>{
 if(shot.status==='upload')return;const r=readSeen(reply,shot.items);
 if(r==='mismatch'&&++wrong<2)throw Error('the codes in "seen" do not match the attached pictures. Look at the dark strip at the top of each picture again, or answer "cannot_see":true');
 shot.status=r==='mismatch'?'unproven':r;
};}
// Codes for a failure that certainly happened before anything was sent.
const UPLOAD=new Set(['UPLOAD_NOT_SUPPORTED','UPLOAD_REJECTED','UPLOAD_UNCONFIRMED','UPLOAD_BUSY','UPLOAD_PLAN','UPLOAD_FAILED','UNSENT_ATTACHMENT']);

// ---------- saved judgements of one room ----------
class VisionLog{
 constructor(file,max=24){this.file=file;this.max=max;this.rows=[];const v=require('./safe-json').loadJson(file).value;if(Array.isArray(v?.rows))this.rows=v.rows.filter(r=>r&&typeof r.id==='string'&&Array.isArray(r.boards)&&Array.isArray(r.findings)).slice(-max);}
 add(row){this.rows.push(row);this.rows=this.rows.slice(-this.max);require('./safe-json').saveJson(this.file,{schema:1,rows:this.rows},{indent:0});return row;}
 list(){return JSON.parse(JSON.stringify(this.rows));}
}
module.exports={newCode,decodePng,measure,changedShare,factLine,readSeen,readFindings,elementsAt,pictureText,seenGate,VisionLog,ANSWER,HOW,UPLOAD,MAX_PICTURES};
