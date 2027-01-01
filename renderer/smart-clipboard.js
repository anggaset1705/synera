'use strict';
// 12,000 UTF-16 code units or 200 lines; short text uses native paste.
const clipboardPending=new Map();
function clipboardDraftHtml(key){
 const files=sessionFiles.get(key)||[],pending=clipboardPending.get(key);
 const safePreview=f=>typeof f.preview==='string'&&/^(?:file:\/\/\/|asset:\/\/localhost\/|http:\/\/asset\.localhost\/)/i.test(f.preview)?e(f.preview):'';
 return files.map(f=>{
  const preview=safePreview(f),visual=preview&&['image','video'].includes(f.kind);
  const label=wt('Buang lampiran','Remove attachment','移除附件');
  return '<div class="clipboard-chip '+(visual?'clipboard-visual':'clipboard-document')+'">'+(visual?(f.kind==='image'?'<img src="'+preview+'" alt="'+e(f.name)+'">':'<video src="'+preview+'" muted preload="metadata" playsinline></video>'):'<span class="clipboard-file-icon">'+icon('file')+'</span><span class="clipboard-file-info"><b title="'+e(f.name)+'">'+e(f.name)+'</b><small>'+e(engine.fileSize(f.size))+'</small></span>')+'<button type="button" class="clipboard-remove" data-act="remove-file" data-id="'+e(f.id)+'" title="'+label+'" aria-label="'+label+'">×</button></div>';
 }).join('')+(pending?'<div class="clipboard-chip clipboard-pending" role="status">'+e(wt('Menambahkan lampiran…','Adding attachments…','正在添加附件…'))+'</div>':'');
}
async function importClipboardFiles(key,files){
 if(!key||!files.length)return false;
 if(clipboardPending.has(key)){notify(wt('Lampiran masih ditambahkan.','Attachments are still importing.','附件仍在导入中。'));return false}
 const existing=sessionFiles.get(key)||[];
 if(existing.length+files.length>5||files.some(f=>f.size<1||f.size>50*1024*1024)||[...existing,...files].reduce((n,f)=>n+f.size,0)>150*1024*1024){notify(wt('Maksimal 5 file, 50 MB/file, total 150 MB.','Maximum 5 files, 50 MB each, 150 MB total.','最多 5 个文件，每个 50 MB，总计 150 MB。'));return false}
 clipboardPending.set(key,true);updateView(true);
 try{
  const r=await api.dropAttachments(files);if(!r?.ok)throw Error(r?.error||'Import failed');
  if(!engine.addDraftFiles(key,r.files))throw Error('Draft no longer available or attachment limit reached');
  return true;
 }catch(err){notify(String(err.message||err));return false}
 finally{clipboardPending.delete(key);updateView(true);}
}
document.addEventListener('paste',ev=>{
 const input=ev.target;if(input.id!=='message'||!input.closest('#app')||!room||!ev.clipboardData)return;
 const data=ev.clipboardData,files=Array.from(data.files||[]);
 if(!files.length)for(const item of Array.from(data.items||[])){if(item.kind==='file'){const f=item.getAsFile();if(f)files.push(f);}}
 const text=data.getData('text/plain')||'';
 if(files.length){ev.preventDefault();importClipboardFiles(room,files.map((f,i)=>f.name&&f.name!=='image.png'?f:new File([f],'pasted-image-'+Date.now()+'-'+(i+1)+'.'+(f.type.split('/')[1]||'png').replace('jpeg','jpg'),{type:f.type})));return}
 if(text.length>=12000||text.split('\n').length>=200){
  ev.preventDefault();const key=room,start=input.selectionStart,end=input.selectionEnd,original=input.value;
  const f=new File([text],'pasted-text-'+new Date().toISOString().slice(11,19).replace(/:/g,'')+'.txt',{type:'text/plain;charset=utf-8'});
  importClipboardFiles(key,[f]).then(ok=>{if(!ok&&room===key&&document.querySelector('#message')===input&&input.value===original){input.setRangeText(text,start,end,'end');input.dispatchEvent(new Event('input',{bubbles:true}));}});
 }
});