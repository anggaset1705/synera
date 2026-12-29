'use strict';
const assert=require('node:assert/strict'),{ChatEvents}=require('./chat-events'),{announceBrowser}=require('./browser-announcement');
(async()=>{
 const j=new ChatEvents(),timeline=[];
 await announceBrowser({goal:'Cari sumber fixture',member:{name:'Roland'},send:async()=>({ok:true,text:'Saya telusuri sumber yang berkaitan dulu.'}),notify:t=>{timeline.push('reply');j.add('chat:reply',{thread:'r',reply:{id:'intro',text:t}})},begin:()=>{timeline.push('browser');j.add('chat:reply',{thread:'r',reply:{id:'b',browser:{revision:1}}})}});
 assert.deepEqual(timeline,['reply','browser']);
 for(let i=2;i<30;i++)j.add('chat:reply',{thread:'r',reply:{id:'b',browser:{revision:i,preview:'frame'}}});
 j.add('chat:reply',{thread:'r',reply:{id:'final',text:'Hasil fixture'}});
 j.add('chat:reply',{thread:'r',reply:{id:'b',browser:{revision:30,status:'Selesai'}}});
 let b=j.read(0);assert.equal(b.events[0].data.reply.id,'intro');assert.equal(b.events[1].data.reply.id,'b');assert(b.events.find(x=>x.data.reply?.id==='final'));assert.equal(b.events.at(-1).data.reply.browser.revision,30);assert.equal(j.read(b.cursor).events.length,0);
 let opened=false,said=false;await assert.rejects(announceBrowser({goal:'fixture',member:{name:'Muse'},send:async()=>({ok:false,error:'REPLY_TIMEOUT'}),notify:()=>said=true,begin:()=>opened=true}),/REPLY_TIMEOUT/);assert(!opened&&!said);
 const m=new ChatEvents();for(let i=0;i<120;i++)m.add('chat:reply',{thread:'r',reply:{id:String(i),text:'fixture'}});let cursor=0,ids=[];for(let k=0;k<4;k++){let r=m.read(cursor);ids.push(...r.events.map(e=>e.data.reply.id));cursor=r.cursor;}assert.equal(ids.length,120);assert.equal(new Set(ids).size,120);
 console.log('PASS model-owned announcement before card, fail closed, ordered replay, frame coalescing, final reply and pagination');
})().catch(e=>{console.error(e);process.exit(1)});