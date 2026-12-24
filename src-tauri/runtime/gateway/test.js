'use strict';
/** Tes routing + supervisor + adapters. Jalankan: node gateway/test.js */
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');
const { routeTargets, isSubstantive } = require('./routing');
const { Supervisor } = require('./supervisor');
const { createAdapter, SERVICES } = require('./adapters');

let passed = 0;
function ok(name, fn) {
  fn();
  passed += 1;
  console.log('  ok -', name);
}

const MEMBERS = [
  { id: 'aldo', name: 'Aldo' }, { id: 'dimas', name: 'Dimas' },
  { id: 'raka', name: 'Raka' }, { id: 'bima', name: 'Bima' },
  { id: 'fajar', name: 'Fajar' }, { id: 'rizky', name: 'Rizky' },
  { id: 'eko', name: 'Eko' }, { id: 'yoga', name: 'Yoga' },
  { id: 'bayu', name: 'Bayu' }, { id: 'nadia', name: 'Nadia' },
  { id: 'sinta', name: 'Sinta' }, { id: 'rani', name: 'Rani' },
  { id: 'maya', name: 'Maya' },
];
const byId = (id) => MEMBERS.find((m) => m.id === id);
const ids = (arr) => arr.map((m) => m.id);

console.log('routing:');
ok('sapaan "Aldo —" hanya ke Aldo walau isi menyebut Dimas/Nadia/frontend', () => {
  const r = routeTargets(byId('bima'),
    'Aldo — tolong cek backend, nanti Dimas frontend dan Nadia qa visual menyusul', MEMBERS);
  assert.deepStrictEqual(ids(r), ['aldo']);
});
ok('"@Aldo" hanya ke Aldo', () => {
  assert.deepStrictEqual(ids(routeTargets(byId('bima'), '@Aldo merge PR ini ya, Bima standby', MEMBERS)), ['aldo']);
});
ok('"untuk Aldo:" hanya ke Aldo', () => {
  assert.deepStrictEqual(ids(routeTargets(byId('dimas'), 'untuk Aldo: API-nya sudah siap, Raka sudah desain', MEMBERS)), ['aldo']);
});
ok('nama disebut tanpa sapaan -> hanya yang disebut, peran diabaikan', () => {
  const r = routeTargets(byId('aldo'), 'Hasilnya sudah kukirim, Dimas tolong sambungkan frontend-nya', MEMBERS);
  assert.deepStrictEqual(ids(r), ['dimas']);
});
ok('dua nama disebut -> dua penerima', () => {
  const r = routeTargets(byId('aldo'), 'Nadia dan Yoga, tolong uji layar ini', MEMBERS);
  assert.deepStrictEqual(ids(r).sort(), ['nadia', 'yoga']);
});
ok('tanpa nama: backend -> Aldo', () => {
  assert.deepStrictEqual(ids(routeTargets(byId('dimas'), 'backend-nya error 500, tolong perbaiki', MEMBERS)), ['aldo']);
});
ok('tanpa nama: deploy -> Bima', () => {
  assert.deepStrictEqual(ids(routeTargets(byId('aldo'), 'tolong deploy ke staging sekarang', MEMBERS)), ['bima']);
});
ok('tanpa nama: qa visual -> Nadia, bukan Yoga', () => {
  assert.deepStrictEqual(ids(routeTargets(byId('dimas'), 'perlu qa visual untuk layar login', MEMBERS)), ['nadia']);
});
ok('tanpa nama: qa -> Yoga', () => {
  assert.deepStrictEqual(ids(routeTargets(byId('dimas'), 'perlu qa fungsional untuk checkout', MEMBERS)), ['yoga']);
});
ok('tanpa nama: apk -> Maya, seo -> Fajar, spesifikasi -> Rani', () => {
  assert.deepStrictEqual(ids(routeTargets(byId('aldo'), 'build apk ini', MEMBERS)), ['maya']);
  assert.deepStrictEqual(ids(routeTargets(byId('aldo'), 'cek seo sitemap kita', MEMBERS)), ['fajar']);
  assert.deepStrictEqual(ids(routeTargets(byId('aldo'), 'tulis spesifikasi fitur chat', MEMBERS)), ['rani']);
});
ok('pengirim tidak menerima pesannya sendiri', () => {
  assert.deepStrictEqual(ids(routeTargets(byId('aldo'), 'Aldo — catatan untuk diriku, backend aman', MEMBERS)), []);
});
ok('pesan umum tanpa nama/peran -> tidak ada penerima', () => {
  assert.deepStrictEqual(ids(routeTargets(byId('aldo'), 'selamat pagi semua, semangat ya', MEMBERS)), []);
});
ok('isSubstantive: pendek tanpa tanya = tidak, pertanyaan = ya', () => {
  assert.strictEqual(isSubstantive('ok siap'), false);
  assert.strictEqual(isSubstantive('sudah merge?'), true);
});

console.log('supervisor:');
const tmpFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'kantor-ai-')), 'task-watch.json');
let clock = 1_000_000;
const nudges = [];
const sup = new Supervisor({
  file: tmpFile,
  now: () => clock,
  onNudge: (id, task, n, msg) => nudges.push({ id, n, msg }),
});

ok('tugas dicatat, pesan gateway tidak dicatat', () => {
  assert.strictEqual(sup.noteTaskSent('dimas', 'Dimas kerjakan implementasi layar admin'), true);
  assert.strictEqual(sup.noteTaskSent('dimas', 'pengingat gateway', true), false);
  assert.strictEqual(sup.noteTaskSent('dimas', 'halo apa kabar'), false);
});
ok('belum 10 menit idle -> tidak disuruh lanjut', () => {
  clock += 9 * 60 * 1000;
  assert.deepStrictEqual(sup.check(), []);
});
ok('idle >10 menit -> disuruh lanjut sekali dengan bunyi tugasnya', () => {
  clock += 2 * 60 * 1000;
  assert.deepStrictEqual(sup.check(), ['dimas']);
  assert.strictEqual(nudges.length, 1);
  assert.ok(nudges[0].msg.includes('implementasi layar admin'));
});
ok('tidak disuruh lagi sebelum 10 menit berikutnya', () => {
  clock += 5 * 60 * 1000;
  assert.deepStrictEqual(sup.check(), []);
});
ok('laporan SELESAI menghentikan pengawasan', () => {
  assert.strictEqual(sup.noteReply('dimas', '✅ SELESAI — layar admin tuntas'), true);
  clock += 30 * 60 * 1000;
  assert.deepStrictEqual(sup.check(), []);
});
ok('standby menghentikan pengawasan', () => {
  sup.noteTaskSent('yoga', 'Yoga uji checkout sampai selesai');
  assert.strictEqual(sup.noteReply('yoga', 'Saya standby menunggu penugasan berikutnya'), true);
  clock += 30 * 60 * 1000;
  assert.deepStrictEqual(sup.check(), []);
});
ok('pesan tes balas singkat tidak dicatat sebagai tugas rantai', () => {
  // Regresi 2026-12-23: "@SOUKLE tes chat bersih Tahap 4. Balas singkat
  // saja: TAHAP4 GRUP OK" dibalas, lalu 10 menit kemudian pengawas
  // mengingatkan dan peringatan palsu muncul di grup.
  assert.strictEqual(sup.noteTaskSent('soukle', '@SOUKLE tes chat bersih Tahap 4. Balas singkat saja: TAHAP4 GRUP OK'), false);
  assert.strictEqual(sup.tasks.has('soukle'), false);
  clock += 30 * 60 * 1000;
  assert.deepStrictEqual(sup.check(), []);
});
ok('balasan biasa mengakhiri pengawasan, laporan proses tetap diawasi', () => {
  sup.noteTaskSent('rani', 'Rani buat laporan pengujian checkout');
  assert.strictEqual(sup.noteReply('rani', 'LAPORAN OK'), true);
  assert.strictEqual(sup.tasks.has('rani'), false);
  sup.noteTaskSent('rani', 'Rani kerjakan implementasi laporan checkout');
  assert.strictEqual(sup.noteReply('rani', 'Sedang saya kerjakan, lanjut sesudah build selesai'), false);
  assert.strictEqual(sup.tasks.has('rani'), true);
  clock += 11 * 60 * 1000;
  assert.deepStrictEqual(sup.check(), ['rani']);
  assert.strictEqual(sup.noteReply('rani', '✅ SELESAI — laporan tuntas'), true);
});
ok('maks 6x pengingat lalu berhenti', () => {
  sup.noteTaskSent('bima', 'Bima deploy dan review hasil build');
  let total = 0;
  for (let i = 0; i < 10; i++) {
    clock += 11 * 60 * 1000;
    total += sup.check().length;
  }
  assert.strictEqual(total, 6);
  assert.strictEqual(sup.tasks.has('bima'), false);
});
ok('anggota sedang bekerja tidak diganggu', () => {
  const busy = new Supervisor({ file: tmpFile + '.busy', now: () => clock, isBusy: () => true, onNudge: () => { throw new Error('tidak boleh'); } });
  busy.noteTaskSent('aldo', 'Aldo kerjakan backend pembayaran');
  clock += 20 * 60 * 1000;
  assert.deepStrictEqual(busy.check(), []);
});
ok('persisten: supervisor baru membaca tugas dari file', () => {
  sup.noteTaskSent('nadia', 'Nadia uji visual semua layar');
  const sup2 = new Supervisor({ file: tmpFile, now: () => clock });
  assert.strictEqual(sup2.tasks.has('nadia'), true);
  assert.ok(sup2.tasks.get('nadia').task.includes('uji visual'));
});

console.log('adapters:');
ok('Muse tanpa model/reasoning, ChatGPT/Claude/Gemini dengan', () => {
  assert.deepStrictEqual(createAdapter('muse').settingsSchema(), { model: false, reasoning: false });
  for (const id of ['chatgpt', 'claude', 'gemini']) {
    assert.deepStrictEqual(createAdapter(id).settingsSchema(), { model: true, reasoning: true });
  }
  assert.strictEqual(SERVICES.muse.hasModelPicker, false);
});
ok('layanan tidak dikenal ditolak', () => {
  assert.throws(() => createAdapter('tidak-ada'));
});

console.log('\nPASS —', passed, 'tes lulus');
