'use strict';
const C=[
 {re:/\bmaster\s+orchestrator\b/i,ids:[0],keys:['master orchestrator','orchestration','koordinasi tim']},
 {re:/\b(?:product|project)\s*(?:&\s*project\s*)?manager\b|spesifikasi produk|business analyst/i,ids:[1,3],keys:['product manager','project manager','roadmap','spesifikasi','kebutuhan fitur','user story','riset produk','kompetitor']},
 {re:/\b(?:system architect|tech lead|software architect)\b/i,ids:[2,4],keys:['system architect','tech lead','architecture','arsitektur','system design']},
 {re:/\b(?:ui\s*\/\s*ux|ui ux|ui designer|ux designer)\b/i,ids:[10],keys:['ui','ux','desain','design','figma']},
 {re:/\b(?:front[- ]?end|fronted)\b/i,ids:[5],keys:['frontend','front end','tampilan']},
 {re:/\b(?:back[- ]?end|backned|database engineer)\b/i,ids:[6,9,12],keys:['backend','back end','api','database']},
 {re:/\b(?:mobile developer|android developer|ios developer)\b/i,ids:[7],keys:['mobile','apk','android','ios','flutter','react native']},
 {re:/\bdesktop developer\b/i,ids:[8],keys:['desktop','electron','tauri','winui','windows app','macos app']},
 {re:/\b(?:devops|ai automation)\b/i,ids:[15,11],keys:['devops','deploy','server','cloud','ci cd','ai automation']},
 {re:/\b(?:security engineer|cybersecurity|code reviewer)\b/i,ids:[16,19],keys:['security','cybersecurity','keamanan','vulnerability','code review','penetration test']},
 {re:/\b(?:qa\s*&\s*performance|qa engineer|qa fungsional|qa testing|performance engineer)\b/i,ids:[17,18],keys:['qa','qa visual','testing','bug','uji','tester','performance','performa']},
 {re:/\bseo\b/i,ids:[13],keys:['seo','sitemap','keyword','indexing','technical seo']},
 {re:/\b(?:release|rilis|aso|digital marketing)\b/i,ids:[14],keys:['release','rilis','aso','play store','app store','digital marketing']},
 {re:/\b(?:content\s*&\s*technical writer|technical writer|copywriting|dokumentasi|penulis konten)\b/i,ids:[20],keys:['content','konten','artikel','copywriting','documentation','dokumentasi','panduan']}
];
const SKILLS=['00-master-orchestrator','01-project-manager','02-system-architect','03-business-analyst','04-tech-lead','05-frontend-developer','06-backend-developer','07-mobile-developer','08-desktop-developer','09-database-engineer','10-ui-ux-designer','11-ai-automation-engineer','12-api-integration','13-seo-technical-seo','14-aso-digital-marketing','15-devops-cloud','16-cybersecurity','17-qa-testing','18-performance-optimization','19-code-review','20-documentation-maintenance'];
const profile=m=>C.find(c=>c.re.test(String(m?.role||'')))||null;
const roleSkills=m=>(profile(m)?.ids||[]).map(i=>SKILLS[i]);
const roleKeys=m=>profile(m)?.keys||null;
module.exports={roleSkills,roleKeys,SKILLS};