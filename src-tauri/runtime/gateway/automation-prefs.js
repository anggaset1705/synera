'use strict';
const {loadJson,saveJson}=require('./safe-json');
const DEFAULTS=Object.freeze({supervisor:true,sleep:true,rotate:true,turbo:false,recovery:false,failover:false,master:false,designShots:true,designVision:true});
class AutomationPrefs{
 constructor(file){this.file=file;this.state={...DEFAULTS};const s=loadJson(file).value||{};for(const k of Object.keys(DEFAULTS))if(typeof s[k]==='boolean')this.state[k]=s[k]}
 get(){return {...this.state}}
 enabled(key){return this.state[key]===true}
 set(key,value){
  if(!Object.hasOwn(DEFAULTS,key)||typeof value!=='boolean')throw Error('Unsupported automation preference');
  const next={...this.state,[key]:value};saveJson(this.file,next);this.state=next;return this.get();
 }
}
module.exports={AutomationPrefs,DEFAULTS};