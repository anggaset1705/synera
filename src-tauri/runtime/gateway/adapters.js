'use strict';
const transport = require('./chat-transport');
/**
 * adapters.js — Adapter per layanan AI di atas sesi browser akun (CDP).
 *
 * Prinsip (keputusan bos 16 Des 2026):
 *  - Satu akun = satu browser profil tersendiri, login manual oleh
 *    pemiliknya; aplikasi tidak menyimpan password.
 *  - Muse TIDAK punya pilihan model/reasoning -> tidak ditampilkan.
 *    ChatGPT/Claude/Gemini punya -> pengaturan manual per anggota;
 *    otomatis hanya turun model saat kuota habis (tahap awal).
 *  - Semua layanan punya batas konteks -> rotateChat: ringkasan
 *    serah-terima, chat baru, tempel ringkasan + file ingatan.
 *
 * Session = { evaluate(expr) } dari browser-manager.js (CDP).
 * Selektor per layanan bersifat umum + fallback; bila layanan mengubah
 * tampilan, selektor di SELECTORS yang diperbarui. Semua method yang
 * tidak menemukan elemen melempar Error ber-kode 'NEEDS_LOGIN' bila
 * kotak ketik tidak ada (kemungkinan belum login), supaya UI bisa
 * jatuh ke simulasi + meminta pemilik login lewat Buka HP.
 */

const SERVICES = {
  muse: {
    id: 'muse', label: 'Muse', url: 'https://muse.ai',
    hasModelPicker: false, hasReasoningPicker: false,
    models: [], reasoningLevels: [],
  },
  chatgpt: {
    id: 'chatgpt', label: 'ChatGPT', url: 'https://chatgpt.com',
    hasModelPicker: true, hasReasoningPicker: true,
    models: [], reasoningLevels: ['rendah', 'sedang', 'tinggi'],
  },
  claude: {
    id: 'claude', label: 'Claude', url: 'https://claude.ai',
    hasModelPicker: true, hasReasoningPicker: true,
    models: [], reasoningLevels: ['rendah', 'sedang', 'tinggi'],
  },
  gemini: {
    id: 'gemini', label: 'Gemini', url: 'https://gemini.google.com',
    hasModelPicker: true, hasReasoningPicker: true,
    models: [], reasoningLevels: ['rendah', 'sedang', 'tinggi'],
  },
};

// Selektor umum per layanan; urutan = prioritas. Fallback generik di akhir.
const SELECTORS = {
  muse: {
    composer: ['textarea', '[contenteditable="true"]', '[role="textbox"]'],
    send: ['button[aria-label*="Send" i]', 'button[aria-label*="Kirim" i]', 'button[type="submit"]'],
    reply: ['[data-message-author="assistant"]', '.assistant-message', 'main [class*="message"]'],
    stop: ['button[aria-label*="Stop" i]', 'button[aria-label*="Berhenti" i]'],
    newChat: ['a[href="/"]', 'button[aria-label*="New" i]'],
  },
  chatgpt: {
    composer: ['#prompt-textarea', 'textarea', '[contenteditable="true"]'],
    send: ['button[data-testid="send-button"]', 'button[aria-label*="Send" i]'],
    reply: ['[data-message-author-role="assistant"]', 'article'],
    stop: ['button[data-testid="stop-button"]', 'button[aria-label*="Stop" i]'],
    newChat: ['a[href="/"]', 'button[aria-label*="New chat" i]'],
  },
  claude: {
    composer: ['[contenteditable="true"]', 'textarea', '[role="textbox"]'],
    send: ['button[aria-label*="Send" i]', 'button[type="submit"]'],
    reply: ['[data-testid="assistant-message"]', '.font-claude-message', 'main [class*="message"]'],
    stop: ['button[aria-label*="Stop" i]'],
    newChat: ['a[href="/new"]', 'button[aria-label*="New" i]'],
  },
  gemini: {
    composer: ['rich-textarea [contenteditable="true"]', '[contenteditable="true"]', 'textarea'],
    send: ['button[aria-label*="Send" i]', 'button[aria-label*="Kirim" i]', '.send-button'],
    reply: ['model-response', 'message-content', 'main [class*="response"]'],
    stop: ['button[aria-label*="Stop" i]', 'button[aria-label*="Berhenti" i]'],
    newChat: ['button[aria-label*="New chat" i]', 'a[href="/app"]'],
  },
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const q = (v) => JSON.stringify(v);

function needsLogin(serviceId) {
  const e = new Error('Kotak ketik ' + serviceId + ' tidak ditemukan — kemungkinan belum login. Buka HP anggota untuk login manual.');
  e.code = 'NEEDS_LOGIN';
  return e;
}

class BaseAdapter {
  constructor(serviceId) {
    const svc = SERVICES[serviceId];
    if (!svc) throw new Error('Layanan tidak dikenal: ' + serviceId);
    this.service = svc;
    this.sel = SELECTORS[serviceId];
  }

  settingsSchema() {
    return {
      model: this.service.hasModelPicker,
      reasoning: this.service.hasReasoningPicker,
    };
  }

  // Provider transport: verifikasi pengiriman, identitas balasan, dan timeout.
  async isLoggedIn(session) { return transport.isLoggedIn(this, session); }
  async waitForReady(session,opts={}) { return transport.waitForReady(this,session,opts); }
  async sendMessage(session, text, opts) { return transport.sendMessage(this, session, text, opts); }
  async clearAutomationDraft(session,saved){return transport.clearAutomationDraft(this,session,saved);}
  async clearContextDraft(session,saved){return transport.clearContextDraft(this,session,saved);}
  async clearArchivedGroupDraft(session,saved){return transport.clearArchivedGroupDraft(this,session,saved);}
  async isGenerating(session) { return !!(await transport.readReply(this, session)).generating; }
  async readReply(session) { return transport.readReply(this, session); }
  nativeQueueScript(token,enabled){return transport.nativeQueueScript(this,token,enabled);}
  async pollNativeQueue(session,token){return transport.pollNativeQueue(this,session,token);}
  async ackNativeQueue(session,request){return transport.ackNativeQueue(this,session,request);}
  async setProjectInputMode(session,active){return transport.setProjectInputMode(this,session,active);}
  async watchNativeInput(session,token,binding) { return transport.watchNativeInput(this,session,token,binding); }

  /**
   * Tangkap gambar balasan ukuran asli maks 3: klik gambar di balasan
   * terakhir untuk membuka viewer layanan, ambil img terbesar
   * (naturalWidth), tutup viewer. Bukan thumbnail chat.
   */
  async captureImages(session) {
    const count = await session.evaluate(`(() => {
      const sels = ${q(this.sel.reply)};
      let nodes = [];
      for (const s of sels) { nodes = [...document.querySelectorAll(s)]; if (nodes.length) break; }
      const last = nodes[nodes.length - 1];
      if (!last) return 0;
      const imgs = [...last.querySelectorAll('img')].slice(0, 3);
      window.__kantorImgs = imgs;
      return imgs.length;
    })()`).catch(() => 0);
    const out = [];
    for (let i = 0; i < Math.min(count, 3); i += 1) {
      await session.evaluate(`(() => {
        const img = (window.__kantorImgs || [])[${i}];
        if (img) (img.closest('button') || img).click();
        return !!img;
      })()`).catch(() => false);
      await sleep(900);
      const best = await session.evaluate(`(() => {
        const imgs = [...document.querySelectorAll('img')]
          .filter((x) => x.naturalWidth > 0)
          .sort((a, b) => b.naturalWidth * b.naturalHeight - a.naturalWidth * a.naturalHeight);
        const top = imgs[0];
        return top ? { src: top.currentSrc || top.src, width: top.naturalWidth, height: top.naturalHeight } : null;
      })()`).catch(() => null);
      if (best && best.src && !out.some((o) => o.src === best.src)) out.push(best);
      await session.evaluate(`(() => {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        const close = document.querySelector('button[aria-label*="Close" i], button[aria-label*="Tutup" i]');
        if (close) close.click();
        return true;
      })()`).catch(() => false);
      await sleep(400);
    }
    return out;
  }

  /**
   * Turbo auto-approve: kenali pasangan tombol tolak + izinkan,
   * klik yang terkuat dulu (Always/Selalu). Tombol pilihan biasa
   * tanpa pasangan tolak tidak diklik.
   */
  async approvePendingCard(session) {
    return !!(await session.evaluate(`(() => {
      const btns = [...document.querySelectorAll('button')];
      const label = (b) => (b.innerText || b.getAttribute('aria-label') || '').trim().toLowerCase();
const cont = btns.find((b) => label(b) === 'continue' || label(b) === 'lanjutkan');
      if (cont) { cont.click(); return true; }
      const deny = btns.find((b) => /^(deny|tolak|decline|reject)/.test(label(b)));
      if (!deny) return false;
      const allow = btns.filter((b) => /allow|izinkan|approve|setujui/.test(label(b)));
      if (!allow.length) return false;
      const always = allow.find((b) => /always|selalu/.test(label(b)));
      (always || allow[0]).click();
      return true;
    })()`).catch(() => false));
  }

  /**
   * Terapkan model + reasoning pilihan pemilik: buka pemilih model di
   * halaman, klik opsi yang namanya cocok. Best-effort; mengembalikan
   * true bila opsi ditemukan & diklik. Muse: tidak ada pilihan -> false.
   */
  async applyModelSettings(session, settings = {}) {
    if (!this.service.hasModelPicker || !settings.model) return false;
    const choose = async wanted => {
      const pause=ms=>new Promise(r=>setTimeout(r,ms));
      const visible=el=>el.getBoundingClientRect().width>0 && el.getBoundingClientRect().height>0;
      const picker=[...document.querySelectorAll('button,[role=button]')].find(b=>{
        if(!visible(b)) return false;
        const label=(b.getAttribute('aria-label')||'')+' '+(b.getAttribute('data-testid')||'');
        const text=(b.innerText||'').trim();
        return /model[- ]?(picker|selector|switcher)|select model|choose model|pilih model|model dropdown/i.test(label) ||
          (/menu|listbox/.test(b.getAttribute('aria-haspopup')||'') && /^(GPT|Claude|Gemini|Auto|Hydrogen|Neon|Carbon|Instant|Thinking|Think|Pro|Fast)\b/i.test(text)&&text.length<60);
      });
      if(!picker) return false;
      const norm=v=>String(v||'').replace(/\s+/g,' ').trim().toLowerCase();
      if(norm(picker.innerText)===norm(wanted)) return true;
      picker.click(); await pause(600);
      const matches=[...document.querySelectorAll('[role=menuitem],[role=menuitemradio],[role=option]')].filter(visible)
        .filter(el=>norm(el.innerText)===norm(wanted));
      if(matches.length===1){matches[0].click();return true;}
      picker.click();return false;
    };
    return !!(await session.evaluate('('+choose.toString()+')('+JSON.stringify(settings.model)+')').catch(()=>false));
  }

  /** Model cadangan saat kuota habis; daftar nyata dari akun pemilik. */
  fallbackModel(_currentModel) { return null; }

  /** Hanya percaya peringatan konteks yang tampil, bukan isi percakapan. */
  async isContextNearFull(session) {
    return !!(await session.evaluate("(() => { const nodes = [...document.querySelectorAll('[role=alert], [role=status], [aria-live=assertive]')]; return nodes.some(el => el.getBoundingClientRect().width > 0 && /context (window )?(is )?(nearly |almost )?full|chat is too long|conversation is too long|konteks.*penuh|chat.*terlalu panjang/i.test(el.innerText || '')); })()").catch(() => false));
  }

  /** Buka chat baru: klik tombol new chat, fallback navigasi ke URL layanan. */
  async openNewChat(session) {
    const clicked = await session.evaluate(`(() => {
      const sels = ${q(this.sel.newChat)};
      for (const s of sels) {
        const el = document.querySelector(s);
        if (el && el.offsetParent !== null) { el.click(); return true; }
      }
      return false;
    })()`).catch(() => false);
    if (!clicked && session.page) await session.page.navigate(this.service.url);
    await sleep(1200);
    return true;
  }

  /**
   * Serah-terima konteks: minta ringkasan, buka chat baru, tempel
   * ringkasan + ingatan sebagai pesan pertama.
   */
  async rotateChat(session, memoryText) {
    const request = 'Konteks chat ini mau penuh. Tulis ringkasan serah-terima singkat: tugasmu, progres, keputusan dan langkah berikutnya. Ringkasan saja.';
    const sent = await this.sendMessage(session, request,{readyTimeoutMs:60000});
    const summary = await this.waitForReply(session, { baseline: sent.before, prompt: sent.prompt });
    if (!summary.ok || !summary.text) throw new Error('Ringkasan serah-terima belum diterima.');
    const oldPage=(await this.readReply(session)).pageKey;
    await this.openNewChat(session);
    if(session.roomContext){
      const {blank,conversationUrl,contextError}=require('./conversations');
      await sleep(600);const next=await this.waitForReady(session,{timeoutMs:60000}),c=session.roomContext;
      if(!blank(next)||c.registry.foreign(c.service,next.pageKey,c.key)||(conversationUrl(c.service,oldPage)&&oldPage===next.pageKey))throw contextError('Rotasi chat baru tidak terverifikasi; ringkasan tidak dikirim.');
      c.registry.clear(c.key);c.lastMark=null;c.lastPage=next.pageKey;c.restored=false;
    }
    const handover = await this.sendMessage(session,
      'Kamu melanjutkan dari chat sebelumnya. Ingatan:\n' + String(memoryText || '') +
      '\nRingkasan serah-terima:\n' + summary.text +
      '\nKonfirmasi bahwa konteks diterima; jangan mulai tugas baru sampai pesan berikutnya.',{readyTimeoutMs:60000});
    const ready = await this.waitForReply(session, { baseline: handover.before, prompt: handover.prompt });
    if (!ready.ok) throw new Error('Chat baru belum mengonfirmasi serah-terima.');
    if(session.roomContext)await require('./conversations').recordContext(session,this);
    return summary.text;
  }

  /** Tunggu balasan baru; tidak menganggap respons parsial sebagai sukses. */
  async waitForReply(session, opts = {}) { return transport.waitForReply(this, session, opts); }
}

class MuseAdapter extends BaseAdapter {
  constructor() { super('muse'); }
  // A settings panel or temporarily loading composer is not a logout.
  async loginStatus(session,opts={}) {
    const pause=opts.wait||sleep;const tries=opts.tries??10;
    for(let i=0;i<tries;i++){
      const state=await this.readReply(session).catch(()=>null);
      if(state?.composer&&!state.authRequired)return 'connected';
      if(state?.authRequired)return 'login-required';
      if(i+1<tries)await pause(750);
    }
    return 'unknown';
  }
  async openNewChat(session) {
    // Muse now opens independent side chats from the header switcher, not
    // the Chat dock link (which returns to the existing main conversation).
    const click=async selector=>session.evaluate(`(()=>{const el=document.querySelector(${q(selector)});if(!el)return false;const r=el.getBoundingClientRect();if(!r.width||!r.height||el.disabled||el.getAttribute('aria-disabled')==='true'||getComputedStyle(el).visibility==='hidden')return false;el.click();return true;})()`).catch(()=>false);
    const picker='[data-testid="hatch-chat-switcher-trigger"]',compose='[data-testid="hatch-chat-compose"]';
    // First detect whether the switcher is already open.
    const exists=await session.evaluate(`(()=>{const e=document.querySelector(${q(compose)});if(!e)return false;const r=e.getBoundingClientRect();return r.width>0&&r.height>0})()`).catch(()=>false);
    if(!exists&&!await click(picker)){
      // A side-chat page may omit the top-level switcher. Return to the
      // known Chat dock page, then select New side chat; never send there.
      if(session.page?.navigate){await session.page.navigate(this.service.url);for(let i=0;i<16;i++){if(await click(picker))break;await sleep(500);}}
    }
    for(let i=0;i<16;i++){if(await click(compose)){await sleep(1200);return true;}await sleep(250);}
    throw Object.assign(Error('Tombol New side chat Muse belum tersedia. Tidak ada pesan yang dikirim.'),{code:'CONTEXT_MISMATCH'});
  }
}
class ChatGPTAdapter extends BaseAdapter { constructor() { super('chatgpt'); } }
class ClaudeAdapter extends BaseAdapter { constructor() { super('claude'); } }
class GeminiAdapter extends BaseAdapter { constructor() { super('gemini'); } }

function createAdapter(serviceId) {
  switch (String(serviceId || '').toLowerCase()) {
    case 'muse': return new MuseAdapter();
    case 'chatgpt': return new ChatGPTAdapter();
    case 'claude': return new ClaudeAdapter();
    case 'gemini': return new GeminiAdapter();
    default: throw new Error('Layanan tidak dikenal: ' + serviceId);
  }
}

module.exports = {
  SERVICES,
  SELECTORS,
  BaseAdapter,
  MuseAdapter,
  ChatGPTAdapter,
  ClaudeAdapter,
  GeminiAdapter,
  createAdapter,
};
