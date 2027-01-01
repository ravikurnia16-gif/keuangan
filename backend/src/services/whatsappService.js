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

function normalizePhoneNumber(raw) {
  const cleaned = String(raw || '').trim();
  if (!cleaned) return null;
  if (cleaned.endsWith('@c.us') || cleaned.endsWith('@g.us')) {
    return cleaned;
  }
  let digits = cleaned.replace(/[^\d]/g, '');
  if (!digits) return null;
  if (digits.startsWith('0')) {
    digits = `62${digits.slice(1)}`;
  }
  return `${digits}@c.us`;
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
  constructor() {
    this.client = null;
    this.state = 'disconnected'; // disconnected | initializing | qr_ready | authenticated | ready | error
    this.qrRaw = null;
    this.qrDataUrl = null;
    this.connectedPhone = null;
    this.connectedName = null;
    this.lastError = null;
    this.updatedAt = new Date().toISOString();
    this.executablePath = findBrowserExecutable();
  }

  getStatus() {
    return {
      state: this.state,
      qrDataUrl: this.qrDataUrl,
      connectedPhone: this.connectedPhone,
      connectedName: this.connectedName,
      lastError: this.lastError,
      executablePath: this.executablePath,
      updatedAt: this.updatedAt,
    };
  }

  async initialize() {
    if (this.state === 'initializing' || this.state === 'ready' || this.state === 'qr_ready') {
      return this.getStatus();
    }

    this.state = 'initializing';
    this.lastError = null;
    this.qrDataUrl = null;
    this.updatedAt = new Date().toISOString();
    this.executablePath = findBrowserExecutable();

    try {
      const { Client, LocalAuth } = require('whatsapp-web.js');
      const authPath = path.resolve(process.env.WA_AUTH_PATH || './.wwebjs_auth');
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
      });

      client.on('ready', () => {
        this.state = 'ready';
        this.qrRaw = null;
        this.qrDataUrl = null;
        this.lastError = null;
        this.connectedPhone = client.info?.wid?.user || null;
        this.connectedName = client.info?.pushname || 'WhatsApp Terhubung';
        this.updatedAt = new Date().toISOString();
      });

      client.on('auth_failure', (msg) => {
        this.state = 'error';
        this.lastError = `Autentikasi gagal: ${msg}`;
        this.updatedAt = new Date().toISOString();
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
      // Jalankan secara asinkron agar endpoint /init langsung merespons dan QR menyusul di polling
      client.initialize().catch((err) => {
        this.state = 'error';
        this.lastError = err.message || 'Gagal memulai WhatsApp Web JS';
        this.client = null;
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
    }
    return this.getStatus();
  }

  async sendMessage(pool, { recipients, message, messageType = 'manual', sentBy = null, allowSimulation = false }) {
    const rawList = Array.isArray(recipients)
      ? recipients
      : String(recipients || '')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);

    if (rawList.length === 0) {
      return { ok: false, results: [], error: 'Nomor tujuan WhatsApp belum diisi' };
    }

    const results = [];
    for (const rawTarget of rawList) {
      const chatId = normalizePhoneNumber(rawTarget);
      if (!chatId) continue;

      if (this.client && this.state === 'ready') {
        try {
          await this.client.sendMessage(chatId, message);
          await pool.query(
            'INSERT INTO wa_logs (recipient, message_type, message_body, status, sent_by) VALUES (?, ?, ?, ?, ?)',
            [chatId, messageType, message, 'sent', sentBy]
          );
          results.push({ recipient: chatId, status: 'sent' });
        } catch (err) {
          await pool.query(
            'INSERT INTO wa_logs (recipient, message_type, message_body, status, error_message, sent_by) VALUES (?, ?, ?, ?, ?, ?)',
            [chatId, messageType, message, 'failed', err.message, sentBy]
          );
          results.push({ recipient: chatId, status: 'failed', error: err.message });
        }
      } else if (allowSimulation) {
        await pool.query(
          'INSERT INTO wa_logs (recipient, message_type, message_body, status, error_message, sent_by) VALUES (?, ?, ?, ?, ?, ?)',
          [chatId, messageType, message, 'simulated', 'WA client belum terhubung — dicatat dalam mode simulasi', sentBy]
        );
        results.push({ recipient: chatId, status: 'simulated' });
      } else {
        await pool.query(
          'INSERT INTO wa_logs (recipient, message_type, message_body, status, error_message, sent_by) VALUES (?, ?, ?, ?, ?, ?)',
          [chatId, messageType, message, 'failed', 'WhatsApp Web JS belum berstatus ready', sentBy]
        );
        results.push({ recipient: chatId, status: 'failed', error: 'WhatsApp Web JS belum terhubung' });
      }
    }

    return {
      ok: results.some((r) => r.status === 'sent' || r.status === 'simulated'),
      results,
    };
  }
}

module.exports = {
  WhatsAppService,
  normalizePhoneNumber,
  buildAllocationMessage,
  buildSaldoSummaryMessage,
  findBrowserExecutable,
};
