
'use strict';
const assert=require('node:assert/strict'),{browserCommand}=require('./browser-command'),{researchBrowser}=require('./browser-research');
(async()=>{
 for(const q of ['Cari kompetitor BasuniPay dan bandingkan fiturnya.','buka browser cari kompetitor BasuniPay dan bandingkan fiturnya','analisis kompetitor BasuniPay']){const v=browserCommand(q);assert(v.research&&!v.simple,q);assert(!decodeURIComponent(v.url).includes('bandingkan fiturnya'),v.url)}
 assert(browserCommand('carikan informasi BasuniPay').simple);
 assert(!browserCommand('cari bug di aplikasi'));
 const visited=[],browser={waitTurn:async()=>{},execute:async({name,arguments:a})=>{visited.push(a.url);return {action:name,url:a.url,title:'Fixture',pageText:'Evidence '.repeat(30)}}};
 const intents=browserCommand('Cari kompetitor BasuniPay dan bandingkan fiturnya.');
 const answers=['Selesai tanpa membaca sumber.',JSON.stringify({tool_calls:[{name:'browser_navigate',arguments:{url:'https://example.com/features'}}]}),JSON.stringify({tool_calls:[{name:'browser_navigate',arguments:{url:'https://example.org/features'}}]}),'Perbandingan fixture: https://example.com/features dan https://example.org/features.'];
 let i=0;const res=await researchBrowser({browser,intent:intents,send:async()=>({ok:true,text:answers[i++]})});
 assert(res.ok&&res.sources.length===2&&i===4);
 assert.equal(visited.length,3);
 const bad=await researchBrowser({browser,intent:intents,maxRounds:2,send:async()=>({ok:true,text:'Selesai'})});assert(!bad.ok);
 console.log('PASS complex routing, seed query, premature answer rejected, two distinct sources required, bounded incomplete research');
})().catch(e=>{console.error(e);process.exit(1)});
