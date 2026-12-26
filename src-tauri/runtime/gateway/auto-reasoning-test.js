'use strict';
const assert = require('node:assert/strict');
const { classifyTask, scoreOption, applyQuota, chooseOption, decide } = require('./auto-reasoning');

// Klasifikasi tugas
assert.equal(classifyTask('halo, apa kabar?'), 'ringan');
assert.equal(classifyTask('terjemahkan kalimat ini ke Inggris'), 'ringan');
assert.equal(classifyTask('buatkan halaman landing dengan hero dan pricing'), 'sedang');
assert.equal(classifyTask('debug race condition di arsitektur pembayaran, cari root cause'), 'berat');
assert.equal(classifyTask('tugas proyek', true), 'sedang');

// Skor opsi: hemat < menengah < boros, lintas layanan
assert.ok(scoreOption('Fast') < scoreOption('Thinking'));
assert.ok(scoreOption('Thinking') < scoreOption('Pro'));
assert.ok(scoreOption('Claude Haiku') < scoreOption('Claude Sonnet'));
assert.ok(scoreOption('Claude Sonnet') < scoreOption('Claude Opus'));
assert.ok(scoreOption('Everyday help · 4 Hydrogen') < scoreOption('Code & complex work · 4 Carbon'));

// Kuota menipis turun tingkat
assert.equal(applyQuota('berat', 80), 'berat');
assert.equal(applyQuota('berat', 25), 'sedang');
assert.equal(applyQuota('sedang', 25), 'ringan');
assert.equal(applyQuota('berat', 5), 'ringan');
assert.equal(applyQuota('berat', null), 'berat');

const gemini = ['Fast', 'Thinking', 'Pro'];
assert.equal(chooseOption(gemini, 'ringan', 'Tinggi').option, 'Fast');
assert.equal(chooseOption(gemini, 'sedang', 'Tinggi').option, 'Thinking');
assert.equal(chooseOption(gemini, 'berat', 'Tinggi').option, 'Pro');
// Cap pemilik tidak pernah dilewati
assert.equal(chooseOption(gemini, 'berat', 'Rendah').option, 'Fast');
assert.equal(chooseOption(gemini, 'berat', 'Sedang').option, 'Thinking');
assert.equal(chooseOption(gemini, 'berat', 'Rendah').capped, true);

const chatgpt = ['GPT-5 Mini', 'GPT-5', 'GPT-5 Thinking'];
assert.equal(chooseOption(chatgpt, 'ringan', 'Tinggi').option, 'GPT-5 Mini');
assert.equal(chooseOption(chatgpt, 'berat', 'Tinggi').option, 'GPT-5 Thinking');

const claude = ['Claude Haiku 4.5', 'Claude Sonnet 4.5', 'Claude Opus 4.1'];
assert.equal(chooseOption(claude, 'ringan', 'Tinggi').option, 'Claude Haiku 4.5');
assert.equal(chooseOption(claude, 'berat', 'Tinggi').option, 'Claude Opus 4.1');

// Auto layanan tidak dipilih bila ada opsi konkret; kosong -> null
assert.equal(chooseOption(['Auto', 'Fast', 'Pro'], 'ringan', 'Tinggi').option, 'Fast');
assert.equal(chooseOption([], 'ringan', 'Tinggi'), null);

// Keputusan penuh dengan kuota menipis
const d = decide({ text: 'audit keamanan arsitektur', options: gemini, cap: 'Tinggi', quotaRemaining: 8 });
assert.equal(d.rawTier, 'berat');
assert.equal(d.tier, 'ringan');
assert.equal(d.option, 'Fast');
assert.equal(d.quotaDowngraded, true);

console.log('PASS auto-reasoning classify/score/quota/cap/choose/decide');
