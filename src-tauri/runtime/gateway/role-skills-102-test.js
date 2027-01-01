'use strict';
const assert=require('node:assert/strict'),fs=require('fs'),os=require('os'),path=require('path');
const {roleSkills,SKILLS}=require('./role-skills'),{routeTargets}=require('./routing'),{SkillStore}=require('./skills');
const roles=['Master Orchestrator','Product & Project Manager','System Architect & Tech Lead','UI/UX Designer','Frontend','Backend & Database Engineer','Mobile Developer','Desktop Developer','DevOps & AI Automation','Security Engineer & Code Reviewer','QA & Performance Engineer','SEO','Release, ASO & Digital Marketing','Content & Technical Writer'];
const names=['Asisten','Rani','Eko','Raka','Dimas','Aldo','Maya','Rizky','Roland','Nadia','Yoga','Fajar','Sinta','Bayu'];
const roster=roles.map((role,i)=>({id:String(i),name:names[i],role,service:i===8?'gemini':'muse'}));
assert.equal(new Set(roster.flatMap(roleSkills)).size,21);assert.equal(roster.flatMap(roleSkills).length,21);
const expect=(text,n)=>assert.deepEqual(routeTargets(null,text,roster).map(x=>x.name),[n]);
expect('desktop electron','Rizky');expect('system architect','Eko');expect('cybersecurity','Nadia');expect('qa visual','Yoga');expect('deploy','Roland');expect('seo sitemap','Fajar');expect('mobile apk','Maya');expect('konten artikel','Bayu');
expect('@Nadia cek frontend','Nadia');assert.deepEqual(routeTargets(null,'hello',roster),[]);
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'synera-roles-102-'));
try{
 const store=new SkillStore(tmp);
 for(const id of SKILLS){const dir=path.join(store.root,id);fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(path.join(dir,'SKILL.md'),'---\nname: '+id+'\ndescription: '+id.replace(/-/g,' ')+' build create design review audit\n---\n# '+id+'\n'+id+' core instructions\n');}
 for(const member of roster){
  const allowed=roleSkills(member);
  const hits=store.match('build create design review audit '+SKILLS.join(' '),member);
  assert(hits.length>0,member.name);assert(hits.every(x=>allowed.includes(x.id)),member.name);
 }
 assert(store.match('@skill:16-cybersecurity audit',roster[4]).some(x=>x.id==='16-cybersecurity'));
 store.setEnabled('16-cybersecurity',false);assert(!store.match('@skill:16-cybersecurity audit',roster[4]).some(x=>x.id==='16-cybersecurity'));
 assert.equal(store.promptBlock('Read docs/plan.md and count the tasks. Change nothing.',roster[8],{mode:'read-only'}),'');
 assert(store.promptBlock('build desktop application',roster[7]).length<=6000);
 console.log('PASS: 14 role profiles, 21 skills, routing by role, explicit skill, disabled skill, compact Gemini read-only');
}finally{fs.rmSync(tmp,{recursive:true,force:true});}