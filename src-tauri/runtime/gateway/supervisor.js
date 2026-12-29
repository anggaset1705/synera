'use strict';
/**
 * supervisor.js — Pengawas rantai tugas Kantor AI.
 *
 * Prinsip (keputusan bos 16 Des 2026):
 *  - Ada kerjaan = tidak boleh diam. Anggota pemegang tugas yang idle
 *    lebih dari 10 menit padahal tugasnya belum selesai disuruh gateway
 *    melanjutkan sendiri, maks 6x per tugas.
 *  - Tidak ada kerjaan = idle hemat. Anggota standby tanpa tugas tidak
 *    diganggu; browsernya boleh ditidurkan aplikasi.
 *  - Pengawasan berhenti pada laporan SELESAI / standby / laporan akhir.
 *  - State persisten ke file JSON: restart aplikasi tidak menghilangkan
 *    daftar tugas yang sedang diawasi.
 *
 * Modul ini tidak mengirim pesan sendiri; ia memanggil callback onNudge
 * yang disediakan gateway/aplikasi untuk benar-benar mengirim perintah
 * lanjut ke anggota. Dengan begitu modul ini bisa dites tanpa browser.
 */
const fs = require('fs');
const path = require('path');

const TASK_WORDS = /(tugas|kerjakan|lanjutkan|implementasi|perbaiki|bangun|buat|P0\d|branch|commit|push|merge|deploy|uji|tes|review|laporan)/i;
const FINAL_WORDS = /(✅\s*SELESAI|^\s*SELESAI\b|\b(tugas|pekerjaan|implementasi|fitur|deploy|laporan)(nya)?\s+(sudah\s+)?selesai\b|sudah selesai|telah selesai|standby|tidak ada tugas|menunggu penugasan|laporan akhir|tuntas resmi)/im;
// Permintaan jawaban sekali jalan (mis. "tes ... balas singkat saja: OK")
// bukan tugas rantai: sesudah dibalas tidak ada yang perlu diawasi.
// Tanpa ini, kata "tes" mencatatnya sebagai tugas dan pengawas
// mengingatkan anggota 10 menit sesudah balasan sudah tampil di grup.
const ONE_SHOT_WORDS = /(balas|jawab|reply|respond)\b[^.\n]{0,30}\b(singkat|pendek|seperlunya|saja|ok)\b/i;
// Balasan yang menyatakan pekerjaan masih berjalan tetap diawasi;
// balasan biasa berarti anggota sudah melaporkan, pengawasan berakhir.
const ONGOING_WORDS = /(sedang|masih (proses|dikerjakan|berjalan|pengerjaan)|dalam proses|proses pengerjaan|akan saya|saya kerjakan|lanjutkan|melanjutkan|berikutnya|menunggu|belum selesai|progress|on[- ]going)/i;

const DEFAULTS = {
  idleMs: 10 * 60 * 1000,   // diam >10 menit -> suruh lanjut
  maxNudges: 6,             // maks pengingat otomatis per tugas
  checkMs: 60 * 1000,       // interval pemeriksaan
};

class Supervisor {
  /**
   * @param {object} opts
   * @param {string} [opts.file]     path file JSON persisten
   * @param {function} [opts.onNudge] dipanggil (memberId, task, nudgeCount, message)
   * @param {function} [opts.isBusy]  (memberId) -> true bila anggota sedang
   *                                  bekerja/generate (jangan diganggu)
   * @param {function} [opts.now]     sumber waktu (untuk tes)
   * @param {object} [opts.limits]    {idleMs, maxNudges, checkMs}
   */
  constructor(opts = {}) {
    this.file = opts.file || path.join(__dirname, 'task-watch.json');
    this.onNudge = opts.onNudge || (() => {});
    this.onStuck = opts.onStuck || (() => {});
    this.isBusy = opts.isBusy || (() => false);this.enabled=opts.enabled||(()=>true);
    this.now = opts.now || (() => Date.now());
    this.limits = Object.assign({}, DEFAULTS, opts.limits || {});
    this.tasks = new Map(); // memberId -> {task, started, lastActivity, nudges}
    this.timer = null;
    this.restore();
  }

  restore() {
    try {
      const data = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      for (const [id, v] of Object.entries(data)) {
        if (v && typeof v.task === 'string') this.tasks.set(id, v);
      }
    } catch { /* file belum ada / rusak: mulai kosong */ }
  }

  save() {
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      fs.writeFileSync(this.file, JSON.stringify(Object.fromEntries(this.tasks), null, 2));
    } catch { /* persisten gagal tidak boleh menjatuhkan gateway */ }
  }

  /**
   * Catat pesan tugas yang dikirim ke anggota.
   * Pesan dari gateway sendiri (pengingat) tidak dicatat sebagai tugas baru.
   */
  noteTaskSent(memberId, text, fromGateway = false, context = null) {
    if (!memberId || fromGateway) return false;
    if (ONE_SHOT_WORDS.test(String(text || ''))) {
      // Instruksi terakhir di jalur ini sekali jalan; tugas lama di jalur
      // yang sama tidak lagi diawasi supaya tidak ada pengingat basi.
      this.clear(memberId);
      return false;
    }
    if (!TASK_WORDS.test(String(text || ''))) return false;
    this.tasks.set(memberId, {
      task: String(text).slice(0, 300),
      context,
      started: this.now(),
      lastActivity: this.now(),
      nudges: 0,
    });
    this.save();
    return true;
  }

  /**
   * Catat balasan anggota. Laporan final/standby mengakhiri pengawasan.
   * @returns {boolean} true bila pengawasan tugas ini berakhir
   */
  noteReply(memberId, text) {
    const t = this.tasks.get(memberId);
    if (!t) return false;
    t.lastActivity = this.now();
    const reply = String(text || '');
    // Pengawasan berakhir bila laporan final/standby, tugasnya sekali
    // jalan (termasuk tugas lama dari file persisten), atau balasan biasa
    // yang tidak menyatakan pekerjaan masih berjalan. Anggota yang sudah
    // membalas di grup/DM tidak diam di tengah jalan; mengingatkannya
    // 10 menit kemudian hanya menimbulkan peringatan palsu.
    if (FINAL_WORDS.test(reply) || ONE_SHOT_WORDS.test(t.task) || !ONGOING_WORDS.test(reply)) {
      this.tasks.delete(memberId);
      this.save();
      return true;
    }
    this.save();
    return false;
  }

  /** Anggota beraktivitas (sedang generate / baru membalas sebagian). */
  noteActivity(memberId) {
    const t = this.tasks.get(memberId);
    if (!t) return;
    t.lastActivity = this.now();
    this.save();
  }

  /** Hapus pengawasan manual (tugas dibatalkan pemilik). */
  clear(memberId) {
    if (this.tasks.delete(memberId)) this.save();
  }

  /**
   * Satu putaran pemeriksaan. Dipanggil timer, dan langsung oleh tes.
   * @returns {string[]} id anggota yang disuruh lanjut pada putaran ini
   */
  check() {if(!this.enabled())return [];
    const nudged = [];
    const now = this.now();
    for (const [id, t] of [...this.tasks.entries()]) {
      if (now - t.lastActivity < this.limits.idleMs) continue;
      if (t.nudges >= this.limits.maxNudges) {
        // Berhenti mengingatkan supaya tidak jadi lingkaran, tetapi
        // laporkan titik macetnya secara terlihat, bukan diam.
        try { this.onStuck(id, t); } catch { /* abaikan */ }
        this.tasks.delete(id);
        this.save();
        continue;
      }
      if (this.isBusy(id)) {
        t.lastActivity = now;
        this.save();
        continue;
      }
      t.nudges += 1;
      t.lastActivity = now;
      this.save();
      const message =
        'Pengawas rantai gateway: tugas terakhirmu belum berstatus selesai ' +
        'dan kamu diam lebih dari 10 menit. LANJUTKAN sekarang sampai selesai ' +
        'tanpa menunggu ditanya bos. Tugasnya: ' + t.task +
        ' — Kalau sudah selesai, laporkan dengan format laporan dan sebut ' +
        'nama anggota berikutnya. Kalau terhalang, sebutkan persis ' +
        'halangannya dan siapa yang harus bertindak.';
      nudged.push(id);
      try { this.onNudge(id, t, t.nudges, message); } catch { /* abaikan */ }
    }
    return nudged;
  }

  start() {
    if (this.timer) return;
    this.timer = setInterval(() => this.check(), this.limits.checkMs);
    if (this.timer.unref) this.timer.unref();
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
}

module.exports = { Supervisor, TASK_WORDS, FINAL_WORDS, ONE_SHOT_WORDS, ONGOING_WORDS, DEFAULTS };
