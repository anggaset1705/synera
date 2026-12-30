'use strict';
const assert=require('assert'),fs=require('fs'),os=require('os'),path=require('path');
const {loadJson,saveJson,takeNotices}=require('./safe-json');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'synera-safe-json-')),at=n=>path.join(dir,n);
const damaged=n=>fs.readdirSync(dir).filter(f=>f.startsWith(n+'.damaged-'));
let n=0;const test=(name,fn)=>{fn();n++;};
const zeros=Buffer.alloc(200);// what a power cut typically leaves behind
try{
 test('missing file is just empty',()=>{const r=loadJson(at('a.json'));assert.deepStrictEqual(r,{value:null,state:'missing'});assert.deepStrictEqual(takeNotices(),[]);});
 test('round trip keeps a twin and no temp files',()=>{saveJson(at('a.json'),{x:1});assert.deepStrictEqual(loadJson(at('a.json')).value,{x:1});assert.strictEqual(fs.readFileSync(at('a.json.bak'),'utf8'),fs.readFileSync(at('a.json'),'utf8'));assert(!fs.readdirSync(dir).some(f=>f.endsWith('.tmp')));});
 test('damaged file: original kept, latest version restored',()=>{saveJson(at('a.json'),{x:2});fs.writeFileSync(at('a.json'),zeros);const r=loadJson(at('a.json'));assert.deepStrictEqual(r,{value:{x:2},state:'restored'});assert(fs.readFileSync(at(damaged('a.json')[0])).equals(zeros));assert.deepStrictEqual(JSON.parse(fs.readFileSync(at('a.json'),'utf8')),{x:2});assert.strictEqual(takeNotices()[0].state,'restored');});
 test('damaged file without a twin is kept, never silently replaced',()=>{fs.writeFileSync(at('b.json'),'{"rooms":[1,2');const r=loadJson(at('b.json'));assert.strictEqual(r.state,'lost');saveJson(at('b.json'),{});assert.strictEqual(fs.readFileSync(at(damaged('b.json')[0]),'utf8'),'{"rooms":[1,2');});
 test('a file written by an older version renews the twin',()=>{fs.writeFileSync(at('a.json'),'{"x":9}');loadJson(at('a.json'));fs.writeFileSync(at('a.json'),'');assert.deepStrictEqual(loadJson(at('a.json')).value,{x:9});});
 test('wrong shape counts as damaged',()=>{saveJson(at('c.json'),[1]);fs.writeFileSync(at('c.json'),'{}');assert.deepStrictEqual(loadJson(at('c.json'),{check:Array.isArray}).value,[1]);});
 test('secrets never get a second copy',()=>{saveJson(at('s.json'),{t:'x'},{backup:false});loadJson(at('s.json'),{backup:false});assert(!fs.existsSync(at('s.json.bak')));});
 test('BOM is accepted',()=>{fs.writeFileSync(at('d.json'),'\uFEFF{"x":3}');assert.deepStrictEqual(loadJson(at('d.json')).value,{x:3});});
 test('permissions: restored, and never raised when nothing is left',()=>{
  const {PermissionStore}=require('./pc-control'),f=at('perm.json');let s=new PermissionStore(f);assert.strictEqual(s.get('Baru').level,'folder');s.set('Tamu',{level:'chat'});
  fs.writeFileSync(f,zeros);s=new PermissionStore(f);assert.strictEqual(s.get('Tamu').level,'chat');assert.strictEqual(s.get('Baru').level,'folder');
  fs.writeFileSync(f,zeros);fs.rmSync(f+'.bak');s=new PermissionStore(f);assert.strictEqual(s.get('Tamu').level,'chat');assert.strictEqual(s.get('Baru').level,'chat');
  s.set('Baru',{level:'folder'});s=new PermissionStore(f);assert.strictEqual(s.get('Baru').level,'folder');assert.strictEqual(s.get('Tamu').level,'chat');assert.deepStrictEqual(Object.keys(s.all()),['baru']);
 });
 test('conversation registry survives damage',()=>{const {ConversationRegistry}=require('./conversations'),f=at('conv.json');let c=new ConversationRegistry(f);c.records.set('a|chat-x',{service:'claude',url:'https://claude.ai/chat/abc'});c.save();fs.writeFileSync(f,'');c=new ConversationRegistry(f);assert.strictEqual(c.get('a|chat-x','claude').url,'https://claude.ai/chat/abc');});
 test('preferences and folders survive damage',()=>{const {AutomationPrefs}=require('./automation-prefs'),f=at('pref.json');new AutomationPrefs(f).set('turbo',true);fs.writeFileSync(f,'{');assert.strictEqual(new AutomationPrefs(f).enabled('turbo'),true);});
}finally{fs.rmSync(dir,{recursive:true,force:true});}
console.log('PASS safe-json '+n+'/'+n);
