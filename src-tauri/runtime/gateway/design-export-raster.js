'use strict';
const fs=require('fs'),path=require('path'),{randomUUID}=require('crypto');
function dimensions(b,format){
 if(format==='png'){
  if(b.length<33||!b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))||b.toString('ascii',12,16)!=='IHDR'||b.readUInt32BE(8)!==13||b.toString('ascii',b.length-8,b.length-4)!=='IEND')throw Error('Invalid PNG');
  return [b.readUInt32BE(16),b.readUInt32BE(20)];
 }
 if(b.length<20||b[0]!==255||b[1]!==216||b[b.length-2]!==255||b[b.length-1]!==217)throw Error('Invalid JPEG');
 for(let i=2;i+4<b.length;){if(b[i++]!==255)throw Error('Invalid JPEG marker');while(b[i]===255)i++;const m=b[i++];if(m===218||m===217)break;if(m===1||m>=208&&m<=215)continue;const len=b.readUInt16BE(i);if(len<2||i+len>b.length)throw Error('Invalid JPEG segment');if([192,193,194].includes(m)){if(len<8||b[i+2]!==8||b[i+7]!==3)throw Error('Expected RGB 8-bit JPEG');return [b.readUInt16BE(i+5),b.readUInt16BE(i+3)];}i+=len;}
 throw Error('JPEG dimensions missing');
}
function pdfFromJpeg(jpeg,w,h){
 const scale=Math.min(0.75,14400/Math.max(w,h)),pw=(w*scale).toFixed(3),ph=(h*scale).toFixed(3);
 const parts=[Buffer.from('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n','latin1')],offsets=[0];let n=parts[0].length;
 function obj(id,content){offsets[id]=n;const b=Buffer.concat([Buffer.from(id+' 0 obj\n'),Buffer.isBuffer(content)?content:Buffer.from(content),Buffer.from('\nendobj\n')]);parts.push(b);n+=b.length;}
 obj(1,'<< /Type /Catalog /Pages 2 0 R >>');obj(2,'<< /Type /Pages /Count 1 /Kids [3 0 R] >>');
 obj(3,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+pw+' '+ph+'] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>');
 obj(4,Buffer.concat([Buffer.from('<< /Type /XObject /Subtype /Image /Width '+w+' /Height '+h+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+jpeg.length+' >>\nstream\n'),jpeg,Buffer.from('\nendstream')]));
 const stream='q\n'+pw+' 0 0 '+ph+' 0 0 cm\n/Im0 Do\nQ\n';
 obj(5,'<< /Length '+Buffer.byteLength(stream)+' >>\nstream\n'+stream+'endstream');
 parts.push(Buffer.from('xref\n0 6\n0000000000 65535 f \n'+offsets.slice(1).map(o=>String(o).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+n+'\n%%EOF\n'));
 return Buffer.concat(parts);
}
function safeDirectory(dir){
 dir=path.resolve(dir);const root=path.parse(dir).root;let cur=root;
 for(const part of path.relative(root,dir).split(path.sep).filter(Boolean)){cur=path.join(cur,part);try{const st=fs.lstatSync(cur);if(!st.isDirectory()||st.isSymbolicLink())throw Error('Unsafe export directory: '+cur);}catch(e){if(e.code!=='ENOENT')throw e;fs.mkdirSync(cur);}}
 return dir;
}
function saveRaster(dir,board,format,base64){
 if(!['png','jpg','pdf'].includes(format))throw Error('Unsupported export format');
 if(typeof base64!=='string'||base64.length>44e6||!/^([A-Za-z0-9+/]{4})*([A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(base64))throw Error('Invalid or oversized rendered image');
 let b=Buffer.from(base64,'base64');const [w,h]=dimensions(b,format==='png'?'png':'jpg');
 const scale=Math.min(2,4096/Math.max(board.w,board.h));if(w!==Math.max(1,Math.round(board.w*scale))||h!==Math.max(1,Math.round(board.h*scale)))throw Error('Rendered dimensions do not match selected artboard');
 if(format==='pdf')b=pdfFromJpeg(b,w,h);
 const name=(String(board.name||'artboard').toLowerCase().replace(/[^a-z0-9]+/g,'-').slice(0,60)||'artboard')+'-'+randomUUID().slice(0,8)+'.'+format;
 const dest=path.join(safeDirectory(dir),name);fs.writeFileSync(dest,b,{flag:'wx'});
 return {ok:true,files:[name],path:dir,width:w,height:h,bytes:b.length};
}
module.exports={dimensions,pdfFromJpeg,safeDirectory,saveRaster};