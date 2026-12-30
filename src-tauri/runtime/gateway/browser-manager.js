'use strict';
/**
 * browser-manager.js — Satu Chromium/Chrome per akun anggota.
 *
 * - Profil persisten di data/profiles/<id> (sesi login tersimpan di PC
 *   pemilik, aplikasi tidak menyimpan password).
 * - Port CDP berurutan mulai 9333, satu port per akun.
 * - Tanpa dependency eksternal: CDP lewat HTTP /json + WebSocket bawaan
 *   Node 22+ (global WebSocket).
 * - Idle sleep: browser anggota standby ditutup total (hemat RAM/CPU),
 *   dibangunkan lagi saat tugas masuk (ensureBrowser).
 */
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const SERVICE_URLS = {
  muse: 'https://muse.ai',
  chatgpt: 'https://chatgpt.com',
  claude: 'https://claude.ai',
  gemini: 'https://gemini.google.com',
};
const BASE_PORT = 9333;

/** Cari executable Chrome/Chromium di Windows/Linux/macOS. */
function findBrowserExecutable(env = process.env, platform = process.platform) {
  if (env.KANTOR_BROWSER) return env.KANTOR_BROWSER;
  const candidates = [];
  if (platform === 'win32') {
    const roots = [env['ProgramFiles'], env['ProgramFiles(x86)'], env.LOCALAPPDATA].filter(Boolean);
    for (const r of roots) {
      candidates.push(path.join(r, 'Google', 'Chrome', 'Application', 'chrome.exe'));
      candidates.push(path.join(r, 'Chromium', 'Application', 'chrome.exe'));
      candidates.push(path.join(r, 'Microsoft', 'Edge', 'Application', 'msedge.exe'));
    }
  } else if (platform === 'darwin') {
    candidates.push(
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Chromium.app/Contents/MacOS/Chromium',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge'
    );
  } else {
    candidates.push(
      '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable',
      '/usr/bin/chromium', '/usr/bin/chromium-browser',
      '/snap/bin/chromium', '/usr/bin/microsoft-edge'
    );
  }
  for (const c of candidates) { try { if (fs.existsSync(c)) return c; } catch (_) {} }
  return null; // pemanggil boleh jatuh ke nama di PATH
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function httpJson(url, timeoutMs = 3000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return await res.json();
  } finally { clearTimeout(t); }
}

/** Klien CDP minimal di atas WebSocket bawaan Node. */
class CdpPage {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.ws = null;
    this.seq = 0;
    this.pending = new Map();
  }
  async connect() {
    const WS = (typeof WebSocket !== 'undefined') ? WebSocket : require('ws');
    this.ws = new WS(this.wsUrl);
    await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('Timeout koneksi CDP')), 10000);
      this.ws.addEventListener('open', () => { clearTimeout(t); resolve(); }, { once: true });
      this.ws.addEventListener('error', (e) => { clearTimeout(t); reject(new Error('CDP error: ' + (e.message || 'gagal konek'))); }, { once: true });
    });
    this.ws.addEventListener('message', (ev) => {
      let msg; try { msg = JSON.parse(typeof ev.data === 'string' ? ev.data : ev.data.toString()); } catch (_) { return; }
      const p = this.pending.get(msg.id);
      if (!p) return;
      this.pending.delete(msg.id);
      if (msg.error) p.reject(new Error(msg.error.message || 'CDP error'));
      else p.resolve(msg.result);
    });
    await this.send('Page.enable').catch(() => {});
    await this.send('Runtime.enable').catch(() => {});
    return this;
  }
  send(method, params = {}) {
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
      setTimeout(() => {
        if (this.pending.delete(id)) reject(new Error('Timeout CDP ' + method));
      }, 30000);
    });
  }
  /** Jalankan ekspresi JS di halaman, kembalikan nilainya. */
  async evaluate(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression, returnByValue: true, awaitPromise: true,
    });
    if (res.exceptionDetails) {
      const d = res.exceptionDetails;
      throw new Error('Evaluate gagal: ' + ((d.exception && d.exception.description) || d.text || 'unknown'));
    }
    return res.result ? res.result.value : undefined;
  }
  async navigate(url) {
    await this.send('Page.navigate', { url });
    await sleep(1500);
  }
  close() { try { this.ws && this.ws.close(); } catch (_) {} }
}

class BrowserManager {
  /**
   * @param {string} dataDir folder data aplikasi (profil + accounts.json)
   * @param {object} opts { browserPath?, basePort?, headless? }
   */
  constructor(dataDir, opts = {}) {
    this.dataDir = dataDir;
    this.profilesDir = path.join(dataDir, 'profiles');
    this.basePort = opts.basePort || BASE_PORT;
    this.browserPath = opts.browserPath || findBrowserExecutable();
    this.headless = !!opts.headless;
    this.accounts = new Map(); // id -> {id, service, port, proc, page, lastUsed}
    fs.mkdirSync(this.profilesDir, { recursive: true });
    this._loadRegistry();
  }

  _registryFile() { return path.join(this.dataDir, 'accounts.json'); }
  _loadRegistry() {
    try {
      const rows = require('./safe-json').loadJson(this._registryFile(), { check: Array.isArray }).value || [];
      for (const r of rows) this.accounts.set(r.id, { ...r, proc: null, page: null, lastUsed: 0 });
    } catch (_) { /* belum ada registry */ }
  }
  _saveRegistry() {
    const rows = [...this.accounts.values()].map(({ id, service, port }) => ({ id, service, port }));
    try { require('./safe-json').saveJson(this._registryFile(), rows); } catch (_) {}
  }

  /** Daftarkan akun (id stabil dari nama), alokasikan port berurutan. */
  register(id, service) {
    let acc = this.accounts.get(id);
    if (!acc) {
      const used = new Set([...this.accounts.values()].map((a) => a.port));
      let port = this.basePort;
      while (used.has(port)) port += 1;
      acc = { id, service, port, proc: null, page: null, lastUsed: 0 };
      this.accounts.set(id, acc);
      this._saveRegistry();
    } else if (service && acc.service !== service) {
      acc.service = service; this._saveRegistry();
    }
    return acc;
  }

  profileDir(id) { return path.join(this.profilesDir, id); }
  isAwake(id) { const a = this.accounts.get(id); return !!(a && a.proc && !a.proc.killed); }

  async _waitCdp(port, timeoutMs = 20000) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      try { return await httpJson(`http://127.0.0.1:${port}/json/version`); }
      catch (_) { await sleep(400); }
    }
    throw new Error('Browser tidak merespons CDP di port ' + port);
  }

  async _pageTarget(port) {
    const list = await httpJson(`http://127.0.0.1:${port}/json/list`);
    const page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
    if (!page) throw new Error('Tidak ada target halaman di port ' + port);
    return page;
  }

  /**
   * Pastikan browser akun menyala dan halaman layanannya terbuka.
   * Ini juga jalur "bangunkan dari idle sleep".
   * @returns session { memberId, service, page, evaluate }
   */
  async ensureBrowser(id, service, opts = {}) {
    const acc = this.register(id, service);
    acc.lastUsed = Date.now();
    const wantVisible = !!opts.visible;
    if (acc.page && this.isAwake(id) && acc.visible === wantVisible) {
      try { await acc.page.evaluate('1'); return this._session(acc); }
      catch (_) { acc.page = null; }
    }
    if (this.isAwake(id) && acc.visible !== wantVisible) this.sleepBrowser(id);
    if (!this.isAwake(id)) {
      const exe = this.browserPath || (process.platform === 'win32' ? 'chrome.exe' : 'google-chrome');
      fs.mkdirSync(this.profileDir(id), { recursive: true });
      const args = [
        `--remote-debugging-port=${acc.port}`,
        `--user-data-dir=${this.profileDir(id)}`,
        '--no-first-run', '--no-default-browser-check',
        '--disable-session-crashed-bubble', '--hide-crash-restore-bubble',
        '--disable-features=Translate',
      ];
      // Browser anggota jalan di belakang layar; hanya Buka HP yang
      // menampilkannya (keputusan bos: chat tidak boleh memunculkan Chrome).
      args.push('--window-size=1280,900');
      if (this.headless) args.push('--headless=new');
      args.push(SERVICE_URLS[acc.service] || 'about:blank');
      acc.visible = wantVisible;
      acc.proc = spawn(exe, args, { detached: false, stdio: 'ignore' });
      acc.proc.on('exit', () => { acc.proc = null; acc.page = null; });
      acc.proc.on('error', () => { acc.proc = null; });
    }
    await this._waitCdp(acc.port);
    const target = await this._pageTarget(acc.port);
    acc.page = await new CdpPage(target.webSocketDebuggerUrl).connect();
    const url = await acc.page.evaluate('location.href').catch(() => '');
    const want = SERVICE_URLS[acc.service];
    if (want && (!url || url === 'about:blank')) await acc.page.navigate(want);
    // Halaman chat butuh waktu render sebelum pesan terbaca.
    for (let i = 0; i < 15; i++) {
      const ready = await acc.page.evaluate("!!document.querySelector('textarea,[contenteditable=true]')").catch(() => false);
      if (ready) break;
      await new Promise((r) => setTimeout(r, 1000));
    }
    for (let i = 0; i < 20; i++) {
      const n = await acc.page.evaluate("document.querySelectorAll('[class*=hatch-message]').length").catch(() => 0);
      if (n > 0) break;
      await new Promise((r) => setTimeout(r, 1000));
    }
    if (opts.visible) await this.showWindow(id);
    return this._session(acc);
  }

  _session(acc) {
    return {
      memberId: acc.id,
      service: acc.service,
      port: acc.port,
      page: acc.page,
      evaluate: (expr) => acc.page.evaluate(expr),
    };
  }

  /** Idle sleep: tutup browser anggota standby total. */
  sleepBrowser(id) {
    const acc = this.accounts.get(id);
    if (!acc) return false;
    if (acc.page) { acc.page.close(); acc.page = null; }
    if (acc.proc && !acc.proc.killed) { try { acc.proc.kill(); } catch (_) {} acc.proc = null; }
    return true;
  }

  /** Tidurkan semua akun yang idle lebih lama dari maxIdleMs. */
  sleepIdle(maxIdleMs, exceptIds = []) {
    const now = Date.now(); const slept = [];
    for (const acc of this.accounts.values()) {
      if (exceptIds.includes(acc.id)) continue;
      if (this.isAwake(acc.id) && acc.lastUsed && now - acc.lastUsed > maxIdleMs) {
        this.sleepBrowser(acc.id); slept.push(acc.id);
      }
    }
    return slept;
  }

  /** Sembunyikan jendela HP (minimize) — browser tetap hidup untuk chat. */
  async hideWindow(id) {
    const acc = this.accounts.get(id);
    if (!acc || !acc.page) return false;
    try {
      const { windowId } = await acc.page.send('Browser.getWindowForTarget');
      await acc.page.send('Browser.setWindowBounds', { windowId, bounds: { windowState: 'minimized' } });
      return true;
    } catch (_) { return false; }
  }
  /** Tampilkan jendela HP (hanya saat pemakai klik Buka HP). */
  async showWindow(id) {
    const acc = this.accounts.get(id);
    if (!acc || !acc.page) return false;
    try {
      const { windowId } = await acc.page.send('Browser.getWindowForTarget');
      await acc.page.send('Browser.setWindowBounds', { windowId, bounds: { windowState: 'normal', left: 80, top: 60, width: 1100, height: 800 } });
      return true;
    } catch (_) { return false; }
  }
  touch(id) { const a = this.accounts.get(id); if (a) a.lastUsed = Date.now(); }
  status() {
    return [...this.accounts.values()].map((a) => ({
      id: a.id, service: a.service, port: a.port, awake: this.isAwake(a.id),
    }));
  }
  shutdown() { for (const id of this.accounts.keys()) this.sleepBrowser(id); }
}

module.exports = { BrowserManager, CdpPage, findBrowserExecutable, SERVICE_URLS, BASE_PORT };
