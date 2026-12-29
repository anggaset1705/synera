'use strict';
(()=> {
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const aliases={js:'javascript',jsx:'javascript',ts:'typescript',tsx:'typescript',py:'python',rb:'ruby',sh:'bash',shell:'bash',ps1:'powershell',ps:'powershell',htm:'html',xml:'xml',yml:'yaml',md:'markdown',rs:'rust',cs:'csharp',cpp:'cpp',c:'c',go:'go',kt:'kotlin',php:'php',json:'json',sql:'sql',txt:'text'};
 const extensions={javascript:'js',typescript:'ts',python:'py',bash:'sh',powershell:'ps1',html:'html',xml:'xml',css:'css',json:'json',yaml:'yml',markdown:'md',rust:'rs',csharp:'cs',cpp:'cpp',c:'c',go:'go',ruby:'rb',kotlin:'kt',java:'java',php:'php',sql:'sql',text:'txt'};
 const keys=new Set(('abstract alignas async await as assert auto bool boolean break case catch char class const continue def default del do double elif else enum except export extends false False final finally float fn for foreach from func function go if implements import in int interface is lambda let long match module namespace new nil none None not null nullptr or and package pass private protected public raise range readonly ref require return self short static string struct super switch this throw throws trait true True try type typeof undefined union unsigned use using val var void while with yield SELECT UPDATE INSERT DELETE WHERE SET AND OR NOT NULL CREATE TABLE PRIMARY KEY VALUES JOIN LEFT RIGHT GROUP ORDER BY LIMIT DROP ALTER HAVING INTO DISTINCT AS ON BEGIN END COMMIT ROLLBACK').split(' '));
 function lang(v,src=''){let x=String(v||'').toLowerCase().trim().split(/\s+/)[0];x=aliases[x]||x;if(extensions[x])return x;if(/^\s*(?:<!doctype html|<html|<\?xml)/i.test(src))return 'html';if(/^\s*[\[{]/.test(src)){try{JSON.parse(src);return 'json'}catch{}}if(/(?:^|\n)\s*(?:def |from \w+ import |class \w+:)/.test(src))return 'python';if(/\b(?:const|let|function)\s+\w+/.test(src))return 'javascript';if(/^\s*(?:SELECT|CREATE TABLE|UPDATE|INSERT INTO)\b/i.test(src))return 'sql';return 'text'}
 function fromName(name,src){return lang(String(name||'').split('.').pop(),src)}
 function tokenize(src,l){
  src=String(src||'');l=lang(l,src);
  if(l==='text'||l==='markdown')return esc(src);
  const hash=['python','bash','powershell','ruby','yaml'].includes(l);
  const markup=l==='html'||l==='xml';
  const pattern=markup?/<!--[\s\S]*?-->|<\/?[A-Za-z][\w:.-]*|\/?>|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|[\w:.-]+(?=\s*=)|&[A-Za-z#0-9]+;/g:
   /\/\*[\s\S]*?\*\/|\/\/[^\n]*|--[^\n]*|#[^\n]*|"""[\s\S]*?"""|'''[\s\S]*?'''|"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|.(?!)|\b(?:0x[\da-fA-F]+|\d+(?:\.\d+)?(?:e[+-]?\d+)?)\b|\b[A-Za-z_$][\w$]*\b/g;
  let out='',last=0,m;
  while((m=pattern.exec(src))){
   const t=m[0];let cls='';
   if(markup){cls=t.startsWith('<!--')?'com':/^<\/?|^\/?>$/.test(t)?'tag':/^['"]/.test(t)?'str':'attr'}
   else if(t.startsWith('#')&&!hash){if(l==='css'&&/^#[\da-f]{3,8}\b/i.test(t)){const c=t.match(/^#[\da-f]{3,8}\b/i)[0];m[0]=c;pattern.lastIndex=m.index+c.length;cls='num'}else{pattern.lastIndex=m.index+1;continue}}
   else if(t.startsWith('--')&&l!=='sql'){pattern.lastIndex=m.index+2;continue}
   else if(t.startsWith('//')&&['python','sql','yaml'].includes(l)){pattern.lastIndex=m.index+2;continue}
   else if(/^(?:\/[/*]|--|#)/.test(t))cls='com';
   else if(/^['"]/.test(t))cls=l==='json'&&/^\s*:/.test(src.slice(pattern.lastIndex))?'attr':'str';
   else if(/^\d/.test(t))cls='num';
   else if(keys.has(t)||l==='sql'&&keys.has(t.toUpperCase()))cls='kw';
   else if(/^\s*\(/.test(src.slice(pattern.lastIndex)))cls='fn';
   else if(l==='css'&&/^\s*:/.test(src.slice(pattern.lastIndex)))cls='attr';
   const raw=m[0];out+=esc(src.slice(last,m.index))+(cls?'<span class="tok-'+cls+'">'+esc(raw)+'</span>':esc(raw));last=m.index+raw.length;
  }
  return out+esc(src.slice(last));
 }
 // Multiline tokens are split safely by closing and reopening spans on each line.
 function lines(src,l){
  const html=tokenize(src,l);let open='',line='',rows=[];
  for(const piece of html.split(/(<span class="tok-[a-z]+">|<\/span>|\n)/)){
   if(piece==='\n'){rows.push(line+(open?'</span>':''));line=open}
   else{line+=piece;if(piece.startsWith('<span class='))open=piece;else if(piece==='</span>')open=''}
  }
  rows.push(line+(open?'</span>':''));
  return rows.map((x,i)=>'<div class="syntax-line"><span class="syntax-no" aria-hidden="true">'+(i+1)+'</span><code>'+x+'</code></div>').join('');
 }
 window.SyneraSyntax={lang,fromName,extension:l=>extensions[lang(l)]||'txt',tokenize,lines};
})();