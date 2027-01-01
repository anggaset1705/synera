'use strict';
// An inline <style> element makes the packaged app add a nonce to style-src.
// A nonce switches 'unsafe-inline' off, and then every inline position, size and
// colour of the Design Studio canvas is ignored (seen in 0.16.1).
const fs=require('fs'),path=require('path'),assert=require('node:assert/strict');
const dir=path.join(__dirname,'..','..','..','renderer'),conf=path.join(__dirname,'..','..','tauri.conf.json');
if(!fs.existsSync(path.join(dir,'index.html'))){console.log('SKIP no renderer source next to this runtime');process.exit(0);}
const html=fs.readFileSync(path.join(dir,'index.html'),'utf8');
assert.ok(!/<style[\s>]/i.test(html),'move inline <style> to a .css file');
const hrefs=[...html.matchAll(/<link rel="stylesheet" href="([^"]+)"/g)].map(m=>m[1]);
assert.equal(hrefs[0],'boot.css','the start screen is styled before anything else');
for(const h of hrefs)assert.ok(fs.existsSync(path.join(dir,h)),h);
const csp=JSON.parse(fs.readFileSync(conf,'utf8').replace(/^\uFEFF/,'')).app.security.csp;
assert.match(csp,/style-src [^;]*'unsafe-inline'/);assert.ok(!/style-src [^;]*'(?:nonce|sha256)-/.test(csp));
assert.ok(!/script-src [^;]*'unsafe-inline'/.test(csp),'scripts stay strict');
console.log('PASS renderer styles and content security policy');
