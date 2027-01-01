const fs = require('fs');
const path = require('path');
const QRCode = require('qrcode');
const { formatRupiah } = require('./allocator');

function findBrowserExecutable() {
  if (process.env.PUPPETEER_EXECUTABLE_PATH && fs.existsSync(process.env.PUPPETEER_EXECUTABLE_PATH)) {
    return process.env.PUPPETEER_EXECUTABLE_PATH;
  }
  const candidates = [
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/google-chrome',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

/**
 * Normalisasi nomor WhatsApp dari berbagai format input:
 * - 62822...
 * - +62 822-8212-3456
 * - +620822... / 620822... (salah ketik angka 0 setelah 62)
 * - 0062822...
 * - 0822-8212-3456 / 0822 82 12 34 56 / (0822) 82123456
 * - 82282123456 (tanpa 0 dan tanpa 62 di depan)
 * - https://wa.me/62822... atau 62822...@s.whatsapp.net / @c.us / @g.us
 */
function parseWaIdentifier(raw) {
  let cleaned = String(raw || '').trim();
  if (!cleaned) return null;

  const waLinkMatch = cleaned.match(/(?:wa\.me\/|phone=)([+\d\s\-().]+)/i);
  if (waLinkMatch && waLinkMatch[1]) {
    cleaned = waLinkMatch[1].trim();
  }

  if (cleaned.endsWith('@g.us')) {
    return { display: cleaned, digits: cleaned, chatId: cleaned, isGroup: true };
  }

  if (cleaned.endsWith('@c.us') || cleaned.endsWith('@s.whatsapp.net')) {
    cleaned = cleaned.replace(/@(c\.us|s\.whatsapp\.net)$/i, '');
  }

  let digits = cleaned.replace(/[^\d]/g, '');
  if (!digits) return null;

  if (digits.startsWith('0062')) {
    digits = `62${digits.slice(4)}`;
  } else if (digits.startsWith('00') && digits.length > 10) {
    digits = digits.slice(2);
  }

  if (digits.startsWith('620')) {
    digits = `62${digits.slice(3)}`;
  } else if (digits.startsWith('0')) {
    digits = `62${digits.slice(1)}`;
  } else if (digits.startsWith('8') && digits.length >= 9 && digits.length <= 13) {
    digits = `62${digits}`;
  }

  if (digits.length < 8 || digits.length > 16) {
    return null;
  }

  return {
    display: digits,
    digits,
    chatId: `${digits}@c.us`,
    isGroup: false,
  };
}

function normalizePhoneNumber(raw) {
  const parsed = parseWaIdentifier(raw);
  return parsed ? parsed.chatId : null;
}

function normalizePhoneDisplay(raw) {
  const parsed = parseWaIdentifier(raw);
  return parsed ? parsed.display : null;
}

function parseRecipientList(recipients) {
  const rawItems = Array.isArray(recipients)
    ? recipients
    : String(recipients || '')
        .split(/[,;\n|]+/)
        .map((s) => s.trim())
        .filter(Boolean);

  const seen = new Set();
  const parsed = [];
  for (const item of rawItems) {
    const info = parseWaIdentifier(item);
    if (!info || seen.has(info.chatId)) continue;
    seen.add(info.chatId);
    parsed.push(info);
  }
  return parsed;
}

function normalizeRecipientString(recipients) {
  return parseRecipientList(recipients)
    .map((r) => r.display)
    .join(', ');
}

/**
 * Menghitung jeda antrean & durasi simulasi mengetik yang menyerupai kecepatan
 * mengetik manusia normal di WhatsApp (~100 ms/huruf + jeda mikir awal & variasi alami).
 */
function calculateHumanTypingPlan(message, options = {}) {
  const text = String(message || '').trim();
  const charCount = text.length;

  const basePauseMs = options.basePauseMs ?? 800;
  const msPerChar = options.msPerChar ?? 100;
  const minTypingMs = options.minTypingMs ?? 1500;
  const maxTypingMs = options.maxTypingMs ?? 35000;
  const jitterRatio = options.disableJitter ? 1 : 0.88 + Math.random() * 0.24;

  const rawTyping = (basePauseMs + charCount * msPerChar) * jitterRatio;
  const typingDelayMs = Math.round(Math.min(maxTypingMs, Math.max(minTypingMs, rawTyping)));

  const minQueueDelayMs = options.minQueueDelayMs ?? 1200;
  const maxQueueDelayMs = options.maxQueueDelayMs ?? 2600;
  const queueDelayMs =
    options.queueDelayMs !== undefined
      ? Math.max(0, Math.round(options.queueDelayMs))
      : Math.round(minQueueDelayMs + Math.random() * Math.max(0, maxQueueDelayMs - minQueueDelayMs));

  return {
    charCount,
    typingDelayMs,
    queueDelayMs,
  };
}

function isWaConnectionError(err) {
  const msg = String(err?.message || err || '');
  return /disconnected|session closed|target closed|protocol error|navigation failed|execution context|not ready|browser has disconnected|wid|econn|connection closed/i.test(
    msg
  );
}

function buildAllocationMessage(template, { period, source, total, allocations }) {
  const grouped = new Map();
  for (const item of allocations) {
    const key = item.account_name || item.category_group || 'Kantong';
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key).push(item);
  }

  const lines = [];
  for (const [groupName, items] of grouped.entries()) {
    const groupSum = items.reduce((s, x) => s + Number(x.allocated_amount || 0), 0);
    lines.push(`*${groupName}* (${formatRupiah(groupSum)})`);
    for (const item of items) {
      lines.push(`  - ${item.code} ${item.name}: ${formatRupiah(item.allocated_amount)}`);
    }
    lines.push('');
  }

  const breakdown = lines.join('\n').trim();
  const baseTemplate =
    template ||
    '*LAPORAN ALOKASI KEUANGAN BULANAN*\nPeriode: {{period}}\nSumber: {{source}}\nTotal Masuk: *{{total}}*\n\n{{breakdown}}';

  return baseTemplate
    .replace(/\\n/g, '\n')
    .replace(/{{period}}/g, period)
    .replace(/{{source}}/g, source)
    .replace(/{{total}}/g, formatRupiah(total))
    .replace(/{{breakdown}}/g, breakdown);
}

function buildSaldoSummaryMessage(accounts, pockets) {
  const totalAll = pockets.reduce((s, p) => s + Number(p.current_balance || 0), 0);
  const lines = [
    '*RINGKASAN SALDO KEUANGAN KELUARGA*',
    `Total Semua Kantong: *${formatRupiah(totalAll)}*`,
    '',
  ];

  for (const acc of accounts) {
    const accPockets = pockets.filter((p) => Number(p.account_id) === Number(acc.id) && Number(p.is_active) === 1);
    const accSum = accPockets.reduce((s, p) => s + Number(p.current_balance || 0), 0);
    lines.push(`*${acc.name}* — ${formatRupiah(accSum)}`);
    for (const p of accPockets) {
      lines.push(`  • ${p.code} ${p.name}: ${formatRupiah(p.current_balance)}`);
    }
    lines.push('');
  }

  return lines.join('\n').trim();
}

class WhatsAppService {
  constructor(options = {}) {
    this.client = null;
    this.state = 'disconnected'; // disconnected | initializing | qr_ready | authenticated | ready | error
    this.qrRaw = null;
    this.qrDataUrl = null;
    this.connectedPhone = null;
    this.connectedName = null;
    this.lastError = null;
    this.updatedAt = new Date().toISOString();
    this.executablePath = findBrowserExecutable();

    this.getPool = typeof options.getPool === 'function' ? options.getPool : null;
    this.sleep = options.sleepFn || ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
    this.typingOptions = options.typingOptions || {};
    this._isProcessingQueue = false;
    this._activeQueueId = null;
    this._everConnected = false;
  }

  attachPool(poolOrGetter) {
    this.getPool = typeof poolOrGetter === 'function' ? poolOrGetter : () => poolOrGetter;
    const pool = this._resolvePool();
    if (!pool) return;

    if (this.isReady()) {
      this.onClientReadyFlush(pool).catch((err) => {
        console.warn('[WA Outbox] Gagal flush antrean awal:', err.message);
      });
    } else {
      pool
        .query(
          "UPDATE wa_outbox SET status = 'waiting_connection', last_error = ? WHERE status IN ('typing', 'sending')",
          ['Menunggu koneksi WhatsApp untuk melanjutkan pengiriman']
        )
        .catch(() => {});
    }
  }

  _resolvePool(poolOverride = null) {
    if (poolOverride) return poolOverride;
    if (typeof this.getPool === 'function') {
      try {
        return this.getPool();
      } catch (_) {
        return null;
      }
    }
    return null;
  }

  isReady() {
    return Boolean(this.client && this.state === 'ready');
  }

  getAuthPath() {
    return path.resolve(process.env.WA_AUTH_PATH || './.wwebjs_auth');
  }

  getCachePath() {
    return process.env.WA_CACHE_PATH
      ? path.resolve(process.env.WA_CACHE_PATH)
      : path.join(this.getAuthPath(), '.wwebjs_cache');
  }

  _pairedMarkerPath() {
    return path.join(this.getAuthPath(), '.wa_session_paired');
  }

  _pausedMarkerPath() {
    return path.join(this.getAuthPath(), '.wa_manual_paused');
  }

  hasManualPause() {
    try {
      return fs.existsSync(this._pausedMarkerPath());
    } catch (_) {
      return false;
    }
  }

  setManualPause(paused) {
    try {
      const marker = this._pausedMarkerPath();
      if (paused) {
        fs.mkdirSync(this.getAuthPath(), { recursive: true });
        fs.writeFileSync(marker, new Date().toISOString(), 'utf8');
      } else if (fs.existsSync(marker)) {
        fs.unlinkSync(marker);
      }
    } catch (_) {}
  }

  _markPairedOnDisk(paired) {
    try {
      const marker = this._pairedMarkerPath();
      if (paired) {
        fs.mkdirSync(this.getAuthPath(), { recursive: true });
        fs.writeFileSync(marker, new Date().toISOString(), 'utf8');
      } else if (fs.existsSync(marker)) {
        fs.unlinkSync(marker);
      }
    } catch (_) {}
  }

  cleanStaleChromiumLocks() {
    const authPath = this.getAuthPath();
    if (!fs.existsSync(authPath)) return;
    // Linux Chromium membuat SingletonLock/Socket/Cookie sebagai symlink mati (<hostname>-<pid>)
    // sehingga fs.existsSync() mengembalikan false; hapus langsung via readdir/lstatSync.
    const lockNames = new Set(['SingletonLock', 'SingletonSocket', 'SingletonCookie', 'DevToolsActivePort']);
    const walkAndClean = (dirPath, depth = 0) => {
      if (depth > 3) return;
      let entries = [];
      try {
        entries = fs.readdirSync(dirPath, { withFileTypes: true });
      } catch (_) {
        return;
      }
      for (const entry of entries) {
        const fullPath = path.join(dirPath, entry.name);
        if (lockNames.has(entry.name)) {
          try {
            fs.unlinkSync(fullPath);
          } catch (_) {}
          continue;
        }
        if (entry.isDirectory() && !entry.name.startsWith('.wwebjs_cache')) {
          walkAndClean(fullPath, depth + 1);
        }
      }
    };
    walkAndClean(authPath, 0);
  }

  hasSavedPairedSession() {
    const authPath = this.getAuthPath();
    try {
      if (fs.existsSync(this._pairedMarkerPath())) {
        return true;
      }
      if (!fs.existsSync(authPath)) {
        return false;
      }
      const entries = fs.readdirSync(authPath, { withFileTypes: true });
      for (const entry of entries) {
        if (!entry.isDirectory() || !entry.name.startsWith('session')) continue;
        const waIndexedDb = path.join(
          authPath,
          entry.name,
          'Default',
          'IndexedDB',
          'https_web.whatsapp.com_0.indexeddb.leveldb'
        );
        if (fs.existsSync(waIndexedDb)) {
          return true;
        }
      }
      return false;
    } catch (_) {
      return false;
    }
  }

  hasAuthSession() {
    if (this._everConnected || ['initializing', 'qr_ready', 'authenticated', 'ready'].includes(this.state)) {
      return true;
    }
    if (process.env.WA_AUTO_INIT === 'true') {
      return true;
    }
    return this.hasSavedPairedSession();
  }

  async _syncAutoInitSetting(enabled) {
    const pool = this._resolvePool();
    if (!pool) return;
    try {
      await pool.query('UPDATE wa_settings SET auto_init_on_start = ? WHERE id = 1', [enabled ? 1 : 0]);
    } catch (_) {}
  }

  async maybeAutoInitialize(poolOverride = null) {
    const rawAuto = String(process.env.WA_AUTO_INIT || '').trim().toLowerCase();
    if (['never', 'off', 'disabled', '0'].includes(rawAuto)) {
      return { started: false, reason: 'disabled_by_env' };
    }

    if (['initializing', 'qr_ready', 'authenticated', 'ready'].includes(this.state)) {
      return { started: false, reason: 'already_active' };
    }

    if (rawAuto === 'true') {
      await this.initialize({ isAutoResume: true });
      return { started: true, reason: 'env_auto_init' };
    }

    if (this.hasManualPause()) {
      return { started: false, reason: 'manual_paused' };
    }

    let dbAutoInit = 0;
    const pool = this._resolvePool(poolOverride);
    if (pool) {
      try {
        const [rows] = await pool.query('SELECT auto_init_on_start FROM wa_settings WHERE id = 1 LIMIT 1');
        dbAutoInit = Number(rows?.[0]?.auto_init_on_start || 0);
      } catch (_) {}
    }

    const hasPaired = this.hasSavedPairedSession();
    if (dbAutoInit === 1 || hasPaired) {
      console.log('[WA] Menemukan sesi WhatsApp tersimpan — menghubungkan ulang otomatis tanpa scan QR...');
      await this.initialize({ isAutoResume: true });
      return { started: true, reason: hasPaired ? 'saved_session' : 'db_auto_init' };
    }

    return { started: false, reason: 'no_saved_session' };
  }

  getStatus() {
    return {
      state: this.state,
      qrDataUrl: this.qrDataUrl,
      connectedPhone: this.connectedPhone,
      connectedName: this.connectedName,
      lastError: this.lastError,
      executablePath: this.executablePath,
      authPath: this.getAuthPath(),
      hasSavedSession: this.hasSavedPairedSession(),
      manualPaused: this.hasManualPause(),
      isProcessingQueue: this._isProcessingQueue,
      activeQueueId: this._activeQueueId,
      updatedAt: this.updatedAt,
    };
  }

  async initialize({ isAutoResume = false, retryOnLock = true } = {}) {
    if (['initializing', 'ready', 'qr_ready', 'authenticated'].includes(this.state)) {
      return this.getStatus();
    }

    if (!isAutoResume) {
      this.setManualPause(false);
    }

    this.state = 'initializing';
    this.lastError = null;
    this.qrDataUrl = null;
    this.updatedAt = new Date().toISOString();
    this.executablePath = findBrowserExecutable();

    try {
      const { Client, LocalAuth } = require('whatsapp-web.js');
      const authPath = this.getAuthPath();
      const cachePath = this.getCachePath();
      fs.mkdirSync(authPath, { recursive: true });
      fs.mkdirSync(cachePath, { recursive: true });
      this.cleanStaleChromiumLocks();

      const puppeteerConfig = {
        headless: process.env.WA_HEADLESS !== 'false',
        args: [
          '--no-sandbox',
          '--disable-setuid-sandbox',
          '--disable-dev-shm-usage',
          '--disable-accelerated-2d-canvas',
          '--no-first-run',
          '--no-zygote',
          '--disable-gpu',
        ],
      };
      if (this.executablePath) {
        puppeteerConfig.executablePath = this.executablePath;
      }

      const client = new Client({
        authStrategy: new LocalAuth({ dataPath: authPath }),
        webVersionCache: { type: 'local', path: cachePath },
        puppeteer: puppeteerConfig,
      });

      client.on('qr', async (qr) => {
        this.qrRaw = qr;
        this.state = 'qr_ready';
        this.updatedAt = new Date().toISOString();
        try {
          this.qrDataUrl = await QRCode.toDataURL(qr, { width: 280, margin: 2 });
        } catch (err) {
          this.lastError = err.message;
        }
      });

      client.on('authenticated', () => {
        this.state = 'authenticated';
        this.qrRaw = null;
        this.qrDataUrl = null;
        this.updatedAt = new Date().toISOString();
        this._markPairedOnDisk(true);
        this.setManualPause(false);
        this._syncAutoInitSetting(true);
      });

      client.on('ready', () => {
        this.state = 'ready';
        this._everConnected = true;
        this.qrRaw = null;
        this.qrDataUrl = null;
        this.lastError = null;
        this.connectedPhone = client.info?.wid?.user || null;
        this.connectedName = client.info?.pushname || 'WhatsApp Terhubung';
        this.updatedAt = new Date().toISOString();
        this._markPairedOnDisk(true);
        this.setManualPause(false);
        this._syncAutoInitSetting(true);

        // Otomatis kirim ulang semua pesan yang tersimpan di kantong saat WA terkoneksi ulang
        this.onClientReadyFlush().catch((err) => {
          console.warn('[WA Outbox] Gagal flush otomatis saat ready:', err.message);
        });
      });

      client.on('auth_failure', (msg) => {
        this.state = 'error';
        this.lastError = `Autentikasi gagal: ${msg}`;
        this.updatedAt = new Date().toISOString();
        this._markPairedOnDisk(false);
      });

      client.on('disconnected', (reason) => {
        this.state = 'disconnected';
        this.connectedPhone = null;
        this.connectedName = null;
        this.qrDataUrl = null;
        this.lastError = `Terputus: ${reason}`;
        this.client = null;
        this.updatedAt = new Date().toISOString();
      });

      this.client = client;
      client.initialize().catch(async (err) => {
        const msg = err?.message || 'Gagal memulai WhatsApp Web JS';
        try {
          await client.destroy();
        } catch (_) {}
        this.client = null;

        if (retryOnLock && /process_singleton|profile appears to be in use|Code: 21/i.test(msg)) {
          console.warn('[WA] Profil Chromium masih terkunci — membersihkan lock sisa container & mencoba ulang...');
          this.lastError = null;
          this.cleanStaleChromiumLocks();
          await this.sleep(1200);
          this.cleanStaleChromiumLocks();
          this.state = 'disconnected';
          this.initialize({ isAutoResume, retryOnLock: false }).catch(() => {});
          return;
        }

        this.state = 'error';
        this.lastError = msg;
        this.updatedAt = new Date().toISOString();
      });

      return this.getStatus();
    } catch (err) {
      this.state = 'error';
      this.lastError = err.message || 'Gagal memuat modul whatsapp-web.js';
      this.updatedAt = new Date().toISOString();
      return this.getStatus();
    }
  }

  async shutdownGracefully() {
    // Tutup browser Chromium dengan bersih saat server restart/redeploy agar sesi .wwebjs_auth tidak rusak
    try {
      if (this.client && typeof this.client.destroy === 'function') {
        await this.client.destroy();
      }
    } catch (_) {
      // Abaikan error saat shutdown
    } finally {
      this.client = null;
      this.state = 'disconnected';
      this.updatedAt = new Date().toISOString();
    }
  }

  async disconnect(clearAuth = false) {
    try {
      if (this.client) {
        if (clearAuth && typeof this.client.logout === 'function') {
          await this.client.logout();
        }
        await this.client.destroy();
      }
    } catch (err) {
      // Abaikan error saat destroy
    } finally {
      this.client = null;
      this.state = 'disconnected';
      this.qrRaw = null;
      this.qrDataUrl = null;
      this.connectedPhone = null;
      this.connectedName = null;
      this.updatedAt = new Date().toISOString();
      if (clearAuth) {
        this._markPairedOnDisk(false);
        this.setManualPause(false);
      } else {
        this.setManualPause(true);
      }
      await this._syncAutoInitSetting(false);
    }
    return this.getStatus();
  }

  async _waitInterruptibly(totalMs) {
    const stepMs = 1500;
    let remaining = Math.max(0, Number(totalMs || 0));
    while (remaining > 0) {
      if (!this.isReady()) return false;
      const chunk = Math.min(remaining, stepMs);
      await this.sleep(chunk);
      remaining -= chunk;
    }
    return this.isReady();
  }

  async _simulateHumanTyping(chat, totalTypingMs) {
    const refreshIntervalMs = 18000;
    let remaining = Math.max(0, Number(totalTypingMs || 0));
    let elapsedSinceRefresh = refreshIntervalMs; // picu sendStateTyping() langsung di awal

    while (remaining > 0) {
      if (!this.isReady()) return false;
      if (chat && elapsedSinceRefresh >= refreshIntervalMs && typeof chat.sendStateTyping === 'function') {
        try {
          await chat.sendStateTyping();
        } catch (_) {
          // Abaikan jika state typing tidak didukung untuk chat baru
        }
        elapsedSinceRefresh = 0;
      }

      const chunk = Math.min(remaining, 1500);
      await this.sleep(chunk);
      remaining -= chunk;
      elapsedSinceRefresh += chunk;
    }

    return this.isReady();
  }

  async onClientReadyFlush(poolOverride = null) {
    const pool = this._resolvePool(poolOverride);
    if (!pool || !this.isReady()) return { flushed: false };

    await pool.query(
      `UPDATE wa_outbox
       SET status = 'queued', last_error = NULL, next_attempt_at = NULL
       WHERE status IN ('waiting_connection', 'typing', 'sending')`
    );

    return this.processQueue(pool);
  }

  async sendMessage(poolOverride, { recipients, message, messageType = 'manual', sentBy = null, typingOptions = null } = {}) {
    const pool = this._resolvePool(poolOverride);
    if (!pool) {
      return { ok: false, results: [], error: 'Koneksi database untuk antrean WA belum siap' };
    }

    const parsedTargets = parseRecipientList(recipients);
    if (parsedTargets.length === 0) {
      return { ok: false, results: [], error: 'Nomor tujuan WhatsApp belum diisi atau format nomor tidak valid' };
    }

    const readyNow = this.isReady();
    const initialStatus = readyNow ? 'queued' : 'waiting_connection';
    const waitingReason = readyNow
      ? null
      : 'WhatsApp belum terhubung — pesan disimpan di kantong dan terkirim otomatis saat terkoneksi ulang';

    const results = [];
    for (let i = 0; i < parsedTargets.length; i += 1) {
      const target = parsedTargets[i];
      const plan = calculateHumanTypingPlan(message, {
        ...this.typingOptions,
        ...(typingOptions || {}),
      });

      const [ins] = await pool.query(
        `INSERT INTO wa_outbox
         (recipient, recipient_display, message_type, message_body, char_count, typing_delay_ms, queue_delay_ms, status, last_error, sent_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          target.chatId,
          target.display,
          messageType,
          message,
          plan.charCount,
          plan.typingDelayMs,
          plan.queueDelayMs,
          initialStatus,
          waitingReason,
          sentBy,
        ]
      );

      results.push({
        queue_id: ins.insertId,
        recipient: target.chatId,
        recipient_display: target.display,
        status: initialStatus,
        char_count: plan.charCount,
        typing_delay_ms: plan.typingDelayMs,
        queue_delay_ms: plan.queueDelayMs,
      });
    }

    if (readyNow) {
      // Jalankan antrean di background agar request HTTP tetap cepat & mengirim bertahap sesuai durasi ketik
      this.processQueue(pool).catch((err) => {
        console.warn('[WA Outbox] Error saat memproses antrean:', err.message);
      });
    }

    return {
      ok: true,
      queued: true,
      connected: readyNow,
      state: this.state,
      results,
    };
  }

  async _deliverQueueItem(pool, item) {
    let chatId = item.recipient;

    // 1. Jeda antrean pengiriman sebelum mulai mengetik
    const stillConnectedAfterGap = await this._waitInterruptibly(item.queue_delay_ms);
    if (!stillConnectedAfterGap) {
      await pool.query(
        "UPDATE wa_outbox SET status = 'waiting_connection', last_error = ? WHERE id = ?",
        ['WhatsApp terputus sebelum pengiriman dimulai — menunggu koneksi ulang', item.id]
      );
      return { abortedOffline: true };
    }

    // 2. Validasi nomor terdaftar (untuk non-grup)
    const isGroup = String(chatId).endsWith('@g.us');
    if (!isGroup && typeof this.client.getNumberId === 'function') {
      try {
        const digits = String(item.recipient_display || chatId).replace(/@.*$/, '');
        const numberInfo = await this.client.getNumberId(digits);
        if (numberInfo === null) {
          const msgErr = `Nomor ${item.recipient_display || digits} tidak terdaftar di WhatsApp`;
          await pool.query("UPDATE wa_outbox SET status = 'failed', last_error = ? WHERE id = ?", [msgErr, item.id]);
          await pool.query(
            'INSERT INTO wa_logs (recipient, message_type, message_body, status, error_message, sent_by) VALUES (?, ?, ?, ?, ?, ?)',
            [chatId, item.message_type, item.message_body, 'failed', msgErr, item.sent_by]
          );
          return { delivered: false, permanentFail: true };
        }
        if (numberInfo?._serialized) {
          chatId = numberInfo._serialized;
        }
      } catch (err) {
        if (!this.isReady() || isWaConnectionError(err)) {
          await pool.query(
            "UPDATE wa_outbox SET status = 'waiting_connection', last_error = ? WHERE id = ?",
            [`Koneksi WA terputus: ${err.message}`, item.id]
          );
          return { abortedOffline: true };
        }
        // Fallback ke chatId standar jika error non-koneksi dari getNumberId
      }
    }

    // 3. Simulasi indikator mengetik ("sedang mengetik...") selama durasi sesuai panjang huruf
    await pool.query("UPDATE wa_outbox SET status = 'typing', last_error = NULL WHERE id = ?", [item.id]);

    let chat = null;
    if (typeof this.client.getChatById === 'function') {
      try {
        chat = await this.client.getChatById(chatId);
      } catch (_) {
        chat = null;
      }
    }

    const stillConnectedAfterTyping = await this._simulateHumanTyping(chat, item.typing_delay_ms);
    if (!stillConnectedAfterTyping) {
      await pool.query(
        "UPDATE wa_outbox SET status = 'waiting_connection', last_error = ? WHERE id = ?",
        ['Koneksi WA terputus saat simulasi mengetik — menunggu koneksi ulang', item.id]
      );
      return { abortedOffline: true };
    }

    // 4. Hentikan status mengetik lalu kirim pesan
    await pool.query("UPDATE wa_outbox SET status = 'sending' WHERE id = ?", [item.id]);

    if (chat && typeof chat.clearState === 'function') {
      try {
        await chat.clearState();
      } catch (_) {}
    }

    try {
      await this.client.sendMessage(chatId, item.message_body);
      await pool.query(
        "UPDATE wa_outbox SET status = 'sent', sent_at = NOW(), last_error = NULL WHERE id = ?",
        [item.id]
      );
      await pool.query(
        'INSERT INTO wa_logs (recipient, message_type, message_body, status, sent_by) VALUES (?, ?, ?, ?, ?)',
        [chatId, item.message_type, item.message_body, 'sent', item.sent_by]
      );
      return { delivered: true };
    } catch (err) {
      if (!this.isReady() || isWaConnectionError(err)) {
        await pool.query(
          "UPDATE wa_outbox SET status = 'waiting_connection', last_error = ? WHERE id = ?",
          [`Tersimpan di kantong (${err.message})`, item.id]
        );
        return { abortedOffline: true };
      }

      const nextRetry = Number(item.retry_count || 0) + 1;
      const maxRetries = Number(item.max_retries || 5);
      if (nextRetry < maxRetries) {
        const delaySec = nextRetry * 15;
        await pool.query(
          `UPDATE wa_outbox
           SET status = 'queued',
               retry_count = ?,
               next_attempt_at = DATE_ADD(NOW(), INTERVAL ? SECOND),
               last_error = ?
           WHERE id = ?`,
          [nextRetry, delaySec, err.message, item.id]
        );
      } else {
        await pool.query(
          "UPDATE wa_outbox SET status = 'failed', retry_count = ?, last_error = ? WHERE id = ?",
          [nextRetry, err.message, item.id]
        );
        await pool.query(
          'INSERT INTO wa_logs (recipient, message_type, message_body, status, error_message, sent_by) VALUES (?, ?, ?, ?, ?, ?)',
          [chatId, item.message_type, item.message_body, 'failed', err.message, item.sent_by]
        );
      }
      return { delivered: false };
    }
  }

  async processQueue(poolOverride = null) {
    const pool = this._resolvePool(poolOverride);
    if (!pool || this._isProcessingQueue || !this.isReady()) {
      return { processed: 0, sent: 0, abortedOffline: !this.isReady() };
    }

    this._isProcessingQueue = true;
    let processed = 0;
    let sent = 0;
    let abortedOffline = false;

    try {
      // Pastikan item yang tertinggal status 'waiting_connection' langsung siap kirim saat WA sudah ready
      await pool.query(
        `UPDATE wa_outbox
         SET status = 'queued', last_error = NULL, next_attempt_at = NULL
         WHERE status = 'waiting_connection'`
      );

      while (this.isReady()) {
        const [rows] = await pool.query(
          `SELECT *
           FROM wa_outbox
           WHERE status = 'queued'
             AND (next_attempt_at IS NULL OR next_attempt_at <= NOW())
           ORDER BY id ASC
           LIMIT 1`
        );

        if (!rows || rows.length === 0) break;

        const item = rows[0];
        this._activeQueueId = item.id;
        processed += 1;

        const outcome = await this._deliverQueueItem(pool, item);
        if (outcome.delivered) {
          sent += 1;
        }
        if (outcome.abortedOffline) {
          abortedOffline = true;
          break;
        }
      }
    } finally {
      this._isProcessingQueue = false;
      this._activeQueueId = null;
    }

    return { processed, sent, abortedOffline };
  }
}

module.exports = {
  WhatsAppService,
  parseWaIdentifier,
  normalizePhoneNumber,
  normalizePhoneDisplay,
  parseRecipientList,
  normalizeRecipientString,
  calculateHumanTypingPlan,
  isWaConnectionError,
  buildAllocationMessage,
  buildSaldoSummaryMessage,
  findBrowserExecutable,
};
