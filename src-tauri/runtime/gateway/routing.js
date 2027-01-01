'use strict';
/**
 * routing.js — Routing terarah antaranggota Kantor AI.
 *
 * Aturan berjenjang (keputusan bos 16 Des 2026):
 *  1. Sapaan terarah di awal pesan ("Aldo — ...", "@Aldo ...",
 *     "untuk Aldo: ...", "kepada Aldo ...") -> HANYA anggota itu,
 *     walau isi pesan menyebut nama anggota lain atau kata kunci peran.
 *  2. Tidak ada sapaan terarah, tapi nama anggota disebut ->
 *     hanya anggota yang namanya disebut; kata kunci peran diabaikan.
 *  3. Tidak ada nama sama sekali -> kata kunci peran yang bekerja.
 *
 * Anggota: { id, name, role?, status? } — status 'live'/'standby'/'idle'.
 * Anggota yang statusnya eksplisit bukan 'live'/'standby'/'idle'/'working'
 * tetap dianggap bisa menerima (aplikasi desktop membangunkan yang idle).
 */

// Kata kunci peran -> nama depan anggota (sesuai susunan kantor).
const ROLE_KEYS = {
  aldo: ['backend', 'back-end', 'api', 'database'],
  dimas: ['frontend', 'front-end', 'tampilan'],
  raka: ['ui', 'ux', 'desain', 'design'],
  bima: ['devops', 'deploy', 'server'],
  fajar: ['seo', 'sitemap', 'keyword'],
  rizky: ['konten', 'artikel', 'tulisan'],
  eko: ['riset', 'kompetitor', 'tren'],
  yoga: ['qa', 'testing', 'bug', 'uji', 'tester'],
  bayu: ['copywriting', 'dokumentasi', 'teks', 'panduan'],
  nadia: ['qa visual', 'tampilan rusak', 'layout', 'thumbnail'],
  sinta: ['rilis', 'aso', 'play store', 'posting', 'affiliate'],
  rani: ['spesifikasi', 'kebutuhan fitur', 'alur pengguna', 'user story'],
  maya: ['mobile', 'apk', 'android', 'flutter', 'aplikasi', 'video', 'voiceover'],
};

function firstName(member) {
  return String((member && member.name) || '').split(' ')[0].toLowerCase();
}

function normalize(text) {
  return ' ' + String(text || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').replace(/ +/g, ' ') + ' ';
}

/**
 * Tentukan penerima balasan/pesan.
 * @param {object} sender   anggota pengirim {id, name}
 * @param {string} text     isi pesan
 * @param {object[]} members daftar semua anggota
 * @returns {object[]} anggota penerima (tanpa pengirim), bisa kosong
 */
function routeTargets(sender, text, members) {
  const raw = String(text || '');
  const norm = normalize(raw);
  const words = norm.trim().split(' ').filter(Boolean);
  const others = (members || []).filter((m) => m && (!sender || m.id !== sender.id));

// 0. Banyak @mention anggota sekaligus -> semua yang disebut.
  const mentioned = explicitUserTargets(raw, others);
  if (mentioned.length) return mentioned;

  // 1. Sapaan terarah di baris pertama.
  const head = raw.trim().split('\n')[0].toLowerCase();
  for (const member of others) {
    const f = firstName(member);
    if (!f) continue;
    // Terarah hanya bila ada penanda jelas: "@Nama", "untuk Nama",
    // "Nama —", "Nama:", "Nama -". "Nadia dan Yoga," bukan sapaan terarah.
    // Keputusan bos 16 Des 2026 sore: "@aldo" huruf besar-kecil bebas, atau
    // "aldo" saja di awal pesan tanpa tanda hubung, dua-duanya terarah.
    if (new RegExp('@' + f + '\\b').test(raw.toLowerCase())) return [member];
    const re = new RegExp('^\\s*(?:untuk\\s+|kepada\\s+)?' + f + '\\b');
    if (re.test(head)) {
      // "Nadia dan Yoga ..." menyebut dua orang: bukan sapaan satu orang.
      const rest = head.replace(re, '').trim();
      const danLain = /^dan\s+([a-z]+)\b/.exec(rest);
      if (!(danLain && others.some((o) => o.id !== member.id && firstName(o) === danLain[1]))) return [member];
    }
  }

  // 2. Nama disebut -> hanya mereka, kata kunci peran diabaikan.
  const byName = others.filter((member) => {
    const f = firstName(member);
    const full = String(member.name || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').replace(/ +/g, ' ').trim();
    return norm.indexOf(' ' + f + ' ') !== -1 ||
      (full && full !== f && norm.indexOf(' ' + full + ' ') !== -1);
  });
  if (byName.length) return byName;

  // 3. Kata kunci peran. Frasa multi-kata ("qa visual") dicocokkan utuh;
  //    kata kunci pendek ("seo", "ui") hanya kata utuh; kata kunci >=4 huruf
  //    boleh nempel imbuhan ("backendnya", "frontendnya").
  //    Frasa yang lebih panjang menang: "qa visual" -> Nadia, bukan Yoga.
  const hits = [];
  for (const member of others) {
        const builtIn=require('./role-skills').roleKeys(member);
    const keys=(builtIn||(!String(member.role||'').trim()?ROLE_KEYS[firstName(member)]:[String(member.role||'').trim().toLowerCase(),...require('./universal-skills').tokens(member.role)])||[]).slice();
    if(Array.isArray(member.skillCapabilities))for(const label of member.skillCapabilities)if(typeof label==='string'&&label.trim().length>=4)keys.push(label.trim().toLowerCase());
    let best = 0;
    for (const k of keys) {
      const kk = k.replace(/-/g, ' ');
      if (norm.indexOf(' ' + kk + ' ') !== -1) best = Math.max(best, kk.length);
      else if (!kk.includes(' ') && kk.length >= 4 && words.some((w) => w.indexOf(kk) === 0)) {
        best = Math.max(best, kk.length);
      }
    }
    if (best) hits.push({ member, score: best });
  }
  if (!hits.length) return [];
  // Semua peran yang kena menerima, kecuali frasa spesifik menelan yang
  // umum: "qa visual" -> Nadia saja, "qa"-nya Yoga tidak ikut.
  let out = hits.map((h) => h.member);
  if (norm.indexOf(' qa visual ') !== -1 && out.some(m=>firstName(m)==='nadia'&&!String(m.role||'').trim())) out = out.filter((m) => firstName(m) !== 'yoga'||String(m.role||'').trim());
  return out;
}

/** Balasan substantif layak diteruskan dalam rantai tanya-jawab. */
function isSubstantive(text) {
  const t = String(text || '').trim();
  if (!t) return false;
  if (t.indexOf('?') !== -1) return true;
  return t.length > 45;
}


// AI-to-AI routing: explicit @mentions or direct vocatives only.
// Ordinary narrative mentions, roles, URLs, code, and quoted lines do not route.
const escapeRE = value => String(value).replace(/[.*+?^$\{\}()|[\]\\]/g,'\\$&');
function relayText(text) {
  return String(text||'')
    .replace(/\x60{3}[\s\S]*?(?:\x60{3}|$)/g,' ')
    .replace(/\x60[^\x60\n]*\x60/g,' ')
    .replace(/^>\s?.*$/gm,' ')
    .replace(/https?:\/\/\S+/gi,' ')
    .replace(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi,' ')
    .replace(/\*\*|__/g,'');
}
// Human @semuanya explicitly targets only the supplied room roster.
// Ignore code, links, email addresses and quoted lines.
function explicitUserTargets(text,members,sender){
  const roster=(members||[]).filter(m=>m?.id!==sender?.id&&m?.name);
  const body=relayText(text);
  if(/(?:^|[^\p{L}\p{N}._@-])@semuanya(?![\p{L}\p{N}_-])/iu.test(body))return roster;
  const aliases=new Map();
  for(const m of roster)for(const alias of new Set([String(m.name).trim(),firstName(m)])){
    const key=alias.toLowerCase();if(!key)continue;
    const before=aliases.get(key);aliases.set(key,before===undefined?m:before?.id===m.id?m:null);
  }
  const usable=[...aliases].filter(([,m])=>m).map(([a])=>a).sort((a,b)=>b.length-a.length);
  if(!usable.length)return [];
  const rx=new RegExp('(?:^|[^\\p{L}\\p{N}._@-])@('+usable.map(escapeRE).join('|')+')(?![\\p{L}\\p{N}_-])','giu');
  const ids=new Set([...body.matchAll(rx)].map(m=>aliases.get(m[1].toLowerCase()).id));
  return roster.filter(m=>ids.has(m.id));
}
function relayTargets(sender, text, members) {
  const others=(members||[]).filter(m=>m?.id&&m?.name&&m.id!==sender?.id);
  const aliases=new Map();
  for(const m of others) {
    for(const alias of new Set([String(m.name).trim(),firstName(m)])) {
      const key=alias.toLowerCase();
      if(!key)continue;
      const existing=aliases.get(key);
      aliases.set(key,existing===undefined?m:existing?.id===m.id?m:null);
    }
  }
  const usable=[...aliases.entries()].filter(([,m])=>m).map(([a])=>a).sort((a,b)=>b.length-a.length);
  if(!usable.length)return [];
  const body=relayText(text), found=new Set();
  const name='(?:'+usable.map(escapeRE).join('|')+')(?![\\p{L}\\p{N}_-])';
  const list=name+'(?:\\s*(?:,\\s*(?:dan\\s+|and\\s+)?|\\s+(?:dan|and|serta)\\s+|\\s*&\\s*)'+name+')*';
  const mark=segment=>{
    const rx=new RegExp('(?:^|[^\\p{L}\\p{N}_-])('+name+')','giu');
    for(const m of segment.matchAll(rx)) {
      const target=aliases.get(m[1].toLowerCase());
      if(target)found.add(target.id);
    }
  };
  const explicit=new RegExp('(?:^|[^\\p{L}\\p{N}._@-])@('+name+')','giu');
  for(const match of body.matchAll(explicit))mark(match[1]);
  // Greeting at the start of a sentence/clause, e.g. "Halo Roland, halo Aldo".
  // A quoted/retold "saya menyapa Aldo" is not a direct greeting.
  const boundary='(?:^|[\\n.!?;,:—–])\\s*';
  const greeting=new RegExp(boundary+'(?:halo|hai|hei|hey|hi|hello|salam(?:\\s+kenal)?|assalamualaikum|selamat\\s+(?:pagi|siang|sore|malam)|pagi|siang|sore|malam)\\s+(?:mas\\s+|pak\\s+|bang\\s+|kak\\s+|si\\s+)?('+list+')','giu');
  for(const match of body.matchAll(greeting))mark(match[1]);
  // Name at a clause boundary, followed by a vocative punctuation mark
  // or an unmistakable direct request/second-person address.
  const direct=new RegExp(boundary+'(?:untuk\\s+|kepada\\s+)?('+list+')(?=\\s*(?:[,!?:—–]|\\s-\\s|\\s+(?:tolong|mohon|silakan|harap|ayo|yuk|bisa(?:kah)?|bisakah|coba|cek|kerjakan|lanjutkan|periksa|jawab|terima\\s+kasih|kamu|anda|ente|lu|lo|you|please)\\b))','giu');
  for(const match of body.matchAll(direct))mark(match[1]);
  // Requests phrased with the instruction first: "Tolong Aldo dan Roland cek".
  const request=new RegExp(boundary+'(?:tolong|mohon|silakan|harap|bisa(?:kah)?)\\s+('+list+')(?=\\s*(?:[,:!?—–]|\\s+\\S))','giu');
  for(const match of body.matchAll(request))mark(match[1]);
  // A bare recipient on its own line is also a direct address.
  const line=new RegExp('^\\s*(?:untuk\\s+|kepada\\s+)?('+list+')\\s*(?:[:—–-])?\\s*$','gimu');
  for(const match of body.matchAll(line))mark(match[1]);
  return others.filter(m=>found.has(m.id));
}

// Build one parallel wave; merge simultaneous messages for the same account.
// A directed sender->recipient edge may run once per user-triggered chain.
function planRelayWave(frontier,roster,seenEdges,maxEdges=12) {
  const byId=new Map();
  for(const entry of frontier||[]) {
    if(!entry?.ok||!entry.text)continue;
    const matches=roster.filter(m=>entry.memberId?m.id===entry.memberId:m.name===entry.name);const sender=matches.length===1?matches[0]:null;
    if(!sender)continue;
    for(const dest of relayTargets(sender,entry.text,roster)) {
      const edge=sender.id+'>'+dest.id;
      if(seenEdges.has(edge)||seenEdges.size>=maxEdges)continue;
      seenEdges.add(edge);
      if(!byId.has(dest.id))byId.set(dest.id,{dest,messages:[]});
      byId.get(dest.id).messages.push({sender:sender.name,text:entry.text,...(entry.files?.length?{files:entry.files}:{})});
    }
  }
  return [...byId.values()];
}
// Ordinary group messages are broadcast to every member. Explicit @names
// select only those members; unknown mentions never fall through.
function groupTargets(text,roster){
 const mentioned=explicitUserTargets(text,roster);
 if(mentioned.length)return mentioned;
 if(/(?:^|[^\p{L}\p{N}._@-])@[\p{L}\p{N}_-]+/u.test(relayText(text)))return [];
 return (roster||[]).filter(m=>m?.id&&m?.name);
}
module.exports = { groupTargets, explicitUserTargets, routeTargets, isSubstantive, ROLE_KEYS, relayTargets, planRelayWave };
