'use strict';
const fs=require('fs/promises'), path=require('path'), crypto=require('crypto'), cp=require('child_process');
const {DESIGN_OPS,READ_OPS:DESIGN_READ_OPS}=require('./design-canvas'); const {openDesignDocument,applyAgentDesign}=require('./design-documents');
const hash=s=>crypto.createHash('sha256').update(s).digest('hex');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const blocked=/^(?:\.git|node_modules|\.env(?:\..*)?|\.npmrc|\.netrc|\.ssh|\.aws|\.azure|\.config|\.git-credentials|credentials(?:[.-].*)?|secrets?(?:[.-].*)?|.*\.(?:pem|pfx|p12|key|kdbx)|id_(?:rsa|ed25519).*|\.venv|venv|dist|build|coverage)$/i;
const redact=s=>String(s||'').replace(/(https?:\/\/)[^/@\s]+@/gi,'$1***@').replace(/((?:token|password|secret|api[_-]?key)\s*[:=]\s*)[^\s,;]+/gi,'$1***').slice(0,12000);
function relative(p){
 if(typeof p!=='string'||!p||p.length>350||p.includes('\0')||path.isAbsolute(p)||/[:\\]/.test(p))throw Error('Gunakan path relatif dengan garis miring /.');
 const bits=p.split('/');if(bits.some(x=>!x||x==='.'||x==='..'||blocked.test(x)||/[. ]$/.test(x)||/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(x)))throw Error('Path terlindungi atau tidak valid.');
 return bits;
}
function inside(root,p){const r=path.relative(root,p);return r===''||(!r.startsWith('..'+path.sep)&&r!=='..'&&!path.isAbsolute(r));}
async function safePath(root,p,create=false){
 const bits=relative(p);let cur=root;
 for(let i=0;i<bits.length;i++){
  cur=path.join(cur,bits[i]);
  try{const st=await fs.lstat(cur);if(st.isSymbolicLink())throw Error('Symlink/junction tidak diizinkan.');if(i<bits.length-1&&!st.isDirectory())throw Error('Bukan folder.');if(!inside(root,await fs.realpath(cur)))throw Error('Path keluar proyek.');}
  catch(e){if(e.code!=='ENOENT'||!create)throw e;if(i<bits.length-1)await fs.mkdir(cur);}
 }
 if(!inside(root,cur))throw Error('Path keluar proyek.');
 return cur;
}
function loopback(value){
 const u=new URL(value);if(!['http:','https:'].includes(u.protocol)||!['localhost','127.0.0.1','[::1]'].includes(u.hostname)||u.username||u.password)throw Error('URL review harus localhost/127.0.0.1, tanpa kredensial.');
 return u.href;
}
// Provider replies (Gemini especially) often wrap the tool JSON in prose,
// a code fence, smart quotes, or synonym fields. Extract the first balanced
// JSON object that carries a status and normalize it instead of burning
// review rounds on formatting. A present-but-wrong nonce is still rejected
// (stale reply); a missing nonce is accepted because transport already
// verified this is a fresh reply to the current prompt.
const STATUS_ALIASES={continue:'continue',in_progress:'continue',working:'continue',ready:'ready',done:'ready',completed:'ready',complete:'ready',selesai:'ready',blocked:'blocked',stuck:'blocked',pass:'pass',passed:'pass',approved:'pass',approve:'pass',ok:'pass',lulus:'pass',revise:'revise',needs_revision:'revise',revision:'revise',changes_requested:'revise'};
const OP_ALIASES={list:'list',list_files:'list',ls:'list',read:'read',read_file:'read',read_files:'read',cat:'read',write:'write',write_file:'write',create_file:'write',edit_file:'write',git_status:'git_status',git:'git_status',check:'check',run_check:'check',start_preview:'start_preview',preview:'start_preview',screenshot:'screenshot',browser_open:'browser_open',browser_navigate:'browser_navigate',browser_click:'browser_click',browser_type:'browser_type',browser_upload:'browser_upload',browser_read:'browser_read',shell:'shell',run_command:'shell',terminal:'shell'};
// Design Studio: design_create_artboard, design_create_text, dst. Nama polos
// (create_artboard) juga diterima; kanoniknya selalu berawalan design_.
for(const op of DESIGN_OPS){OP_ALIASES['design_'+op]='design_'+op;OP_ALIASES[op]='design_'+op;}
// Satu DesignCanvas bersama per file: anggota paralel mengedit kanvas yang
// sama (kunci per elemen di dalam DesignCanvas yang menjaga konflik).

function designFileFor(root,opts={}){
 if(opts.designFile)return path.resolve(opts.designFile);
 if(process.env.SYNERA_DESIGN_FILE)return path.resolve(process.env.SYNERA_DESIGN_FILE);
 if(process.env.SYNERA_USER_DATA)return path.join(path.resolve(process.env.SYNERA_USER_DATA),'data','design.json');
 return path.join(root,'.synera-design.json');
}
function getDesignCanvas(root,opts={}){
 if(opts.designCanvas)return opts.designCanvas;
 const file=designFileFor(root,opts);

 return openDesignDocument(file);
}
function jsonCandidates(str){
 const out=[];
 for(let i=0;i<str.length&&out.length<8;i++){
  if(str[i]!=='{')continue;
  let depth=0,inStr=false,esc=false;
  for(let j=i;j<str.length;j++){
   const c=str[j];
   if(inStr){if(esc)esc=false;else if(c==='\\')esc=true;else if(c==='"')inStr=false;continue;}
   if(c==='"')inStr=true;
   else if(c==='{')depth++;
   else if(c==='}'){depth--;if(depth===0){out.push(str.slice(i,j+1));i=j;break;}}
  }
 }
 return out;
}
function parseReply(text,nonce){
 const str=String(text||'').trim().replace(/[“”]/g,'"').replace(/[‘’]/g,"'");
 let lastErr=null;
 for(const candidate of jsonCandidates(str)){
  let r;
  try{r=JSON.parse(candidate);}catch(e){
   try{r=JSON.parse(candidate.replace(/,\s*([}\]])/g,'$1'));}catch{lastErr=e;continue;}
  }
  if(!r||typeof r!=='object'||Array.isArray(r))continue;
  const status=STATUS_ALIASES[String(r.status||r.state||r.result||'').trim().toLowerCase().replace(/[\s-]+/g,'_')];
  if(!status)continue;
  if(r.nonce!=null&&String(r.nonce)!==String(nonce))throw Error('Nonce jawaban alat tidak cocok (balasan lama).');
  const report=String(r.report??r.summary??r.message??r.text??r.detail??'').slice(0,6000);
  const rawActions=Array.isArray(r.actions)?r.actions:(Array.isArray(r.tool_calls)?r.tool_calls:[]);
  const actions=[];
  for(const a of rawActions.slice(0,5)){
   if(!a||typeof a!=='object')continue;
   const nested=(a.arguments&&typeof a.arguments==='object')?a.arguments:(a.args&&typeof a.args==='object'?a.args:null);
   const src=nested?{...a,...nested}:a;
   const op=OP_ALIASES[String(a.op||a.name||a.tool||src.op||'').trim().toLowerCase().replace(/[\s-]+/g,'_')];
   if(!op)continue;
   const action={...src,op};delete action.arguments;delete action.args;
   if(!a.op&&a.name&&action.name===a.name)delete action.name; // name sebagai nama alat, bukan nama elemen
   if(a.tool)delete action.tool;
   if(action.path==null&&(src.file||src.filename||src.filepath))action.path=src.file||src.filename||src.filepath;
   // Argumen desain longgar: snake_case dari provider dinormalisasi.
   for(const [snake,camel] of [['artboard_id','artboardId'],['page_id','pageId'],['parent_id','parentId'],['element_id','elementId'],['element_ids','elementIds'],['component_id','componentId'],['group_id','groupId'],['token_refs','tokenRefs'],['out_dir','outDir'],['project_name','projectName']])
    if(action[camel]==null&&src[snake]!=null)action[camel]=src[snake];
   const need={read:['path'],write:['path','content','expectedHash'],check:['script'],start_preview:['script'],screenshot:['url'],browser_open:['url'],browser_navigate:['url'],browser_upload:['path'],browser_type:['selector','text'],shell:['command']}[op]||[];
   for(const field of need)if(typeof action[field]!=='string'||(field!=='content'&&!action[field]))throw Error('Aksi '+op+' kekurangan field '+field+'.');
   actions.push(action);
  }
  return {nonce:r.nonce??nonce,status,report,covered:Array.isArray(r.covered)?r.covered.filter(x=>typeof x==='string'):[],actions};
 }
 throw lastErr||Error('Format jawaban alat tidak valid.');
}
function command(bin,args,opts={}){
 return new Promise(resolve=>cp.execFile(bin,args,{cwd:opts.cwd,timeout:opts.timeout||600000,windowsHide:true,maxBuffer:1024*1024,env:opts.env||process.env},(e,out,err)=>resolve({ok:!e,code:e?e.code||'ERROR':0,stdout:redact(out),stderr:redact(err||e?.message)})));
}
async function nodeNpm(root){
 if(process.platform!=='win32')return ['npm',[]];
 const r=await command('where.exe',['node.exe'],{cwd:root,timeout:10000});
 for(const exe of r.stdout.split(/\r?\n/).map(x=>x.trim()).filter(Boolean)){
  const cli=path.join(path.dirname(exe),'node_modules','npm','bin','npm-cli.js');
  try{await fs.access(cli);return [exe,[cli]];}catch{}
 }
 throw Error('Node/npm tidak ditemukan di PATH Windows.');
}
class WorkspaceTools{
 constructor(root,{screenshot,run=command,onLog=()=>{},designFile,designCanvas}={}){this.root=root;this.screenshot=screenshot;this.run=run;this.onLog=onLog;this.designFile=designFile;this.designCanvas=designCanvas;this.preview=null;this.changed=new Set();this.tail=Promise.resolve();}
 queue(fn){const result=this.tail.catch(()=>{}).then(fn);this.tail=result.catch(()=>{});return result;}
 async scripts(){try{const p=JSON.parse(await fs.readFile(await safePath(this.root,'package.json'),'utf8'));return Object.keys(p.scripts||{}).filter(x=>/^[a-zA-Z0-9:_-]{1,60}$/.test(x));}catch{return [];}}
 async check(script){
  if(!['test','build','lint','check','typecheck','test:unit'].includes(script)||!(await this.scripts()).includes(script))throw Error('Script validasi tidak tersedia/diizinkan.');
  const [bin,base]=await nodeNpm(this.root);
  const r=await this.run(bin,[...base,'run',script],{cwd:this.root,env:{...process.env,CI:'true'},timeout:600000});this.onLog('npm run '+script,r);return r;
 }
 async startPreview(script){
  if(!['dev','start','preview'].includes(script)||!(await this.scripts()).includes(script))throw Error('Script preview tidak tersedia.');
  if(this.preview&&this.preview.exitCode===null)return {ok:true,report:'Preview sudah berjalan.'};
  const [bin,base]=await nodeNpm(this.root);const child=cp.spawn(bin,[...base,'run',script],{cwd:this.root,env:{...process.env,HOST:'127.0.0.1',BROWSER:'none'},windowsHide:true,stdio:['ignore','pipe','pipe']});
  this.preview=child;this.previewLog='';
  for(const stream of [child.stdout,child.stderr])stream.on('data',d=>{this.previewLog=(this.previewLog+redact(d)).slice(-5000);});
  child.on('error',e=>{this.previewLog=redact(e.message);});child.on('exit',()=>{});
  await wait(1500);return {ok:child.exitCode===null&&Boolean(child.pid),output:this.previewLog,report:'Periksa URL localhost; proses preview belum tentu siap.'};
 }
 stop(){const c=this.preview;this.preview=null;if(c&&c.exitCode===null&&c.pid){if(process.platform==='win32')cp.execFile('taskkill.exe',['/PID',String(c.pid),'/T','/F'],{windowsHide:true},()=>{});else c.kill();}}
 async execute(a,reviewer=false,member=null){
   // Operasi desain sinkron+atomik di DesignCanvas bersama; tidak ikut antrean
   // file supaya anggota paralel per artboard tidak saling menunggu.
   if(typeof a.op==='string'&&a.op.startsWith('design_')){
    const op=a.op.slice(7);
    if(reviewer&&!DESIGN_READ_OPS.has(op)&&!/^create_/.test(op))throw Error('Peninjau hanya membaca dan membuat elemen desain baru, tidak mengubah/menghapus milik anggota lain.');
    const args={...a};delete args.op;
    const who=member||a.member||{name:reviewer?'Peninjau':'Anggota'};
    delete args.member;
    if(op==='export_design'){
     // Ekspor selalu file nyata di dalam folder proyek.
     const wanted=args.outDir?path.resolve(this.root,String(args.outDir)):path.join(this.root,'design-export');
     if(!inside(this.root,wanted)||wanted===this.root)throw Error('Folder ekspor desain harus di dalam folder proyek.');
     args.outDir=wanted;
    }
    const result=applyAgentDesign(getDesignCanvas(this.root,{designFile:this.designFile,designCanvas:this.designCanvas}),who,op,args);
    if(op==='export_design'&&result.files)result.files=Object.fromEntries(Object.entries(result.files).map(([k,v])=>[k,Buffer.byteLength(v)+' bytes']));
    if(op==='capture_artboard')delete result.dataUri;
    this.onLog(a.op,result);
    return result;
   }
  return this.queue(async()=>{
   if(a.op==='list'){const dir=a.path&&a.path!=='.'?await safePath(this.root,a.path):this.root;return {entries:(await fs.readdir(dir,{withFileTypes:true})).filter(e=>!blocked.test(e.name)&&!e.isSymbolicLink()).slice(0,180).map(e=>e.name+(e.isDirectory()?'/':''))};}
   if(a.op==='read'){const p=await safePath(this.root,a.path);const st=await fs.stat(p);if(!st.isFile()||st.size>180000)throw Error('File bukan teks atau terlalu besar.');const b=await fs.readFile(p);if(b.includes(0))throw Error('File biner tidak didukung.');const str=b.toString('utf8');if(/-----BEGIN [A-Z ]*PRIVATE KEY-----|(?:api[_-]?key|access[_-]?token|password|secret)\s*[:=]\s*["'][^"'\n]{12,}["']/i.test(str))throw Error('File diduga mengandung kredensial; baca manual.');let offset=Number.isInteger(a.offset)&&a.offset>=0?a.offset:0;return {hash:hash(b),size:str.length,offset,content:str.slice(offset,offset+24000)};}
   if(a.op==='write'){
    if(reviewer)throw Error('Peninjau hanya meminta revisi, tidak menulis file.');
    if(typeof a.content!=='string'||a.content.length>180000||typeof a.expectedHash!=='string')throw Error('Write memerlukan content dan expectedHash.');
    const p=await safePath(this.root,a.path,true);let old=null;
    try{const st=await fs.stat(p);if(!st.isFile()||st.size>180000)throw Error('File tidak dapat ditimpa.');old=await fs.readFile(p);}catch(e){if(e.code!=='ENOENT')throw e;}
    if(a.newOnly===true&&(old!==null||a.expectedHash!=='NEW'))throw Error('Recovery may create new files only; existing files are protected.');if((old?hash(old):'NEW')!==a.expectedHash)throw Error('Konflik file. Baca ulang versi terkini sebelum menulis.');
    if(old&&old.includes(0))throw Error('File biner tidak didukung.');
    if(old&&hash(old)===hash(a.content))return {ok:true,unchanged:true};
    const temp=p+'.kantor-'+crypto.randomUUID()+'.tmp';await fs.writeFile(temp,a.content,{flag:'wx'});try{if(a.newOnly===true)await fs.link(temp,p);else await fs.rename(temp,p);}finally{await fs.rm(temp,{force:true}).catch(()=>{});}
    this.changed.add(a.path);return {ok:true,path:a.path,hash:hash(a.content)};
   }
   if(a.op==='shell'){if(reviewer)throw Error('Peninjau tidak menjalankan shell.');if(typeof a.command!=='string'||!a.command.trim()||a.command.length>800)throw Error('Perintah tidak valid.');const r=await new Promise(resolve=>cp.exec(a.command,{cwd:this.root,timeout:120000,maxBuffer:1024*1024,windowsHide:true},(error,stdout,stderr)=>resolve({ok:!error,code:error?.code||0,stdout:redact(stdout),stderr:redact(stderr||error?.message)})));this.onLog(a.command,r);
    const status=await this.run('git',['status','--porcelain','-z','--untracked-files=all'],{cwd:this.root,timeout:30000});
    if(status.ok){for(const item of status.stdout.split('\0').filter(Boolean)){const file=item.slice(3).replace(/\\/g,'/');if(!file||item.slice(0,2).includes('D'))throw Error('Terminal menghapus file; review manual diperlukan.');const location=await safePath(this.root,file);const bytes=await fs.readFile(location);if(bytes.length>180000||bytes.includes(0))throw Error('File Terminal terlalu besar atau biner: '+file);this.changed.add(file);}}
    return r;}
   if(a.op==='git_status')return this.run('git',['-c','core.quotepath=false','status','--short','--branch'],{cwd:this.root,timeout:30000,env:{...process.env,GIT_OPTIONAL_LOCKS:'0'}});
   if(a.op==='check')return this.check(a.script);
   if(a.op==='start_preview')return this.startPreview(a.script);
   if(a.op==='screenshot'){if(!this.screenshot)throw Error('Screenshot tidak tersedia.');const url=loopback(a.url);const w=a.width===390?390:1280,h=w===390?844:900;return {ok:true,files:await this.screenshot(url,w,h)};}
   throw Error('Aksi tidak diizinkan.');
  });
 }
}
module.exports={WorkspaceTools,parseReply,relative,safePath,loopback,command,hash,redact,jsonCandidates,OP_ALIASES,getDesignCanvas,designFileFor};
