'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),{safePath,hash}=require('./workspace');
const categories=['functional','build','visual','performance','security'];
const coverage=['tracked-secret-scan','owner-node-build','generated-output-secret-scan','static-asset-budget','static-chromium-layout','local-navigation-time','interactive-chromium'];
function qualityProof(manifest,q,head){
 const p=manifest.production;
 if(!p||q?.head!==head||!q.ok||!Array.isArray(q.checks)||!q.checks.length||q.checks.some(x=>x.ok!==true)||q.ownerNodeTests!==manifest.nodeTests.length)throw Error('Production quality proof missing for exact revision.');
 const runner=x=>x?.ok===true&&x.runner==='docker-node'&&x.image===p.image;
 if(!manifest.nodeTests.every(f=>q.checks.some(x=>x.name==='Owner Node test: '+f&&runner(x)))||!q.advanced?.checks?.some(x=>x.name==='Owner Node build'&&runner(x))||q.advanced.head!==head||coverage.some(x=>!q.advanced.coverage?.includes(x)))throw Error('Production proof requires sandboxed tests/build and complete configured automated checks.');
 return {schema:1,head,engine:p.engine,image:p.image,automatedCoverage:coverage.slice(),externalReviews:categories.slice(),scope:'local-node-static-web; external reviews are owner attestations, not automated certification'};
}
function assertProduction(manifest,st){
 const p=manifest?.production;if(!p)return null;
 const q=st.batches.at(-1)?.quality,expected=qualityProof(manifest,q,st.integrationHead);
 if(JSON.stringify(q.production)!==JSON.stringify(expected)||st.production?.image!==p.image||st.production.engine!==p.engine||st.review?.ok!==true||st.review.head!==st.integrationHead)throw Error('Production sandbox or exact-head review evidence missing.');
 return expected;
}
function packetFor(manifest,st,branch,manual,createdAt){
 const proof=assertProduction(manifest,st);if(!proof)return null;
 if(manual?.ok!==true||!categories.every(c=>manual.required.some(x=>x.category===c&&x.status==='pass'&&typeof x.evidence==='string'&&x.evidence.trim().length>=12)))throw Error('Production external owner review evidence incomplete.');
 const q=st.batches.at(-1).quality;
 return {schema:1,type:'synera-local-release-evidence',createdAt,runId:st.projectId,base:st.base,head:st.integrationHead,contextRevision:st.context.revision,reviewBranch:branch,proof,
  checks:q.checks.map(x=>({name:x.name,ok:x.ok,detail:x.detail,...(x.runner?{runner:x.runner,image:x.image}:{})})),
  artifacts:q.advanced.artifacts.map(x=>({type:x.type,file:x.file,sha256:x.sha256,...(x.bytes?{bytes:x.bytes}:{}),...(x.width?{width:x.width,height:x.height}:{})})),
  independentReview:{head:st.review.head,ok:true,receiptCount:st.review.receipts?.length||0},
  ownerAttestations:categories.map(category=>{const item=manual.required.find(x=>x.category===category);return {category,status:item.status,at:item.at,evidenceSha256:hash(item.evidence),origin:'owner-attestation-not-automatically-verified'}}),
  deployment:'not-performed',limitations:['Only configured offline DOM interactions tested; real backend and production performance not measured','Security scan is a secret heuristic; CVE and external security evidence are owner attestations','Container isolation reduces risk; not a guarantee against malicious code or image vulnerabilities','Local delivery only; no automatic push or remote deployment']};
}
async function createPacket({manifest,st,branch,manual,dir}){
 if(!manifest?.production)return null;
 const createdAt=new Date().toISOString(),packet=packetFor(manifest,st,branch,manual,createdAt),file='production-release.json',buf=Buffer.from(JSON.stringify(packet,null,2)+'\n');
 const dest=await safePath(dir,file,true);await fs.writeFile(dest,buf,{flag:'wx'});
 return {file,path:dest,sha256:hash(buf),createdAt,head:st.integrationHead};
}
async function verifyPacket({manifest,st,manual,dir}){
 if(!manifest?.production)return;
 const meta=st.approval?.releasePacket;if(!meta||meta.file!=='production-release.json'||meta.head!==st.integrationHead||typeof meta.createdAt!=='string'||!/^[a-f0-9]{64}$/.test(meta.sha256||''))throw Error('Missing production release packet.');
 const f=await safePath(dir,meta.file),info=await fs.lstat(f);if(!info.isFile()||info.size>1024*1024||path.resolve(meta.path)!==f)throw Error('Invalid production release packet path.');
 const bytes=await fs.readFile(f),expected=Buffer.from(JSON.stringify(packetFor(manifest,st,st.approval.branch,manual,meta.createdAt),null,2)+'\n');
 if(hash(bytes)!==meta.sha256||!bytes.equals(expected))throw Error('Production release packet changed or stale.');
}
module.exports={qualityProof,assertProduction,createPacket,verifyPacket};
