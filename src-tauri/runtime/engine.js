'use strict';
const Module=require('module');const original=Module._load;const shim=require('./compat');
Module._load=function(name,...rest){if(name==='electron')return shim;return original.call(this,name,...rest);};
// stdout is reserved for protocol messages.
console.log=console.info=console.debug=()=>{};
require('./main.js');
