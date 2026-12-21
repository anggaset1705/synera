'use strict';
// One FIFO per member; independent members continue in parallel.
// The complete lifecycle (including publication of the result) belongs inside
// the queued job so a subsequent typing event cannot overtake that result.
class MemberQueue{
  constructor(maxWaiting=8){this.maxWaiting=maxWaiting;this.lanes=new Map();}
  size(id){return this.lanes.get(id)?.count||0;}
  has(id){return this.size(id)>0;}
  enqueue(id,run,onQueued){
    let lane=this.lanes.get(id);
    if(!lane){lane={tail:Promise.resolve(),count:0};this.lanes.set(id,lane);}
    if(lane.count>=this.maxWaiting+1)return Promise.reject(Object.assign(new Error('Antrean anggota penuh. Tunggu beberapa pesan selesai.'),{code:'QUEUE_FULL'}));
    if(lane.count)onQueued?.(lane.count);
    lane.count++;
    const task=lane.tail.catch(()=>{}).then(run);
    const settled=task.finally(()=>{
      lane.count--;
      if(!lane.count&&this.lanes.get(id)===lane)this.lanes.delete(id);
    });
    lane.tail=settled.catch(()=>{});
    return settled;
  }
}
module.exports={MemberQueue};
