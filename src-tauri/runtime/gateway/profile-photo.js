'use strict';
const fs=require('fs'),path=require('path');
const {nativeImage}=require('electron');
const MAX=10*1024*1024;
function normalizeProfilePhoto(file){
  const stat=fs.statSync(file);
  if(!stat.isFile()||stat.size>MAX)throw Error('Pilih foto JPG atau PNG maksimal 10 MB.');
  const ext=path.extname(file).toLowerCase();
  if(!['.jpg','.jpeg','.png'].includes(ext))throw Error('Format foto harus JPG atau PNG.');
  const image=nativeImage.createFromPath(file);
  if(image.isEmpty())throw Error('File foto tidak dapat dibaca.');
  const {width,height}=image.getSize();if(!width||!height)throw Error('Ukuran foto tidak valid.');
  const side=Math.min(width,height);
  const cropped=image.crop({x:Math.floor((width-side)/2),y:Math.floor((height-side)/2),width:side,height:side}).resize({width:192,height:192,quality:'best'});
  const buffer=cropped.toJPEG(85);
  if(!buffer.length||buffer.length>85000)throw Error('Foto tidak dapat diproses.');
  return 'data:image/jpeg;base64,'+buffer.toString('base64');
}
module.exports={normalizeProfilePhoto};
