'use strict';
const assert=require('node:assert/strict'),vm=require('vm'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const logic=require('./provider-switch');
const source=fs.readFileSync(path.join(__dirname,'../main.js'),'utf8'),start=source.indexOf('const rosterFile=()=>'),end=source.indexOf("ipcMain.handle('skill:member-options'",start);
assert(start>=0&&end>start);
const original={schema:1,members:[{accountId:'a-old',dmRoom:'dm-keep',name:'Alex',role:'Artist',service:'Muse',connected:true,skillConfig:{mode:'manual',ids:['blender']},photo:'',custom:'preserve'},{accountId:'a-other',dmRoom:'dm-other',name:'Kim',role:'Reviewer',service:'Gemini'}],groups:[{id:'group:test',memberIds:['a-old','a-other']},{id:'group:all',all:true}]};
const values={name:'Alex',role:'3D Artist',provider:'Claude',photo:''};
function fixture({logged=false,idle=true,receipt=false,busy=false,late=false,fail=false,nativeDraft=false}={}){
 let roster=structuredClone(original),writes=0,hidden=[],closed=[],login=logged,good=idle,keys=receipt?['a-old|chat-abc']:[],handler;
 const mgr={windows:new Map(),registry:{records:new Map()},transportStates:new Map(),busy:new Set(),ensureBrowser:async(id,service)=>{if(fail)throw Error('login window unavailable');return{id,service}},hideWindow:async id=>hidden.push(id),sleepBrowser:(id)=>closed.push(id),markLoginVerified(){}};
 const ctx=vm.createContext({path,app:{getPath:()=>'.'},Date,randomUUID:crypto.randomUUID,Map,Set,
  require:(id)=>id==='./gateway/provider-switch'?logic:id==='./gateway/safe-json'?{loadJson:()=>({value:structuredClone(roster)}),saveJson:(_,v)=>{roster=structuredClone(v);writes++;}}:id==='./gateway/session-health'?{inspectHealth:async()=>({idleVerified:good})}:null,
  ipcMain:{handle:(_,fn)=>handler=fn},mainSender:()=>true,assertOfficeIdle:()=>{if(busy)throw Error('busy')},assertRoomIdle:()=>{},memberRoomOf:m=>m.dmRoom,memberIdOf:m=>m.accountId,
  recoveryLocks:new Set(),loginTimers:new Map(),getSendJournal:()=>({keys:()=>keys}),works:new Map(),busyJob:()=>false,originalView:null,nativeDms:nativeDraft?{current:null,records:new Map([['a-old',{}]]),safe:async()=>false}:null,
  syneraBrowsers:new Map(),getBrowserManager:()=>mgr,createAdapter:()=>({isLoggedIn:async()=>login}),hydrateRooms:async()=>{},getSupervisor:()=>({tasks:new Map(),clear(){}}),lastRosters:new Map(),quotaReader:{cancel(){}},memberMeta:new Map(),mainWindow:{focus:async()=>{}}
 });
 vm.runInContext(source.slice(start,end),ctx);
 return {call:p=>handler({}, {id:'a-old',...p}),get roster(){return roster},get writes(){return writes},hidden,closed,setLogin:v=>login=v,setIdle:v=>good=v,setKeys:v=>keys=v};
}
(async()=>{
 let f=fixture(),r=await f.call({action:'start',values});assert(r.ok&&r.pending);const token=r.token;assert.equal(f.writes,0);
 assert((await f.call({action:'poll',token})).pending);f.setLogin(true);f.setIdle(false);assert((await f.call({action:'poll',token})).pending);f.setIdle(true);
 const done=await f.call({action:'poll',token});assert(done.committed,done.error);assert.equal(f.writes,1);
 const m=f.roster.members[0];assert.equal(m.dmRoom,'dm-keep');assert.equal(m.memberIdentity,'a-old');assert.notEqual(m.accountId,'a-old');assert.equal(m.service,'Claude');assert.deepEqual(m.skillConfig,original.members[0].skillConfig);assert.equal(m.custom,'preserve');
 assert.deepEqual(f.roster.groups[0].memberIds,[m.accountId,'a-other']);assert.deepEqual(f.roster.members[1],original.members[1]);assert(!logic.acceptsSave(f.roster,original));assert(logic.acceptsSave(f.roster,f.roster));assert.equal(f.closed.length,0);
 assert((await f.call({action:'poll',token})).committed);assert.equal(f.writes,1);
 f=fixture();r=await f.call({action:'start',values});assert(r.ok);assert.equal((await f.call({action:'cancel',token:'wrong'})).ok,false);assert((await f.call({action:'cancel',token:r.token})).cancelled);assert.deepEqual(f.roster,original);assert.equal(f.closed.length,1);
 for(const opts of [{receipt:true},{busy:true},{fail:true},{nativeDraft:true}]){
  f=fixture(opts);r=await f.call({action:'start',values});assert.equal(r.ok,false,JSON.stringify(opts));assert.deepEqual(f.roster,original);assert.equal(f.writes,0);
 }
 f=fixture({logged:true});r=await f.call({action:'start',values});assert(r.ok);f.setKeys(['a-old|task-late']);assert.equal((await f.call({action:'poll',token:r.token})).ok,false);assert.equal(f.writes,0);
 f=fixture({logged:true});r=await f.call({action:'start',values:{...values,provider:'Muse'},allowSame:true});assert(r.ok);assert((await f.call({action:'poll',token:r.token})).committed);assert.notEqual(f.roster.members[0].accountId,'a-old');
 assert.throws(()=>logic.switchRoster(original,{oldId:'a-old',newId:'a-new',values,expectedRevision:0,verified:false}));
 assert(!logic.acceptsSave(original,{...original,members:[{...original.members[0],service:'Claude'},original.members[1]]}));
 console.log('PASS actual IPC handler fixture: unverified login, idle proof, commit, stable DM/groups/skills, stale save, cancel, wrong token, blocked journal, busy, draft, window failure, late journal, same-provider rotation');
})().catch(e=>{console.error(e);process.exitCode=1});