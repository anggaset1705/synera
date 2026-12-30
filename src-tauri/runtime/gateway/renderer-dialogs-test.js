'use strict';
// The desktop shell turns window.confirm into a Promise (always "yes") and blocks
// alert. Any new use would silently skip the owner's answer.
const assert=require('assert'),fs=require('fs'),path=require('path');
const dir=path.join(__dirname,'../../../renderer'),read=f=>fs.readFileSync(path.join(dir,f),'utf8');
const strip=s=>s.replace(/\/\*[\s\S]*?\*\//g,'').replace(/(^|[^:])\/\/.*$/gm,'$1');
for(const f of fs.readdirSync(dir).filter(f=>f.endsWith('.js')&&f!=='dialogs.js')){
 const s=strip(read(f));
 assert(!/(^|[^.\w$])(window\.)?(confirm|alert)\s*\(/m.test(s),f+' uses confirm/alert');
 for(const m of s.matchAll(/syneraAsk\s*\(/g))assert(/await\s+(window\.)?$/.test(s.slice(Math.max(0,m.index-20),m.index)),f+' does not wait for the answer: '+s.slice(m.index-60,m.index+40));
}
const order=JSON.parse(/id="boot-files">(\[[^<]*\])</.exec(read('index.html'))[1]);
for(const f of order)assert(fs.existsSync(path.join(dir,f)),f+' missing');
assert(order.indexOf('dialogs.js')>=0&&order.indexOf('dialogs.js')<order.indexOf('engine.js')&&order.at(-1)==='app-health.js');
assert(/dialogs\.css/.test(read('index.html')));
// Channels of the member backup, data notices and engine restart exist on both sides.
const main=fs.readFileSync(path.join(__dirname,'../main.js'),'utf8'),bridge=read('tauri-bridge.js');
for(const c of ['roster:save','roster:load','data:notices'])assert(bridge.includes("invoke('"+c+"'")&&main.includes("ipcMain.handle('"+c+"'"),c);
assert(bridge.includes("'engine:state'")&&fs.readFileSync(path.join(__dirname,'../../src/main.rs'),'utf8').includes('"engine:state"'));
console.log('PASS renderer dialogs wait for an answer; health channels exist');
