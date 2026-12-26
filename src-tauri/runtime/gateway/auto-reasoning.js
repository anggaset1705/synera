'use strict';
/**
 * auto-reasoning.js — Auto reasoning hemat kuota untuk ChatGPT/Gemini/Claude.
 *
 * Prinsip (keputusan bos 26 Des 2026):
 *  - Muse tidak disentuh (tidak ada pemilih model/reasoning).
 *  - Opsi dibaca dari pemilih yang benar-benar tampil di web chat akun
 *    (model-picker.js), BUKAN daftar model yang dikunci di kode. Akun baru
 *    ChatGPT/Claude langsung terbaca pemilihnya saat login.
 *  - Auto memilih yang CUKUP untuk tugasnya, bukan yang paling boros:
 *    ringan -> opsi tercepat/termurah, sedang -> menengah,
 *    berat -> terkuat. Kuota menipis -> turun tingkat.
 *  - Pemilik bisa mengunci batas tertinggi per anggota
 *    (reasoningCap: Rendah/Sedang/Tinggi); auto tidak pernah melewatinya.
 */
const TIERS = ['ringan', 'sedang', 'berat'];
const CAP_TIER = { rendah: 0, low: 0, ringan: 0, sedang: 1, medium: 1, tinggi: 2, high: 2, berat: 2 };

const HEAVY = /\b(arsitektur|architecture|debug|debugging|refactor|migrasi|migration|keamanan|security|audit|review akhir|final review|optimasi|optimization|algoritma|algorithm|desain sistem|system design|root cause|akar masalah|race condition|deadlock|performance|performa|skema database|database schema|threat model|penetration|benchmark)\b/i;
const HEAVY_ID = /(perbaiki.*(bug|error)|bug.*(sulit|kompleks)|error.*(tidak ketemu|aneh)|rancang.*(sistem|arsitektur)|analisis mendalam|telusuri.*(penyebab|akar))/i;
const LIGHT = /\b(halo|hai|hello|hi|terima kasih|thanks|thank you|apa kabar|selamat|ringkas|ringkasan singkat|summarize briefly|terjemahkan|translate|perbaiki typo|typo|format ulang|reformat|buatkan caption|tulis ulang singkat|rewrite briefly)\b/i;

/** Klasifikasi bobot tugas dari teksnya. workspace = tugas proyek (minimal sedang). */
function classifyTask(text, workspace = false) {
  const t = String(text || '');
  const len = t.length;
  const codeBlocks = (t.match(/```/g) || []).length / 2;
  if (HEAVY.test(t) || HEAVY_ID.test(t) || codeBlocks >= 2 || len > 4000) return 'berat';
  if (!workspace && len <= 220 && LIGHT.test(t) && codeBlocks === 0) return 'ringan';
  if (/\b(buatkan|buat|bangun|build|create|implementasikan|implement|tulis kode|write code|desain|design|kerjakan)\b/i.test(t)) return 'sedang';
  if (!workspace && len <= 90 && !/[?？].*[?？]/.test(t)) return 'ringan';
  if (len > 1500 || codeBlocks >= 1) return 'sedang';
  return workspace ? 'sedang' : 'sedang';
}

/**
 * Skor kekuatan satu opsi pemilih dari namanya. Semakin tinggi semakin
 * kuat/boros. Kata kunci umum lintas layanan, bukan daftar model terkunci:
 * opsi baru yang namanya mengandung kata ini langsung terurut benar.
 */
function scoreOption(raw) {
  const t = String(raw || '').toLowerCase();
  let s = 50;
  if (/\b(extra high|maximum|max|ultra|deep think|deep research|pro|opus|carbon|advanced|complex|complex work)\b/.test(t)) s += 40;
  if (/\b(thinking|think|berpikir|reasoning|deeper|deep|neon|sonnet|high|tinggi)\b/.test(t)) s += 22;
  if (/\b(everyday|standard|standar|medium|sedang|balanced|seimbang)\b/.test(t)) s += 5;
  if (/\b(fast|flash|instant|cepat|haiku|mini|nano|lite|hydrogen|low|rendah|quick)\b/.test(t)) s -= 35;
  if (/\b(auto|otomatis)\b/.test(t)) s -= 5; // auto layanan: hemat, tapi bukan pilihan konkret
  const ver = t.match(/\b(\d+)(?:\.(\d+))?\b/);
  if (ver) s += Math.min(20, Number(ver[1]) * 2 + (ver[2] ? Number(ver[2]) : 0));
  return s;
}

/** Turun tingkat saat kuota menipis. remaining = persen sisa (0-100) atau null. */
function applyQuota(tier, remaining) {
  const idx = TIERS.indexOf(tier);
  if (idx < 0 || remaining == null || !Number.isFinite(Number(remaining))) return tier;
  const r = Number(remaining);
  if (r <= 10) return 'ringan';
  if (r <= 30) return TIERS[Math.max(0, idx - 1)];
  return tier;
}

/**
 * Pilih opsi dari daftar nyata pemilih untuk tingkat tugas, dibatasi cap
 * pemilik. Mengembalikan {option, tier, score, capped} atau null bila
 * tidak ada opsi konkret.
 */
function chooseOption(options, tier, cap) {
  const list = [...new Set((options || []).map((x) => String(x || '').trim()).filter(Boolean))];
  if (!list.length) return null;
  const capIdx = CAP_TIER[String(cap || 'tinggi').toLowerCase()] ?? 2;
  const wantIdx = Math.min(TIERS.indexOf(tier) < 0 ? 1 : TIERS.indexOf(tier), capIdx);
  const ranked = list
    .map((option) => ({ option, score: scoreOption(option), auto: /\b(auto|otomatis)\b/i.test(option) }))
    .sort((a, b) => a.score - b.score || a.option.localeCompare(b.option));
  const concrete = ranked.filter((x) => !x.auto);
  const pool = concrete.length ? concrete : ranked;
  // Posisi dalam pool terurut hemat->boros. Cap membatasi posisi tertinggi
  // yang boleh diambil: Rendah = sepertiga terbawah, Sedang = dua pertiga.
  const maxPos = Math.floor(((capIdx + 1) / 3) * pool.length) - 1;
  const cappedPool = pool.slice(0, Math.max(1, maxPos + 1));
  const wasCapped = wantIdx < (TIERS.indexOf(tier) < 0 ? 1 : TIERS.indexOf(tier));
  const pos = wantIdx === 0 ? 0
    : wantIdx === 2 || wasCapped ? cappedPool.length - 1
    : Math.floor((cappedPool.length - 1) / 2);
  const pick = cappedPool[pos];
  return { option: pick.option, tier: TIERS[wantIdx], score: pick.score, capped: wantIdx < (TIERS.indexOf(tier) < 0 ? 1 : TIERS.indexOf(tier)) };
}

/** Keputusan penuh: klasifikasi -> kuota -> cap -> opsi. */
function decide({ text, workspace = false, options = [], cap = 'Tinggi', quotaRemaining = null } = {}) {
  const rawTier = classifyTask(text, workspace);
  const tier = applyQuota(rawTier, quotaRemaining);
  const pick = chooseOption(options, tier, cap);
  if (!pick) return null;
  return { ...pick, rawTier, quotaDowngraded: tier !== rawTier };
}

module.exports = { TIERS, classifyTask, scoreOption, applyQuota, chooseOption, decide };
