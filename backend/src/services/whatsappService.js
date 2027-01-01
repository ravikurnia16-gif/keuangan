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

  // Ekstrak nomor dari tautan wa.me atau api.whatsapp.com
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
    const parsedTargets = parseRecipientList(recipients);
    if (parsedTargets.length === 0) {
      return { ok: false, results: [], error: 'Nomor tujuan WhatsApp belum diisi atau format nomor tidak valid' };
    }

    const results = [];
    for (const target of parsedTargets) {
      let chatId = target.chatId;

      if (this.client && this.state === 'ready') {
        try {
          if (!target.isGroup && typeof this.client.getNumberId === 'function') {
            try {
              const numberInfo = await this.client.getNumberId(target.digits);
              if (numberInfo === null) {
                const msgErr = `Nomor ${target.display} tidak terdaftar di WhatsApp`;
                await pool.query(
                  'INSERT INTO wa_logs (recipient, message_type, message_body, status, error_message, sent_by) VALUES (?, ?, ?, ?, ?, ?)',
                  [chatId, messageType, message, 'failed', msgErr, sentBy]
                );
                results.push({ recipient: chatId, status: 'failed', error: msgErr });
                continue;
              }
              if (numberInfo?._serialized) {
                chatId = numberInfo._serialized;
              }
            } catch (_) {
              // Fallback ke chatId standar bila getNumberId bermasalah
            }
          }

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
  parseWaIdentifier,
  normalizePhoneNumber,
  normalizePhoneDisplay,
  parseRecipientList,
  normalizeRecipientString,
  buildAllocationMessage,
  buildSaldoSummaryMessage,
  findBrowserExecutable,
};
