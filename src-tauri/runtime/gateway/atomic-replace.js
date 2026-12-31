'use strict';
// Windows refuses to replace a file while a scanner, backup or viewer briefly
// holds it open. Retry only those sharing errors for about 1.5 seconds, then
// surface the original error; the previous file and the temp file stay intact.
const fs=require('fs');
const sharing=new Set(['EPERM','EACCES','EBUSY']);
const pause=ms=>Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,ms);
function replaceFile(from,to,{rename=fs.renameSync,wait=pause,attempts=12}={}){
 for(let i=1;;i++){
  try{return rename(from,to);}
  catch(e){if(!sharing.has(e?.code)||i>=attempts)throw e;wait(Math.min(20*i,200));}
 }
}
module.exports={replaceFile};
