'use strict';
const {BrowserWindow}=require('electron');
const {readQuota,allowedUrl}=require('./usage');
class QuotaReader{
 constructor(){this.active=new Map();}
 async read(id,service){
  if(!/^[a-z0-9-]{1,100}$/.test(id)||!['muse','chatgpt','gemini','claude'].includes(service))throw Error('Identitas akun tidak valid.');
  if(this.active.has(id))return this.active.get(id).promise;
  if(this.active.size>=2)return {status:'busy',rows:[]};
  const win=new BrowserWindow({show:false,skipTaskbar:true,focusable:false,width:1280,height:900,webPreferences:{partition:'persist:member-'+id,sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:false,paintWhenInitiallyHidden:true}});
  win.webContents.setWindowOpenHandler(({url})=>{if(allowedUrl(service,url)&&/settings|usage/i.test(url))setTimeout(()=>{if(!win.isDestroyed())win.loadURL(url).catch(()=>{});},0);return {action:'deny'};});
  const record={win,promise:null};
  record.promise=(async()=>{
   try{const result=await readQuota(service,win,{onStep:(kind,detail)=>{if(global.__kantorLog)global.__kantorLog('quota service='+service+' step='+kind+' detail='+String(detail).split('?')[0].slice(0,150));}});if(global.__kantorLog)global.__kantorLog('quota service='+service+' result='+result.status+' rows='+Number(result.rows?.length||0));return result;}
   catch(e){if(global.__kantorLog)global.__kantorLog('quota service='+service+' error='+String(e.code||e.name||'error'));return {status:'error',rows:[]};}
   finally{if(!win.isDestroyed())win.destroy();if(this.active.get(id)===record)this.active.delete(id);}
  })();
  this.active.set(id,record);return record.promise;
 }
 cancel(id){const rec=this.active.get(id);if(rec&&!rec.win.isDestroyed())rec.win.destroy();}
 close(){for(const {win} of this.active.values())if(!win.isDestroyed())win.destroy();this.active.clear();}
}
module.exports={QuotaReader};
