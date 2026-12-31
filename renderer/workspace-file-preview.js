'use strict';
async function wsClearPreview(w){
 if(w.editor?.dirty&&!await syneraAsk(wt('Buang perubahan yang belum disimpan?','Discard unsaved edits?','丢弃未保存的更改？'),{danger:true,ok:wt('Buang','Discard','丢弃')}))return false;
 w.editor=null;w.mediaId=null;w.attachmentPreview=null;return true;
}
function wsEditorHtml(ed){
 const label=ed.name||'Code',lang=ed.lang||window.SyneraSyntax.fromName(label,ed.content),dirty=ed.dirty?' *':'';
 const text=String(ed.content||'');
 return '<div class="syntax-editor"><div class="ws-section-head"><b class="ellipsis">'+e(label+dirty)+'</b>'+button(wt('Kembali','Back','返回'),'media-back','folder','quiet')+'</div><div class="code-head"><span>'+e(lang)+'</span><span class="code-actions">'+button(wt('Salin','Copy','复制'),'editor-copy','copy','quiet')+'</span></div><div class="syntax-editor-bar">'+button(wt('Undo','Undo','撤销'),'editor-undo','history','quiet')+button(wt('Redo','Redo','重做'),'editor-redo','refresh','quiet')+'<input type="search" id="ws-code-find" placeholder="'+e(wt('Cari kode','Find code','查找代码'))+'">'+button(wt('Cari','Find','查找'),'editor-find','search','quiet')+button(ed.path?wt('Simpan','Save','保存'):wt('Simpan salinan','Save copy','保存副本'),'editor-save','download','quiet')+'</div><div class="syntax-edit-area"><div class="syntax-edit-gutter" id="ws-code-gutter" aria-hidden="true">'+text.split('\n').map((_,i)=>i+1).join('\n')+'</div><div class="syntax-edit-layer"><pre id="ws-code-color" aria-hidden="true">'+window.SyneraSyntax.tokenize(text,lang)+'\n</pre><textarea id="ws-code-editor" wrap="off" spellcheck="false" aria-label="'+e(wt('Editor kode','Code editor','代码编辑器'))+'">'+e(text)+'</textarea></div></div><div class="syntax-editor-note">'+e(ed.path?wt('Simpan ke file proyek. Kode tidak dijalankan otomatis.','Save to the project file. Code is never run automatically.','保存到项目文件。代码不会自动运行。'):wt('File asli tidak diubah; simpan hasil edit sebagai salinan.','Original remains unchanged; save edits as a copy.','原始文件保持不变，将编辑结果保存为副本。'))+'</div></div>';
}
function wsCodeSync(){
 const input=$('#ws-code-editor'),pre=$('#ws-code-color'),gutter=$('#ws-code-gutter'),ed=wsState().editor;if(!input||!pre||!gutter||!ed)return;
 pre.innerHTML=window.SyneraSyntax.tokenize(input.value,ed.lang)+'\n';const heading=$('.syntax-editor .ws-section-head b');if(heading)heading.textContent=ed.name+(ed.dirty?' *':'');
 gutter.textContent=input.value.split('\n').map((_,i)=>i+1).join('\n');
 pre.scrollTop=input.scrollTop;pre.scrollLeft=input.scrollLeft;gutter.scrollTop=input.scrollTop;
}
async function wsCodeEditor(content,name,extra={}){
 const w=wsState();if(!await wsClearPreview(w))return false;
 w.editor={sessionId:crypto.randomUUID(),content:String(content||''),initial:String(content||''),name,lang:window.SyneraSyntax.fromName(name,content),dirty:false,...extra};
 wsSelect('files');return true;
}
async function wsOpenAttachment(f){
 const key=room,w=wsState(key);if(!await wsClearPreview(w))return;
 w.mediaId=f.id;w.attachmentPreview=null;
 wsSelect('files');
 if(['image','video'].includes(f.kind)||f.kind==='artifact')return;
 if(typeof api.previewAttachment!=='function')return;
 w.attachmentPreview={kind:'loading'};refreshWorkspace(true);
 try{const r=await api.previewAttachment(f.id);if(w.mediaId!==f.id)return;if(!r?.ok)throw Error(r?.error||'Preview unavailable');
  w.attachmentPreview=r;
  if(r.kind==='text'){w.editor={sessionId:crypto.randomUUID(),name:f.name,id:f.id,content:r.content,initial:r.content,lang:window.SyneraSyntax.fromName(f.name,r.content),dirty:false};}
 }catch(err){if(w.mediaId===f.id)w.attachmentPreview={kind:'error',error:String(err.message||err)}}
 finally{if(key===room&&w.mediaId===f.id)refreshWorkspace(true)}
}
function wsAttachmentBody(w){
 const p=w.attachmentPreview;
 if(!p)return '';
 if(p.kind==='loading')return '<p class="ws-empty">'+wt('Memuat isi file…','Loading file…','正在加载文件…')+'</p>';
 if(p.kind==='error')return '<p class="ws-error">'+e(p.error)+'</p>';
 if(p.kind==='archive')return '<div class="attachment-preview-body"><b>'+e(wt('Daftar isi arsip','Archive contents','归档内容'))+' · '+p.total+'</b>'+p.entries.map(x=>'<div class="archive-entry"><span>'+e(x.name)+'</span><small>'+engine.fileSize(x.size)+'</small></div>').join('')+(p.total>p.entries.length?'<p>'+wt('Menampilkan 500 entri pertama.','Showing first 500 entries.','显示前 500 项。')+'</p>':'')+'</div>';
  if(p.kind==='pdf'){
  const safe=typeof p.data==='string'&&/^[A-Za-z0-9+/]+={0,2}$/.test(p.data);
  return '<div class="attachment-preview-body"><div class="pdf-pagebar"><button data-act="pdf-prev" '+(p.page<=1||p.loading?'disabled':'')+' aria-label="'+e(wt('Halaman sebelumnya','Previous page','上一页'))+'">‹</button><span>'+p.page+' / '+p.pages+'</span><button data-act="pdf-next" '+(p.page>=p.pages||p.loading?'disabled':'')+' aria-label="'+e(wt('Halaman berikutnya','Next page','下一页'))+'">›</button></div>'+(safe?'<img class="pdf-preview-page" src="data:image/png;base64,'+p.data+'" alt="'+e(wt('Halaman PDF ','PDF page ','PDF 第 ')+p.page)+'">':'')+'</div>';
 }
 if(p.kind==='binary')return '<p class="ws-empty">'+wt('Pratinjau isi tidak tersedia untuk format atau ukuran ini. File asli tetap dapat diunduh.','Content preview is unavailable for this format or size. Download the original file.','此格式或大小不支持内容预览，可下载原始文件。')+'</p>';
 return '';
}
async function wsEditorAction(name){
 const key=room,w=wsState(key),ed=w.editor,input=$('#ws-code-editor');if(!ed||!input)return;
 if(name==='editor-copy'){await navigator.clipboard.writeText(input.value);return}
 if(name==='editor-find'){const q=$('#ws-code-find')?.value||'';if(q){let i=input.value.toLowerCase().indexOf(q.toLowerCase(),input.selectionEnd);if(i<0)i=input.value.toLowerCase().indexOf(q.toLowerCase());if(i>=0){input.focus();input.setSelectionRange(i,i+q.length)}else notify(wt('Tidak ditemukan','Not found','未找到'))}return}
 if(name==='editor-undo'||name==='editor-redo'){input.focus();document.execCommand(name==='editor-undo'?'undo':'redo');ed.content=input.value;ed.dirty=ed.content!==ed.initial;wsCodeSync();return}
 if(name==='editor-save'){
  const content=input.value,r=ed.path?await api.writeFile(ed.path,content,key):await api.saveEditedAttachment({id:ed.id,name:ed.name,content});
  if(!r?.ok)throw Error(r?.error||'Save failed');if(r.canceled)return;
  if(w.editor===ed){ed.content=content;ed.initial=content;ed.dirty=false;if(key===room)wsCodeSync();if(key===room)notify(wt('File tersimpan','File saved','文件已保存'))}
 }
}
document.addEventListener('input',ev=>{if(ev.target.id!=='ws-code-editor')return;const ed=wsState().editor;if(!ed)return;ed.content=ev.target.value;ed.dirty=ed.content!==ed.initial;wsCodeSync()});
document.addEventListener('scroll',ev=>{if(ev.target.id==='ws-code-editor'){const pre=$('#ws-code-color'),gutter=$('#ws-code-gutter');if(pre){pre.scrollTop=ev.target.scrollTop;pre.scrollLeft=ev.target.scrollLeft}if(gutter)gutter.scrollTop=ev.target.scrollTop}},true);
document.addEventListener('keydown',ev=>{if(ev.target.id!=='ws-code-editor')return;if(ev.key==='Tab'){ev.preventDefault();document.execCommand('insertText',false,'    ')}if((ev.ctrlKey||ev.metaKey)&&ev.key.toLowerCase()==='s'){ev.preventDefault();wsEditorAction('editor-save').catch(e=>notify(e.message))}if((ev.ctrlKey||ev.metaKey)&&ev.key.toLowerCase()==='f'){ev.preventDefault();$('#ws-code-find')?.focus()}});
async function wsPdfPage(delta){
 const key=room,w=wsState(key),p=w.attachmentPreview,id=w.mediaId;
 if(p?.kind!=='pdf'||p.loading||p.page+delta<1||p.page+delta>p.pages)return;
 p.loading=true;refreshWorkspace(true);
 try{const r=await api.previewAttachment(id,p.page+delta);if(w.mediaId===id&&w.attachmentPreview===p){if(!r?.ok)throw Error(r?.error||'PDF preview failed');w.attachmentPreview=r;}}
 catch(e){if(key===room)notify(String(e.message||e))}
 finally{p.loading=false;if(key===room&&w.mediaId===id)refreshWorkspace(true)}
}