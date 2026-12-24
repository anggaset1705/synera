'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),Module=require('node:module');
const cleared=[];
const originalLoad=Module._load;
Module._load=function(request,...args){
  if(request==='electron')return{
    BrowserWindow:class{},
    session:{fromPartition:partition=>({
      setPermissionRequestHandler(){},
      clearStorageData:async()=>cleared.push(['storage',partition]),
      clearCache:async()=>cleared.push(['cache',partition]),
      clearProfile:async()=>cleared.push(['profile',partition]),
    })},
  };
  return originalLoad.call(this,request,...args);
};
const {ElectronBrowserManager}=require('./electron-manager');
const {NativeDmManager}=require('./native-dm');
const {ConversationRegistry}=require('./conversations');
const {PermissionStore}=require('./pc-control');
Module._load=originalLoad;

(async()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'synera-member-delete-'));
  try{
    const registry=new ConversationRegistry(path.join(dir,'registry.json'));
    registry.set('a-test|chat-dm-test','muse','https://muse.ai/thread/test','mark');
    registry.set('a-keep|chat-dm-keep','muse','https://muse.ai/thread/keep','mark');
    const manager=new ElectronBrowserManager({conversationFile:path.join(dir,'registry.json')});
    manager.registry=registry;
    let destroyed=0;
    manager.windows.set('a-test|login',{id:'a-test',win:{isDestroyed:()=>false,destroy:()=>destroyed++}});
    manager.windows.set('a-keep|login',{id:'a-keep',win:{isDestroyed:()=>false,destroy:()=>{throw Error('anggota lain ikut terhapus')}}});
    manager.transportStates.set('a-test|login',{service:'muse',uncertain:{text:'belum terkonfirmasi'},draftPending:true});
    manager.transportStates.set('a-keep|login',{service:'muse',uncertain:null});
    manager.busy.add('a-test');
    assert.equal(manager.sleepBrowser('a-test'),false,'keadaan awal memang terhalang draf/pesan belum terkonfirmasi');
    await manager.forceRemove('a-test');
    assert.equal(destroyed,1);
    assert(!manager.windows.has('a-test|login')&&manager.windows.has('a-keep|login'));
    assert(!manager.transportStates.has('a-test|login')&&manager.transportStates.has('a-keep|login'));
    assert(!registry.get('a-test|chat-dm-test','muse')&&registry.get('a-keep|chat-dm-keep','muse'));
    assert.deepEqual(cleared,[['storage','persist:member-a-test'],['cache','persist:member-a-test'],['profile','persist:member-a-test']]);

    const dmFile=path.join(dir,'native-dm.json');
    fs.writeFileSync(dmFile,JSON.stringify({'a-test':{service:'muse',url:'https://muse.ai/thread/test'},'a-keep':{service:'muse',url:'https://muse.ai/thread/keep'}}));
    const calls=[];
    const dm=new NativeDmManager({native:async(method,p)=>{calls.push([method,p.id]);return true;},file:dmFile,registry});
    dm.records.set('a-test',{id:'a-test',service:'muse',room:'dm-test',syncing:true});
    dm.contextState.set('a-test',{state:'error'});
    dm.current='a-test';
    await dm.remove('a-test',true);
    assert.deepEqual(calls,[['dm-close','a-test']]);
    assert(!dm.records.has('a-test')&&!dm.contextState.has('a-test')&&dm.current===null);
    assert.deepEqual(JSON.parse(fs.readFileSync(dmFile,'utf8')),{'a-keep':{service:'muse',url:'https://muse.ai/thread/keep'}});

    const permFile=path.join(dir,'member-permissions.json');
    const perms=new PermissionStore(permFile);
    perms.set('Anggota Uji',{level:'penuh',folder:'',allowSensitive:true});
    perms.set('Tetap Ada',{level:'chat',folder:'',allowSensitive:false});
    perms.remove('Anggota Uji');
    assert.deepEqual(JSON.parse(fs.readFileSync(permFile,'utf8')),{'tetap-ada':{level:'chat',folder:'',allowSensitive:false}});

    const engine=fs.readFileSync(path.join(__dirname,'../../../renderer/engine.js'),'utf8');
    assert.match(engine,/Draf atau pesan yang belum terkonfirmasi akan dibuang/);
    assert.match(engine,/remove:true,force:true/);
    assert.match(engine,/delete-member-confirm/);
    assert.match(engine,/Tetap hapus/);
    console.log('PASS owner-confirmed member removal discards draft/unconfirmed state, cleans session/profile/permission/DM, preserves other members');
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
