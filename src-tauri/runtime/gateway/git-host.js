// Kantor AI — connect GitHub & Gitea sungguhan, tanpa dependency eksternal.
//
// Prinsip keamanan:
// - Token hanya disimpan di file credentials.json (mode 600) di PC pemilik.
// - Token TIDAK PERNAH di-log, tidak pernah dikembalikan ke renderer,
//   dan tidak pernah muncul di pesan error.
// - Renderer hanya menerima status: terhubung/tidak, username, base URL.
// - Izin yang diminta dinyatakan terang-terangan (lihat PERMISSIONS).
//
// API yang dipakai:
// - GitHub REST: GET /user, POST /user/repos, GET /user/repos,
//   POST /repos/{owner}/{repo}/pulls, PUT /repos/{owner}/{repo}/pulls/{n}/merge
// - Gitea API v1 (base URL bisa diatur): GET /user, POST /user/repos,
//   GET /user/repos, POST /repos/{owner}/{repo}/pulls,
//   POST /repos/{owner}/{repo}/pulls/{index}/merge
'use strict';

const fs = require('fs');
const path = require('path');

// Izin yang diminta, ditampilkan apa adanya di UI sebelum pemilik
// memasukkan token. Membuat repo adalah izin besar, jadi harus terang.
const PERMISSIONS = {
  github: [
    'Membaca profil akun Anda (validasi token)',
    'Membuat repository private atas nama Anda',
    'Membaca daftar repository Anda',
    'Membuat dan me-merge pull request',
    'Push kode ke repository yang dibuat aplikasi ini',
  ],
  gitea: [
    'Membaca profil akun Anda (validasi token)',
    'Membuat repository private atas nama Anda',
    'Membaca daftar repository Anda',
    'Membuat dan me-merge pull request',
    'Push kode ke repository yang dibuat aplikasi ini',
  ],
};

// Saran scope token paling sempit untuk tiap layanan.
const TOKEN_GUIDE = {
  github:
    'Buat fine-grained token di GitHub (Settings → Developer settings) dengan izin: ' +
    'Administration: Read and write, Contents: Read and write, Pull requests: Read and write, ' +
    'Metadata: Read. Hindari token classic scope "repo" penuh kalau bisa.',
  gitea:
    'Buat access token di Gitea (Settings → Applications) dengan scope: ' +
    'read:user dan write:repository saja.',
};

const PROVIDERS = {
  github: { label: 'GitHub', defaultBaseUrl: 'https://api.github.com' },
  gitea: { label: 'Gitea', defaultBaseUrl: null }, // wajib diisi pemilik, mis. https://gitea.contoh.id
};

function normalizeProvider(provider) {
  const p = String(provider || '').toLowerCase();
  if (!PROVIDERS[p]) throw new Error('Layanan tidak dikenal: ' + provider);
  return p;
}

// Base URL API: GitHub tetap; Gitea dari alamat server pemilik,
// diterima dengan atau tanpa akhiran /api/v1.
function apiBase(provider, baseUrl) {
  if (provider === 'github') return PROVIDERS.github.defaultBaseUrl;
  let url = String(baseUrl || '').trim().replace(/\/+$/, '');
  if (!url) throw new Error('Alamat server Gitea wajib diisi, mis. https://gitea.contoh.id');
  if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
  if (!/\/api\/v1$/i.test(url)) url += '/api/v1';
  return url;
}

class GitHost {
  // options.credentialsPath: lokasi file token.
  //   Default: <folder aplikasi>/data/credentials.json
  //   main.js mengarahkannya ke folder userData Electron supaya tetap
  //   bisa ditulis saat aplikasi terpasang (asar hanya-baca).
  // options.fetch: bisa disuntik untuk tes; default fetch bawaan Node 18+.
  constructor(options = {}) {
    this.credentialsPath =
      options.credentialsPath ||
      path.join(__dirname, '..', 'data', 'credentials.json');
    this.fetchImpl = options.fetch || globalThis.fetch;
    if (typeof this.fetchImpl !== 'function') {
      throw new Error('fetch tidak tersedia; butuh Node 18+ / Electron modern');
    }
  }

  // ---- penyimpanan token (mode 600, tidak pernah di-log) ----
  _readAll() {
    try {
      const raw = fs.readFileSync(this.credentialsPath, 'utf8');
      const data = JSON.parse(raw);
      return data && typeof data === 'object' ? data : {};
    } catch {
      return {};
    }
  }

  _writeAll(data) {
    const dir = path.dirname(this.credentialsPath);
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    // Tulis ke file sementara lalu rename, supaya tidak ada file setengah jadi.
    const tmp = this.credentialsPath + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), { mode: 0o600 });
    fs.renameSync(tmp, this.credentialsPath);
    try { fs.chmodSync(this.credentialsPath, 0o600); } catch { /* Windows: abaikan */ }
  }

  _save(provider, record) {
    const all = this._readAll();
    all[provider] = record;
    this._writeAll(all);
  }

  _record(provider) {
    const rec = this._readAll()[provider];
    if (!rec || !rec.token) {
      throw new Error(PROVIDERS[provider].label + ' belum terhubung. Hubungkan dulu di layar Git & Repo.');
    }
    return rec;
  }

  // Status aman untuk renderer: TANPA token.
  status() {
    const all = this._readAll();
    const out = {};
    for (const p of Object.keys(PROVIDERS)) {
      const rec = all[p];
      out[p] = rec && rec.token
        ? { connected: true, username: rec.username || null, baseUrl: rec.baseUrl || null, connectedAt: rec.connectedAt || null }
        : { connected: false, username: null, baseUrl: null, connectedAt: null };
    }
    return out;
  }

  disconnect(provider) {
    const p = normalizeProvider(provider);
    const all = this._readAll();
    delete all[p];
    this._writeAll(all);
    return this.status();
  }

  // ---- panggilan API ----
  async _api(provider, token, baseUrl, method, apiPath, body) {
    const url = apiBase(provider, baseUrl) + apiPath;
    const headers = {
      Accept: 'application/json',
      'User-Agent': 'Kantor-AI-Desktop',
      Authorization: provider === 'github' ? 'Bearer ' + token : 'token ' + token,
    };
    if (provider === 'github') headers['X-GitHub-Api-Version'] = '2022-11-28';
    let res;
    try {
      res = await this.fetchImpl(url, {
        method,
        headers: body ? { ...headers, 'Content-Type': 'application/json' } : headers,
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch (err) {
      // Jangan sertakan header/token di pesan error.
      throw new Error('Tidak bisa menghubungi ' + PROVIDERS[provider].label + ': ' + (err.message || err));
    }
    let data = null;
    const text = await res.text();
    if (text) { try { data = JSON.parse(text); } catch { data = null; } }
    if (!res.ok) {
      const msg = (data && (data.message || data.error)) || ('HTTP ' + res.status);
      const hint = res.status === 401 || res.status === 403
        ? ' Token ditolak atau izinnya kurang — periksa token dan scope-nya.'
        : '';
      throw new Error(PROVIDERS[provider].label + ': ' + msg + hint);
    }
    return data;
  }

  // Validasi token (GET /user) lalu simpan. Token tidak dikembalikan.
  async connect(provider, { token, baseUrl } = {}) {
    const p = normalizeProvider(provider);
    const cleanToken = String(token || '').trim();
    if (!cleanToken) throw new Error('Token kosong. Masukkan token dari akun ' + PROVIDERS[p].label + ' Anda.');
    const cleanBase = p === 'gitea' ? String(baseUrl || '').trim().replace(/\/+$/, '') : null;
    const user = await this._api(p, cleanToken, cleanBase, 'GET', '/user');
    const username = user && (user.login || user.username);
    if (!username) throw new Error('Token valid tetapi username tidak terbaca dari ' + PROVIDERS[p].label + '.');
    this._save(p, {
      token: cleanToken,
      username,
      baseUrl: cleanBase,
      connectedAt: new Date().toISOString(),
    });
    return this.status();
  }

  async listRepos(provider) {
    const p = normalizeProvider(provider);
    const rec = this._record(p);
    const repos = await this._api(p, rec.token, rec.baseUrl, 'GET',
      '/user/repos?per_page=100&sort=updated');
    return (Array.isArray(repos) ? repos : []).map((r) => ({
      name: r.name,
      fullName: r.full_name,
      private: !!r.private,
      htmlUrl: r.html_url,
      cloneUrl: r.clone_url,
      defaultBranch: r.default_branch || 'main',
    }));
  }

  // Buat repo private. Mengembalikan info repo + URL push sekali pakai
  // (pushUrl mengandung token — HANYA untuk proses utama, jangan
  // dikirim ke renderer dan jangan disimpan di .git/config).
  async createRepo(provider, { name, description } = {}) {
    const p = normalizeProvider(provider);
    const rec = this._record(p);
    const cleanName = String(name || '').trim();
    if (!/^[A-Za-z0-9._-]+$/.test(cleanName)) {
      throw new Error('Nama repo hanya boleh huruf, angka, titik, strip, dan underscore.');
    }
    const repo = await this._api(p, rec.token, rec.baseUrl, 'POST', '/user/repos', {
      name: cleanName,
      description: String(description || '').trim() || undefined,
      private: true,
      auto_init: false,
    });
    return {
      name: repo.name,
      fullName: repo.full_name,
      private: !!repo.private,
      htmlUrl: repo.html_url,
      cloneUrl: repo.clone_url,
      defaultBranch: repo.default_branch || 'main',
      pushUrl: this._pushUrl(p, rec, repo.clone_url),
    };
  }

  // URL push terautentikasi untuk satu kali perintah git push.
  _pushUrl(provider, rec, cloneUrl) {
    const url = new URL(cloneUrl);
    if (provider === 'github') {
      url.username = 'x-access-token';
      url.password = rec.token;
    } else {
      url.username = rec.username;
      url.password = rec.token;
    }
    return url.toString();
  }

  // URL push untuk repo yang sudah ada (dipakai push/PR dari folder proyek).
  pushUrlFor(provider, cloneUrl) {
    const p = normalizeProvider(provider);
    return this._pushUrl(p, this._record(p), cloneUrl);
  }

  async defaultBranch(provider,owner,repo){const p=normalizeProvider(provider),r=this._record(p),v=await this._api(p,r.token,r.baseUrl,'GET','/repos/'+encodeURIComponent(owner)+'/'+encodeURIComponent(repo));return v.default_branch;}
  async findPullRequest(provider,owner,repo,head){const p=normalizeProvider(provider),r=this._record(p),v=await this._api(p,r.token,r.baseUrl,'GET','/repos/'+encodeURIComponent(owner)+'/'+encodeURIComponent(repo)+'/pulls?state=open');const x=Array.isArray(v)?v.find(i=>i.head?.ref===head):null;return x?{number:x.number,title:x.title,htmlUrl:x.html_url,state:x.state}:null;}
  async createPullRequest(provider, { owner, repo, title, head, base, body } = {}) {
    const p = normalizeProvider(provider);
    const rec = this._record(p);
    if (!owner || !repo) throw new Error('Owner dan nama repo wajib ada untuk membuat PR.');
    if (!String(title || '').trim()) throw new Error('Judul pull request wajib diisi.');
    if (!head) throw new Error('Branch sumber (head) wajib ada.');
    const pr = await this._api(p, rec.token, rec.baseUrl, 'POST',
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls`, {
        title: String(title).trim(),
        head,
        base: base || 'main',
        body: String(body || '').trim() || undefined,
      });
    return {
      number: pr.number,
      title: pr.title,
      htmlUrl: pr.html_url,
      state: pr.state,
      head: pr.head && pr.head.ref,
      base: pr.base && pr.base.ref,
    };
  }

  async mergePullRequest(provider, { owner, repo, number, method } = {}) {
    const p = normalizeProvider(provider);
    const rec = this._record(p);
    const num = Number(number);
    if (!owner || !repo || !Number.isInteger(num) || num <= 0) {
      throw new Error('Owner, repo, dan nomor PR yang benar wajib ada untuk merge.');
    }
    const mergeMethod = ['merge', 'squash', 'rebase'].includes(method) ? method : 'merge';
    let result;
    if (p === 'github') {
      result = await this._api(p, rec.token, rec.baseUrl, 'PUT',
        `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls/${num}/merge`,
        { merge_method: mergeMethod });
    } else {
      result = await this._api(p, rec.token, rec.baseUrl, 'POST',
        `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls/${num}/merge`,
        { Do: mergeMethod });
    }
    return {
      merged: p === 'github' ? !!(result && result.merged) : true,
      message: (result && result.message) || 'Pull request #' + num + ' ter-merge.',
      sha: (result && result.sha) || null,
    };
  }
}

// Parse URL remote git menjadi { provider, owner, repo, cloneUrl }.
// provider ditebak dari host: github.com → github, selain itu gitea.
function parseRemote(remoteUrl) {
  const raw = String(remoteUrl || '').trim();
  if (!raw) return null;
  let host = '';
  let pathname = '';
  const scp = raw.match(/^[^@]+@([^:]+):(.+)$/);
  if (scp && !raw.includes('://')) {
    host = scp[1];
    pathname = scp[2];
  } else {
    try {
      const url = new URL(raw);
      host = url.hostname;
      pathname = url.pathname;
    } catch {
      return null;
    }
  }
  const parts = pathname.replace(/^\/+/, '').replace(/\.git$/i, '').split('/').filter(Boolean);
  if (parts.length < 2) return null;
  const repo = parts[parts.length - 1];
  const owner = parts[parts.length - 2];
  return {
    provider: host.toLowerCase() === 'github.com' ? 'github' : 'gitea',
    host,
    owner,
    repo,
    cloneUrl: `https://${host}/${owner}/${repo}.git`,
  };
}

module.exports = { GitHost, PERMISSIONS, TOKEN_GUIDE, PROVIDERS, parseRemote };
