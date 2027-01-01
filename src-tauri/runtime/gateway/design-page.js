'use strict';
// Reading and patching one HTML page and its stylesheet in place, and measuring
// how a browser really draws it. The page is served to a hidden window on this
// computer only; its own scripts never run. Nothing here talks to a provider.
const http=require('http'),fs=require('fs/promises'),path=require('path'),{randomBytes,createHash}=require('crypto');
const {safePath}=require('./workspace');
const MAX_PAGE=1024*1024,MAX_ASSET=8*1024*1024,ID='data-synera-id',BOARD='data-synera-board';
const VOID=new Set('area base br col embed hr img input link meta param source track wbr'.split(' '));
const RAW=new Set(['script','style','textarea','title','noscript','template','iframe']);
const INLINE=new Set('a abbr b bdi br cite code em i kbd mark q s small span strong sub sup time u wbr'.split(' '));
const BLOCK=new Set('address article aside blockquote div dl fieldset figure footer form h1 h2 h3 h4 h5 h6 header hr main nav ol p pre section table ul'.split(' '));
const CLOSES={li:['li'],dt:['dt','dd'],dd:['dt','dd'],tr:['tr','td','th'],td:['td','th'],th:['td','th'],option:['option']};
const NAMED={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:'\u00a0',copy:'©',reg:'®',trade:'™',hellip:'…',mdash:'—',ndash:'–',lsquo:'‘',rsquo:'’',ldquo:'“',rdquo:'”',middot:'·',bull:'•',times:'×',rarr:'→',larr:'←',euro:'€',laquo:'«',raquo:'»',deg:'°'};
const decode=s=>String(s).replace(/&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|([a-z]{2,8}));/gi,(all,d,x,name)=>{if(name)return NAMED[name]??all;const c=d?+d:parseInt(x,16);return c>0&&c<=0x10ffff?String.fromCodePoint(c):all;});
const esc=s=>String(s??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/\u00a0/g,'&nbsp;'),escAttr=s=>esc(s).replace(/"/g,'&quot;');
const sha=v=>createHash('sha256').update(v).digest('hex');

// ---------- HTML: every start tag with its exact place in the source ----------
function readHtml(src){
 const nodes=[],root={n:-1,tag:'#root',children:[],texts:[],parent:null,end:0},stack=[root];let i=0;
 const top=()=>stack[stack.length-1],text=(a,b)=>{if(b>a)top().texts.push({start:a,end:b,at:top().children.length});};
 const close=(node,at,end)=>{while(stack.length>1){const x=stack.pop();x.closeStart=at;x.closeEnd=x===node?end:at;if(x===node)break;}};
 while(i<src.length){
  const lt=src.indexOf('<',i);if(lt<0){text(i,src.length);break;}
  const rest=src.slice(lt,lt+4);
  if(rest==='<!--'){text(i,lt);const e=src.indexOf('-->',lt+4);i=e<0?src.length:e+3;continue;}
  if(/^<[!?]/.test(rest)){text(i,lt);const e=src.indexOf('>',lt);i=e<0?src.length:e+1;continue;}
  const end=/^<\/([a-z][^\s>/]*)[^>]*>/i.exec(src.slice(lt,lt+200));
  if(end){text(i,lt);const tag=end[1].toLowerCase(),node=[...stack].reverse().find(x=>x.tag===tag);i=lt+end[0].length;if(node&&node!==root)close(node,lt,i);continue;}
  const open=/^<([a-z][^\s>/]*)/i.exec(src.slice(lt,lt+80));
  if(!open){text(i,lt+1);i=lt+1;continue;}
  text(i,lt);const tag=open[1].toLowerCase(),node={n:nodes.length,tag,start:lt,nameEnd:lt+open[0].length,attrs:[],children:[],texts:[]};let p=node.nameEnd,self=false;
  for(;;){
   while(p<src.length&&/[\s/]/.test(src[p])){self=src[p]==='/';p++;}
   if(p>=src.length||src[p]==='>'){node.gt=p;p++;break;}
   self=false;const a={start:p};while(p<src.length&&!/[\s=>/]/.test(src[p]))p++;if(p===a.start){p++;continue;}
   a.name=src.slice(a.start,p).toLowerCase();let q=p;while(/\s/.test(src[q]||''))q++;
   if(src[q]==='='){q++;while(/\s/.test(src[q]||''))q++;const quote=src[q]==='"'||src[q]==="'"?src[q]:'';
    if(quote){a.vStart=q+1;const e=src.indexOf(quote,q+1);a.vEnd=e<0?src.length:e;p=Math.min(src.length,a.vEnd+1);}else{a.vStart=q;while(q<src.length&&!/[\s>]/.test(src[q]))q++;a.vEnd=q;p=q;}
    a.quote=quote;a.value=decode(src.slice(a.vStart,a.vEnd));}else a.value='';
   a.end=p;node.attrs.push(a);
  }
  node.end=p;
  const kin=CLOSES[tag]||(BLOCK.has(tag)?['p']:null);
  if(kin)for(let k=stack.length-1;k>0;k--){if(kin.includes(stack[k].tag)){close(stack[k],lt,lt);k=stack.length;if(tag!=='tr')break;continue;}if(!INLINE.has(stack[k].tag))break;}
  node.parent=top();top().children.push(node);nodes.push(node);i=p;
  if(VOID.has(tag)||self&&stack.some(x=>x.tag==='svg')){node.closeStart=node.closeEnd=p;continue;}
  if(RAW.has(tag)){const m=new RegExp('</'+tag+'\\s*>','i').exec(src.slice(p));node.closeStart=m?p+m.index:src.length;node.closeEnd=m?node.closeStart+m[0].length:src.length;i=node.closeEnd;continue;}
  stack.push(node);
 }
 close(stack[1],src.length,src.length);
 return {src,nodes,root};
}
const attr=(node,name)=>node.attrs.find(a=>a.name===name)?.value;
const inTree=(node,test)=>{for(let x=node;x;x=x.parent)if(test(x))return x;return null;};
// The words of an element, and the one place in the source they can be replaced.
// Words spread over several inline tags can be compared but not written back.
// solid(node) = an inline tag drawn as a box of its own, such as a button in a
// sentence: its words are not part of the sentence.
function textOf(page,node,solid=()=>false){
 if(VOID.has(node.tag)||RAW.has(node.tag)||['svg','select','canvas','video','audio'].includes(node.tag))return null;
 const parts=[];let foreign=false,direct=false,icon=false,styled=false;
 const walk=x=>{
  let t=0;for(let k=0;k<=x.children.length;k++){
   for(;t<x.texts.length&&x.texts[t].at===k;t++){const r=x.texts[t],raw=page.src.slice(r.start,r.end);parts.push({raw,start:r.start,end:r.end});if(x===node&&raw.trim())direct=true;}
   const c=x.children[k];if(!c)continue;
   if(c.tag==='svg'||c.tag==='img'||INLINE.has(c.tag)&&c.tag!=='br'&&solid(c)){icon=true;continue;}if(c.tag==='br'){parts.push({br:true,raw:'',start:c.start,end:c.end});continue;}
   if(!INLINE.has(c.tag)||c.attrs.some(a=>a.name===ID)){foreign=true;continue;}styled=true;walk(c);
  }
 };walk(node);
 const runs=parts.filter(p=>p.raw.trim());
 if(foreign||(!runs.length&&(icon||styled))||(!direct&&runs.length>1))return null;
 const plain=!icon&&!styled;let at=null;
 if(plain)at=[node.end,node.closeStart];else if(runs.length===1){const r=runs[0],lead=r.raw.length-r.raw.trimStart().length;at=[r.start+lead,r.start+lead+r.raw.trim().length];}
 return {parts:parts.map(p=>p.br?'\n':p.raw),br:parts.map(p=>!!p.br),at,direct,plain};
}
const trimLines=s=>String(s??'').replace(/\r\n?/g,'\n').split('\n').map(l=>l.replace(/[ \t\u00a0]+/g,' ').trim()).join('\n').trim();
// "pre" = the browser keeps line breaks written in the source.
const textValue=(t,pre)=>trimLines(t.parts.map((p,i)=>t.br[i]?'\n':pre?decode(p):decode(p.replace(/\s+/g,' '))).join(''));
const htmlText=(value,pre)=>pre?esc(value):esc(value).replace(/\n/g,'<br>');
function applyEdits(src,edits){
 const sorted=edits.map((e,i)=>({...e,i})).sort((a,b)=>b.start-a.start||b.end-a.end||b.i-a.i);let out=src,last=Infinity;
 for(const e of sorted){if(e.end>last)throw Error('Perubahan halaman bertumpuk.');out=out.slice(0,e.start)+e.text+out.slice(e.end);last=e.start;}
 return out;
}
function setAttr(node,name,value){const a=node.attrs.find(a=>a.name===name);return a?{start:a.start,end:a.end,text:name+'="'+escAttr(value)+'"'}:{start:node.nameEnd,end:node.nameEnd,text:' '+name+'="'+escAttr(value)+'"'};}

// ---------- CSS: only the rules SYNERA owns are touched ----------
function skipCss(src,i){
 if(src[i]==='/'&&src[i+1]==='*'){const e=src.indexOf('*/',i+2);return e<0?src.length:e+2;}
 if(src[i]==='"'||src[i]==="'"){const q=src[i];let k=i+1;while(k<src.length&&src[k]!==q){if(src[k]==='\\')k++;k++;}return Math.min(src.length,k+1);}
 return i;
}
const bare=s=>s.replace(/\/\*[\s\S]*?\*\//g,' ').replace(/\s+/g,' ').trim();
function readDecls(src,from,to){
 const out=[];let i=from,start=from,colon=-1,depth=0;
 const push=end=>{if(colon>0){const name=bare(src.slice(start,colon)).toLowerCase();let a=colon+1,b=end;while(a<b&&/\s/.test(src[a]))a++;while(b>a&&/\s/.test(src[b-1]))b--;const s=src.slice(start,colon).lastIndexOf('*/'),at=start+(s<0?0:s+2);let n=at;while(/\s/.test(src[n]))n++;if(/^(?:--)?[\w-]+$/.test(name))out.push({name,value:src.slice(a,b),start:n,vStart:a,vEnd:b,end:src[end]===';'?end+1:end});}start=end+1;colon=-1;};
 while(i<to){const k=skipCss(src,i);if(k!==i){i=k;continue;}const c=src[i];if(c==='(')depth++;else if(c===')')depth--;else if(c===':'&&colon<0)colon=i;else if(c===';'&&depth<=0)push(i);i++;}
 push(to);return out;
}
function readCss(src){
 const rules=[];let i=0,start=0;
 while(i<src.length){
  const k=skipCss(src,i);if(k!==i){i=k;continue;}
  if(src[i]===';'){start=i+1;i++;continue;}
  if(src[i]!=='{'){i++;continue;}
  let depth=1,j=i+1;while(j<src.length&&depth){const s=skipCss(src,j);if(s!==j){j=s;continue;}if(src[j]==='{')depth++;else if(src[j]==='}')depth--;j++;}
  const selector=bare(src.slice(start,i)),bodyEnd=depth?src.length:j-1;
  if(!selector.startsWith('@'))rules.push({selector,start,bodyStart:i+1,bodyEnd,end:j,decls:readDecls(src,i+1,bodyEnd)});
  i=j;start=j;
 }
 return rules;
}
const key=s=>bare(s).replace(/'/g,'"').replace(/\s*([>+~,])\s*/g,'$1');
const family=name=>/^border-(?:.*-)?radius$/.test(name)?'border-radius':/^border(?:-|$)/.test(name)&&!/^border-(?:collapse|spacing|image)/.test(name)?'border':/^background(?:-|$)/.test(name)?'background':name;
const lineStart=(src,i)=>{let a=i;while(/[ \t]/.test(src[a-1]||''))a--;return src[a-1]==='\n'?a-(src[a-2]==='\r'?2:1):i;};
// Set declarations in the last rule with exactly this selector, or add the rule.
function setRule(src,selector,values){
 const eol=/\r\n/.test(src)?'\r\n':'\n',rule=readCss(src).filter(r=>key(r.selector)===key(selector)).pop(),entries=Object.entries(values);
 if(!rule){const pad=src&&!/\n\s*$/.test(src)?eol:'';return src+pad+selector+' {'+eol+entries.map(([k,v])=>'  '+k+': '+v+';'+eol).join('')+'}'+eol;}
 const edits=[],add=[];
 for(const [name,value] of entries){
  const same=rule.decls.filter(d=>family(d.name)===family(name)),keep=same.length===1&&same[0].name===name?same[0]:null;
  if(keep)edits.push({start:keep.vStart,end:keep.vEnd,text:value});
  else{for(const d of same)edits.push({start:lineStart(src,d.start),end:d.end,text:''});add.push([name,value]);}
 }
 if(add.length){
  const body=src.slice(rule.bodyStart,rule.bodyEnd),multi=/\n/.test(body);let at=rule.bodyEnd;while(at>rule.bodyStart&&/\s/.test(src[at-1]))at--;
  const last=src[at-1],need=at>rule.bodyStart&&last!==';'&&last!=='{'&&!/\*\/$/.test(src.slice(rule.bodyStart,at));
  edits.push({start:at,end:at,text:(need?';':'')+add.map(([k,v])=>(multi||!body.trim()?eol+'  ':' ')+k+': '+v+';').join('')+(body.trim()||multi?'':eol)});
 }
 return applyEdits(src,edits);
}
function dropRules(src,test){const eol=/\r\n/.test(src)?'\r\n':'\n';let out=src;for(const r of readCss(src).filter(r=>test(key(r.selector))).reverse()){let e=r.end;while(/[ \t]/.test(out[e]||''))e++;if(out.startsWith(eol,e))e+=eol.length;let s=r.start;const lead=/^\s*(?:\/\*[\s\S]*?\*\/\s*)*/.exec(out.slice(r.start,r.bodyStart))[0].length;s+=lead;out=out.slice(0,s)+out.slice(e);}return out;}
// Inline style="…" of a tag, when it sets the same property.
function setInline(style,values){
 let s=style;const left={};
 for(const [name,value] of Object.entries(values)){
  const same=readDecls(s,0,s.length).filter(d=>family(d.name)===family(name));if(!same.length){left[name]=value;continue;}
  s=applyEdits(s,same.map((d,i)=>i?{start:d.start,end:d.end,text:''}:{start:d.start,end:d.end,text:name+': '+value+(s[d.end-1]===';'?';':'')}));
 }
 return {style:s,left,changed:s!==style};
}

// ---------- the page as a browser draws it ----------
const MIME={'.css':'text/css; charset=utf-8','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.gif':'image/gif','.svg':'image/svg+xml','.avif':'image/avif','.ico':'image/x-icon','.woff':'font/woff','.woff2':'font/woff2','.ttf':'font/ttf','.otf':'font/otf'};
const HTML='text/html; charset=utf-8';
// Runs inside the measured page: reports, never changes anything.
function probe(KEY,LIMIT){
 const send=v=>fetch('/'+KEY+'/~measured',{method:'POST',body:JSON.stringify(v)});
 const main=async()=>{
  try{await Promise.race([document.fonts.ready,new Promise(r=>setTimeout(r,1500))]);}catch(e){}
  const board=document.querySelector('[data-synera-board]')||document.body,o=board.getBoundingClientRect(),bs=getComputedStyle(board),own=board!==document.body,bx=own?o.left+parseFloat(bs.borderLeftWidth):-scrollX,by=own?o.top+parseFloat(bs.borderTopWidth):-scrollY,els={};
  const list=[...document.querySelectorAll('[data-sy-n]')].slice(0,LIMIT);
  for(const el of list){
   if(!document.body.contains(el))continue;const s=getComputedStyle(el),r=el.getBoundingClientRect(),abs=s.position==='absolute'&&el.offsetParent===board&&own;
   const side=p=>['Top','Right','Bottom','Left'].map(d=>s['border'+d+p]);
   els[el.getAttribute('data-sy-n')]={abs,box:abs?[s.left,s.top,s.width,s.height].map(parseFloat):[r.left-bx,r.top-by,r.width,r.height],shown:s.display!=='none'&&s.visibility!=='hidden'&&r.width>0&&r.height>0,display:s.display,position:s.position,bg:s.backgroundColor,image:s.backgroundImage,color:s.color,size:s.fontSize,weight:s.fontWeight,family:s.fontFamily,align:s.textAlign,line:s.lineHeight,ws:s.whiteSpace,radius:[s.borderTopLeftRadius,s.borderTopRightRadius,s.borderBottomRightRadius,s.borderBottomLeftRadius],bw:side('Width'),bs:side('Style'),bc:side('Color'),opacity:s.opacity,shadow:s.boxShadow,transform:s.transform,pad:['Top','Right','Bottom','Left'].map(d=>parseFloat(s['padding'+d])||0)};
  }
  const d=document.documentElement;
  await send({els,page:{w:d.scrollWidth,h:Math.max(d.scrollHeight,document.body.scrollHeight),cut:document.querySelectorAll('[data-sy-n]').length>LIMIT,html:getComputedStyle(d).backgroundColor,body:getComputedStyle(document.body).backgroundColor,bodyImage:getComputedStyle(document.body).backgroundImage}});
 };
 addEventListener('load',()=>main().catch(e=>send({error:String(e&&e.message||e)})));
}
function numbered(page){return applyEdits(page.src,page.nodes.filter(x=>x.tag!=='script').map(x=>({start:x.nameEnd,end:x.nameEnd,text:' data-sy-n="'+x.n+'"'})));}
/* open(url,width,height) shows the address in a hidden window. files = contents
 * not on disk yet, so a change is proven before anything is written.
 * stamp = picture of the page with a proof code above it instead of a measurement. */
async function show({root,rel,html,files={},open,width,height,stamp=null,timeoutMs=30000}){
 const secret=randomBytes(24).toString('hex'),nonce=randomBytes(16).toString('hex'),base='/'+secret+'/',page=readHtml(html);
 let done,fail;const measured=new Promise((a,b)=>{done=a;fail=b;});measured.catch(()=>{});
 const still='<style>*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important;scroll-behavior:auto!important}</style>';
 const body=numbered(page)+still+(stamp?'':'<script nonce="'+nonce+'">('+probe+')('+JSON.stringify(secret)+',4000)</script>');
 const csp="default-src 'none'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; base-uri 'none'; form-action 'none'; "+(stamp?"frame-src 'self'":"script-src 'nonce-"+nonce+"'; connect-src 'self'");
 const answer=(res,code,type,data)=>{res.writeHead(code,{'content-type':type,'cache-control':'no-store','x-content-type-options':'nosniff','referrer-policy':'same-origin','content-security-policy':csp});res.end(data);};
 const server=http.createServer(async(req,res)=>{
  try{
   const url=decodeURIComponent(new URL(req.url,'http://x').pathname);
   if(req.method==='POST'&&url===base+'~measured'){let size=0;const parts=[];for await(const c of req){size+=c.length;if(size>16*1024*1024)throw Error('large');parts.push(c);}answer(res,200,'text/plain','');done(JSON.parse(Buffer.concat(parts).toString('utf8')));return;}
   if(req.method!=='GET')return answer(res,405,'text/plain','');
   // "/style.css" in a page means the project folder; only for this page's own requests.
   const own=url.startsWith(base)?url.slice(base.length):String(req.headers.referer||'').includes(secret)?url.slice(1):null;if(own===null)return answer(res,404,'text/plain','');
   if(stamp&&own==='~stamp')return answer(res,200,HTML,'<!doctype html><meta charset="utf-8"><style>html,body{margin:0;height:100%;background:#e8edf5;overflow:hidden}iframe{border:0;display:block;transform-origin:0 0;background:#ffffff}</style><div style="box-sizing:border-box;height:'+stamp.strip+'px;padding:0 12px;background:#0b1220;color:#ffffff;font:700 24px/'+stamp.strip+'px Consolas,monospace;white-space:pre;overflow:hidden">'+esc(stamp.label)+'  '+esc(stamp.code)+'</div><iframe sandbox="allow-same-origin" scrolling="no" style="width:'+stamp.w+'px;height:'+stamp.h+'px;transform:scale('+stamp.scale+')" src="'+escAttr(base+rel.split('/').map(encodeURIComponent).join('/'))+'"></iframe>');
   if(own===rel)return answer(res,200,HTML,body);
   const type=MIME[path.posix.extname(own).toLowerCase()];if(!type)return answer(res,404,'text/plain','');
   if(files[own]!=null)return answer(res,200,type,files[own]);
   const file=await safePath(root,own),st=await fs.stat(file);if(!st.isFile()||st.size>MAX_ASSET)throw Error('asset');
   answer(res,200,type,await fs.readFile(file));
  }catch{if(!res.headersSent)answer(res,404,'text/plain','');}
 });
 await new Promise((a,b)=>{server.once('error',b);server.listen(0,'127.0.0.1',a);});
 const timer=setTimeout(()=>fail(Error('Halaman tidak selesai dibuka tepat waktu.')),timeoutMs);
 try{
  const url='http://127.0.0.1:'+server.address().port+base+(stamp?'~stamp':rel.split('/').map(encodeURIComponent).join('/'));
  const opened=Promise.resolve(open(url,width,height));
  if(stamp)return await Promise.race([opened,measured]);
  opened.then(()=>setTimeout(()=>fail(Error('Halaman tidak bisa diukur.')),3000).unref?.(),fail);
  const r=await measured;await opened.catch(()=>{});if(r.error)throw Error('Halaman tidak bisa diukur: '+r.error);
  return {page,els:r.els,view:r.page};
 }finally{clearTimeout(timer);server.closeAllConnections?.();server.close();}
}
module.exports={ID,BOARD,MAX_PAGE,MIME,VOID,RAW,INLINE,readHtml,attr,inTree,textOf,textValue,htmlText,trimLines,applyEdits,setAttr,readCss,setRule,dropRules,setInline,key,show,sha,esc,escAttr,decode};
