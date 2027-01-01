'use strict';
// FIFO per account, bounded cross-account admission. Priority never reorders an
// account's own requests. Aged heads prevent starvation of background work.
const os=require('node:os');
const fail=(code,message)=>Object.assign(Error(message),{code});
function hostCapacity({ceiling=5,free=os.freemem,cores=()=>os.availableParallelism?.()||os.cpus().length,cpu=()=>os.cpus().reduce((a,c)=>{const t=c.times;a.total+=t.user+t.nice+t.sys+t.idle+t.irq;a.idle+=t.idle;return a},{total:0,idle:0}),now=Date.now}={}){
 let previous=null,last=0,load=null,limit=1;
 return ()=>{const at=now();if(previous&&at-last<1000)return limit;
  try{const sample=cpu();if(previous){const total=sample.total-previous.total,idle=sample.idle-previous.idle;if(total>0&&idle>=0&&idle<=total)load=100*(1-idle/total);}previous=sample;last=at;
   const memory=Math.max(1,Math.floor((free()/1048576-512)/256)),hardware=Math.max(1,Math.floor(cores()/2));
   limit=Math.max(1,Math.min(ceiling,memory,hardware,load===null?ceiling:load>=90?1:load>=75?2:ceiling));
  }catch{limit=1;}return limit;};
}
class MemberQueue{
 constructor(maxWaiting=8,{capacity=()=>Infinity,maxTotal=Infinity,ageMs=15000,now=Date.now}={}){Object.assign(this,{maxWaiting,capacity,maxTotal,ageMs,now});this.lanes=new Map();this.active=0;this.total=0;this.sequence=0;this.scheduled=false;this.closed=false;this.peak=0;}
 size(id){return this.lanes.get(id)?.count||0;}
 has(id){return this.size(id)>0;}
 snapshot(){return {active:this.active,waiting:this.total-this.active,lanes:this.lanes.size,peak:this.peak,limit:this.limit()};}
 healthSnapshot(){const at=this.now();let oldestWaitMs=0,oldestActiveMs=0;for(const lane of this.lanes.values()){if(lane.waiting.length)oldestWaitMs=Math.max(oldestWaitMs,at-lane.waiting[0].at);if(lane.running&&Number.isFinite(lane.startedAt))oldestActiveMs=Math.max(oldestActiveMs,at-lane.startedAt);}return {...this.snapshot(),oldestWaitMs,oldestActiveMs};}
 limit(){try{const n=this.capacity();return n===Infinity?n:Number.isFinite(n)?Math.max(1,Math.floor(n)):1;}catch{return 1;}}
 enqueue(id,run,onQueued,{priority=0,cancelled=()=>false}={}){
  if(this.closed)return Promise.reject(fail('STOPPED','Scheduler closed; no message sent.'));
  let lane=this.lanes.get(id);
  if((lane?.count||0)>=this.maxWaiting+1||this.total>=this.maxTotal)return Promise.reject(fail('QUEUE_FULL','Antrean penuh. Tunggu beberapa pesan selesai.'));
  if(!lane){lane={count:0,running:false,waiting:[]};this.lanes.set(id,lane);}
  const queued=lane.count>0||this.total>=this.limit();
  const promise=new Promise((resolve,reject)=>{lane.waiting.push({run,resolve,reject,priority:priority>0?1:0,cancelled,at:this.now(),seq:++this.sequence});lane.count++;this.total++;});
  if(queued)try{onQueued?.(Math.max(1,lane.count-1));}catch{}
  this.schedule();return promise;
 }
 schedule(){if(this.scheduled||this.closed)return;this.scheduled=true;queueMicrotask(()=>{this.scheduled=false;this.drain()});}
 drain(){
  if(this.closed)return;
  // Cancel only queued heads; no active dispatch is aborted or replayed.
  for(const [id,lane] of this.lanes){if(lane.running)continue;while(lane.waiting.length){const head=lane.waiting[0];let stopped=false;try{stopped=head.cancelled()===true;}catch{stopped=true;}if(!stopped)break;lane.waiting.shift();lane.count--;this.total--;head.reject(fail('STOPPED','Pesan dibatalkan sebelum dikirim.'));}if(!lane.count)this.lanes.delete(id);}
  const at=this.now(),limit=this.limit();
  while(this.active<limit){
   let pick=null;
   for(const [id,lane] of this.lanes){if(lane.running||!lane.waiting.length)continue;const head=lane.waiting[0],aged=at-head.at>=this.ageMs,score=aged?2:head.priority;if(!pick||score>pick.score||score===pick.score&&head.seq<pick.head.seq)pick={id,lane,head,score};}
   if(!pick)break;
   const {id,lane,head}=pick;lane.waiting.shift();lane.running=true;lane.startedAt=this.now();this.active++;this.peak=Math.max(this.peak,this.active);
   const release=()=>{lane.running=false;lane.startedAt=null;lane.count--;this.active--;this.total--;if(!lane.count&&this.lanes.get(id)===lane)this.lanes.delete(id);this.schedule();};
   Promise.resolve().then(head.run).then(value=>{release();head.resolve(value);},error=>{release();head.reject(error);});
  }
 }
 // Called after an owner cancels a wave, or at an existing safe idle tick.
 wake(){this.schedule();}
 close(){this.closed=true;for(const [id,lane] of this.lanes){for(const head of lane.waiting.splice(0)){lane.count--;this.total--;head.reject(fail('STOPPED','Scheduler shutdown; queued message not sent.'));}if(!lane.count)this.lanes.delete(id);}}
}
module.exports={MemberQueue,hostCapacity};
