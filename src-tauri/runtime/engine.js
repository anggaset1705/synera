'use strict';
const Module=require('module');const original=Module._load;const shim=require('./compat');
Module._load=function(name,...rest){if(name==='electron')return shim;return original.call(this,name,...rest);};
// stdout is reserved for protocol messages.
console.log=console.info=console.debug=()=>{};
const care=require('./gateway/start-care');
care.guardProcess(process,text=>{try{process.stderr.write(text);}catch{}});
care.startCare(process.env.SYNERA_DATA,require('./version.json').version,text=>process.stderr.write(text+'\n'));
require('./main.js');
