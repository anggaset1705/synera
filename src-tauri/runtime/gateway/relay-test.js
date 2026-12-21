'use strict';
const assert=require('assert');
const {relayTargets,planRelayWave,routeTargets}=require('./routing');
const roster=[{id:'soukle',name:'Soukle'},{id:'aldo',name:'Aldo'},{id:'roland',name:'Roland'},{id:'maya',name:'Maya'}];
const soukle=roster[0];
const names=(sender,text)=>relayTargets(sender,text,roster).map(m=>m.name).sort();
const cases=[
 ['two greetings in same sentence','Halo Roland, halo Aldo — salam kenal, gue SOUKLE. Roland sudah sempat kerja bareng gue semalam. Aldo, ente anggota baru di Kantor AI ini — biasanya pegang bagian apa?',['Aldo','Roland']],
 ['greeting list','Halo Aldo dan Roland, salam kenal.',['Aldo','Roland']],
 ['explicit multi-mention','@aldo @ROLAND tolong perkenalkan diri.',['Aldo','Roland']],
 ['only explicitly addressed','@Aldo tolong koordinasi dengan Roland dan Maya.',['Aldo']],
 ['direct request','Roland, tolong cek frontend.',['Roland']],
 ['instruction first','Tolong Aldo dan Roland cek hasilnya.',['Aldo','Roland']],
 ['two direct names','Aldo dan Roland tolong periksa status.',['Aldo','Roland']],
 ['direct question','Aldo?',['Aldo']],
 ['direct addressee','Untuk Aldo: silakan lanjutkan.',['Aldo']],
 ['plain narrative','Kemarin saya bekerja bersama Aldo dan Roland. ',[]],
 ['plain narrative at beginning','Roland sudah selesai, Aldo sedang bekerja. ',[]],
 ['reported greeting','Saya menyapa halo Aldo kemarin.',[]],
 ['code mention','Contoh kode:\n'+String.fromCharCode(96,96,96)+'\n@Aldo dan Roland\n'+String.fromCharCode(96,96,96),[]],
 ['quoted text','> Halo Aldo, tolong cek.\nSaya hanya mengutip pesan lama.',[]],
 ['URL and email','Link https://example.com/@Aldo dan email test@roland.com',[]],
 ['sender is excluded','@Soukle @Aldo',['Aldo']],
 ['general standby','Saya standby menunggu penugasan.',[]],
 ['name substring','Halo Aldo123 dan RolandX, salam kenal.',[]],
];
for(const [label,body,expected] of cases){assert.deepStrictEqual(names(soukle,body),expected,label);console.log('ok - '+label);}
assert.deepStrictEqual(routeTargets({id:'bos'},'soukle, sapa si roland dan aldo, kenalan',roster).map(m=>m.name),['Soukle']);
const edges=new Set();
const first=planRelayWave([{ok:true,name:'Soukle',text:'Halo Roland, halo Aldo — salam kenal.'}],roster,edges);
assert.equal(first.length,2);
assert.deepStrictEqual(first.map(j=>j.dest.name).sort(),['Aldo','Roland']);
assert.equal(edges.size,2);
assert.equal(planRelayWave([{ok:true,name:'Soukle',text:'@Roland @Aldo lagi'}],roster,edges).length,0);
const shared=planRelayWave([{ok:true,name:'Aldo',text:'@Maya tolong cek A'},{ok:true,name:'Roland',text:'Maya, tolong cek B'}],roster,new Set());
assert.equal(shared.length,1);assert.equal(shared[0].messages.length,2);
assert.equal(planRelayWave([{ok:true,name:'Soukle',text:'@Roland @Aldo'}],roster,new Set(),1).length,1);
console.log('PASS — 18 relay addressing scenarios, initial routing, parallel wave, merge, cycle guard, and cap');
