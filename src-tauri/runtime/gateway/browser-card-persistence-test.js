'use strict';
// Regresi: kartu Browser hilang sesudah tutup-buka aplikasi karena cabang
// browser-card di displayReply tidak pernah memanggil persistMessage, dan
// persistMessage lama hanya add() sehingga status akhir tidak bisa
// memperbarui catatan yang sama. Tes ini menjalankan persistMessage asli
// dari renderer/engine.js melawan IndexedDB tiruan minimal.
const assert = require('node:assert/strict'), fs = require('fs'), path = require('path'), vm = require('vm');
const src = fs.readFileSync(path.join(__dirname, '../../../renderer/engine.js'), 'utf8');
const start = src.indexOf('function persistMessage(');
const end = src.indexOf('async function restoreHistory()');
assert(start >= 0 && end > start, 'persistMessage tidak ditemukan');
const browserBranch = src.slice(src.indexOf("if(reply.kind==='browser-card'"), src.indexOf("if (reply.id && seenReplies.has(reply.id))"));
assert(browserBranch.includes('persistMessage(key,existing)'), 'kartu Browser wajib disimpan ke riwayat');

const records = [];
const store = {
  add(v) { records.push(v); },
  index() {
    return {
      openCursor(range) {
        const req = {};
        const rows = records.map((v, i) => ({ v, i })).filter(r => r.v.room === range.value);
        let pos = 0;
        const step = () => {
          if (pos >= rows.length) { req.result = null; }
          else {
            const row = rows[pos++];
            req.result = { value: row.v, update(nv) { records[row.i] = nv; }, continue: () => queueMicrotask(step) };
          }
          req.onsuccess && req.onsuccess();
        };
        queueMicrotask(step);
        return req;
      },
    };
  },
};
const db = { transaction() { const tx = { objectStore: () => store }; queueMicrotask(() => setTimeout(() => tx.oncomplete && tx.oncomplete(), 5)); return tx; } };
const context = {
  historyOpen: () => Promise.resolve(db),
  historyError: (e) => { throw e; },
  IDBKeyRange: { only: (value) => ({ value }) },
  console,
};
vm.runInNewContext(src.slice(start, end) + '\nthis.persistMessage = persistMessage;', context);

(async () => {
  const card = { name: 'SOUKLE', text: '', at: '10.00', historyId: 'browser-card-1', browser: { member: 'SOUKLE', status: 'Mengerjakan', url: 'https://example.com/', title: 'Example', preview: null } };
  context.persistMessage('global', card);
  await new Promise(r => setTimeout(r, 30));
  card.browser = { ...card.browser, status: 'Selesai' };
  context.persistMessage('global', card);
  await new Promise(r => setTimeout(r, 30));
  assert.equal(records.length, 1, 'upsert tidak boleh menduplikat kartu');
  assert.equal(records[0].message.browser.status, 'Selesai', 'status akhir kartu harus tersimpan');
  assert.equal(records[0].message.browser.url, 'https://example.com/');
  context.persistMessage('global', { name: 'Anda', text: 'halo', historyId: 'msg-1' });
  await new Promise(r => setTimeout(r, 30));
  assert.equal(records.length, 2, 'pesan biasa tetap tersimpan');
  console.log('PASS browser card persistence: create + final-status upsert, no duplicate, ordinary message still stored');
})().catch(err => { console.error(err); process.exitCode = 1; });
