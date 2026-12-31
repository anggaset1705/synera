'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const dir=path.resolve(__dirname,'../../../renderer'),source=f=>fs.readFileSync(path.join(dir,f),'utf8');
const app=source('app.js'),studio=source('design-studio.js'),notice=require(path.join(dir,'system-notice.js')),code=require(path.join(dir,'design-code-panel.js'));
const c=vm.createContext({uiLang:'zh'});
vm.runInContext(app.slice(app.indexOf('const I18N={'),app.indexOf('function translateUi('))+';globalThis.dict=[I18N,I18N_ZH];globalThis.tr=trText;',c);
assert.deepEqual(Object.keys(c.dict[0]).sort(),Object.keys(c.dict[1]).sort(),'UI dictionary keys must match');
for(const value of Object.values(c.dict[1]))assert(value.trim());
assert.equal(c.tr('Aktivitas'),'活动');assert.equal(c.tr('File diubah: example.js'),'已更改的文件：example.js');
c.uiLang='en';assert.equal(c.tr('Aktivitas'),'Activity');c.uiLang='id';assert.equal(c.tr('Aktivitas'),'Aktivitas');
const dc=vm.createContext({});vm.runInContext(studio.slice(studio.indexOf('var L ='),studio.indexOf('var ICONS'))+';globalThis.d=L;',dc);
const keys=(o,p='')=>Object.entries(o).flatMap(([k,v])=>typeof v==='object'?keys(v,p+k+'.'):[p+k]).sort();
assert.deepEqual(keys(dc.d.id),keys(dc.d.zh));assert.deepEqual(keys(dc.d.en),keys(dc.d.zh));
assert.equal(dc.d.zh.tools.comment,'评论 (C)');
const literal=String.raw`(?:'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*")`;
const missing=new RegExp(String.raw`\b(?:wt|tt|studioText|et)\(\s*`+literal+String.raw`\s*,\s*`+literal+String.raw`\s*\)`,'g');
let callCount=0;
for(const f of ['app.js','design-studio.js','engine.js','workspace-v2.js','workspace-v3.js','workspace-v3-base.js','workspace-file-preview.js']){
 const s=source(f);assert.deepEqual([...s.matchAll(missing)].map(x=>x[0]),[],f+' has untranslated literal calls');
 callCount+=(s.match(/\b(?:wt|tt|studioText|et)\(/g)||[]).length;
}
const raw='Pekerjaan terverifikasi — validasi selesai. Hasil anggota: Guten Tag.';
assert.equal(notice.localizeLog(raw,{lang:'zh'}).text,'任务已完成并经 SYNERA 验证。');
assert.equal(notice.localizeLog(raw,{lang:'zh'}).detail,raw);
const partial='Pesan belum terkirim: kolom chat hanya menampilkan sebagian teks tugas. Batas panjang akun belum terverifikasi.';
const p=notice.localizeLog(partial,{lang:'zh'});assert(p.text.includes('没有按下发送按钮'));assert(!p.text.includes('长度限制'));assert.equal(p.detail,partial);
assert.equal(notice.translateMessage('File tersimpan','zh'),'文件已保存');assert.equal(notice.translateMessage('File tersimpan','en'),'File saved');assert.equal(notice.translateMessage('File saved','id'),'File tersimpan');
const original='user text: Hallo, 原文';assert.equal(notice.localizeLog(original,{lang:'zh',system:false}).text,original);
assert.equal(notice.localizeLog('Unexpected provider detail',{lang:'zh'}).detail,'Unexpected provider detail');
assert.equal(notice.translateMessage('Merge PR #17 sekarang? Pastikan sudah ditinjau manusia atau anggota peninjau.','zh'),'现在合并 PR #17？请确保人工或审查成员已审查。');
// Assert every notice template has a Chinese counterpart. Preserve {m} and $n exactly.
const ns=vm.createContext({});vm.runInContext(source('system-notice.js').replace('const api={LEVELS','root.testLocale={CODES,RULES,UI_MESSAGES,ZH_MESSAGES};const api={LEVELS'),ns);
const {CODES,RULES,UI_MESSAGES,ZH_MESSAGES}=ns.testLocale;
const placeholders=x=>[...x.matchAll(/\{m\}|\$\d/g)].map(m=>m[0]).sort();
for(const en of [...Object.values(CODES).map(x=>x[1]),...RULES.map(x=>x[3]),...UI_MESSAGES.map(x=>x[1])]){assert(ZH_MESSAGES[en],en);assert.deepEqual(placeholders(ZH_MESSAGES[en]),placeholders(en),en);}
const codeMissing=new RegExp(String.raw`\bt\(\s*`+literal+String.raw`\s*,\s*`+literal+String.raw`\s*\)`,'g');
assert.deepEqual([...source('design-code-panel.js').matchAll(codeMissing)].map(x=>x[0]),[],'Code tab literal translation coverage');
const art={id:'a',name:'Fixture'},link={artboardId:'a',page:'fixture.html',report:{items:[{kind:'conflict',prop:'fontSize',key:'k',id:'el',name:'Title',design:15,code:12,agent:true}],count:1,equal:0}};
const opts={art,sync:{root:true,links:[link]},pages:[]};
for(const [lang,label] of [['zh','页面代码'],['en','Page code'],['id','Kode halaman']]){
 const html=code.html({...opts,lang});assert(html.includes(label));assert(html.includes('fixture.html'));assert(!html.includes('undefined'));
}
assert(code.html({...opts,lang:'zh'}).includes('字号'));
assert(code.task(link,'Fixture','zh').includes('保留所有 data-synera-id 属性'));
assert(code.task(link,'Fixture',true).includes('Keep every data-synera-id attribute'));
assert(code.task(link,'Fixture',false).includes('Pertahankan semua atribut'));
assert(source('workspace-v3.js').includes("wt('Log asli','Original log','原始日志')"));
console.log('PASS zh dictionary parity, '+callCount+' UI helper calls, notice placeholders & raw logs, Code tab in zh/en/id');
