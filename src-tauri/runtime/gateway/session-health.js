'use strict';
// Read-only session health. This is NOT permission to archive or replay
// any old turn. Only structural flags are returned, never message text/URL.
const {conversationUrl}=require('./conversations');
function shape(s,service){
 if(!s)return {available:false,route:'unknown',activity:'unknown',composer:false,safe:false};
 const activity=String(s.providerActivity?.state||'unknown');
 const route=conversationUrl(service,s.pageKey)?'conversation':/\/(?:new|app)\/?$/.test(String(s.pageKey||''))?'start':'other';
 const hasDraft=!!String(s.composerText||'').trim();
 const safe=!!s.composer&&!s.authRequired&&!s.providerActionRequired&&!s.quotaLimited&&!s.generating&&!s.mediaPending&&!s.pendingAttachment&&!hasDraft&&!['active','waiting','dormant'].includes(activity)&&(service!=='muse'||activity==='idle');
 const diag=s.diagnostic?.museActivity;
 return {available:true,route,activity,composer:!!s.composer,authRequired:!!s.authRequired,providerActionRequired:!!s.providerActionRequired,quotaLimited:!!s.quotaLimited,generating:!!s.generating,mediaPending:!!s.mediaPending,pendingAttachment:!!s.pendingAttachment,hasDraft,safe,...(diag?{activityStructure:diag}:{})};
}
async function inspectHealth(adapter,session,service,{wait=ms=>new Promise(r=>setTimeout(r,ms)),first=null}={}){
 try{
  const a=first||await adapter.readReply(session);await wait(800);const b=await adapter.readReply(session);
  const x=shape(a,service),y=shape(b,service);
  const stable=!!a&&!!b&&a.pageKey===b.pageKey&&a.userCount===b.userCount&&a.count===b.count&&x.activity===y.activity&&x.safe===y.safe;
  return {...y,stable,idleVerified:stable&&x.safe&&y.safe,readOnly:true};
 }catch{return {...shape(null,service),stable:false,idleVerified:false,readOnly:true};}
}
// Resource budgets are soft: they can select a candidate for verification,
// never authorize closing a protected or unknown session.
function resourcePolicy({total,free,cores,cpu=null,hidden=0}){
 const MiB=1048576,ram=total/MiB,available=free/MiB;
 const tier=ram<8192||cores<4?'low':ram<24576||cores<8?'medium':'high';
 const budget={low:4,medium:8,high:12}[tier];
 const pressure=available<1024?'critical':available<Math.max(2048,ram*.1)?'high':'normal';
 const cpuBusy=Number.isFinite(cpu)&&cpu>=75;
 return {tier,pressure,cores,freeMiB:Math.round(available),totalMiB:Math.round(ram),cpuPercent:cpu,hiddenBudget:budget,
  providerIdleMs:pressure==='critical'?120000:pressure==='high'||hidden>budget?300000:1800000,
  dmIdleMs:pressure==='critical'?60000:120000,probeBudget:cpuBusy?1:pressure==='critical'?4:tier==='low'?2:3,
  sweepMs:cpuBusy?90000:pressure!=='normal'||hidden>budget?15000:60000,
  dmSweepMs:cpuBusy?10000:5000};
}
function createResourceMonitor({limit=60,now=Date.now}={}){
 const samples=[];let last=null,streak=0,nativeStreak=0,resourceStreak=0;
 return {sample(data){const n={at:now(),...data};const quiet=!n.busy&&!n.visible&&!n.queued;
  const previous=samples.at(-1),stable=quiet&&previous&&!previous.busy&&!previous.visible&&!previous.queued&&n.views<=previous.views;
  streak=stable&&n.rssMiB>previous.rssMiB+4?streak+1:0;
  nativeStreak=stable&&Number.isFinite(n.native?.webviews)&&Number.isFinite(previous.native?.webviews)&&n.native.webviews>previous.native.webviews?nativeStreak+1:0;
  resourceStreak=stable&&((n.activeResources??0)>(previous.activeResources??0)||(n.eventListeners??0)>(previous.eventListeners??0))?resourceStreak+1:0;
  samples.push(n);if(samples.length>limit)samples.shift();
  last={...n,samples:samples.length,possibleGrowth:streak>=5||nativeStreak>=5||resourceStreak>=5,growthSignals:{rss:streak>=5,nativeViews:nativeStreak>=5,resources:resourceStreak>=5}};return last;},latest:()=>last,history:()=>samples.map(x=>({...x}))};
}
function boundedRead(promise,ms=2500){let timer;return Promise.race([Promise.resolve(promise),new Promise(resolve=>{timer=setTimeout(()=>resolve(null),ms);})]).finally(()=>clearTimeout(timer));}
// Bounded diagnostic data only; never retain prompts, account credentials,
// URLs, drafts, or reply text. Slow/unknown is not a recovery authorization.
const number=(v,max=1e9)=>Number.isFinite(v)?Math.max(0,Math.min(max,Math.round(v))):null;
function percentile(values,q){const a=values.filter(Number.isFinite).sort((a,b)=>a-b);return a.length?a[Math.max(0,Math.ceil(a.length*q)-1)]:null;}
function createStabilityMonitor({now=Date.now,limit=120,agentLimit=256}={}){
 const samples=[],events=[],agents=new Map();let latest=null,level=0,high=0,healthy=0,lastUi=null,freeze=false;
 const record=(kind,details={})=>{events.push({at:now(),kind,...details});if(events.length>64)events.shift();};
 function noteAgent(id,stage,code=null){
  if(typeof id!=='string'||!id||id.length>128)return;
  const allowed=['queued','active','completed','blocked','cancelled'],codes=['LOGIN_REQUIRED','QUOTA_LIMIT','PROVIDER_ACTION_REQUIRED','SEND_UNCONFIRMED','REPLY_TIMEOUT','CONTEXT_MISMATCH','UNSENT_DRAFT','UNSENT_ATTACHMENT','STOPPED','QUEUE_FULL','SKILL_CHANGED','SKILL_ACK_REQUIRED','SKILL_REF_DENIED'];
  if(!allowed.includes(stage))return;
  const entry={stage,at:now(),code:code?codes.includes(code)?code:'OTHER':null};
  agents.delete(id);agents.set(id,entry);while(agents.size>agentLimit)agents.delete(agents.keys().next().value);
 }
 function renderer(input){
  if(!input||typeof input!=='object')return;
  lastUi={at:now(),visible:input.visible===true,driftMs:number(input.driftMs,60000),longTasks:number(input.longTasks,10000),maxLongTaskMs:number(input.maxLongTaskMs,60000),ipcMs:number(input.ipcMs,60000),resumed:input.resumed===true};
  if(lastUi.visible&&!lastUi.resumed&&lastUi.driftMs>=2000)record('ui-stall',{ms:lastUi.driftMs});
 }
 function sample(input={}){
  const at=now(),drift=number(input.driftMs,60000),cpu=number(input.cpuPercent,100),free=number(input.freeMiB),queue=input.queue||{},pressure=input.pressure==='critical'?'critical':input.pressure==='high'?'high':'normal';
  const resumed=input.resumed===true;
  const row={at,driftMs:drift,cpuPercent:cpu,freeMiB:free,rssMiB:number(input.rssMiB),heapMiB:number(input.heapMiB),views:number(input.views),nativeViews:number(input.nativeViews),queueActive:number(queue.active),queueWaiting:number(queue.waiting),oldestWaitMs:number(queue.oldestWaitMs),oldestActiveMs:number(queue.oldestActiveMs),pressure,resumed};
  samples.push(row);if(samples.length>limit)samples.shift();
  const critical=pressure==='critical'||cpu>=90||(!resumed&&drift>=2000);
  const stressed=critical||pressure==='high'||cpu>=75||(!resumed&&drift>=200);
  if(!resumed){if(stressed){high++;healthy=0;}else{healthy++;high=0;}
   const next=critical?2:high>=3?Math.max(level,1):healthy>=6?0:level;
   if(next!==level){level=next;record('resource-level',{level});}
   if(drift>=2000&&!freeze){freeze=true;record('engine-stall',{ms:drift});}
   if(freeze&&drift<200){freeze=false;record('engine-responsive');}
  }
  const ui=lastUi&&at-lastUi.at<=30000?lastUi:null,signals=[];
  if(pressure!=='normal')signals.push('memory-pressure');
  if(cpu>=75)signals.push('cpu-pressure');
  if(!resumed&&drift>=200)signals.push('engine-event-loop');
  if(ui?.visible&&!ui.resumed&&(ui.driftMs>=200||ui.maxLongTaskMs>=200))signals.push('renderer-event-loop');
  if(ui?.ipcMs>=2000)signals.push('ipc-latency');
  if(row.queueWaiting>0&&row.oldestWaitMs>=15000)signals.push('queue-wait');
  if(row.oldestActiveMs>=180000)signals.push('long-running-agent');
  if(input.providerCountsUnavailable===true)signals.push('provider-state-unavailable');
  if(input.possibleGrowth===true)signals.push('possible-resource-growth');
  const totals={queued:0,active:0,completed:0,blocked:0,cancelled:0,unknown:0},blockedReasons={};
  for(const entry of agents.values()){totals[entry.stage]++;if(entry.stage==='blocked'&&entry.code)blockedReasons[entry.code]=(blockedReasons[entry.code]||0)+1;}
  latest={...row,level,signals,engineResponsive:!freeze,renderer:ui,agents:totals,blockedReasons,driftP95Ms:percentile(samples.filter(x=>!x.resumed).map(x=>x.driftMs),.95),sampleCount:samples.length,events:events.slice(-12)};
  return latest;
 }
 return {sample,renderer,noteAgent,latest:()=>latest,history:()=>samples.map(x=>({...x})),events:()=>events.map(x=>({...x})),admission:base=>Math.max(1,Math.min(base,level===2?1:level===1?2:base)),level:()=>level};
}
module.exports={shape,inspectHealth,resourcePolicy,createResourceMonitor,boundedRead,createStabilityMonitor};
