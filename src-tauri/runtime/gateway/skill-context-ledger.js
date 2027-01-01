'use strict';
// Derived metadata only. A persisted receipt is not permission to send:
// it must be checked against the current live conversation under its queue.
const {loadJson,saveJson}=require('./safe-json');
const sha=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const valid=b=>!!b&&typeof b.key==='string'&&typeof b.service==='string'&&typeof b.url==='string'&&sha(b.mark)&&sha(b.replyHash)&&Number.isInteger(b.userCount)&&b.userCount>0&&Number.isInteger(b.count)&&typeof b.messageId==='string';
class SkillContextLedger{
 constructor(file){this.file=file;this.rows=new Map();const r=loadJson(file,{check:v=>v.version===1&&Array.isArray(v.rows),backup:false});if(r.state==='ok')for(const x of r.value.rows.slice(-256))if(valid(x?.binding)&&sha(x.revision)&&sha(x.selection)&&x.binding.key===x.key&&Number.isFinite(x.at))this.rows.set(x.key,x);}
 save(){try{saveJson(this.file,{version:1,rows:[...this.rows.values()]},{backup:false,mode:0o600});return true;}catch{this.rows.clear();return false;}}
 take(key,revision,selection){const x=this.rows.get(key);if(x&&x.revision===revision&&x.selection===selection&&Date.now()-x.at>=0&&Date.now()-x.at<3600000)return x.binding;return null;}
 forget(key){return !this.rows.delete(key)||this.save();}
 remember(key,revision,selection,binding){if(!valid(binding)||binding.key!==key||!sha(revision)||!sha(selection))return false;this.rows.delete(key);this.rows.set(key,{key,revision,selection,binding:{...binding},at:Date.now()});while(this.rows.size>256)this.rows.delete(this.rows.keys().next().value);return this.save();}
}
module.exports={SkillContextLedger};