/* Questions and messages inside the app window.
 * The desktop shell replaces window.confirm with a function that answers later
 * (a Promise). A Promise always counts as "yes", so if(confirm(...)) ran the
 * action before anyone answered, and alert() never appeared. Use these instead:
 *   if(!await syneraAsk('Hapus grup?',{danger:true}))return;
 *   await syneraTell('Gagal membuka file.');
 */
(function(){
'use strict';
const uiLanguage=()=>{try{return localStorage.getItem('synera-lang')||'id';}catch{return 'id';}};
let chain=Promise.resolve();
function open(text,{ask,ok,cancel,danger=false}){
 return new Promise(resolve=>{
  const lang=uiLanguage(),en=lang==='en',zh=lang==='zh',d=document.createElement('dialog'),body=document.createElement('p'),foot=document.createElement('div');
  d.className='synera-ask';d.setAttribute('role','alertdialog');d.dataset.mode=document.getElementById('app')?.dataset.mode||'light';
  body.id='synera-ask-text';body.textContent=window.SYNERA_NOTICE?.translateMessage(text,lang,typeof trText==='function'?trText:x=>x)??String(text??'');d.setAttribute('aria-labelledby',body.id);
  foot.className='synera-ask-foot';
  const add=(label,value,kind)=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.className=kind;b.onclick=()=>d.close(value);foot.append(b);return b;};
  const no=ask?add(cancel||(zh?'取消':en?'Cancel':'Batal'),'no','plain'):null,yes=add(ok||(ask?(zh?'继续':en?'Continue':'Lanjutkan'):(zh?'关闭':en?'Close':'Tutup')),'yes',danger?'danger':'primary');
  d.append(body,foot);document.body.append(d);
  d.addEventListener('close',()=>{const answer=d.returnValue==='yes';d.remove();window.dispatchEvent(new Event('resize'));resolve(answer);},{once:true});
  // Provider pages are native views above the page; they step aside while a dialog is open.
  d.showModal();window.dispatchEvent(new Event('resize'));(danger&&no||yes).focus();
 });
}
// One at a time, in order.
const queue=(text,o)=>{const run=chain.then(()=>open(text,o));chain=run.catch(()=>{});return run;};
window.syneraAsk=(text,o={})=>queue(text,{...o,ask:true});
window.syneraTell=(text,o={})=>queue(text,{...o,ask:false}).then(()=>undefined);
window.alert=text=>{void window.syneraTell(text);};
})();
