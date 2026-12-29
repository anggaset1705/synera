'use strict';
const os=require('node:os');
const err=(code,msg)=>Object.assign(Error(msg),{code});
const defaults={turnBudget:1024,providerPerMinute:60,cooldownMs:60000,waitLimitMs:65000,ramReserveMiB:512,ramPerWorkerMiB:128,cpuCeilingPercent:95};
function policy(input={}){
 const p={...defaults};for(const [k,min,max] of [['turnBudget',1,2048],['providerPerMinute',1,120],['cooldownMs',1000,300000],['waitLimitMs',1000,300000],['ramReserveMiB',256,8192],['ramPerWorkerMiB',64,2048],['cpuCeilingPercent',50,100]]){if(input[k]!==undefined){if(!Number.isInteger(input[k])||input[k]<min||input[k]>max)throw Error('Invalid resource policy '+k);p[k]=input[k]}}return p;
}
function resourceAdmission(count,p=defaults,free=os.freemem){if(!Number.isInteger(count)||count<1||count>20)throw Error('Invalid worker count');if(free()<(p.ramReserveMiB+count*p.ramPerWorkerMiB)*1048576)throw err('RESOURCE_WAIT','Insufficient free RAM for '+count+' workers; lower concurrency or free memory.');}
function cpuTotals(){return os.cpus().reduce((a,c)=>{const t=c.times;a.total+=t.user+t.nice+t.sys+t.idle+t.irq;a.idle+=t.idle;return a},{total:0,idle:0})}
function cpuPercent(a,b){const total=b.total-a.total,idle=b.idle-a.idle;return total>0&&idle>=0&&idle<=total?100*(1-idle/total):null}
function createGovernor({state,settings={},save,now=Date.now,wait=ms=>new Promise(r=>setTimeout(r,ms)),shouldStop=()=>false,free=os.freemem,cpu=cpuTotals}){
 const p=policy(settings);
 if(!state||!Number.isInteger(state.used)||state.used<0||!state.providers||typeof state.providers!=='object'||Array.isArray(state.providers))throw Error('Resource journal invalid; no provider requests.');
 const allowed=new Set(['muse','gemini','claude','chatgpt']);
 if(!state.accountCooldowns)state.accountCooldowns={};if(typeof state.accountCooldowns!=='object'||Array.isArray(state.accountCooldowns))throw Error('Invalid account resource journal');
 const account=m=>String(m.service||'').toLowerCase()+'|'+String(m.accountId||m.id||m.name||'unknown');
 let sample=null;async function cpuCheck(){if(!sample){sample=(async()=>{const a=cpu();await wait(250);return cpuPercent(a,cpu())})();sample.finally(()=>{sample=null}).catch(()=>{});}return sample;}
 function provider(m){const k=String(m.service||'').toLowerCase();if(!allowed.has(k))throw Error('Unsupported provider');let x=state.providers[k];if(!x)x=state.providers[k]={timestamps:[],cooldownUntil:0};if(!Array.isArray(x.timestamps)||x.timestamps.some(t=>!Number.isFinite(t)||t<0)||!Number.isFinite(x.cooldownUntil))throw Error('Invalid provider journal');return x}
 async function acquire(member){
  const start=now(),x=provider(member);
  for(;;){
   if(shouldStop())throw err('STOPPED_SAFE','Stopped before provider admission.');
   if(state.used>=p.turnBudget)throw err('RESOURCE_BUDGET','Local run request budget exhausted; owner review required.');
   const t=now(),accountUntil=state.accountCooldowns[account(member)]||0;if(!Number.isFinite(accountUntil))throw Error('Invalid account cooldown');x.timestamps=x.timestamps.filter(v=>v>t-60000);
   const next=Math.max(x.cooldownUntil,accountUntil,x.timestamps.length>=p.providerPerMinute?Math.min(...x.timestamps)+60000:0);
   if(next<=t){
    const busy=await cpuCheck();if(shouldStop())throw err('STOPPED_SAFE','Stopped before provider admission.');
    // Another lane may have reserved capacity while this lane sampled CPU.
    const at=now();x.timestamps=x.timestamps.filter(v=>v>at-60000);if(state.used>=p.turnBudget)throw err('RESOURCE_BUDGET','Local run request budget exhausted; owner review required.');
    if(x.timestamps.length>=p.providerPerMinute||x.cooldownUntil>at||(state.accountCooldowns[account(member)]||0)>at)continue;
    if(busy!==null&&busy>=p.cpuCeilingPercent)throw err('RESOURCE_WAIT','Host CPU is under pressure; defer new provider requests.');
    resourceAdmission(1,p,free);
    // Reserve synchronously before sending, including failed or interrupted sends.
    // Persistence failure prevents dispatch; no automatic refund after crash.
    x.timestamps.push(at);state.used++;save();return;
   }
   if(t-start>=p.waitLimitMs||next-start>p.waitLimitMs)throw err('RESOURCE_WAIT','Local provider admission deferred; cooldown or rate limit.');
   await wait(Math.min(1000,Math.max(1,next-t)));
  }
 }
 function observe(member,result){
  if(!result||result.ok!==false)return;
  if(['RATE_LIMIT','RATE_LIMITED'].includes(result.code)){
   const x=provider(member);x.cooldownUntil=Math.max(x.cooldownUntil,now()+p.cooldownMs);save();
  }else if(['QUOTA_LIMIT','QUOTA_LIMITED','QUOTA_EXCEEDED'].includes(result.code)){
   const k=account(member);state.accountCooldowns[k]=Math.max(state.accountCooldowns[k]||0,now()+p.cooldownMs);save();
  }
 }
 return {acquire,observe,policy:p};
}
module.exports={policy,resourceAdmission,createGovernor,cpuPercent};
