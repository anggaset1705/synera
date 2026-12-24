'use strict';
const assert=require('assert/strict'),fs=require('fs/promises'),os=require('os'),path=require('path');
const {RoomFolders,roomKey,chatScope,taskScope,portOf,overlaps,lane}=require('./rooms');
const {ConversationRegistry,conversationUrl,ensureContext,recordContext,fingerprint}=require('./conversations');
const {WorkSupervisor}=require('./work-supervisor'),{WorkspaceTools}=require('./workspace');
const {Supervisor}=require('./supervisor');
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn){for(let i=0;i<400;i++){if(fn())return;await delay(10);}throw Error('timeout');}
(async()=>{
 const d=await fs.mkdtemp(path.join(os.tmpdir(),'kantor-room-qa-'));
 try{
 const a=path.join(d,'group'),b=path.join(d,'aldo'),c=path.join(d,'soukle');for(const x of [a,b,c])await fs.mkdir(x);
 const f=new RoomFolders(path.join(d,'roots.json'));await f.assign('global',a);await f.assign('Aldo',b);await f.assign('Soukle',c);
 await assert.rejects(f.assign('Roland',a),/beririsan/);await fs.mkdir(path.join(a,'child'));await assert.rejects(f.assign('Roland',path.join(a,'child')),/beririsan/);
 await fs.writeFile(path.join(b,'private.txt'),'private');await assert.rejects(f.resolve('global',path.join(b,'private.txt')),/luar/);assert.equal(path.relative(await f.resolve('Aldo',path.join(b,'private.txt')),path.join(b,'private.txt')),'');
 const restored=new RoomFolders(path.join(d,'roots.json'));assert.equal(path.relative(restored.get('Aldo'),b),'');assert.notEqual(roomKey('global'),roomKey('Aldo'));assert.notEqual(chatScope('Aldo'),taskScope('Aldo','abc'));assert.equal(portOf('http://localhost:5173'),portOf('http://127.0.0.1:5173'));
 const scopeA='aldo|'+chatScope('global'),scopeB='aldo|'+chatScope('Aldo');const registry=new ConversationRegistry(path.join(d,'conv.json'));
 const old={composer:true,count:1,userCount:1,userText:'secret group',text:'old',pageKey:'https://chatgpt.com/c/group-id'};
 const fresh={composer:true,count:0,userCount:0,userText:'',text:'',pageKey:'https://chatgpt.com/'};
 registry.set(scopeA,'chatgpt',old.pageKey,fingerprint(old));
 let curr=old,calls=0;const adapter={openNewChat:async()=>{calls++;curr=fresh;},waitForReady:async()=>curr,readReply:async()=>curr};
 const session={roomContext:{registry,key:scopeB,service:'chatgpt',started:false},transportState:{}};
 await ensureContext(session,adapter,curr,{wait:async()=>{}});assert.equal(calls,1);assert.equal(session.roomContext.started,true);
 curr={...old,userText:'private dm',pageKey:'https://chatgpt.com/c/private-id'};await recordContext(session,adapter);
 const reg2=new ConversationRegistry(path.join(d,'conv.json'));assert.equal(reg2.get(scopeB,'chatgpt').url,curr.pageKey);assert.equal(reg2.get(scopeA,'chatgpt').url,old.pageKey);
 const reopened={roomContext:{registry:reg2,key:scopeB,service:'chatgpt',restored:true},transportState:{}};
 await ensureContext(reopened,adapter,curr,{wait:async()=>{}});
 // Riwayat berubah pada percakapan yang sama: sinkron diam-diam, lanjut.
 curr={...curr,userText:'pesan manual pemilik berikutnya'};
 await ensureContext(reopened,adapter,curr,{wait:async()=>{}});
 assert.equal(reg2.get(scopeB,'chatgpt').mark,fingerprint(curr));
 // Halaman milik ruang lain: reset konteks internal ke chat baru kosong,
 // tanpa menyuruh pemilik membuka HP/reset manual.
 curr=old;const callsBefore=calls;
 const recovered=await ensureContext(reopened,adapter,curr,{wait:async()=>{}});
 assert.equal(calls,callsBefore+1);assert.equal(recovered.pageKey,fresh.pageKey);
 assert.equal(reg2.get(scopeB,'chatgpt'),null);assert.equal(reopened.roomContext.lastMark,null);
 curr=old;const broken={roomContext:{registry,key:'aldo|task-other',service:'chatgpt'},transportState:{}};
 await assert.rejects(ensureContext(broken,{...adapter,openNewChat:async()=>{}},old,{wait:async()=>{}}),/ruang lain|belum dapat diverifikasi/);
 assert.equal(conversationUrl('chatgpt','https://example.org/c/x'),null);assert.equal(conversationUrl('gemini','https://gemini.google.com/app/id-123'),'https://gemini.google.com/app/id-123');
 const supervisor=new Supervisor({file:path.join(d,'watch.json')});supervisor.noteTaskSent(lane('aldo','global'),'kerjakan grup',false,{thread:'global'});supervisor.noteTaskSent(lane('aldo','Aldo'),'kerjakan dm',false,{thread:'Aldo'});supervisor.clear(lane('aldo','global'));assert.equal(supervisor.tasks.get(lane('aldo','Aldo')).context.thread,'Aldo');
 const seen=[],logs={group:[],private:[]};
 function engine(name,root,memberNames){
  let calls=0;return new WorkSupervisor({file:path.join(d,name+'.json'),run:async()=>({ok:false}),publish:(who,t)=>logs[name].push(t),
    toolsFactory:r=>{const t=new WorkspaceTools(r);t.scripts=async()=>['test'];t.check=async()=>({ok:true,stdout:'pass'});return t;},
    send:async(m,p)=>{
      seen.push([name,m.name]);assert(memberNames.includes(m.name));let nonce=p.match(/"nonce":"([^"]+)"/)[1];let r;
      if(p.includes('Peran: reviewer'))r={status:'pass',report:name+' reviewed',actions:[]};
      else if(++calls===1)r={status:'continue',report:name+' writing',actions:[{op:'write',path:'result.txt',expectedHash:'NEW',content:name}]};
      else r={status:'ready',report:name+' ready',actions:[]};
      return {ok:true,text:JSON.stringify({nonce,...r})};
    }});
 }
 const group=engine('group',a,['Aldo','Baskara']),solo=engine('private',b,['Aldo']);
 await Promise.all([group.start({root:a,task:'Group project only',members:[{name:'Aldo',role:'Backend'},{name:'Baskara',role:'DevOps'}]}),solo.start({root:b,task:'Private project only',members:[{name:'Aldo',role:'Backend'}],solo:true})]);
 await until(()=>!group.running&&!solo.running);assert.equal(group.job.status,'completed',group.job.note);assert.equal(solo.job.status,'completed',solo.job.note);assert.equal(await fs.readFile(path.join(a,'result.txt'),'utf8'),'group');assert.equal(await fs.readFile(path.join(b,'result.txt'),'utf8'),'private');assert.equal(solo.job.reviewer,'Aldo');assert(!logs.group.some(t=>t.includes('private')));assert(!logs.private.some(t=>t.includes('group')));
 console.log('PASS: folder isolation + persistence, overlap rejected, isolated browser context/restore/reset guard, room watchdog keys, parallel group and private job, solo review, no cross-room tools/logs');
 }finally{await fs.rm(d,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
