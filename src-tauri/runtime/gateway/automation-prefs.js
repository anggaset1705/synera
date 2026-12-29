'use strict';
const fs=require('fs'),path=require('path');
const DEFAULTS=Object.freeze({supervisor:true,sleep:true,rotate:true,turbo:false});
class AutomationPrefs{
 constructor(file){this.file=file;this.state={...DEFAULTS};try{const s=JSON.parse(fs.readFileSync(file,'utf8'));for(const k of Object.keys(DEFAULTS))if(typeof s[k]==='boolean')this.state[k]=s[k]}catch{}}
 get(){return {...this.state}}
 enabled(key){return this.state[key]===true}
 set(key,value){
  if(!Object.hasOwn(DEFAULTS,key)||typeof value!=='boolean')throw Error('Unsupported automation preference');
  const next={...this.state,[key]:value};fs.mkdirSync(path.dirname(this.file),{recursive:true});
  const tmp=this.file+'.tmp';fs.writeFileSync(tmp,JSON.stringify(next,null,2));fs.renameSync(tmp,this.file);this.state=next;return this.get();
 }
}
module.exports={AutomationPrefs,DEFAULTS};