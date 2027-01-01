'use strict';
const {config}=require('./universal-skills');
const services=['Muse','ChatGPT','Gemini','Claude'];
const validId=x=>typeof x==='string'&&/^[a-z0-9-]{1,100}$/.test(x);
function revision(roster){return Number.isSafeInteger(roster?.providerSwitchRevision)&&roster.providerSwitchRevision>=0?roster.providerSwitchRevision:0;}
function retired(roster){return Array.isArray(roster?.retiredProviderIds)?roster.retiredProviderIds.filter(validId):[];}
function validateValues(values){
 if(!values||!services.includes(values.provider)||typeof values.name!=='string'||!values.name.trim()||values.name.length>100||/[\u0000-\u001f]/.test(values.name)||values.name.trim().toLowerCase()==='global'||typeof values.role!=='string'||!values.role.trim()||values.role.length>100)throw Error('Invalid member settings');
 if(values.skillConfig!==undefined)config({skillConfig:values.skillConfig});
 if(values.photo!==undefined&&(typeof values.photo!=='string'||values.photo.length>120000||values.photo&&!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(values.photo)))throw Error('Invalid profile photo');
 return values;
}
function switchRoster(roster,{oldId,newId,values,expectedRevision,verified,allowSame=false,at=new Date().toISOString()}){
 validateValues(values);
 if(verified!==true||!validId(oldId)||!validId(newId)||oldId===newId||revision(roster)!==expectedRevision)throw Error('Provider switch not verified or stale');
 if(!Array.isArray(roster.members)||!Array.isArray(roster.groups)||roster.members.length>500||roster.groups.length>500)throw Error('Invalid roster');
 const matches=roster.members.filter(x=>x.accountId===oldId);
 if(matches.length!==1||roster.members.some(x=>x.accountId===newId)||retired(roster).includes(newId))throw Error('Provider identity conflict');
 const old=matches[0];
 if(!old.dmRoom||old.dmRoom==='global'||old.dmRoom.startsWith('group:'))throw Error('Invalid local DM identity');
 if(!allowSame&&String(old.service).toLowerCase()===values.provider.toLowerCase())throw Error('Provider unchanged');
 if(roster.members.some(x=>x!==old&&String(x.name).toLowerCase()===values.name.trim().toLowerCase()))throw Error('Member name already used');
 const history=Array.isArray(old.providerHistory)?old.providerHistory:[];
 const next={...old,memberIdentity:old.memberIdentity||old.accountId,accountId:newId,dmRoom:old.dmRoom,name:values.name.trim(),role:values.role.trim(),service:values.provider,connected:true,status:'Standby',task:'',active:'',progress:0,model:'',models:[],reasoning:'Sedang',autoReasoning:values.provider!=='Muse',reasoningCap:'Tinggi',providerHistory:[...history,{accountId:oldId,service:old.service,retiredAt:at}]};
 if(values.photo!==undefined)next.photo=values.photo;
 if(values.skillConfig!==undefined)next.skillConfig=values.skillConfig;
 const groups=roster.groups.map(g=>({...g,memberIds:Array.isArray(g.memberIds)?[...new Set(g.memberIds.map(id=>id===oldId?newId:id))]:g.memberIds}));
 return {...roster,providerSwitchRevision:expectedRevision+1,retiredProviderIds:[...new Set([...retired(roster),oldId])],members:roster.members.map(m=>m===old?next:m),groups};
}
function acceptsSave(roster,p){
 if(revision(roster)!==revision(p))return false;
 const ids=new Set(retired(roster));const existing=new Map((roster?.members||[]).map(m=>[m.accountId,m]));
 return Array.isArray(p.members)&&new Set(p.members.map(m=>m.accountId)).size===p.members.length&&p.members.every(m=>!ids.has(m.accountId)&&(!existing.has(m.accountId)||String(existing.get(m.accountId).service).toLowerCase()===String(m.service).toLowerCase()))&&Array.isArray(p.groups)&&p.groups.every(g=>!Array.isArray(g.memberIds)||g.memberIds.every(id=>!ids.has(id)));
}
module.exports={switchRoster,revision,retired,acceptsSave,validateValues,services};