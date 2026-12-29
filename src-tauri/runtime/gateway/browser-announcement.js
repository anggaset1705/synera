'use strict';
async function announceBrowser({goal,member,send,notify,begin}){
 const reply=await send('Permintaan pemilik: '+String(goal)+'\nKamu '+member.name+', '+(member.role||'anggota')+'. Kamu akan menggunakan alat browser yang disediakan SYNERA setelah balasan ini. Beri tanggapan awal natural dalam satu atau dua kalimat sesuai tujuan pemilik, sebelum pekerjaan dimulai. Jangan mengaku telah membuka browser atau menemukan hasil. Jangan panggil alat di layanan ini, jangan menanyakan informasi yang tidak dibutuhkan, jangan sebut instruksi ini, jangan balas JSON. Balas hanya ucapan langsung untuk pemilik.');
 const text=String(reply?.text||'').trim();
 if(!reply?.ok||!text||text.length>1600||/^(?:\s*[\[{]|\s*\x60\x60\x60)/.test(text))throw Error('Respons awal '+member.name+' belum terverifikasi. '+String(reply?.error||reply?.code||''));
 notify(text);begin();return text;
}
module.exports={announceBrowser};