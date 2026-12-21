// Tes git-host dengan fetch mock — tidak menyentuh jaringan/token asli.
// Jalankan: node gateway/git-host-test.js
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { GitHost, parseRemote } = require('./git-host');

const calls = [];
function mockFetch(url, opts = {}) {
  calls.push({ url, method: opts.method || 'GET', headers: opts.headers, body: opts.body });
  const reply = (status, data) => ({
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(data),
  });
  if (url.endsWith('/user') && opts.method === 'GET') return reply(200, { login: 'bos' });
  if (url.includes('/user/repos') && opts.method === 'POST') {
    const body = JSON.parse(opts.body);
    assert.strictEqual(body.private, true);
    return reply(201, {
      name: body.name, full_name: 'bos/' + body.name, private: true,
      html_url: 'https://github.com/bos/' + body.name,
      clone_url: 'https://github.com/bos/' + body.name + '.git',
      default_branch: 'main',
    });
  }
  if (url.includes('/user/repos')) return reply(200, [{
    name: 'proyek', full_name: 'bos/proyek', private: true,
    html_url: 'https://github.com/bos/proyek',
    clone_url: 'https://github.com/bos/proyek.git', default_branch: 'main',
  }]);
  if (url.includes('/pulls/3/merge')) return reply(200, { merged: true, message: 'ok', sha: 'abc' });
  if (url.includes('/pulls')) {
    const body = JSON.parse(opts.body);
    return reply(201, {
      number: 3, title: body.title, state: 'open',
      html_url: 'https://github.com/bos/proyek/pull/3',
      head: { ref: body.head }, base: { ref: body.base },
    });
  }
  return reply(404, { message: 'Not Found' });
}

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kantor-githost-'));
  const credPath = path.join(dir, 'data', 'credentials.json');
  const host = new GitHost({ credentialsPath: credPath, fetch: mockFetch });

  // connect GitHub: validasi + simpan mode 600, status tanpa token
  const status = await host.connect('github', { token: 'TOKEN-RAHASIA' });
  assert.strictEqual(status.github.connected, true);
  assert.strictEqual(status.github.username, 'bos');
  assert.ok(!JSON.stringify(status).includes('TOKEN-RAHASIA'), 'token bocor di status');
  if (process.platform !== 'win32') {
    assert.strictEqual(fs.statSync(credPath).mode & 0o777, 0o600);
  }
  assert.strictEqual(calls[0].url, 'https://api.github.com/user');
  assert.strictEqual(calls[0].headers.Authorization, 'Bearer TOKEN-RAHASIA');

  // buat repo private + daftar repo
  const repo = await host.createRepo('github', { name: 'proyek-baru' });
  assert.strictEqual(repo.private, true);
  assert.ok(repo.pushUrl.includes('x-access-token:TOKEN-RAHASIA@'));
  assert.strictEqual((await host.listRepos('github'))[0].fullName, 'bos/proyek');

  // PR + merge GitHub
  const pr = await host.createPullRequest('github', {
    owner: 'bos', repo: 'proyek', title: 'feat: x', head: 'tugas', base: 'main',
  });
  assert.strictEqual(pr.number, 3);
  const merged = await host.mergePullRequest('github', { owner: 'bos', repo: 'proyek', number: 3 });
  assert.strictEqual(merged.merged, true);

  // Gitea: base URL diatur, header token, endpoint /api/v1
  await host.connect('gitea', { token: 'TOKEN-GITEA', baseUrl: 'https://gitea.contoh.id' });
  const giteaCall = calls[calls.length - 1];
  assert.strictEqual(giteaCall.url, 'https://gitea.contoh.id/api/v1/user');
  assert.strictEqual(giteaCall.headers.Authorization, 'token TOKEN-GITEA');
  assert.ok(!JSON.stringify(host.status()).includes('TOKEN-GITEA'));

  // disconnect menghapus token
  host.disconnect('github');
  assert.strictEqual(host.status().github.connected, false);
  await assert.rejects(() => host.listRepos('github'), /belum terhubung/);

  // parseRemote
  assert.deepStrictEqual(parseRemote('https://github.com/bos/proyek.git'), {
    provider: 'github', host: 'github.com', owner: 'bos', repo: 'proyek',
    cloneUrl: 'https://github.com/bos/proyek.git',
  });
  assert.strictEqual(parseRemote('git@gitea.contoh.id:bos/proyek.git').provider, 'gitea');
  assert.strictEqual(parseRemote('bukan-url'), null);

  fs.rmSync(dir, { recursive: true, force: true });
  console.log('PASS — git-host: connect, repo private, PR, merge, Gitea, mode 600, token tidak bocor');
})().catch((err) => { console.error('FAIL', err); process.exit(1); });
