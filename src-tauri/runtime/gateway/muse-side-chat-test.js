'use strict';
// New side chat on Muse: a slow first page is waited for, an empty menu is
// opened again, and a page that never offers the control ends without a send.
const assert=require('assert/strict'),{MuseAdapter}=require('./adapters');
const realTimeout=global.setTimeout;let now=0;
global.setTimeout=(f,ms,...a)=>{now+=ms||0;return realTimeout(f,0,...a);};
function page({pickerAt=0,composeAfter=250,openings=1,compose=true}){
 const log=[];let opened=-1,clicks=0;
 return {log,evaluate:async code=>{
  const menu=compose&&opened>=0&&clicks>=openings&&now-opened>=composeAfter;
  if(code.includes('hatch-chat-switcher-trigger')){if(now<pickerAt)return false;clicks++;opened=now;log.push('picker');return true;}
  if(code.includes('hatch-chat-compose')){if(!menu)return false;if(code.includes('el.click()'))log.push('compose');return true;}
  throw Error('Unexpected page access');
 },page:{navigate:async()=>{log.push('navigate');}}};
}
(async()=>{
 const m=new MuseAdapter();
 now=0;let p=page({});assert.equal(await m.openNewChat(p),true);assert.deepEqual(p.log,['picker','compose'],'warm page: one click each');
 now=0;p=page({pickerAt:20000,composeAfter:3000});assert.equal(await m.openNewChat(p),true);assert.deepEqual(p.log,['navigate','picker','compose'],'a page that needs 20 seconds is waited for, menu opened once');
 now=0;p=page({openings:2});assert.equal(await m.openNewChat(p),true);assert.deepEqual(p.log,['picker','picker','compose'],'an empty menu is opened again');
 now=0;p=page({compose:false});await assert.rejects(m.openNewChat(p),e=>e.code==='CONTEXT_MISMATCH'&&/Tidak ada pesan yang dikirim/.test(e.message));assert(!p.log.includes('compose'));assert(now<60000,'bounded wait');
 console.log('PASS muse side chat: slow first page, empty menu, bounded failure');
})().catch(e=>{console.error(e);process.exit(1);});
