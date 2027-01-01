'use strict';
const assert=require('node:assert/strict'),fs=require('fs'),os=require('os'),path=require('path');
const {SkillStore}=require('./skills'),{config}=require('./universal-skills'),{routeTargets}=require('./routing'),{planPrompt}=require('./team-plan');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'synera-universal-'));
try{
 const s=new SkillStore(tmp),install=(name,body,approve=false)=>s.installEntries([{bits:['SKILL.md'],data:Buffer.from('---\nname: '+name+'\ndescription: '+name+' professional workflow\n---\n'+body)}],{approve});
 const a=install('Blender Sculpting','CUSTOM_BLENDER sculpting mesh vertices'),b=install('Tax Accounting','CUSTOM_TAX accounting receipts'),c=install('Blender Sculpting','SECOND_BLENDER independent workflow');
 assert.notEqual(a.id,c.id);assert(fs.readFileSync(path.join(s.root,a.id,'SKILL.md'),'utf8').includes('CUSTOM_BLENDER'));
 const member=(mode,ids=[])=>({id:'custom',name:'Alex',role:'Blender Artist',service:'muse',skillConfig:{mode,ids}});
 assert(s.match('sculpting blender mesh',member('automatic')).some(x=>x.id===a.id));
 assert(s.match('accounting receipts',member('manual',[a.id])).every(x=>x.id===a.id));
 assert.equal(s.match('@skill:'+b.id+' accounting',member('manual',[a.id])).some(x=>x.id===b.id),false);
 assert.equal(s.promptBlock('@skill:'+a.id,member('disabled',[a.id])),'');
 assert(s.match('blender sculpting',member('hybrid',[b.id])).some(x=>x.id===a.id));
 assert(s.match('blender sculpting',member('hybrid',[b.id])).some(x=>x.id===b.id));
 s.setEnabled(a.id,false);assert(!s.match('@skill:'+a.id,member('automatic')).some(x=>x.id===a.id));
 const pending=install('Tax Accounting','PENDING_TAX',true);const approved=s.approvePending(pending.id);assert.notEqual(approved.id,b.id);
 assert(fs.readFileSync(path.join(s.root,b.id,'SKILL.md'),'utf8').includes('CUSTOM_TAX'));
 assert.equal(s.match('tax accounting',member('manual',[])).length,0);
 assert.throws(()=>config({skillConfig:{mode:'manual',ids:['../secrets']}}));
 const m=member('manual',[b.id]);m.skillCapabilities=s.capabilities(m);assert.deepEqual(m.skillCapabilities,['Tax Accounting']);
 assert.deepEqual(routeTargets(null,'tax accounting',[m,{id:'other',name:'Kim',role:'Sound Editor'}]).map(x=>x.id),['custom']);
 assert(planPrompt({task:'count',mode:'read-only',workers:[{name:m.name}],members:[m],reviewer:'Reviewer'},'nonce').includes('Tax Accounting'));
 assert(s.promptBlock('accounting',m).length<=6000);
 assert.equal(s.promptBlock('Read docs/plan.md and count the tasks. Change nothing.',{...m,service:'gemini'},{mode:'read-only'}),'');
 const fresh=new SkillStore(path.join(tmp,'empty'));assert.deepEqual(fresh.match('build game',member('automatic')),[]);
 const reopened=new SkillStore(tmp);assert.equal(reopened.list().length,4);assert.equal(reopened.list().find(x=>x.id===a.id).enabled,false);
 console.log('PASS custom-only, all four modes, explicit override boundaries, collisions, approval, disable, empty library, dynamic routing, planner metadata, budget, reopen');
}finally{fs.rmSync(tmp,{recursive:true,force:true});}