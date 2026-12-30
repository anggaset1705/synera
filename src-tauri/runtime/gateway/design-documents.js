'use strict';
const path=require('path');
const {roomName,roomKey}=require('./rooms');
const {DesignCanvas}=require('./design-canvas');
// Keep legacy design.json under global. Never guess its former room.
function designFileForRoom(userData,room='global'){
 if(!userData||!path.isAbsolute(userData))throw Error('Invalid design data root');
 const key=roomKey(roomName(room));
 return path.join(userData,'data',key==='global'?'design.json':path.join('design-documents',key+'.json'));
}
const documents=new Map();
function openDesignDocument(file){
 file=path.resolve(file);
 if(!documents.has(file))documents.set(file,new DesignCanvas(file));
 return documents.get(file);
}
const ADMIN_OPS=new Set(['set_paused','replace_state','undo','redo']);
function applyAgentDesign(canvas,member,op,args){
 const name=String(op||'').trim().toLowerCase().replace(/[\s-]+/g,'_').replace(/^design_/,'');
 if(ADMIN_OPS.has(name))throw Error('Owner-only design operation');if(canvas.agentWriteGuard&&canvas.agentWriteGuard()!==true&&!['get_canvas_state','inspect_element','capture_artboard','audit_design'].includes(name))throw Error('Design revision reserved for linked development; read only.'); const who=typeof member==='string'?member:member?.name||member?.id;if(canvas.state().paused?.[who])throw Error('Design agent paused by owner');
 return canvas.apply(member,name,args);
}
module.exports={designFileForRoom,openDesignDocument,applyAgentDesign};