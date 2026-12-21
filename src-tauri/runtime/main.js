// Kantor AI — proses utama Electron.
// Menyediakan jendela aplikasi + IPC aman untuk renderer:
// pilih folder proyek, baca daftar file, jalankan perintah terminal,
// dan git status. Renderer tidak punya akses Node langsung.
const { app, BrowserWindow, ipcMain, dialog, shell, native } = require('electron');
const {NativeDmManager}=require('./gateway/native-dm');
const { checkForUpdate } = require('./gateway/updater');
const path = require('path');
const fs = require('fs');
// Keep the original browser sessions and all local data across the SYNERA rebrand.
// User data and sessionData must be configured before any BrowserWindow is created.
if (!app.commandLine.hasSwitch('user-data-dir')) {
  const legacyData = path.join(app.getPath('appData'), 'Kantor AI');
  app.setPath('userData', legacyData);
  app.setPath('sessionData', legacyData);
}
const { exec, execFile } = require('child_process');
const { GitHost, PERMISSIONS, TOKEN_GUIDE, parseRemote } = require('./gateway/git-host');

// Token GitHub/Gitea disimpan di <userData>/data/credentials.json (mode 600).
// Token tidak pernah dikirim ke renderer dan tidak pernah di-log.
let gitHost = null;
function getGitHost() {
  if (!gitHost) {
    gitHost = new GitHost({
      credentialsPath: path.join(app.getPath('userData'), 'data', 'credentials.json'),
    });
  }
  return gitHost;
}

let mainWindow = null;
const {RoomFolders,roomName,isGroupRoom,roomKey,chatScope,taskScope,lane,busyJob,portOf}=require('./gateway/rooms');
const {ensureContext,recordContext,conversationUrl,fingerprint}=require('./gateway/conversations');
let folders=null;
function getFolders(){return folders||(folders=new RoomFolders(path.join(app.getPath('userData'),'data','workspace-rooms.json')));}
function rootFor(room){return getFolders().get(roomName(room));}
function mustRoot(room){const root=rootFor(room);if(!root)throw Error('Pilih folder proyek ruang ini dahulu.');const real=fs.realpathSync(root);if(path.relative(root,real)!=='')throw Error('Folder proyek berubah; pilih ulang.');return real;}
function mutationGuard(room){if(getWork(room).running||starting.has(roomKey(room))||manualOps.has(roomKey(room)))throw Error('Jeda pekerjaan ruang ini terlebih dahulu.');}


function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 640,
    backgroundColor: '#f2f5f9',
    title: 'SYNERA',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  if (process.platform !== 'darwin') { mainWindow.removeMenu(); mainWindow.setMenuBarVisibility(false); }
  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  mainWindow.on('closed', () => { mainWindow = null; if(process.platform !== 'darwin') app.quit(); });
}

app.whenReady().then(createWindow);
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});

// Jalankan perintah shell dengan timeout; hasil selalu dikembalikan
// sebagai { ok, stdout, stderr, code } supaya renderer tidak pernah hang.
function runCommand(command, cwd) {
  return new Promise((resolve) => {
    exec(
      command,
      { cwd: cwd || app.getPath('home'), timeout: 30000, maxBuffer: 1024 * 1024 },
      (error, stdout, stderr) => {
        resolve({
          ok: !error,
          code: error && typeof error.code === 'number' ? error.code : 0,
          stdout: String(stdout || ''),
          stderr: String(stderr || (error ? error.message : '')),
        });
      }
    );
  });
}

// Jalankan git dengan argumen array (tanpa shell) supaya nama branch,
// pesan commit, dan URL tidak bisa menyuntikkan perintah lain.
function runGit(args, cwd) {
  return new Promise((resolve) => {
    execFile(
      'git',
      args,
      { cwd: cwd || app.getPath('home'), timeout: 60000, maxBuffer: 1024 * 1024 },
      (error, stdout, stderr) => {
        resolve({
          ok: !error,
          code: error && typeof error.code === 'number' ? error.code : 0,
          stdout: String(stdout || ''),
          stderr: String(stderr || (error ? error.message : '')),
        });
      }
    );
  });
}

// Samarkan token yang mungkin muncul di URL pada output git.
function redact(text) {
  return String(text || '').replace(/(https:\/\/)[^/@\s]+@/g, '$1***@');
}

// IPC: pilih folder proyek lewat dialog bawaan OS.
ipcMain.handle('kantor:pick-folder', async (e,room='global') => {
 if(!mainSender(e))return {ok:false,error:'Tidak diizinkan.'};
 try{room=roomName(room);await hydrateRooms();if(busyJob(getWork(room).status())||terminals.has(roomKey(room))||starting.has(roomKey(room))||manualOps.has(roomKey(room)))throw Error('Selesaikan atau batalkan tugas/proses ruang ini sebelum mengganti folder.');
 const result=await dialog.showOpenDialog(mainWindow,{title:'Folder proyek — '+(room==='global'?'Grup Kantor':room),properties:['openDirectory']});
 if(result.canceled||!result.filePaths.length)return {ok:true,root:null};
 if(busyJob(getWork(room).status())||terminals.has(roomKey(room))||starting.has(roomKey(room))||manualOps.has(roomKey(room)))throw Error('Ruang sedang bekerja.');
 return {ok:true,root:await getFolders().assign(room,result.filePaths[0])};
 }catch(err){return {ok:false,error:String(err.message||err)};}
});
// IPC: daftar isi folder proyek (satu tingkat, folder duluan).
ipcMain.handle('kantor:list-files', async (e, dir, room='global') => {
  if(!mainSender(e))return {ok:false,error:'Tidak diizinkan.',entries:[]};
  try {
    const target=await getFolders().resolve(room,dir);
    const names = await fs.promises.readdir(target, { withFileTypes: true });
    const entries = names
      .filter((e) => e.name !== 'node_modules' && e.name !== '.git')
      .map((e) => ({ name: e.name, isDir: e.isDirectory(), path: path.join(target, e.name) }))
      .sort((a, b) => (a.isDir === b.isDir ? a.name.localeCompare(b.name) : a.isDir ? -1 : 1));
    return { ok: true, dir: target, entries };
  } catch (err) {
    return { ok: false, error: String(err.message || err), entries: [] };
  }
});

// IPC: baca isi file teks untuk editor sederhana (maks 512 KB).
ipcMain.handle('kantor:read-file', async (e, filePath,room='global') => {
  if(!mainSender(e))return {ok:false,error:'Tidak diizinkan.'};
  try {
    filePath=await getFolders().resolve(room,filePath);
    const stat = await fs.promises.stat(filePath);
    if (stat.size > 512 * 1024) return { ok: false, error: 'File terlalu besar untuk editor ringan' };
    const content = await fs.promises.readFile(filePath, 'utf8');
    return { ok: true, content };
  } catch (err) {
    return { ok: false, error: String(err.message || err) };
  }
});

// IPC: simpan file dari editor.
ipcMain.handle('kantor:write-file', async (e, filePath, content,room='global') => {
  if(!mainSender(e))return {ok:false,error:'Tidak diizinkan.'};
  try {
    mutationGuard(room);filePath=await getFolders().resolve(room,filePath);mutationGuard(room);
    await fs.promises.writeFile(filePath, String(content), 'utf8');
    return { ok: true };
  } catch (err) {
    return { ok: false, error: String(err.message || err) };
  }
});

// IPC: jalankan perintah terminal di folder proyek.
ipcMain.handle('kantor:run-command', async (e, command,room='global') => {
  if(!mainSender(e))return {ok:false,stderr:'Tidak diizinkan.'};
  const cmd = String(command || '').trim();
  if (!cmd) return { ok: false, code: 1, stdout: '', stderr: 'Perintah kosong' };
  try{mutationGuard(room);const root=mustRoot(room);return runCommand(cmd,root);}catch(e){return {ok:false,stderr:e.message,code:1};}
});

// IPC: git status ringkas (branch + daftar perubahan).
ipcMain.handle('kantor:git-status', async (e,room='global') => {
  if(!mainSender(e))return {ok:false,error:'Tidak diizinkan.'};
  const cwd=rootFor(room);if(!cwd)return {ok:false,error:'Folder proyek ruang ini belum dipilih',changes:[]};
  const branch = await runCommand('git rev-parse --abbrev-ref HEAD', cwd);
  if (!branch.ok) {
    return { ok: false, error: 'Folder ini belum repo git', branch: null, changes: [] };
  }
  const status = await runCommand('git status --porcelain', cwd);
  const changes = status.stdout
    .split('\n')
    .filter(Boolean)
    .map((line) => ({ state: line.slice(0, 2).trim() || 'M', file: line.slice(3) }));
  const remote = await runCommand('git remote get-url origin', cwd);
  return {
    ok: true,
    branch: branch.stdout.trim(),
    changes,
    remote: remote.ok ? remote.stdout.trim() : null,
  };
});

ipcMain.handle('kantor:git-commit',async(e,msg,push,room='global')=>{
 if(!mainSender(e))return {ok:false,stderr:'Tidak diizinkan.'};
 let locked=false;try{mutationGuard(room);manualOps.add(roomKey(room));locked=true;const root=mustRoot(room);if(typeof msg!=='string'||!msg.trim()||msg.length>500)throw Error('Pesan commit tidak valid.');
 let r=await runGit(['add','-A'],root);if(r.ok)r=await runGit(['commit','-m',msg],root);if(r.ok&&push)r=await runGit(['push'],root);return r;
 }catch(err){return {ok:false,stderr:err.message};}finally{if(locked)manualOps.delete(roomKey(room));}
});

// IPC: cek update dari rilis GitHub (hanya membaca, tidak memasang sendiri).
ipcMain.handle('kantor:check-update', async () => ({available:false,current:'0.2.0-dev'}));
// IPC: buka tautan unduhan update di browser bawaan (hanya https).
ipcMain.handle('kantor:open-external', async (_event, url) => {
  const u = String(url || '');
  if (!/^https:\/\//.test(u)) return { ok: false, error: 'Tautan tidak aman' };
  await shell.openExternal(u);
  return { ok: true };
});

// ---------- IPC GitHub / Gitea ----------
// Semua handler mengembalikan { ok, ... } dan tidak pernah menyertakan token.

// Status koneksi + daftar izin yang diminta (untuk ditampilkan terang di UI).
ipcMain.handle('githost:status', async () => ({
  ok: true,
  status: getGitHost().status(),
  permissions: PERMISSIONS,
  tokenGuide: TOKEN_GUIDE,
}));

// Connect: validasi token ke API lalu simpan aman di PC pemilik.
ipcMain.handle('githost:connect', async (_event, provider, token, baseUrl) => {
  try {
    const status = await getGitHost().connect(provider, { token, baseUrl });
    return { ok: true, status };
  } catch (err) {
    return { ok: false, error: String(err.message || err) };
  }
});

ipcMain.handle('githost:disconnect', async (_event, provider) => {
  try {
    return { ok: true, status: getGitHost().disconnect(provider) };
  } catch (err) {
    return { ok: false, error: String(err.message || err) };
  }
});

ipcMain.handle('githost:list-repos', async (_event, provider) => {
  try {
    return { ok: true, repos: await getGitHost().listRepos(provider) };
  } catch (err) {
    return { ok: false, error: String(err.message || err), repos: [] };
  }
});

// Buat repo private + git init folder proyek + remote origin + push pertama.
// Remote yang disimpan bersih (tanpa token); push memakai URL terautentikasi
// sekali pakai yang tidak disimpan di .git/config.
ipcMain.handle('githost:create-repo', async (e, provider, name, description,room='global') => {
  let locked=false;try {
    if(!mainSender(e))throw Error('Tidak diizinkan.');
    const projectDir=mustRoot(room);
    if (!projectDir) {
      return { ok: false, error: 'Pilih folder proyek dulu di layar Proyek.' };
    }
    mutationGuard(room);manualOps.add(roomKey(room));locked=true;
    const existingOrigin=await runGit(['remote','get-url','origin'],projectDir);
    if(existingOrigin.ok)return {ok:false,error:'Folder sudah memiliki remote origin. Kantor AI tidak akan menggantinya. Gunakan repo/folder baru atau kelola remote secara manual.'};
    const repo = await getGitHost().createRepo(provider, { name, description });
    const steps = [];

    let res = await runGit(['rev-parse', '--is-inside-work-tree'], projectDir);
    if (!res.ok) {
      res = await runGit(['init', '-b', 'main'], projectDir);
      if (!res.ok) res = await runGit(['init'], projectDir);
      if (!res.ok) return { ok: false, error: 'git init gagal: ' + redact(res.stderr), repo: publicRepo(repo) };
      steps.push('git init');
    }

    // Identitas commit lokal bila belum ada (hanya repo ini, bukan global).
    const email = await runGit(['config', 'user.email'], projectDir);
    if (!email.ok || !email.stdout.trim()) {
      const username = getGitHost().status()[provider].username || 'kantor-ai';
      await runGit(['config', 'user.name', username], projectDir);
      await runGit(['config', 'user.email', username + '@kantor-ai.local'], projectDir);
    }

    const remote = await runGit(['remote', 'get-url', 'origin'], projectDir);
    res = remote.ok
      ? await runGit(['remote', 'set-url', 'origin', repo.cloneUrl], projectDir)
      : await runGit(['remote', 'add', 'origin', repo.cloneUrl], projectDir);
    if (!res.ok) return { ok: false, error: 'Pasang remote gagal: ' + redact(res.stderr), repo: publicRepo(repo) };
    steps.push('remote origin → ' + repo.cloneUrl);

    await runGit(['add', '-A'], projectDir);
    const status = await runGit(['status', '--porcelain'], projectDir);
    const head = await runGit(['rev-parse', '--verify', 'HEAD'], projectDir);
    if (status.stdout.trim() || !head.ok) {
      res = await runGit(['commit', '--allow-empty', '-m', 'commit awal dari Kantor AI'], projectDir);
      if (!res.ok) return { ok: false, error: 'Commit awal gagal: ' + redact(res.stderr), repo: publicRepo(repo) };
      steps.push('commit awal');
    }

    const branchRes = await runGit(['rev-parse', '--abbrev-ref', 'HEAD'], projectDir);
    const branch = branchRes.ok && branchRes.stdout.trim() && branchRes.stdout.trim() !== 'HEAD'
      ? branchRes.stdout.trim() : 'main';
    res = await runGit(['push', '-u', repo.pushUrl, 'HEAD:' + branch], projectDir);
    if (!res.ok) {
      return {
        ok: false,
        error: 'Repo private sudah dibuat, tetapi push pertama gagal: ' + redact(res.stderr).slice(0, 400),
        repo: publicRepo(repo),
      };
    }
    steps.push('push ke branch ' + branch);
    return { ok: true, repo: publicRepo(repo), branch, steps };
  } catch (err) {
    return { ok: false, error: String(err.message || err) };
  } finally {if(locked)manualOps.delete(roomKey(room));}
});

// Info repo yang aman untuk renderer (tanpa pushUrl bertoken).
function publicRepo(repo) {
  return {
    name: repo.name,
    fullName: repo.fullName,
    private: repo.private,
    htmlUrl: repo.htmlUrl,
    cloneUrl: repo.cloneUrl,
    defaultBranch: repo.defaultBranch,
  };
}

// Owner/repo/provider dari remote origin folder proyek.
async function currentRemote(projectDir) {
  if (!projectDir) throw new Error('Pilih folder proyek dulu di layar Proyek.');
  const remote = await runGit(['remote', 'get-url', 'origin'], projectDir);
  if (!remote.ok) throw new Error('Folder proyek belum punya remote origin. Buat repo private dulu.');
  const parsed = parseRemote(remote.stdout.trim());
  if (!parsed) throw new Error('Remote origin tidak terbaca: ' + remote.stdout.trim());
  return parsed;
}

// Buat PR dari branch saat ini (push branch dulu memakai token tersimpan).
ipcMain.handle('githost:create-pr', async (e, title, base, body,room='global') => {
  let locked=false;try {
    if(!mainSender(e))throw Error('Tidak diizinkan.');
    mutationGuard(room);manualOps.add(roomKey(room));locked=true;const projectDir=mustRoot(room);
    const remote = await currentRemote(projectDir);
    const branchRes = await runGit(['rev-parse', '--abbrev-ref', 'HEAD'], projectDir);
    const head = branchRes.stdout.trim();
    if (!head || head === 'HEAD') throw new Error('Branch saat ini tidak terbaca.');
    const targetBase = String(base || 'main').trim() || 'main';
    if (head === targetBase) {
      throw new Error('Branch saat ini sama dengan branch tujuan (' + targetBase + '). Buat branch tugas dulu, mis. git checkout -b tugas-baru.');
    }
    const pushUrl = getGitHost().pushUrlFor(remote.provider, remote.cloneUrl);
    const pushed = await runGit(['push', '-u', pushUrl, 'HEAD:' + head], projectDir);
    if (!pushed.ok) throw new Error('Push branch ' + head + ' gagal: ' + redact(pushed.stderr).slice(0, 400));
    const pr = await getGitHost().createPullRequest(remote.provider, {
      owner: remote.owner, repo: remote.repo, title, head, base: targetBase, body,
    });
    return { ok: true, pr, provider: remote.provider };
  } catch (err) {
    return { ok: false, error: String(err.message || err) };
  } finally {if(locked)manualOps.delete(roomKey(room));}
});

// Merge PR repo folder proyek saat ini. Merge tetap keputusan manusia:
// UI meminta konfirmasi sebelum memanggil ini.
ipcMain.handle('githost:merge-pr', async (e, number, method,room='global') => {
  let locked=false;try {
    if(!mainSender(e))throw Error('Tidak diizinkan.');
    mutationGuard(room);manualOps.add(roomKey(room));locked=true;const projectDir=mustRoot(room);
    const remote = await currentRemote(projectDir);
    const result = await getGitHost().mergePullRequest(remote.provider, {
      owner: remote.owner, repo: remote.repo, number, method,
    });
    return { ok: true, result, provider: remote.provider };
  } catch (err) {
    return { ok: false, error: String(err.message || err) };
  } finally {if(locked)manualOps.delete(roomKey(room));}
});

// ---------- IPC browser akun anggota + chat sungguhan ----------
const { ElectronBrowserManager } = require('./gateway/electron-manager');
const {QuotaReader}=require('./gateway/usage-window');
const quotaReader=new QuotaReader();
const { createAdapter } = require('./gateway/adapters');
const { routeTargets, planRelayWave, explicitUserTargets } = require('./gateway/routing');
const { Supervisor } = require('./gateway/supervisor');
const { randomUUID } = require('crypto');
const { AttachmentStore, MAX_FILES, MAX_TOTAL } = require('./gateway/attachments');
let attachmentStore;
const getAttachments=()=>attachmentStore||(attachmentStore=new AttachmentStore(path.join(app.getPath('userData'),'attachments')));
const mainSender=e=>mainWindow&&!mainWindow.isDestroyed()&&e.sender===mainWindow.webContents;
ipcMain.handle('profile:pick',async(e)=>{
  if(!mainSender(e))return {ok:false,error:'Pemanggil tidak diizinkan.'};
  try{
    const result=await dialog.showOpenDialog(mainWindow,{title:'Pilih foto profil',properties:['openFile'],filters:[{name:'Foto (JPG, PNG)',extensions:['jpg','jpeg','png']}]});
    if(result.canceled||!result.filePaths.length)return {ok:true,canceled:true};
    return {ok:true,photo:await require('electron').native('photo',{path:result.filePaths[0]})};
  }catch(err){return {ok:false,error:String(err.message||err)};}
});
ipcMain.handle('attachment:pick',async(e)=>{
  if(!mainSender(e))return {ok:false,error:'Pemanggil tidak diizinkan.'};
  try{
    const result=await dialog.showOpenDialog(mainWindow,{title:'Pilih lampiran (maks. 50 MB/file)',properties:['openFile','multiSelections']});
    if(result.canceled)return {ok:true,files:[]};
    return {ok:true,files:await getAttachments().import(result.filePaths)};
  }catch(err){return {ok:false,error:String(err.message||err)};}
});
ipcMain.handle('attachment:drop',async(e,paths)=>{
  if(!mainSender(e))return {ok:false,error:'Pemanggil tidak diizinkan.'};
  try{return {ok:true,files:await getAttachments().import(paths)};}catch(err){return {ok:false,error:String(err.message||err)};}
});
ipcMain.handle('attachment:save',async(e,id)=>{
  if(!mainSender(e))return {ok:false,error:'Pemanggil tidak diizinkan.'};
  try{
    const [file]=getAttachments().resolve([id]);
    const result=await dialog.showSaveDialog(mainWindow,{title:'Simpan lampiran',defaultPath:path.join(app.getPath('downloads'),file.name)});
    if(result.canceled)return {ok:true,canceled:true};
    if(path.resolve(result.filePath)!==path.resolve(file.path))await fs.promises.copyFile(file.path,result.filePath);
    return {ok:true};
  }catch(err){return {ok:false,error:String(err.message||err)};}
});

ipcMain.handle('artifact:open',async(e,id)=>{
  if(!mainSender(e))return {ok:false,error:'Pemanggil tidak diizinkan.'};
  try{const item=getAttachments().artifact(id);await getBrowserManager().openArtifact(item.memberId,item.url);return {ok:true};}catch(err){return {ok:false,error:String(err.message||err)};}
});
let browserManager = null;
let supervisor = null;
let idleTimer;
const memberMeta = new Map();
const busy = new Set();
const {MemberQueue}=require('./gateway/member-queue');
const {mediaRequested}=require('./gateway/chat-transport');
const sendQueue=new MemberQueue(8);
const loginTimers = new Map();
const lastRosters=new Map(),loginAttempts=new Map();
const memberIdOf=m=>/^[a-z0-9-]{1,100}$/.test(String(m?.accountId||''))?m.accountId:String(m?.name||'').toLowerCase().replace(/[^a-z0-9]+/g,'-');
const memberRoomOf=m=>m?.dmRoom||m?.name;
const serviceIdOf = m => String(m?.service || 'muse').toLowerCase();
function rememberMember(m) {
  const id = memberIdOf(m), previous = memberMeta.get(id) || {};
  const meta = {...previous,...m,id,service:serviceIdOf(m)};
  memberMeta.set(id,meta); return meta;
}
function getBrowserManager() {
  if (!browserManager) browserManager = new ElectronBrowserManager({conversationFile:path.join(app.getPath('userData'),'data','room-conversations.json')});
  return browserManager;
}
let nativeDms=null,nativeDmTimer=null,nativeDmPoll=null;
function getNativeDms(){
 if(!nativeDms){
  nativeDms=new NativeDmManager({native,file:path.join(app.getPath('userData'),'data','native-dm.json'),registry:getBrowserManager().registry,
    unified:true,contextFor:r=>projectDmContext(r.room),
    onTask:startNativeProject,
    onClaim:claimNativeThread,
    onContext:state=>{if(mainWindow&&!mainWindow.isDestroyed())mainWindow.webContents.send('dm:context-status',state);}
  });
  nativeDmTimer=setInterval(()=>nativeDms.tick().catch(()=>{}),5000);nativeDmTimer.unref?.();
  nativeDmPoll=setInterval(()=>nativeDms.pollActive(),500);nativeDmPoll.unref?.();
 }
 return nativeDms;
}
ipcMain.handle('member:dm-view',async(e,p)=>{
 if(!mainSender(e))return {ok:false,error:'Tidak diizinkan.'};
 try{
  if(!p?.member)return await getNativeDms().setView(null);
  const m=rememberMember(p.member),room=roomName(p.room);
  if(isGroupRoom(room)||room!==memberRoomOf(m)||!p.member.connected)throw Error('DM bukan ruang akun terhubung ini.');
  return await getNativeDms().setView({id:m.id,service:m.service,room,rect:p.rect,projectMode:p.projectMode});
 }catch(err){return {ok:false,error:String(err.message||err)};}
});
ipcMain.handle('member:dm-send',async(e,p)=>{
 if(!mainSender(e))return {ok:false,error:'Tidak diizinkan.'};
 try{const m=rememberMember(p.member),room=roomName(p.room);if(isGroupRoom(room)||room!==memberRoomOf(m)||!p.member.connected)throw Error('DM bukan ruang akun terhubung ini.');return await getNativeDms().sendProjectInput(m.id,room,p.text);}
 catch(err){return {ok:false,error:String(err.message||err)};}
});
ipcMain.handle('member:dm-context',async(e,p)=>{
 if(!mainSender(e))return {ok:false,error:'Tidak diizinkan.'};
 try{const m=rememberMember(p.member),room=roomName(p.room);if(isGroupRoom(room)||memberRoomOf(m)!==room)throw Error('Ruang DM tidak valid.');return p.claimToken?await getNativeDms().claimCurrent(m.id,room,p.claimToken):getNativeDms().requestContext(m.id,room);}
 catch(err){return {ok:false,error:String(err.message||err)};}
});
function claimNativeThread(rec,before,permission={}){
 const m=memberMeta.get(rec.id),manager=getBrowserManager(),key=rec.id+'|'+chatScope(rec.room),url=conversationUrl(rec.service,before.pageKey);
 if(!m||m.service!==rec.service||memberRoomOf(m)!==rec.room||isGroupRoom(rec.room)||!url||!m.connected)throw Error('Identitas akun DM tidak cocok.');
 const owners=manager.registry.foreignOwners(rec.service,url,key);if(!owners.length)return false;
 const grantFile=path.join(app.getPath('userData'),'data','native-dm-claim-grant.json');let grant=null;
 if(permission.automatic){try{grant=JSON.parse(fs.readFileSync(grantFile,'utf8'));}catch{return false;}if(grant?.id!==rec.id||grant.room!==rec.room||grant.service!==rec.service||grant.usedAt||Date.now()>grant.expiresAt||!permission.request)return false;}
 // Never detach a live background window, an active worker or any pending send.
 if(busy.has(rec.id)||sendQueue.has(rec.id)||manager.busy.has(rec.id)||loginTimers.has(rec.id)||starting.size||[...works.values()].some(w=>w.running&&w.job?.members?.some(x=>memberIdOf(x)===rec.id))||[...owners,key].some(k=>manager.windows.has(k)||manager.transportStates.get(k)?.uncertain||manager.transportStates.get(k)?.draftPending))throw Object.assign(Error('Ada pekerjaan atau browser ruang lama yang masih aktif. Selesaikan dahulu; draf tidak dikirim.'),{code:'CLAIM_BUSY'});
 const mark=fingerprint(before);if(!mark)throw Error('Riwayat percakapan belum dapat diverifikasi.');
 if(permission.automatic){const tmp=grantFile+'.tmp';fs.writeFileSync(tmp,JSON.stringify({...grant,usedAt:Date.now()},null,2));fs.renameSync(tmp,grantFile);}
 const ok=manager.registry.reassignNative(key,rec.service,url,mark);
 if(ok)global.__kantorLog?.('native-room '+rec.service+' reassigned retired scope count='+owners.length);
 return ok;
}
async function startNativeProject(rec,intent,expectedRoot){
 const room=roomName(rec.room),m=memberMeta.get(rec.id);
 if(!m||isGroupRoom(room)||memberRoomOf(m)!==room||m.connected!==true)throw Error('DM akun tidak terverifikasi.');
 return startRoomProject(room,intent,expectedRoot,[m],true);
}
async function startRoomProject(room,intent,expectedRoot,members,solo){
 const root=mustRoot(room);if(path.relative(root,expectedRoot)!=='')throw Error('Folder proyek telah berubah.');
 if(solo===isGroupRoom(room))throw Error('Jenis ruang tidak cocok.');
 const key=roomKey(room),engine=getWork(room);
 if(starting.has(key)||terminals.has(key)||manualOps.has(key)||engine.running)throw Error('Ruang masih bekerja. Tunggu pekerjaan aktif selesai.');
 if(intent.kind==='resume'){
  if(!['blocked','paused'].includes(engine.job?.status))throw Error('Tidak ada tugas tertunda.');
  assertPort(room,engine.job.url);engine.resume(root);return {message:'Tugas lokal dilanjutkan.',jobId:engine.job?.id};
 }
 if(intent.kind!=='work')throw Error('Jenis instruksi tidak valid.');
 if(engine.job?.status==='paused')throw Error('Lanjutkan atau batalkan tugas yang dijeda terlebih dahulu.');
 // Existing blocked task remains archived before an explicit new user request.
 if(engine.job?.status==='blocked'&&fs.existsSync(engine.file))fs.copyFileSync(engine.file,engine.file+'.history-'+engine.job.id+'-'+Date.now());
 const url=intent.url?loopback(intent.url):'';assertPort(room,url);starting.set(key,portOf(url));
 try{
  await engine.start({root,task:intent.task,members:scopeRoster({members},room),mode:intent.mode,solo,commit:false,url,preview:intent.preview||''});
  return {message:'Instruksi diteruskan ke proyek lokal: '+path.basename(root)+'. Lokasi: '+root+'. Pantau progres pada Proyek.',jobId:engine.job?.id};
 }finally{starting.delete(key);}
}
function projectDmContext(room){
 const root=rootFor(room);if(!root)return null;
 const j=getWork(room).status(),job=j?.root&&path.relative(root,j.root)===''?j:null;
 const {buildContext}=require('./gateway/dm-project-context');
 return buildContext(root,job);
}
function publish(thread,entry) {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('chat:reply',{thread,reply:entry});
}
function typing(thread,name,stage='ready',jobId=null) {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('chat:typing',{thread,name,stage,jobId});
}
global.__kantorLog = line => {
  try { fs.appendFileSync(path.join(app.getPath('userData'),'detect.log'),new Date().toISOString()+' '+line+'\n'); } catch (_) {}
};
function getSupervisor() {
  if (!supervisor) {
    supervisor = new Supervisor({
      file:path.join(app.getPath('userData'),'data','task-watch-rooms.json'),
      isBusy:key=>{const id=key.split('|')[0];return sendQueue.has(id)||busy.has(id);},
      onNudge:async(id,_task,_count,message)=>{
        const target=_task.context?.member,thread=_task.context?.thread;
        if(!target||typeof thread!=='string')return;
        const memberId=memberIdOf(target);
        if(id!==lane(memberId,thread)||sendQueue.has(memberId)||busy.has(memberId)||(!isGroupRoom(thread)&&memberRoomOf(target)!==thread))return;
        const result=await sendQueued(target,message,thread,true);
        if(result.ok&&isGroupRoom(thread))await relay([result],lastRosters.get(thread)||[],thread,[]);
      },
    });
    supervisor.start();
    idleTimer=setInterval(()=>getBrowserManager().sleepIdle(30*60*1000),60000);
    idleTimer.unref?.();
  }
  return supervisor;
}
// Restrict detection to explicit model-picker buttons; do not click arbitrary UI.
// Model and reasoning are controlled in the native provider UI.
ipcMain.handle('member:open-hp', async(e,member)=>{
  if(!mainSender(e))return {ok:false,error:'Tidak diizinkan.'};
  const meta=rememberMember(member||{}), id=meta.id, login=member.action!=='open';
  const token=randomUUID();loginAttempts.set(id,token);
  clearInterval(loginTimers.get(id));loginTimers.delete(id);
  try {
    const session=await getBrowserManager().ensureBrowser(id,meta.service,{visible:true,action:login?"login":"open"});
    const adapter=createAdapter(meta.service);
    let loginUnknown=false;
    let loggedIn;
    if(meta.service==='muse'){
      const status=await adapter.loginStatus(session);
      loggedIn=status==='connected';loginUnknown=status==='unknown';
    }else loggedIn=await adapter.isLoggedIn(session);
    let det={selected:'',options:[]};
    const current=()=>loginAttempts.get(id)===token;
    if(loggedIn) {
      // Login verification does not open or inspect model menus.
      if(login&&current()){await getBrowserManager().hideWindow(id);await mainWindow?.focus();}
    } else if(login&&current()) {
      const started=Date.now();let checking=false;
      const timer=setInterval(async()=>{
        if(!current()||Date.now()-started>10*60*1000){clearInterval(timer);if(loginTimers.get(id)===timer)loginTimers.delete(id);return;}
        if(checking||busy.has(id))return;checking=true;
        try{
          if(await adapter.isLoggedIn(session)&&current()){
            clearInterval(timer);if(loginTimers.get(id)===timer)loginTimers.delete(id);
            const found={selected:'',options:[]};
            if(!current())return;
            await getBrowserManager().hideWindow(id);
            if(mainWindow&&!mainWindow.isDestroyed()&&current()){
              mainWindow.webContents.send('member:logged-in',{name:meta.name,accountId:id,model:found.selected,models:found.options});
              mainWindow.focus();
            }
          }
        }catch(_){/* Navigation and OAuth may temporarily interrupt CDP; keep monitoring. */}
        finally{checking=false;}
      },3000);loginTimers.set(id,timer);
    }
    return {ok:true,loggedIn,loginUnknown,model:det.selected,models:det.options};
  }catch(err){return {ok:false,error:String(err.message||err)};}
});
ipcMain.handle('member:sleep',async(_event,member)=>{
  const id=memberIdOf(member);
  const ok=!sendQueue.has(id)&&getBrowserManager().sleepBrowser(id);
  return {ok,error:ok?undefined:'Anggota sedang bekerja.'};
});
ipcMain.handle('member:status',async()=>({ok:true,accounts:getBrowserManager().status()}));
ipcMain.handle('member:usage',async(e,m)=>{
 if(!mainSender(e))return {status:'error',rows:[]};
 const id=memberIdOf(m),service=serviceIdOf(m);
 if(!m?.connected)return {status:'login',rows:[]};
 if(busy.has(id)||sendQueue.has(id)||loginTimers.has(id))return {status:'busy',rows:[]};
 try{return {...await quotaReader.read(id,service),checkedAt:Date.now()};}
 catch{return {status:'error',rows:[],checkedAt:Date.now()};}
});

async function sendQueued(target,text,thread,fromSupervisor=false,fileIds=[],workspace=false){
  const id=memberIdOf(target),jobId=randomUUID();
  try{
    return await sendQueue.enqueue(id,async()=>{
      typing(thread,target.name,!workspace&&mediaRequested(text)?'media':'generating',jobId);
      const reply=await sendOne(target,text,thread,fromSupervisor,fileIds,workspace,jobId);
      if(!workspace||!reply.ok)publish(thread,reply);else typing(thread,target.name,'done',jobId);
      return reply;
    },()=>typing(thread,target.name,'queued',jobId));
  }catch(err){
    const reply={id:jobId,jobId,name:target.name,ok:false,code:err.code||'ERROR',error:String(err.message||err)};
    publish(thread,reply);return reply;
  }
}
async function sendOne(target, text, thread, fromSupervisor=false, fileIds=[], workspace=false,jobId=randomUUID()) {
  const meta=rememberMember(target),id=meta.id,watchKey=lane(id,thread);
  const entry={id:jobId,jobId,name:meta.name};
  if(busy.has(id)) return {...entry,ok:false,code:'BUSY',error:'Anggota sedang menangani pesan lain.'};
  busy.add(id);
  const manager=getBrowserManager();manager.markBusy(id,true);
  const isMedia=!workspace&&mediaRequested(text);
  let confirmed=false,session,adapter,sent;
  try {
    session=await manager.ensureBrowser(id,meta.service,{scope:workspace||chatScope(thread),label:thread==='global'?'Grup Kantor':thread});
    adapter=createAdapter(meta.service);
    let ready=await adapter.waitForReady(session,{timeoutMs:60000});
    const group=isGroupRoom(thread),groupContext=require('./gateway/group-context');
    const dm=()=>getNativeDms().saved[id]?.url||null;
    ready=group?await groupContext.prepareGroupContext(session,adapter,ready,{dm,log:global.__kantorLog}):await ensureContext(session,adapter,ready,{recoverMapped:true});
    // Do not rotate chat or change models while a manual draft, attachment or
    // uncertain previous send is present.
    const safeSettings=!String(ready.composerText||'').trim()&&!ready.pendingAttachment&&!session.transportState?.uncertain;
    // The service controls model and reasoning selection.
    if(safeSettings&&await adapter.isContextNearFull(session))await adapter.rotateChat(session,'Kamu '+target.name+', peran '+(target.role||'')+'.');
    if(group){const latest=await adapter.readReply(session);groupContext.assertGroupBaseline(session,latest,dm);}
    const files=getAttachments().resolve(fileIds);
    let lateReply=null;
    try{
      const selected=rootFor(thread); let message=(!workspace&&selected)?('[Konteks SYNERA] Folder proyek ruang ini: '+selected+'. Akses file/perintah nyata dikerjakan melalui mesin agent lokal SYNERA. Jangan mengklaim tindakan lokal tanpa hasil alat terverifikasi.\n\n'+String(text).trim()):String(text).trim();
      if(group&&!workspace){const roster=lastRosters.get(thread)||[];const colleagues=roster.filter(m=>m.id!==id).map(m=>m.name+(m.role?' ('+m.role+')':'')).join(', ');message='[Grup SYNERA: kamu '+meta.name+' ('+(meta.role||'anggota')+'). Anggota lain: '+(colleagues||'-')+'. Gunakan @Nama hanya bila meminta anggota tersebut merespons atau mengerjakan tugas. Jangan menyebut diri sendiri atau memulai relay tanpa kebutuhan.]\n\n'+message;}
      sent=await adapter.sendMessage(session,message,{attachments:files,readyTimeoutMs:60000,sendButtonTimeoutMs:30000,confirmTimeoutMs:90000,...(group?{verifyBeforeFill:before=>groupContext.assertGroupBaseline(session,before,dm)}:{})});
      confirmed=true;
    }catch(e){
      if(e.code!=='SEND_UNCONFIRMED'||!e.before)throw e;
      // The send may have succeeded slowly. Observe the same turn only; never
      // send it a second time. Media creation can take much longer.
      typing(thread,meta.name,isMedia?'media':'generating',jobId);
      const recovered=await adapter.waitForReply(session,{baseline:e.before,prompt:e.prompt,media:isMedia,timeoutMs:isMedia?5*60*1000:90*1000});
      if(!recovered.ok)throw e;
      lateReply=recovered;sent={before:e.before,prompt:e.prompt};confirmed=true;
      if(session.transportState)session.transportState.uncertain=null;
      global.__kantorLog('chat '+meta.service+' late_confirmation=ok');
    }
    const sup=getSupervisor();
    // Do not ask an image/video generator to repeat a completed expensive job.
    if(isMedia&&!workspace) sup.clear(watchKey);
    else if(!workspace&&!fromSupervisor) sup.noteTaskSent(watchKey,sent.prompt,false,{thread,member:{accountId:meta.id,dmRoom:memberRoomOf(meta),name:meta.name,role:meta.role,service:meta.service,model:meta.model,models:meta.models,reasoning:meta.reasoning}});
    typing(thread,meta.name,isMedia?'media':'generating',jobId);
    const reply=lateReply||await adapter.waitForReply(session,{baseline:sent.before,prompt:sent.prompt,media:isMedia,timeoutMs:(isMedia?20:10)*60*1000});
    if(!reply.ok) {
      if(!workspace)sup.clear(watchKey);
      if(!reply.stopped&&session.transportState)session.transportState.uncertain={before:sent.before,prompt:sent.prompt};
      throw Object.assign(new Error(reply.stopped?'Respons dihentikan di browser.':(reply.unverifiedIdle?'Muse sudah berhenti memproses, tetapi balasan baru belum dapat dibaca. Buka percakapan layanan; pesan tidak dikirim ulang.':'Balasan baru belum terverifikasi dalam batas waktu. Periksa akun; aplikasi tidak akan mengirim ulang otomatis.')),{code:reply.stopped?'STOPPED':'REPLY_TIMEOUT'});
    }
    if(session.transportState)session.transportState.uncertain=null;
    if(!workspace&&(isMedia||(reply.media||[]).length||(reply.images||[]).length))sup.clear(watchKey);
    else if(!workspace) sup.noteReply(watchKey,reply.text||'');
    if(group&&groupContext.protectedRoute(session.roomContext,await adapter.readReply(session),dm))throw Object.assign(Error('Balasan berada di ruang lain; tidak diteruskan.'),{code:'CONTEXT_MISMATCH'});
    await recordContext(session,adapter);
    global.__kantorLog('chat '+meta.service+' result=ok chars='+String(reply.text||'').length+' images='+(reply.images||[]).length);
    const descriptors=reply.media?.length?reply.media:(reply.images||[]).map((url,i)=>({url,kind:'image',name:'gambar-'+(i+1)+'.png'}));
    if(descriptors.length)typing(thread,meta.name,isMedia?'media':'generating',jobId);
    const captured=await getAttachments().capture(session,descriptors);
    if(reply.mediaMissing)captured.warnings.push('Video belum tersedia untuk diunduh dari Muse. Periksa HP Soukle; pesan tidak dikirim ulang otomatis.');
    if(reply.unsupportedMedia)captured.warnings.push('Tautan file khusus layanan belum dapat diunduh otomatis. Buka HP anggota untuk mengunduh file asli.');
    return {...entry,ok:true,text:reply.text||'',files:captured.files,warnings:captured.warnings,images:[]};
  } catch(err) {
    // Never let the supervisor retry a failure that is awaiting user or provider confirmation.
    if(!workspace&&supervisor&&(confirmed||['CONTEXT_MISMATCH','UNSENT_DRAFT','UNSENT_ATTACHMENT','LOGIN_REQUIRED','COMPOSER_NOT_FOUND','SEND_UNCONFIRMED','SEND_BUTTON_NOT_FOUND','COMPOSER_CHANGED','GENERATING','REPLY_TIMEOUT'].includes(err.code)))supervisor.clear(watchKey);
    global.__kantorLog('chat '+meta.service+' result=error code='+(err.code||'ERROR'));
    return {...entry,ok:false,code:err.code||'ERROR',needsLogin:err.code==='LOGIN_REQUIRED'||(err.code==='COMPOSER_NOT_FOUND'&&meta.service!=='muse'),error:String(err.message||err)};
  } finally {busy.delete(id);manager.markBusy(id,false);}
}
const escapeRegex = s=>String(s).replace(/[.*+?^$\{\}()|[\]\\]/g,'\\$&');
function explicitTargets(text, roster, sender) { return explicitUserTargets(text,roster,sender); }
async function relay(frontier,roster,thread,allReplies) {
  if(!isGroupRoom(thread))return; // A DM never relays to other members.
  const seenEdges=new Set();
  for(let hop=0;hop<5&&frontier.length&&seenEdges.size<12;hop++){
    const jobs=planRelayWave(frontier,roster,seenEdges,12);
    if(!jobs.length)break;
    const next=[];
    global.__kantorLog('relay hop='+String(hop+1)+' recipients='+jobs.map(j=>j.dest.name).join(',')+' edges='+seenEdges.size);
    await Promise.all(jobs.map(async job=>{
      const messages=job.messages.map(m=>'Pesan dari '+m.sender+' untuk '+job.dest.name+':\n'+m.text).join('\n\n');
      const prompt=messages+'\n\n[Aturan Kantor AI: Bila benar-benar ingin mengirim pesan kepada anggota lain, gunakan @Nama. Nama yang hanya menjadi referensi tidak perlu diberi @.]';
      const fileMap=new Map();
      for(const msg of job.messages)for(const file of (isGroupRoom(thread)?msg.files||[]:[]))if(file.kind!=='artifact'&&!fileMap.has(file.id))fileMap.set(file.id,file);
      const selected=[];let bytes=0;
      for(const f of fileMap.values()){
        if(selected.length>=MAX_FILES||bytes+f.size>MAX_TOTAL)break;
        selected.push(f.id);bytes+=f.size;
      }
      if(selected.length<fileMap.size){
        const error={id:randomUUID(),name:job.dest.name,ok:false,code:'FILE_COUNT',error:'Lampiran relay melebihi batas; tidak diteruskan sebagian. Teruskan secara manual.'};
        allReplies.push(error);publish(thread,error);return;
      }
      const result=await sendQueued(job.dest,prompt,thread,false,selected);
      allReplies.push(result);
      if(result.ok)next.push(result);
    }));
    frontier=next;
  }
}
ipcMain.handle('chat:send',async(_event,payload)=>{
  if(!mainSender(_event))return {ok:false,error:'Pemanggil tidak diizinkan.',targets:[],replies:[]};
  const {text,thread='global',members=[],fileIds=[]}=payload||{};
  try{roomName(thread);}catch(e){return {ok:false,error:e.message,targets:[],replies:[]};}
  let files;
  try{files=getAttachments().resolve(fileIds);}catch(err){return {ok:false,error:String(err.message||err),targets:[],replies:[]};}
  const roster=Array.isArray(members)?members.filter(m=>m?.name).map(m=>({...m,id:memberIdOf(m)})):[];
  roster.forEach(rememberMember);if(isGroupRoom(thread))lastRosters.set(thread,roster);
  if(typeof text!=='string'||(!text.trim()&&!files.length)) return {ok:false,error:'Pesan kosong.',targets:[],replies:[]};
  let message=text.trim()||'Silakan periksa lampiran yang saya kirim.';
   const {localIntent}=require('./gateway/custom-chat-project');
   const root=rootFor(thread),group=isGroupRoom(thread);
   try{
     const choice=localIntent({text:message,root,roster,thread,group,files:files.length,media:mediaRequested(message)});
     if(choice?.kind==='context'){
       if(!root)return {ok:true,targets:[],replies:[{id:randomUUID(),name:'SYNERA',ok:true,text:'Belum ada folder proyek yang terhubung ke ruang ini. Pilih folder melalui Kerjakan proyek atau menu Proyek.'}]};
       mustRoot(thread);
       const c=projectDmContext(thread);
       if(c)message=c.message+'\n\nPertanyaan pemilik: '+text.trim();
     }else if(choice?.kind==='work'){
       const result=await startRoomProject(thread,choice.intent,choice.root,choice.selected,choice.solo);
       return {ok:true,targets:choice.selected.map(m=>m.name),replies:[{id:randomUUID(),name:'SYNERA',ok:true,text:result.message}]};
     }
   }catch(err){return {ok:false,error:String(err.message||err),targets:[],replies:[]};}
  let targets;
  if(!isGroupRoom(thread)) targets=roster.filter(m=>memberRoomOf(m)===thread);
  else {
    targets=require('./gateway/routing').groupTargets(text,roster);
  }
  if(!targets.length) return {ok:false,error:'Tidak ada penerima yang cocok. Periksa @nama anggota.',targets:[],replies:[]};
  const replies=[];
  await Promise.all(targets.map(async target=>{
    const entry=await sendQueued(target,message,thread,false,fileIds);
    replies.push(entry);
  }));
  if(isGroupRoom(thread))await relay(replies.slice(),roster,thread,replies);
  return {ok:replies.some(r=>r.ok),targets:targets.map(t=>t.name),replies};
});

const {WorkSupervisor}=require('./gateway/work-supervisor');
const {runAgent}=require('./gateway/muse-agent-engine');
const {loopback}=require('./gateway/workspace');
const works=new Map(),terminals=new Map(),starting=new Map(),terminalLogs=new Map(),manualOps=new Set();
function terminalEvent(room,text){const key=roomKey(room),old=terminalLogs.get(key)||'';terminalLogs.set(key,(old+String(text)).slice(-150000));if(mainWindow&&!mainWindow.isDestroyed())mainWindow.webContents.send('terminal:output',{room,text:String(text)});}
function workEvent(room,data){if(mainWindow&&!mainWindow.isDestroyed())mainWindow.webContents.send('work:status',{room,job:data});}
async function captureLocal(url,width,height){
  url=loopback(url);const data=await require('electron').native('preview',{url,width,height});
  const bytes=Buffer.from(data.data||'','base64');if(!bytes.length||bytes.length>50*1024*1024)throw Error('Screenshot QA tidak valid.');
  const tmp=await fs.promises.mkdtemp(path.join(app.getPath('temp'),'synera-review-'));
  try{const file=path.join(tmp,'localhost-'+width+'-'+Date.now()+'.png');await fs.promises.writeFile(file,bytes);return await getAttachments().import([file]);}
  finally{await fs.promises.rm(tmp,{recursive:true,force:true}).catch(()=>{});}
}
function getWork(room='global'){
 room=roomName(room);const key=roomKey(room);
 if(!works.has(key)){const engine=new WorkSupervisor({
  file:path.join(app.getPath('userData'),'data',room==='global'?'workspace-task.json':'workspace-task-'+key+'.json'),
  send:async(member,prompt,ids)=>sendQueued(member,prompt,room,true,ids,taskScope(room,engine.job.id)),
  planGroup:true,
  autoPublish:async(job,record)=>{
   if(!job.commitDone||!job.branch?.startsWith('kantor/'))throw Error('Commit tugas belum siap.');
   const remote=await currentRemote(job.root),host=getGitHost(),base=await host.defaultBranch(remote.provider,remote.owner,remote.repo);
   if(!base||base===job.branch)throw Error('Branch tujuan tidak valid.');
   if(!['pushed','pr','merged'].includes(job.publishStage)){
    const r=await runGit(['push','-u',host.pushUrlFor(remote.provider,remote.cloneUrl),'HEAD:'+job.branch],job.root);
    if(!r.ok)throw Error('Push gagal: '+redact(r.stderr));record('pushed');
   }
   if(!['pr','merged'].includes(job.publishStage)){
    let pr=await host.findPullRequest(remote.provider,remote.owner,remote.repo,job.branch);
    if(!pr)pr=await host.createPullRequest(remote.provider,{owner:remote.owner,repo:remote.repo,title:'SYNERA: '+job.task.slice(0,90),head:job.branch,base,body:'Tugas '+job.id+' sudah lulus review lokal.'});
    job.pullRequest=pr;record('pr');
   }
   if(job.autoMerge&&job.publishStage!=='merged'){
    if(!job.pullRequest?.number)throw Error('PR belum terverifikasi.');
    await host.mergePullRequest(remote.provider,{owner:remote.owner,repo:remote.repo,number:job.pullRequest.number,method:'merge'});record('merged');
   }
  },
  workerEngine:params=>runAgent({...params,send:prompt=>sendQueued(params.member,prompt,room,true,[],taskScope(room,engine.job.id))}),
  publish:(name,text,files)=>publish(room,{id:randomUUID(),name,ok:true,text,files,kind:'work-log'}),
  update:data=>workEvent(room,data),screenshot:captureLocal,
  terminal:(cmd,result)=>terminalEvent(room,'\n[AI] '+cmd+'\n'+(result.stdout||'')+'\n'+(result.stderr||'')+'\n')
 });works.set(key,engine);}
 return works.get(key);
}
async function hydrateRooms(){
 const group=getWork('global').status();if(group?.root&&!rootFor('global'))try{await getFolders().assign('global',group.root);}catch{}
 for(const v of getFolders().rooms.values())getWork(v.room);
}
function workHandler(channel,fn){ipcMain.handle(channel,async(e,payload)=>{if(!mainSender(e))return {ok:false,error:'Pemanggil tidak diizinkan.'};try{const p=payload||{},room=roomName(p.room);await hydrateRooms();const job=await fn(p,room);return {ok:true,room,job,root:rootFor(room)};}catch(err){return {ok:false,error:String(err.message||err)};}});}
function assertPort(room,url){
 const p=portOf(url);if(!p)return;
 const key=roomKey(room);
 for(const [k,w] of works)if(k!==key&&busyJob(w.status())&&portOf(w.job.url)===p)throw Error('Port localhost '+p+' sudah digunakan ruang lain. Pilih port berbeda.');
 for(const [k,v] of starting)if(k!==key&&v===p)throw Error('Port localhost '+p+' sedang disiapkan ruang lain.');
}
function scopeRoster(p,room){
 const roster=Array.isArray(p.members)?p.members.filter(m=>m?.name&&['muse','chatgpt','gemini','claude'].includes(String(m.service).toLowerCase())).map(m=>({accountId:memberIdOf(m),dmRoom:memberRoomOf(m),name:String(m.name).slice(0,100),role:String(m.role||'').slice(0,100),service:String(m.service).toLowerCase(),model:m.model,models:m.models,reasoning:m.reasoning})):[];
 if(new Set(roster.map(memberIdOf)).size!==roster.length)throw Error('Nama anggota harus unik.');
 if(isGroupRoom(room))return roster;const dm=roster.filter(m=>memberRoomOf(m)===room);if(dm.length!==1)throw Error('Pilih akun anggota DM yang sudah terhubung.');return dm;
}
// Metadata edits never erase account storage or project files.
function assertOfficeIdle(){
 if(busy.size||sendQueue.lanes.size||starting.size||manualOps.size)throw Error('Tunggu anggota menyelesaikan proses yang sedang berjalan.');
}
function assertRoomIdle(room){
 const key=roomKey(room);if(busyJob(getWork(room).status())||terminals.has(key)||starting.has(key)||manualOps.has(key))throw Error('Selesaikan atau batalkan tugas/terminal ruang ini terlebih dahulu.');
}
function clearRoomWatch(room){
 const sup=getSupervisor();for(const key of [...sup.tasks.keys()])if(key.endsWith('|'+roomKey(room)))sup.clear(key);
 lastRosters.delete(room);
}
function archiveRoom(room){
 const key=roomKey(room),engine=getWork(room);
 const file=engine.file;if(file&&fs.existsSync(file))fs.renameSync(file,file+'.removed-'+randomUUID());
 getFolders().remove(room);works.delete(key);terminalLogs.delete(key);clearRoomWatch(room);
}
ipcMain.handle('office:group-change',async(e,p)=>{
 if(!mainSender(e))return {ok:false,error:'Tidak diizinkan.'};
 try{const room=roomName(p.room);if(!isGroupRoom(room))throw Error('Grup tidak valid.');
  await hydrateRooms();assertOfficeIdle();assertRoomIdle(room);
  if(p.remove)archiveRoom(room);else if(p.membersChanged)clearRoomWatch(room);
  return {ok:true};
 }catch(err){return {ok:false,error:String(err.message||err)};}
});
ipcMain.handle('office:member-change',async(e,p)=>{
 if(!mainSender(e))return {ok:false,error:'Tidak diizinkan.'};
 try{const m=p.member,id=memberIdOf(m),room=memberRoomOf(m);if(!id||!room||isGroupRoom(room))throw Error('Anggota tidak valid.');
  await hydrateRooms();assertOfficeIdle();assertRoomIdle(room);
  for(const w of works.values()){const j=w.status();if(busyJob(j)&&j.members?.some(x=>memberIdOf(x)===id))throw Error('Anggota masih memiliki tugas proyek aktif. Selesaikan atau batalkan dahulu.');}
  if(p.remove&&!getBrowserManager().sleepBrowser(id))throw Error('Anggota memiliki draf atau pesan yang belum terkonfirmasi. Periksa akun sebelum menghapus.');
  // No stale watcher may send to a deleted/renamed account.
  const sup=getSupervisor();
  for(const key of [...sup.tasks.keys()])if(key.startsWith(id+'|'))sup.clear(key);
  for(const [rid,roster] of lastRosters)if(roster.some(x=>memberIdOf(x)===id))lastRosters.delete(rid);
  if(p.remove){if(nativeDms)await nativeDms.remove(id);quotaReader.cancel(id);loginAttempts.delete(id);clearInterval(loginTimers.get(id));loginTimers.delete(id);memberMeta.delete(id);archiveRoom(room);}
  return {ok:true};
 }catch(err){return {ok:false,error:String(err.message||err)};}
});
workHandler('work:status',(_p,room)=>getWork(room).status());
workHandler('work:start',async(p,room)=>{
 const key=roomKey(room);if(starting.has(key))throw Error('Ruang sedang memulai tugas.');if(terminals.has(key)||manualOps.has(key))throw Error('Hentikan terminal/operasi Git ruang ini sebelum kerja otomatis.');
 const root=mustRoot(room),url=p.url?loopback(p.url):'';assertPort(room,url);starting.set(key,portOf(url));
 try{return await getWork(room).start({root,task:p.task,members:scopeRoster(p,room),url,preview:p.preview,commit:p.commit,autoGit:p.autoGit,autoMerge:p.autoMerge,freeTerminal:p.freeTerminal,reviewer:p.reviewer,mode:p.mode||"auto",solo:!isGroupRoom(room)});}finally{starting.delete(key);}
});
workHandler('work:pause',(_p,room)=>getWork(room).pause());
workHandler('work:resume',(_p,room)=>{if(terminals.has(roomKey(room))||manualOps.has(roomKey(room)))throw Error('Hentikan terminal/operasi Git ruang ini dulu.');assertPort(room,getWork(room).job?.url);return getWork(room).resume(mustRoot(room));});
workHandler('work:cancel',(_p,room)=>getWork(room).abandon());
ipcMain.handle('terminal:status',(e,room='global')=>{if(!mainSender(e))return {ok:false};return {ok:true,room,text:terminalLogs.get(roomKey(room))||'',running:terminals.has(roomKey(room)),root:rootFor(room)};});
ipcMain.handle('terminal:start',async(e,cmd,room='global')=>{
 if(!mainSender(e))return {ok:false,error:'Tidak diizinkan.'};
 try{room=roomName(room);const key=roomKey(room),root=mustRoot(room);mutationGuard(room);
 if(terminals.has(key))throw Error('Terminal ruang ini masih berjalan.');
 if(typeof cmd!=='string'||!cmd.trim())throw Error('Perintah kosong.');
 const child=require('child_process').spawn(cmd,{shell:true,cwd:root,windowsHide:true,stdio:['pipe','pipe','pipe']});terminals.set(key,child);
 terminalEvent(room,'\n'+root+' > '+cmd+'\n');
 child.stdout.on('data',x=>terminalEvent(room,x.toString()));child.stderr.on('data',x=>terminalEvent(room,x.toString()));
 child.on('error',err=>{terminalEvent(room,'\nGagal: '+err.message+'\n');if(terminals.get(key)===child)terminals.delete(key);});
 child.on('close',code=>{terminalEvent(room,'\n[Proses selesai: '+code+']\n');if(terminals.get(key)===child)terminals.delete(key);});
 return {ok:true};}catch(err){return {ok:false,error:String(err.message||err)};}
});
function stopTerminal(room){const c=terminals.get(roomKey(room));if(!c?.pid)return;if(process.platform==='win32')execFile('taskkill.exe',['/PID',String(c.pid),'/T','/F'],{windowsHide:true},()=>{});else c.kill();}
ipcMain.handle('terminal:stop',(e,room='global')=>{if(!mainSender(e))return false;stopTerminal(room);return true;});
ipcMain.handle('terminal:stdin',(e,input,room='global')=>{if(!mainSender(e))return false;const c=terminals.get(roomKey(room));if(!c?.stdin?.writable)return false;c.stdin.write(String(input).slice(0,4096)+'\n');return true;});
ipcMain.handle('member:room-hp',async(e,p)=>{if(!mainSender(e))return {ok:false,error:'Tidak diizinkan.'};try{
 const room=roomName(p.room),m=rememberMember(p.member);if(!isGroupRoom(room)&&room!==memberRoomOf(m))throw Error('Anggota bukan pemilik ruang ini.');
 const job=getWork(room).job,scope=p.task&&job?.members.some(x=>x.name===m.name)?taskScope(room,job.id):chatScope(room);
 if(p.reset){if(sendQueue.has(m.id)||!getBrowserManager().reset(m.id,scope,m.service))throw Error('Anggota masih bekerja.');return {ok:true};}
 await getBrowserManager().ensureBrowser(m.id,m.service,{scope,visible:true,label:room==='global'?'Grup Kantor':room});return {ok:true};
 }catch(err){return {ok:false,error:String(err.message||err)};}});
app.on('before-quit',()=>{clearInterval(nativeDmTimer);clearInterval(nativeDmPoll);
 quotaReader.close();
  for(const w of works.values())w.stop();for(const c of terminals.values()){if(c.pid){if(process.platform==='win32')execFile('taskkill.exe',['/PID',String(c.pid),'/T','/F'],{windowsHide:true},()=>{});else c.kill();}}
  supervisor?.stop();clearInterval(idleTimer);
  for(const timer of loginTimers.values()) clearInterval(timer);
  browserManager?.shutdown();
});

// SYNERA Professional: real Git details + selected commit and branch actions.
ipcMain.handle('synera:git-details',async(e,room='global',file=null)=>{
 if(!mainSender(e))return {ok:false,error:'Tidak diizinkan.'};
 try{
  const root=mustRoot(room);
  let args=['diff','--no-ext-diff','--no-color','HEAD'];
  if(file!==null){if(typeof file!=='string'||file.length>2048||path.isAbsolute(file)||file.split(/[\\/]/).includes('..'))throw Error('Path Git tidak valid.');args=['--literal-pathspecs',...args,'--',file];}
  const [log,diff]=await Promise.all([runGit(['log','-12','--format=%h%x1f%s%x1f%an%x1f%ar'],root),runGit(args,root)]);
  return {ok:true,commits:log.ok?log.stdout.trim().split(/\r?\n/).filter(Boolean).map(line=>{const [h,s,n,a]=line.split('\x1f');return [h,s,n+' · '+a]}):[],diff:diff.ok?redact(diff.stdout).slice(0,7500):''};
 }catch(err){return {ok:false,error:err.message};}
});
ipcMain.handle('synera:git-switch',async(e,branch,room='global')=>{
 let locked=false;
 try{if(!mainSender(e))throw Error('Tidak diizinkan.');mutationGuard(room);if(terminals.has(roomKey(room)))throw Error('Hentikan terminal terlebih dahulu.');
 if(typeof branch!=='string'||branch.length>200||branch.startsWith('-')||!/^[A-Za-z0-9._/-]+$/.test(branch))throw Error('Nama branch tidak valid.');
 const root=mustRoot(room);manualOps.add(roomKey(room));locked=true;
 const check=await runGit(['check-ref-format','--branch',branch],root);if(!check.ok)throw Error('Nama branch tidak valid.');
 const res=await runGit(['switch',branch],root);return res.ok?{ok:true}:{ok:false,error:redact(res.stderr).slice(0,500)};
 }catch(err){return {ok:false,error:err.message};}finally{if(locked)manualOps.delete(roomKey(room));}
});
ipcMain.handle('synera:git-selected',async(e,msg,push,files,room='global')=>{
 let locked=false;
 try{if(!mainSender(e))throw Error('Tidak diizinkan.');mutationGuard(room);if(terminals.has(roomKey(room)))throw Error('Hentikan terminal terlebih dahulu.');
 if(typeof msg!=='string'||!msg.trim()||msg.length>500||!Array.isArray(files)||!files.length||files.length>1000)throw Error('Pesan commit dan daftar file tidak valid.');
 const root=mustRoot(room);manualOps.add(roomKey(room));locked=true;
 const status=await runGit(['status','--porcelain','-z'],root);if(!status.ok)throw Error('Tidak dapat membaca status Git.');
 const allowed=new Set(status.stdout.split('\0').filter(x=>x.length>3&&x[2]===' ').map(x=>x.slice(3)));
 const valid=[...new Set(files)];for(const f of valid){if(typeof f!=='string'||f.length>2048||path.isAbsolute(f)||f.split(/[\\/]/).includes('..')||!allowed.has(f))throw Error('File berubah atau nama file tidak didukung: '+String(f).slice(0,160));}
 let r=await runGit(['--literal-pathspecs','add','-A','--',...valid],root);if(r.ok)r=await runGit(['--literal-pathspecs','commit','--only','-m',msg,'--',...valid],root);if(r.ok&&push)r=await runGit(['push'],root);
 return r.ok?{ok:true}:{ok:false,error:redact(r.stderr||r.stdout).slice(0,500)};
 }catch(err){return {ok:false,error:err.message};}finally{if(locked)manualOps.delete(roomKey(room));}
});

ipcMain.handle('dev:health',async e=>{
 if(!mainSender(e))return {ok:false};
 const result={ok:true,engine:'node-compat',version:'0.2.0-dev',time:new Date().toISOString()};
 fs.writeFileSync(path.join(app.getPath('userData'),'frontend-health.json'),JSON.stringify(result,null,2));
 return result;
});
ipcMain.handle('dev:native-qa',async e=>{
 if(!mainSender(e))return {ok:false};
 return require('./native-qa')(require('electron').native,app.getPath('userData'));
});
ipcMain.handle('dev:renderer-report',async(e,report)=>{
 if(!mainSender(e))return {ok:false};
 fs.appendFileSync(path.join(app.getPath('userData'),'renderer-diagnostics.log'),JSON.stringify(report)+'\n');return {ok:true};
});