// Izin kendali PC SYNERA — lokal di PC pemilik, tanpa relay.
// Izin per anggota ditegakkan di sini (runtime),
// bukan hanya UI: penuh / folder proyek tertentu / chat saja.
// Default aman: folder proyek. File sensitif diblokir kecuali izin penuh
// + allowSensitive eksplisit dari pemilik di panel.
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn, execFile } = require('child_process');

const { loadJson, saveJson } = require('./safe-json');
const LEVELS = ['penuh', 'folder', 'chat'];
const MAX_READ = 256 * 1024;
const MAX_WRITE = 1024 * 1024;
const MAX_OUTPUT = 64 * 1024;

const memberKey = (m) => String(m || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

class PermissionStore {
  constructor(file) { this.file = file; this.data = this.load(); this.mtime = 0; try { this.mtime = fs.statSync(file).mtimeMs; } catch {} }
  // Kalau file izin rusak dan salinannya juga hilang, jangan diam-diam
  // menaikkan anggota "chat" ke "folder": semua turun ke chat sampai diatur ulang.
  load() { const r = loadJson(this.file); if (r.state !== 'lost') return r.value || {}; this.data = { _lost: true }; this.save(); return this.data; }
  save() {
    saveJson(this.file, this.data, { mode: 0o600 });
    try { this.mtime = fs.statSync(this.file).mtimeMs; } catch {}
  }
  get(member) {
    try { const m = fs.statSync(this.file).mtimeMs; if (m !== this.mtime) { this.data = this.load(); this.mtime = m; } } catch {}
    const rec = this.data[memberKey(member)] || {};
    return {
      level: LEVELS.includes(rec.level) ? rec.level : this.data._lost ? 'chat' : 'folder',
      folder: rec.folder || '',
      allowSensitive: rec.allowSensitive === true,
    };
  }
  set(member, patch) {
    const key = memberKey(member);
    if (!key) throw Error('Nama anggota kosong');
    const cur = this.get(member);
    const next = { ...cur, ...patch };
    if (!LEVELS.includes(next.level)) throw Error('Izin harus penuh, folder, atau chat');
    next.folder = String(next.folder || '').trim();
    next.allowSensitive = next.allowSensitive === true && next.level === 'penuh';
    this.data[key] = next; this.save();
    return next;
  }
  remove(member) { const key = memberKey(member); if (key && Object.prototype.hasOwnProperty.call(this.data, key)) { delete this.data[key]; this.save(); } }
  all() { const { _lost, ...members } = this.data; return members; }
}

function isSensitive(p) {
  const parts = String(p).split(/[\\/]+/).map((s) => s.toLowerCase());
  const base = parts[parts.length - 1] || '';
  if (parts.includes('.ssh') || parts.includes('.gnupg') || parts.includes('.aws')) return true;
  if (/^\.env($|\.)/.test(base)) return true;
  if (/^(id_rsa|id_ed25519|credentials.*|.*secret.*|relay\.json)$/.test(base)) return true;
  if (/\.(pem|key|pfx|p12)$/.test(base)) return true;
  return false;
}
function inside(child, parent) {
  const rel = path.relative(path.resolve(parent), path.resolve(child));
  return rel === '' || (!rel.startsWith('..' + path.sep) && rel !== '..' && !path.isAbsolute(rel));
}

class PcControl {
  constructor({ permissionFile, log, projectRoot, members }) {
    this.perms = new PermissionStore(permissionFile);
    this.log = log || (() => {});
    this.projectRoot = projectRoot || (() => '');
    this.members = members || (() => []);
    this.running = new Set();
  }
  stopAll() { // putus darurat: hentikan perintah berjalan sebisa mungkin
    for (const child of this.running) {
      try {
        if (process.platform === 'win32' && child.pid) execFile('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true }, () => {});
        else child.kill('SIGKILL');
      } catch {}
    }
    this.running.clear();
  }
  // --- penegakan izin ---
  authorize(member, command, params) {
    const perm = this.perms.get(member);
    const readOnly = ['ping', 'info', 'permissions', 'docker.version', 'docker.ps'];
    if (perm.level === 'chat' && !readOnly.includes(command)) {
      throw Error('Izin anggota "' + member + '" hanya chat — perintah ' + command + ' ditolak');
    }
    const guiOnly = ['app.open', 'input.click', 'input.type', 'input.key', 'input.invoke', 'file.dialog'];
    if (guiOnly.includes(command) && perm.level !== 'penuh') {
      throw Error('Perintah ' + command + ' butuh izin penuh (izin anggota: ' + perm.level + ')');
    }
    return perm;
  }
  resolvePath(member, perm, target, { forWrite = false } = {}) {
    if (!target) throw Error('Path kosong');
    const root = perm.folder || this.projectRoot() || '';
    let abs = path.isAbsolute(String(target)) ? path.resolve(String(target))
      : path.resolve(root || os.homedir(), String(target));
    if (perm.level === 'folder') {
      if (!root) throw Error('Folder proyek anggota "' + member + '" belum diatur pemilik di panel Anggota');
      if (!inside(abs, root)) throw Error('Path di luar folder izin anggota: ' + abs);
    }
    if (isSensitive(abs) && !(perm.level === 'penuh' && perm.allowSensitive)) {
      throw Error('File sensitif diblokir: ' + path.basename(abs) + ' (butuh izin penuh + izin file sensitif dari pemilik)');
    }
    // anti-symlink: realpath target/parent harus tetap di dalam folder izin
    try {
      const real = fs.realpathSync(forWrite && !fs.existsSync(abs) ? path.dirname(abs) : abs);
      if (perm.level === 'folder' && root && !inside(real, fs.realpathSync(root))) {
        throw Error('Path symlink keluar folder izin: ' + abs);
      }
    } catch (e) { if (/symlink|di luar/.test(e.message)) throw e; }
    return abs;
  }
  run(file, args, { cwd, timeoutMs = 30000, input } = {}) {
    return new Promise((resolve) => {
      const child = spawn(file, args, { cwd, windowsHide: true });
      this.running.add(child);
      let out = '', err = '', done = false;
      const timer = setTimeout(() => { if (!done) { try { child.kill('SIGKILL'); } catch {} } }, timeoutMs);
      child.stdout.on('data', (d) => { if (out.length < MAX_OUTPUT) out += d; });
      child.stderr.on('data', (d) => { if (err.length < MAX_OUTPUT) err += d; });
      child.on('error', (e) => { done = true; clearTimeout(timer); this.running.delete(child); resolve({ ok: false, code: -1, stdout: out.slice(0, MAX_OUTPUT), stderr: String(e.message || e) }); });
      child.on('close', (code) => { done = true; clearTimeout(timer); this.running.delete(child); resolve({ ok: code === 0, code, stdout: out.slice(0, MAX_OUTPUT), stderr: err.slice(0, MAX_OUTPUT) }); });
      if (input) child.stdin.end(input); else child.stdin.end();
    });
  }
  powershell(script, opts = {}) {
    if (process.platform === 'win32') {
      return this.run('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script], opts);
    }
    return this.run('/bin/sh', ['-c', script], opts); // uji lokal non-Windows
  }
  async execute(command, params = {}) {
    const member = String(params.member || 'pemilik');
    const at = new Date().toLocaleString('id-ID');
    try {
      const perm = this.authorize(member, command, params);
      this.log('[Kendali] ' + at + ' ' + member + ' (' + perm.level + ') -> ' + command);
      const data = await this.dispatch(command, params, member, perm);
      this.log('[Kendali] hasil ' + command + ' untuk ' + member + ': ok');
      return { ok: true, data };
    } catch (e) {
      this.log('[Kendali] hasil ' + command + ' untuk ' + member + ': gagal — ' + e.message);
      return { ok: false, error: String(e.message || e) };
    }
  }
  async dispatch(command, p, member, perm) {
    switch (command) {
      case 'ping': return { pong: true, at: Date.now() };
      case 'info': return { pcName: os.hostname(), platform: process.platform, syneraVersion: '0.3.1', members: this.members() };
      case 'permissions': return { member, ...perm, folderEfektif: perm.folder || this.projectRoot() || '' };
      case 'shell': {
        const script = String(p.script || '');
        if (!script.trim() || script.length > 8000) throw Error('Script kosong/terlalu panjang');
        if (perm.level !== 'penuh' || !perm.allowSensitive) {
          if (/\.env\b|\.ssh\b|id_rsa|id_ed25519|credentials|relay\.json/i.test(script)) {
            throw Error('Script menyentuh file sensitif — diblokir tanpa izin penuh + file sensitif');
          }
        }
        const cwd = p.cwd ? this.resolvePath(member, perm, p.cwd) : (perm.folder || this.projectRoot() || os.homedir());
        if (perm.level === 'folder' && !inside(cwd, perm.folder || this.projectRoot())) throw Error('cwd di luar folder izin');
        const r = await this.powershell(script, { cwd, timeoutMs: Math.min(Number(p.timeoutMs) || 30000, 120000) });
        if (!r.ok && p.allowFail !== true) throw Error('Perintah gagal (kode ' + r.code + '): ' + (r.stderr || r.stdout).slice(0, 500));
        return r;
      }
      case 'file.list': {
        const dir = this.resolvePath(member, perm, p.path || '.');
        return { path: dir, entries: fs.readdirSync(dir, { withFileTypes: true }).slice(0, 200).map((e) => ({ name: e.name, dir: e.isDirectory() })) };
      }
      case 'file.read': {
        const f = this.resolvePath(member, perm, p.path);
        const st = fs.statSync(f);
        if (st.size > MAX_READ) throw Error('File terlalu besar untuk dibaca (' + st.size + ' byte)');
        return { path: f, content: fs.readFileSync(f, 'utf8') };
      }
      case 'file.write': {
        const f = this.resolvePath(member, perm, p.path, { forWrite: true });
        const content = String(p.content ?? '');
        if (Buffer.byteLength(content) > MAX_WRITE) throw Error('Isi file terlalu besar');
        fs.mkdirSync(path.dirname(f), { recursive: true });
        const tmp = f + '.synera-tmp';
        fs.writeFileSync(tmp, content); require('./atomic-replace').replaceFile(tmp, f);
        return { path: f, bytes: Buffer.byteLength(content) };
      }
      case 'file.delete': {
        const f = this.resolvePath(member, perm, p.path, { forWrite: true });
        fs.rmSync(f, { force: true });
        return { path: f, deleted: true };
      }
      case 'screenshot': return this.screenshot(p);
      case 'app.open': {
        const target = String(p.target || '');
        if (!target) throw Error('Target aplikasi kosong');
        const args = Array.isArray(p.args) ? p.args.map(String) : [];
        const child = spawn(target, args, { detached: true, stdio: 'ignore', windowsHide: false });
        child.unref();
        return { opened: target, pid: child.pid || null };
      }
      case 'input.click': case 'input.type': case 'input.key': case 'input.invoke': return this.input(command, p);
      case 'file.dialog': return this.fileDialog(p);
      case 'docker.version': case 'docker.ps': case 'docker.compose': return this.docker(command, p, member, perm);
      case 'test.localhost': return this.testLocalhost(p);
      case 'report.test': return this.reportTest(p, member);
      default: throw Error('Perintah tidak dikenal: ' + command);
    }
  }
  async screenshot(p) {
    if (process.platform !== 'win32') throw Error('Screenshot hanya di Windows');
    const title = String(p.windowTitle || '').replace(/'/g, "''");
    const tmp = path.join(os.tmpdir(), 'synera-shot-' + Date.now() + '.jpg');
    const tmpPs = tmp.replace(/'/g, "''");
    // Script sengaja sederhana + simpan ke file: pola CopyFromScreen+base64
    // dalam satu script diblokir AMSI/antivirus di PC pemilik (terbukti 2026-12-23).
    const script = `
Add-Type -AssemblyName System.Windows.Forms,System.Drawing
$bounds = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
if ('${title}') {
  Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
  $root = [System.Windows.Automation.AutomationElement]::RootElement
  $cond = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::Window)
  foreach ($w in $root.FindAll([System.Windows.Automation.TreeScope]::Children, $cond)) {
    if ($w.Current.Name -like '*${title}*') {
      $r = $w.Current.BoundingRectangle
      if ($r.Width -gt 50 -and $r.Height -gt 50) { $bounds = New-Object System.Drawing.Rectangle([int]$r.X, [int]$r.Y, [int]$r.Width, [int]$r.Height) }
      break
    }
  }
}
$bmp = New-Object System.Drawing.Bitmap($bounds.Width, $bounds.Height)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($bounds.Location, [System.Drawing.Point]::Empty, $bounds.Size)
if ($bmp.Width -gt 1280) {
  $small = New-Object System.Drawing.Bitmap($bmp, 1280, [int]($bmp.Height * 1280 / $bmp.Width))
  $bmp.Dispose(); $bmp = $small
}
$bmp.Save('${tmpPs}', [System.Drawing.Imaging.ImageFormat]::Jpeg)
Write-Output ("BOUNDS " + $bounds.X + "," + $bounds.Y + "," + $bounds.Width + "," + $bounds.Height)
$bmp.Dispose()
'shot ok'`;
    const r = await this.powershell(script, { timeoutMs: 30000 });
    if (!r.ok || !fs.existsSync(tmp)) throw Error('Screenshot gagal: ' + (r.stderr || r.stdout).slice(0, 300));
    const buf = fs.readFileSync(tmp);
    fs.rmSync(tmp, { force: true });
    const bm = /BOUNDS (-?\d+),(-?\d+),(\d+),(\d+)/.exec(r.stdout);
    return { format: 'jpeg', base64: buf.toString('base64'), bytes: buf.length, bounds: bm ? { x: +bm[1], y: +bm[2], width: +bm[3], height: +bm[4] } : null };
  }
  async input(command, p) {
    if (process.platform !== 'win32') throw Error('Input hanya di Windows');
    let script;
    if (command === 'input.click') {
      const x = Math.round(Number(p.x)), y = Math.round(Number(p.y));
      if (!Number.isFinite(x) || !Number.isFinite(y)) throw Error('Koordinat klik tidak valid');
      const dbl = p.double ? '[Synera.In]::mouse_event(2,0,0,0,0); [Synera.In]::mouse_event(4,0,0,0,0); ' : '';
      script = `Add-Type -Name In -Namespace Synera -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetCursorPos(int x,int y); [DllImport("user32.dll")] public static extern void mouse_event(uint f,uint dx,uint dy,uint d,UIntPtr e);'
[Synera.In]::SetCursorPos(${x},${y}) | Out-Null; Start-Sleep -Milliseconds 120
[Synera.In]::mouse_event(2,0,0,0,0); Start-Sleep -Milliseconds 90; [Synera.In]::mouse_event(4,0,0,0,0); ${dbl}'clicked ${x},${y}'`;
    } else if (command === 'input.invoke') {
      const name = String(p.name || '').replace(/'/g, "''");
      if (!name) throw Error('Nama elemen kosong');
      script = `Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$root = [System.Windows.Automation.AutomationElement]::RootElement
$cond = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::NameProperty, '${name}')
$el = $root.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $cond)
if (-not $el) {
  foreach ($cand in $root.FindAll([System.Windows.Automation.TreeScope]::Descendants, [System.Windows.Automation.Condition]::TrueCondition)) {
    if ($cand.Current.Name -like '*${name}*') { $el = $cand; break }
  }
}
if (-not $el) { throw 'Elemen tidak ditemukan: ${name}' }
try { $el.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke() }
catch { try { $el.GetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern).Select() } catch { $el.SetFocus(); Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait('{ENTER}') } }
'invoked ${name}'`;
    } else if (command === 'input.type') {
      const text = String(p.text || '').slice(0, 2000).replace(/'/g, "''");
      script = `Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait('${text.replace(/([+^%~(){}[\]])/g, '{$1}')}'); 'typed'`;
    } else {
      const keys = String(p.keys || '').slice(0, 200).replace(/'/g, "''");
      if (!keys) throw Error('Keys kosong');
      script = `Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait('${keys}'); 'keys sent'`;
    }
    const r = await this.powershell(script, { timeoutMs: 20000 });
    if (!r.ok) throw Error('Input gagal: ' + r.stderr.slice(0, 300));
    return { done: command, output: r.stdout.trim() };
  }
  async fileDialog(p) {
    if (process.platform !== 'win32') throw Error('Dialog file hanya di Windows');
    const target = String(p.path || '').replace(/'/g, "''");
    if (!target) throw Error('Path file kosong');
    // Arahkan dialog Open File (#32770) yang sedang terbuka ke path tujuan:
    // fokus ke dialog, ketik path di kotak nama file, Enter. (UIA SetValue
    // terbukti masuk ke kotak yang salah di dialog Windows 11, 2026-12-23.)
    const keys = target.replace(/([+^%~(){}[\]])/g, '{$1}');
    const script = `
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, System.Windows.Forms
$root = [System.Windows.Automation.AutomationElement]::RootElement
$cond = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ClassNameProperty, '#32770')
$dlg = $root.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $cond)
if (-not $dlg) { throw 'Dialog file tidak ditemukan' }
$dlg.SetFocus()
Start-Sleep -Milliseconds 400
[System.Windows.Forms.SendKeys]::SendWait('${keys}')
Start-Sleep -Milliseconds 400
[System.Windows.Forms.SendKeys]::SendWait('{ENTER}')
'dialog diarahkan ke ${target}'`;
    const r = await this.powershell(script, { timeoutMs: 20000 });
    if (!r.ok) throw Error('Dialog file gagal: ' + (r.stderr || r.stdout).slice(0, 300));
    return { done: 'file.dialog', path: p.path, output: r.stdout.trim() };
  }
  async docker(command, p, member, perm) {
    if (command === 'docker.version') {
      const r = await this.run('docker', ['--version'], { timeoutMs: 20000 });
      if (!r.ok) throw Error('Docker tidak tersedia: ' + r.stderr.slice(0, 300));
      return { version: r.stdout.trim() };
    }
    if (command === 'docker.ps') {
      const r = await this.run('docker', ['ps', '--format', '{{.Names}}\t{{.Status}}\t{{.Ports}}'], { timeoutMs: 20000 });
      if (!r.ok) throw Error('docker ps gagal: ' + r.stderr.slice(0, 300));
      return { containers: r.stdout.trim().split('\n').filter(Boolean).map((l) => { const [name, status, ports] = l.split('\t'); return { name, status, ports: ports || '' }; }) };
    }
    const action = String(p.action || '');
    if (!['up', 'down', 'logs', 'ps'].includes(action)) throw Error('Aksi compose harus up/down/logs/ps');
    const folder = this.resolvePath(member, perm, p.folder || '.');
    const args = ['compose'];
    if (action === 'up') args.push('up', '-d');
    else if (action === 'down') args.push('down');
    else if (action === 'logs') args.push('logs', '--tail', String(Math.min(Number(p.tail) || 50, 200)));
    else args.push('ps');
    if (p.service) args.push(String(p.service).replace(/[^a-zA-Z0-9_.-]/g, ''));
    const r = await this.run('docker', args, { cwd: folder, timeoutMs: Math.min(Number(p.timeoutMs) || 120000, 300000) });
    if (!r.ok) throw Error('docker compose ' + action + ' gagal: ' + (r.stderr || r.stdout).slice(0, 500));
    return { action, folder, stdout: r.stdout, stderr: r.stderr };
  }
  async testLocalhost(p) {
    const url = String(p.url || '');
    if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/.test(url)) throw Error('URL tes harus localhost');
    const started = Date.now();
    let status = 0, body = '', error = '';
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
      status = res.status; body = (await res.text()).slice(0, 20000);
    } catch (e) { error = String(e.message || e); }
    const expect = String(p.expectText || '');
    const pass = status >= 200 && status < 400 && (!expect || body.includes(expect));
    return { url, status, pass, expectText: expect, found: expect ? body.includes(expect) : null, ms: Date.now() - started, error };
  }
  reportTest(p, member) {
    const results = Array.isArray(p.results) ? p.results.slice(0, 50) : [];
    const lolos = results.filter((r) => r && r.pass).length;
    const lines = results.map((r) => (r.pass ? 'LOLOS' : 'GAGAL') + ' — ' + String(r.name || '?') + (r.note ? ' (' + String(r.note).slice(0, 200) + ')' : ''));
    this.log('[Tes fitur] ' + member + ' melaporkan "' + String(p.title || 'tes') + '": ' + lolos + '/' + results.length + ' lolos');
    for (const l of lines) this.log('[Tes fitur] ' + l);
    return { title: String(p.title || 'tes'), total: results.length, lolos, gagal: results.length - lolos, lines };
  }
}
module.exports = { PcControl, PermissionStore, memberKey, isSensitive, inside };
