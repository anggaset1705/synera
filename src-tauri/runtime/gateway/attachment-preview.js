'use strict';
const fs=require('fs'),path=require('path');
const {TextDecoder}=require('util');
const MAX_TEXT=512*1024;
const textual=new Set('.txt .md .markdown .log .csv .tsv .json .jsonl .js .jsx .mjs .cjs .ts .tsx .py .html .htm .css .scss .xml .svg .yaml .yml .sql .sh .bash .ps1 .bat .cmd .rs .go .java .cs .c .h .cpp .hpp .rb .php .kt .ini .toml .cfg .conf .vue .svelte .dockerfile'.split(' '));
function zipEntries(b){
 let e=-1;for(let i=b.length-22;i>=Math.max(0,b.length-65557);i--)if(b.readUInt32LE(i)===0x06054b50&&i+22+b.readUInt16LE(i+20)===b.length){e=i;break}
 if(e<0||b.readUInt16LE(e+4)||b.readUInt16LE(e+6))throw Error('ZIP directory not supported');
 const count=b.readUInt16LE(e+10),size=b.readUInt32LE(e+12),start=b.readUInt32LE(e+16);if(count===65535||start+size>e)throw Error('ZIP64 or invalid directory');
 let i=start;const entries=[];
 for(let n=0;n<count;n++){
  if(i+46>start+size||b.readUInt32LE(i)!==0x02014b50)throw Error('Invalid ZIP entry');
  const len=b.readUInt16LE(i+28),extra=b.readUInt16LE(i+30),comment=b.readUInt16LE(i+32),end=i+46+len+extra+comment;if(end>start+size)throw Error('Invalid ZIP entry length');
  if(entries.length<500)entries.push({name:b.subarray(i+46,i+46+len).toString('utf8').replace(/[\x00-\x1f]/g,'?'),size:b.readUInt32LE(i+24)});i=end;
 }
 return {kind:'archive',entries,total:count};
}
async function renderPdf(canonical,page){
 if(!Number.isSafeInteger(page)||page<1||page>100000)throw Error('Invalid PDF page');
 if(process.platform!=='win32')throw Error('PDF preview requires Windows');
 const execFile=require('child_process').execFile;
 const result=await new Promise((resolve,reject)=>execFile(path.join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe'),['-NoLogo','-NoProfile','-NonInteractive','-File',path.join(__dirname,'pdf-preview.ps1'),'-File',canonical,'-Page',String(page)],{windowsHide:true,timeout:20000,maxBuffer:12*1024*1024},(err,stdout)=>err?reject(Error('PDF rendering failed or timed out')):resolve(stdout)));
 const r=JSON.parse(result),b=Buffer.from(r.data,'base64');
 if(r.page!==page||!Number.isSafeInteger(r.pages)||r.pages<page||b.length<33||b.length>8000000||!b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))||b.readUInt32BE(16)<1||b.readUInt32BE(20)<1||b.readUInt32BE(16)>1400||b.readUInt32BE(20)>1400)throw Error('Invalid PDF render');
 return {kind:'pdf',page:r.page,pages:r.pages,data:r.data};
}
async function inspectAttachment(item,page=1){
 if(!item?.path)throw Error('Attachment not available');
 // Refuse replaced files, directory escapes, symlinks and huge files.
 const canonical=await fs.promises.realpath(item.path);
 if(path.resolve(canonical)!==path.resolve(item.path))throw Error('Attachment path changed');
 const st=await fs.promises.stat(canonical);if(!st.isFile()||st.size>50*1024*1024)throw Error('Invalid attachment');
 const ext=path.extname(item.name).toLowerCase();
 if(ext==='.zip'||ext==='.docx'||ext==='.xlsx'||ext==='.pptx')return {...zipEntries(await fs.promises.readFile(canonical)),extension:ext};
 if(ext==='.pdf')return renderPdf(canonical,page);
 if(!textual.has(ext)&&!['Dockerfile','Makefile'].includes(item.name))return {kind:'binary'};
 if(st.size>MAX_TEXT)return {kind:'binary',reason:'large'};
 const b=await fs.promises.readFile(canonical);
 if(b.includes(0))return {kind:'binary'};
 try{return {kind:'text',content:new TextDecoder('utf-8',{fatal:true}).decode(b),extension:ext};}catch{return {kind:'binary',reason:'encoding'}}
}
module.exports={inspectAttachment,zipEntries,MAX_TEXT};