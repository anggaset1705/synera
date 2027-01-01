'use strict';
// In-process ordered replay journal. Large live frames are coalesced by card;
// terminal replies remain independently replayable. No credential or profile writes.
class ChatEvents{
 constructor({notify=()=>{}}={}){this.seq=0;this.items=[];this.bytes=0;this.cardSeen=new Set();this.epoch=require('node:crypto').randomUUID();this.lostThrough=0;this.notify=notify;this.pendingNotify=false;}
 signal(){if(this.pendingNotify)return;this.pendingNotify=true;setImmediate(()=>{this.pendingNotify=false;try{this.notify({epoch:this.epoch,cursor:this.seq})}catch{}});}
 add(event,data){
  const frame=event==='chat:reply'&&data.reply?.browser;
  const frameKey=frame?data.thread+'|'+data.reply.id:null;const first=frame&&!this.cardSeen.has(frameKey);if(first){this.cardSeen.add(frameKey);if(this.cardSeen.size>2000)this.cardSeen.delete(this.cardSeen.values().next().value);}const key=frame&&!first?'frame:'+data.thread+'|'+data.reply.id:event==='chat:partial'?'partial:'+data.thread+'|'+data.jobId:event==='chat:typing'&&data.stage==='work'&&data.jobId?'work:'+data.thread+'|'+data.jobId:null;
  if(key){const idx=this.items.findIndex(x=>x.key===key);if(idx>=0){this.bytes-=this.items[idx].size;this.items.splice(idx,1);}}
  const item={seq:++this.seq,event,data,key,size:Buffer.byteLength(JSON.stringify(data))};this.items.push(item);this.bytes+=item.size;
  while(this.items.length>1800||this.bytes>24*1024*1024){let idx=this.items.findIndex(x=>x.key);if(idx<0)idx=0;if(!this.items[idx].key)this.lostThrough=Math.max(this.lostThrough,this.items[idx].seq);this.bytes-=this.items[idx].size;this.items.splice(idx,1);}
  this.signal();
 }
 read(since,epoch){since=epoch&&epoch!==this.epoch?0:Number.isSafeInteger(since)&&since>=0?since:0;const gap=since<this.lostThrough;const events=[];let bytes=0;for(const item of this.items){if(item.seq<=since)continue;if(events.length&&(events.length>=48||bytes+item.size>2*1024*1024))break;events.push({seq:item.seq,event:item.event,data:item.data});bytes+=item.size;}const cursor=events.at(-1)?.seq??Math.max(since,this.seq);return {events,cursor,epoch:this.epoch,more:cursor<this.seq,gap,lostThrough:this.lostThrough}}
}
module.exports={ChatEvents};