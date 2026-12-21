'use strict';
const assert=require('node:assert/strict');
const {detectModels}=require('./model-picker');
(async()=>{
 let clicked=0,closed=0;
 const session={
   evaluate:async expr=>expr.endsWith('"picker")')?{x:20,y:30,selected:'Auto',expanded:false}:[{text:'Everyday help - 4 Hydrogen',active:true},{text:'Deep Think - 4 Neon',active:false}],
   clickControl:async (x,y)=>{assert.equal(x,20);assert.equal(y,30);clicked++},
   closeMenu:async()=>{closed++}
 };
 const res=await detectModels(session,'gemini');
 assert.deepEqual(res,{selected:'Everyday help - 4 Hydrogen',options:['Everyday help - 4 Hydrogen','Deep Think - 4 Neon']});
 assert.equal(clicked,1);assert.equal(closed,1);
 const onlyAuto={...session,evaluate:async expr=>expr.endsWith('"picker")')?{x:20,y:30,selected:'Auto',expanded:true}:[{text:'Auto',active:true}]};
 assert.deepEqual(await detectModels(onlyAuto,'gemini'),{selected:'',options:[]});
 assert.equal(clicked,1);assert.equal(closed,1);
 assert.deepEqual(await detectModels(session,'muse'),{selected:'',options:[]});
 assert.deepEqual(await detectModels({...session,evaluate:async()=>{throw Error('Navigation')}},'gemini'),{selected:'',options:[]});
 console.log('PASS real option propagation, already-open menu, Auto placeholder, Muse and transient navigation');
})().catch(e=>{console.error(e);process.exitCode=1});