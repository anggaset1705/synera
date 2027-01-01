'use strict';
// A role catalogue is only a migration hint, never a required skill pack.
const {roleSkills,SKILLS}=require('./role-skills');
const modes=['automatic','manual','hybrid','disabled'];
const validId=x=>typeof x==='string'&&/^[\p{L}\p{N} _.-]{1,120}$/u.test(x)&&x!=='.'&&x!=='..'&&!/[. ]$/.test(x);
function config(member){
 const c=member?.skillConfig;
 if(c==null)return {mode:'hybrid',ids:roleSkills(member),legacy:true};
 if(!modes.includes(c.mode)||!Array.isArray(c.ids)||c.ids.length>200||c.ids.some(x=>!validId(x)))throw Error('Invalid skill configuration');
 return {mode:c.mode,ids:[...new Set(c.ids)],legacy:false};
}
const stop=new Set('the and for with from this that task tasks work developer engineer specialist build create design review audit test make using use untuk dengan yang dan atau dari pada tugas kerja buat ahli'.split(' '));
const tokens=s=>[...new Set(String(s||'').toLowerCase().normalize('NFKC').split(/[^\p{L}\p{N}]+/u).filter(x=>x.length>2&&!stop.has(x)))];
const concepts=[['sculpting','sculpt','pahat','memahat'],['accounting','akuntansi','pembukuan','bookkeeping'],['accessibility','aksesibilitas','a11y'],['security','keamanan','cybersecurity','siber'],['spreadsheet','lembar','excel','xlsx'],['deployment','deploy','rilis','release'],['database','basisdata','sql'],['testing','pengujian','qa']];
function semanticTokens(s){const out=new Set(tokens(s));for(const group of concepts)if(group.some(x=>out.has(x)))out.add(group[0]);return [...out];}
function overlap(a,b){const w=new Set(semanticTokens(a));return semanticTokens(b).filter(t=>w.has(t)).length;}
function eligible(c,item,member,forced,score){
 if(c.mode==='disabled'||!item.enabled)return false;
 const selected=c.ids.includes(item.id);
 if(c.mode==='manual')return selected;
 if(forced)return true;
 if(c.mode==='automatic')return score>=6;
 if(selected)return true;
 // Legacy known roles keep their original pack behavior, but imported
 // domain-specific skills are never excluded merely because of their ID.
 if(c.legacy&&c.ids.length&&SKILLS.includes(item.id))return false;
 return score>=6&&(overlap(member?.role,item.name)>0||overlap(member?.role,item.description)>1||score>=12);
}
function capabilityLabels(member,items){
 const c=config(member);if(c.mode==='disabled')return [];
 return items.filter(x=>x.enabled&&(c.mode==='manual'?c.ids.includes(x.id):c.ids.includes(x.id)||overlap(member?.role,x.name)>0||overlap(member?.role,x.description)>1)).map(x=>String(x.name).slice(0,80)).slice(0,12);
}
module.exports={config,eligible,capabilityLabels,overlap,tokens,semanticTokens};