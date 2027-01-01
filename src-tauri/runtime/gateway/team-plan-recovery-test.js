'use strict';
const assert=require('node:assert/strict'),{makePlan}=require('./team-plan');
const job={task:'Implement index.html from saved design',root:'C:\\QA\\project',mode:'development',orchestrator:'Master',reviewer:'Master',members:[{name:'Master'},{name:'Dev',role:'Frontend'}],workers:[{name:'Dev'}]};
const valid=p=>JSON.stringify({nonce:p.match(/"nonce":"([^"]+)"/)[1],assignments:[{member:'Dev',task:'Read saved design and implement index.html',acceptance:'Readback and canvas receipt',dependsOn:[],mode:'development'}]});
(async()=>{
 let n=0;
 const plan=await makePlan(job,async(m,p)=>{n++;assert.equal(m.name,'Master');if(n===1)return {ok:true,text:'{bad'};if(n===2){assert.match(p,/FORMAT CORRECTION 1\/2/);return {ok:true,text:'{"nonce":"old","assignments":[]}'};}assert.match(p,/FORMAT CORRECTION 2\/2/);return {ok:true,text:valid(p)};});
 assert.equal(plan.source,'commander');assert.equal(plan.assignments[0].name,'Dev');assert.equal(n,3);
 n=0;await assert.rejects(makePlan(job,async()=>{n++;return {ok:false,error:'SEND_UNCONFIRMED'};}),/SEND_UNCONFIRMED/);assert.equal(n,1);
 n=0;await assert.rejects(makePlan(job,async()=>{n++;return {ok:true,text:'{}'};}),/belum terverifikasi/);assert.equal(n,3);
 n=0;let stop=false;await assert.rejects(makePlan(job,async()=>{n++;stop=true;return {ok:true,text:'{}'};},()=>stop),/paused/);assert.equal(n,1);
 console.log('PASS plan syntax/schema correction; nonce/roster preserved; no uncertain resend; explicit stop; bounded failure');
})().catch(e=>{console.error(e.stack);process.exitCode=1});
