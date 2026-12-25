'use strict';
const assert=require('node:assert/strict');
const {browserCommand,selectBrowserMembers}=require('./browser-command');
assert.equal(browserCommand('buka browser').url,'https://www.google.com/');
assert.equal(browserCommand('Tolong bukakan browsernya dong').url,'https://www.google.com/');
assert.equal(browserCommand('@SOUKLE buka browser ke google').url,'https://www.google.com/');
assert.equal(browserCommand('open the browser to youtube').url,'https://www.youtube.com/');
assert.equal(browserCommand('buka browser ke contoh.com/path').url,'https://contoh.com/path');
assert.equal(browserCommand('buka browser dan cari harga kerang').search.query,'harga kerang');
assert.equal(browserCommand('buka browser dan masuk ke youtube dan cari musik dangdut terbaru').url,'https://www.youtube.com/');assert.equal(browserCommand('buka browser dan masuk ke youtube dan cari musik dangdut terbaru').search.query,'musik dangdut terbaru');
assert.equal(browserCommand('@Roland buka browser dan masuk ke youtube dan cari musik dangdut terbaru').search.site,'youtube');
assert.equal(browserCommand('buka browser ke youtube lalu cari musik dangdut terbaru').search.query,'musik dangdut terbaru');
assert.equal(browserCommand('buka browser masuk youtube').url,'https://www.youtube.com/');
assert.equal(browserCommand('buka browser dan masuk ke github dan cari synera').search.query,'synera');
assert.equal(browserCommand('bagaimana cara buka browser?'),null);
assert.equal(browserCommand('jangan buka browser'),null);
assert.equal(browserCommand('browser tidak bisa dibuka'),null);
assert.equal(browserCommand('halo apa kabar'),null);
const roster=[
 {id:'1',name:'SOUKLE',dmRoom:'SOUKLE',role:'Backend',connected:true},
 {id:'2',name:'Roland',dmRoom:'Roland',role:'Frontend',connected:true},
 {id:'3',name:'Baskara',dmRoom:'Baskara',role:'Mobile APK',connected:true},
 {id:'4',name:'Aldo',dmRoom:'Aldo',role:'DevOps',connected:true},
];
for(const member of roster){
 assert.equal(selectBrowserMembers({text:'buka browser dan masuk ke youtube dan cari musik dangdut terbaru',roster,thread:member.dmRoom,group:false})[0].name,member.name);
 assert.equal(selectBrowserMembers({text:'@'+member.name+' buka browser dan masuk ke youtube dan cari musik dangdut terbaru',roster,thread:'global',group:true})[0].name,member.name);
}
assert.equal(selectBrowserMembers({text:'buka browser',roster,thread:'SOUKLE',group:false})[0].name,'SOUKLE');
assert.equal(selectBrowserMembers({text:'@SOUKLE buka browser',roster,thread:'global',group:true})[0].name,'SOUKLE');
assert.equal(selectBrowserMembers({text:'buka browser',roster,thread:'global',group:true})[0].name,'Aldo');
console.log('PASS browser command variants + DM/group member selection');
const shell=browserCommand('buka browser dan masuk ke shellauction.net dan nanti jika perlu login kabarin saya');
assert.equal(shell.url,'https://shellauction.net');assert.equal(shell.needsLogin,true);assert.equal(shell.simple,false);
assert.equal(browserCommand('buka browser dan masuk ke youtube dan cari musik dangdut terbaru').simple,true);
