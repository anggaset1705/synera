// Kantor AI — cek update dari rilis GitHub, tanpa dependency eksternal.
// Hanya MEMBACA info rilis terbaru; tidak mengunduh/memasang apa pun sendiri.
// Pemakai yang memutuskan mengunduh installer versi baru.
'use strict';
const https = require('https');

// Repo rilis resmi. Bisa diganti lewat environment variable bila repo pindah.
const DEFAULT_REPO = process.env.SYNERA_UPDATE_REPO || process.env.KANTOR_AI_UPDATE_REPO || 'anggaset1705/synera';

// Bandingkan versi semver sederhana: "1.2.3" vs "v1.2.10".
// Hasil: -1 bila a<b, 0 bila sama, 1 bila a>b.
function compareVersions(a, b) {
  const pa = String(a || '0').replace(/^v/i, '').split('-')[0].split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b || '0').replace(/^v/i, '').split('-')[0].split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d !== 0) return d > 0 ? 1 : -1;
  }
  return 0;
}

function fetchJson(url, timeoutMs) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, {
      headers: { 'User-Agent': 'SYNERA-Updater', Accept: 'application/vnd.github+json' },
      timeout: timeoutMs || 10000,
    }, (res) => {
      let data = '';
      res.on('data', (c) => { data += c; if (data.length > 1024 * 1024) req.destroy(new Error('Respons terlalu besar')); });
      res.on('end', () => {
        if (res.statusCode === 404) return resolve(null); // belum ada rilis
        if (res.statusCode !== 200) return reject(new Error('GitHub menjawab ' + res.statusCode));
        try { resolve(JSON.parse(data)); } catch (e) { reject(e); }
      });
    });
    req.on('timeout', () => req.destroy(new Error('Cek update kehabisan waktu')));
    req.on('error', reject);
  });
}

// Cek apakah ada versi lebih baru dari currentVersion.
// Selalu mengembalikan objek (tidak pernah throw) supaya UI aman:
// { ok, updateAvailable, currentVersion, latestVersion, url, notes, error }
async function checkForUpdate(currentVersion, repo) {
  const target = repo || DEFAULT_REPO;
  try {
    const rel = await fetchJson(`https://api.github.com/repos/${target}/releases/latest`);
    if (!rel || !rel.tag_name) {
      return { ok: true, updateAvailable: false, currentVersion, latestVersion: null, url: null, notes: '', error: null };
    }
    const latestVersion = String(rel.tag_name).replace(/^v/i, '');
    // Cari aset installer .exe bila ada; kalau tidak, pakai halaman rilis.
    const exe = (rel.assets || []).find((a) => /\.exe$/i.test(a.name || ''));
    return {
      ok: true,
      updateAvailable: compareVersions(latestVersion, currentVersion) > 0,
      currentVersion,
      latestVersion,
      url: exe ? exe.browser_download_url : rel.html_url,
      assetName: exe ? exe.name : null,
      assetSize: exe ? exe.size : null,
      notes: String(rel.body || '').slice(0, 2000),
      error: null,
    };
  } catch (err) {
    return { ok: false, updateAvailable: false, currentVersion, latestVersion: null, url: null, notes: '', error: String(err.message || err) };
  }
}

const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');

// Unduh installer rilis ke folder temp, mengikuti redirect GitHub.
function downloadFile(url, dest, redirects) {
  return new Promise((resolve, reject) => {
    if (!/^https:\/\//.test(url)) return reject(new Error('URL unduhan tidak aman'));
    const req = https.get(url, { headers: { 'User-Agent': 'SYNERA-Updater' }, timeout: 120000 }, (res) => {
      if ([301,302,303,307,308].includes(res.statusCode) && res.headers.location) {
        res.resume();
        if ((redirects||0) >= 5) return reject(new Error('Terlalu banyak redirect unduhan'));
        return resolve(downloadFile(res.headers.location, dest, (redirects||0)+1));
      }
      if (res.statusCode !== 200) { res.resume(); return reject(new Error('Unduhan menjawab ' + res.statusCode)); }
      const out = fs.createWriteStream(dest);
      res.pipe(out);
      out.on('finish', () => out.close(() => resolve(dest)));
      out.on('error', reject);
      res.on('error', reject);
    });
    req.on('timeout', () => req.destroy(new Error('Unduhan kehabisan waktu')));
    req.on('error', reject);
  });
}

// Pasang installer diam-diam sesudah aplikasi keluar, lalu buka lagi.
// Skrip penolong berjalan terpisah: tunggu synera.exe hilang, jalankan
// installer NSIS /S (tanpa menu setup), lalu start aplikasi lagi.
function launchSilentInstall(installerPath, installDir) {
  const exe = path.join(installDir, 'synera.exe');
  const q = (v) => "'" + String(v).replace(/'/g, "''") + "'";
  const script = [
    'Start-Sleep -Seconds 2',
    'while (Get-Process synera -ErrorAction SilentlyContinue) { Start-Sleep -Seconds 1 }',
    'Start-Sleep -Seconds 1',
    'Start-Process ' + q(installerPath) + " -ArgumentList '/S' -Wait",
    'Start-Sleep -Seconds 2',
    'Start-Process ' + q(exe),
  ].join('\r\n');
  const ps1 = path.join(os.tmpdir(), 'synera-update-' + Date.now() + '.ps1');
  fs.writeFileSync(ps1, script);
  // Lewat scheduled task sekali-jalan supaya penolong tidak ikut mati
  // bersama aplikasi yang keluar untuk update.
  const { execFileSync } = require('child_process');
  const tr = 'powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "' + ps1 + '"';
  execFileSync('schtasks.exe', ['/create', '/tn', 'SYNERA-Update', '/tr', tr, '/sc', 'once', '/st', '23:59', '/it', '/f'], { windowsHide: true });
  execFileSync('schtasks.exe', ['/run', '/tn', 'SYNERA-Update'], { windowsHide: true });
  return ps1;
}

module.exports = { checkForUpdate, compareVersions, DEFAULT_REPO, downloadFile, launchSilentInstall };
