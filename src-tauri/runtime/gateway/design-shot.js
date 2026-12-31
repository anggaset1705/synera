'use strict';
// Picture of one saved artboard. The page is offered once, on this computer
// only, behind a random path, and is gone as soon as the picture exists.
const http=require('http'),{randomBytes}=require('crypto');
const {boardPage,viewport,STRIP}=require('./design-render');
async function shootBoard({state,artboardId,capture,stamp=null,timeoutMs=30000}){
 const board=(state.artboards||[]).find(a=>a.id===artboardId);
 if(!board)throw Error('Artboard tidak ditemukan: '+artboardId);
 if(!state.elements.some(e=>e.artboardId===board.id))throw Error('Artboard masih kosong.');
 const html=boardPage(board,state.elements,stamp),v=viewport(board,stamp?STRIP:0),key='/'+randomBytes(24).toString('hex');
 const server=http.createServer((req,res)=>{
  const ok=req.method==='GET'&&req.url===key;
  res.writeHead(ok?200:404,{'content-type':'text/html; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff','content-security-policy':"default-src 'none'; img-src data:; style-src 'unsafe-inline'"});res.end(ok?html:'');
 });
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 let timer;
 try{
  const files=await Promise.race([capture('http://127.0.0.1:'+server.address().port+key,v.width,v.height),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Gambar desain tidak selesai tepat waktu.')),timeoutMs);})]);
  if(!Array.isArray(files)||!files.length)throw Error('Gambar desain kosong.');
  return {files,board:{id:board.id,name:board.name,w:board.w,h:board.h},revision:state.revision,view:v};
 }finally{clearTimeout(timer);server.closeAllConnections?.();server.close();}
}
module.exports={shootBoard};
