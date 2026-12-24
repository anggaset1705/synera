'use strict';
const assert=require('node:assert/strict');
const {browserCommand,selectBrowserMembers}=require('./browser-command');
assert.equal(browserCommand('buka browser').url,'https://www.google.com/');
assert.equal(browserCommand('Tolong bukakan browsernya dong').url,'https://www.google.com/');
assert.equal(browserCommand('@SOUKLE buka browser ke google').url,'https://www.google.com/');
assert.equal(browserCommand('open the browser to youtube').url,'https://www.youtube.com/');
assert.equal(browserCommand('buka browser ke contoh.com/path').url,'https://contoh.com/path');
assert.equal(browserCommand('buka browser dan cari harga kerang').url,'https://www.google.com/search?q=harga%20kerang');
assert.equal(browserCommand('bagaimana cara buka browser?'),null);
assert.equal(browserCommand('jangan buka browser'),null);
assert.equal(browserCommand('browser tidak bisa dibuka'),null);
assert.equal(browserCommand('halo apa kabar'),null);
const roster=[
 {id:'1',name:'SOUKLE',dmRoom:'SOUKLE',role:'Backend',connected:true},
 {id:'2',name:'Aldo',dmRoom:'Aldo',role:'DevOps',connected:true},
];
assert.equal(selectBrowserMembers({text:'buka browser',roster,thread:'SOUKLE',group:false})[0].name,'SOUKLE');
assert.equal(selectBrowserMembers({text:'@SOUKLE buka browser',roster,thread:'global',group:true})[0].name,'SOUKLE');
assert.equal(selectBrowserMembers({text:'buka browser',roster,thread:'global',group:true})[0].name,'Aldo');
console.log('PASS browser command variants + DM/group member selection');
