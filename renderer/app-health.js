/* What the owner must know about the app itself: the local engine was started
 * again, or a damaged data file was restored. Loaded last; uses the room, page
 * and drafts of app.js. */
(function(){
'use strict';
const KEY='synera-after-restart',language=()=>{try{return localStorage.getItem('synera-lang')||'id';}catch{return 'id';}},en=()=>language()==='en',zh=()=>language()==='zh';
const NAMES={
 'workspace-rooms.json':['folder proyek tiap ruang','the project folder of each room','每个房间的项目文件夹'],'member-permissions.json':['izin anggota','member permissions','成员权限'],
 'room-conversations.json':['tautan percakapan layanan','provider conversation links','服务商对话链接'],'native-dm.json':['tautan pesan pribadi','private chat links','私信链接'],'native-dm.json.context.json':['riwayat konteks pesan pribadi','private chat context history','私信上下文历史'],
 'automation-prefs.json':['setelan otomatisasi','automation settings','自动化设置'],'skills.json':['daftar skill','the skill list','技能列表'],'attachment-index.json':['daftar lampiran','the attachment list','附件列表'],
 'task-watch-rooms.json':['daftar pengawas tugas','the task watch list','任务监督列表'],'workspace-roster.json':['cadangan anggota dan grup','the member and group backup','成员和群组备份']};
function noticeText(list,english){
 const chinese=english==='zh';english=english===true||english==='en';
 const name=n=>(NAMES[n.file]||[n.file,n.file,n.file])[chinese?2:english?1:0],pick=s=>[...new Set(list.filter(n=>n.state===s).map(name))].join(', '),back=pick('restored'),lost=pick('lost'),parts=[];
 if(back)parts.push(chinese?'发现损坏的数据文件，已从最近的有效副本恢复：'+back+'。':english?'A damaged data file was found and restored from its last good copy: '+back+'.':'Ada file data yang rusak dan sudah dipulihkan dari salinan terakhir: '+back+'.');
 if(lost)parts.push(chinese?'数据文件已损坏且没有有效副本，因此此部分从空状态开始：'+lost+'。损坏的文件已保留。':english?'A damaged data file had no good copy, so this part starts empty: '+lost+'. The damaged file was kept.':'Ada file data yang rusak tanpa salinan yang baik, jadi bagian ini mulai kosong: '+lost+'. File yang rusak tetap disimpan.');
 return parts.join('\n\n');
}
let silent=0,stopped=false;
async function checkData(){
 try{const r=await window.kantor.dataNotices();silent=0;if(r?.notices?.length)await window.syneraTell(noticeText(r.notices,language()));}
 // The message that the engine stopped for good can be missed while the page loads.
 catch{if(++silent>=2)engineEvent({final:true});else setTimeout(checkData,4000);}
}
function engineEvent(e){
 if(e?.final){
  if(stopped)return;stopped=true;
  // Newer and more important than anything still waiting for a click.
  for(const d of document.querySelectorAll('.synera-ask[open]'))d.close();
  void window.syneraTell(zh()?'本地 SYNERA 引擎反复停止，因此未再次启动。请关闭并重新打开 SYNERA。你的数据仍安全保存在此电脑。':en()?'The local SYNERA engine keeps stopping, so it was not started again. Close SYNERA and open it again. Your data is safe on this PC.':'Mesin lokal SYNERA berulang kali berhenti, jadi tidak dinyalakan lagi. Tutup lalu buka lagi SYNERA. Data bos tetap aman di PC ini.');return;}
 try{remember();sessionStorage.setItem(KEY,JSON.stringify({room,page:currentPage,drafts:[...drafts].filter(([,t])=>typeof t==='string'&&t)}));}catch{}
 location.reload();
}
async function afterRestart(){
 let saved=null;try{saved=JSON.parse(sessionStorage.getItem(KEY)||'null');sessionStorage.removeItem(KEY);}catch{}
 if(!saved)return;
 try{
  // Leaving a room stores what its message box shows, so drafts go in last.
  if(saved.room)await chooseRoom(saved.room);
  for(const [key,text] of saved.drafts||[])drafts.set(key,text);
  const box=document.getElementById('message');if(box&&drafts.get(room)){box.value=drafts.get(room);resizeComposer();}
  if(saved.page&&saved.page!=='chat')go(saved.page);
 }catch{}
 await window.syneraTell(zh()?'本地 SYNERA 引擎已停止并重新启动。没有重复发送消息；重发前请先检查之前正在发送的消息。':en()?'The local SYNERA engine stopped and was started again. Nothing is sent twice: check any message that was being sent before you send it again.':'Mesin lokal SYNERA sempat berhenti dan sudah dinyalakan lagi. Tidak ada pesan yang dikirim dua kali: periksa dulu pesan yang tadi sedang dikirim sebelum mengirim ulang.');
}
window.SYNERA_HEALTH={noticeText,engineEvent,afterRestart};
window.kantor?.onEngineState?.(engineEvent);
(async()=>{await window.syneraEngine?.historyReady;
 while(document.getElementById('boot'))await new Promise(r=>setTimeout(r,200));
 await afterRestart();
 // Rooms show their project folder from the start, not only after a click.
 try{await window.syneraEngine?.refreshRooms?.();updateView();}catch{}
 // The welcome guide waits for the opening screen, and an empty app has no later
 // change that would draw it.
 try{if(!team.length)updateView(true);}catch{}
 setTimeout(checkData,5000);setInterval(checkData,300000);})().catch(()=>{});
})();
