const test = require('node:test');
const assert = require('node:assert/strict');
const {
  WhatsAppService,
  normalizePhoneNumber,
  normalizePhoneDisplay,
  normalizeRecipientString,
  parseRecipientList,
  calculateHumanTypingPlan,
} = require('../src/services/whatsappService');

function makeOutboxMockPool() {
  const outbox = [];
  const logs = [];
  let nextId = 1;

  return {
    outbox,
    logs,
    async query(sql, params = []) {
      const s = sql.trim().replace(/\s+/g, ' ');
      if (s.startsWith('INSERT INTO wa_outbox')) {
        const row = {
          id: nextId++,
          recipient: params[0],
          recipient_display: params[1],
          message_type: params[2],
          message_body: params[3],
          char_count: params[4],
          typing_delay_ms: params[5],
          queue_delay_ms: params[6],
          status: params[7],
          last_error: params[8],
          sent_by: params[9],
          retry_count: 0,
          max_retries: 5,
          next_attempt_at: null,
          sent_at: null,
        };
        outbox.push(row);
        return [{ insertId: row.id }];
      }
      if (s.startsWith("UPDATE wa_outbox SET status = 'queued', last_error = NULL, next_attempt_at = NULL WHERE status IN")) {
        for (const r of outbox) {
          if (['waiting_connection', 'typing', 'sending'].includes(r.status)) {
            r.status = 'queued';
            r.last_error = null;
            r.next_attempt_at = null;
          }
        }
        return [{ affectedRows: outbox.length }];
      }
      if (s.startsWith("UPDATE wa_outbox SET status = 'queued', last_error = NULL, next_attempt_at = NULL WHERE status = 'waiting_connection'")) {
        for (const r of outbox) {
          if (r.status === 'waiting_connection') {
            r.status = 'queued';
            r.last_error = null;
            r.next_attempt_at = null;
          }
        }
        return [{ affectedRows: outbox.length }];
      }
      if (s.startsWith('SELECT * FROM wa_outbox WHERE status =')) {
        const candidate = outbox.find((r) => r.status === 'queued' && !r.next_attempt_at);
        return [candidate ? [candidate] : []];
      }
      if (s.startsWith("UPDATE wa_outbox SET status = 'typing'")) {
        const row = outbox.find((r) => r.id === Number(params[0]));
        if (row) {
          row.status = 'typing';
          row.last_error = null;
        }
        return [{ affectedRows: 1 }];
      }
      if (s.startsWith("UPDATE wa_outbox SET status = 'sending'")) {
        const row = outbox.find((r) => r.id === Number(params[0]));
        if (row) row.status = 'sending';
        return [{ affectedRows: 1 }];
      }
      if (s.startsWith("UPDATE wa_outbox SET status = 'sent'")) {
        const row = outbox.find((r) => r.id === Number(params[0]));
        if (row) {
          row.status = 'sent';
          row.last_error = null;
        }
        return [{ affectedRows: 1 }];
      }
      if (s.startsWith("UPDATE wa_outbox SET status = 'waiting_connection'")) {
        const row = outbox.find((r) => r.id === Number(params[1]));
        if (row) {
          row.status = 'waiting_connection';
          row.last_error = params[0];
        }
        return [{ affectedRows: 1 }];
      }
      if (s.startsWith('INSERT INTO wa_logs')) {
        logs.push({
          recipient: params[0],
          message_type: params[1],
          message_body: params[2],
          status: params[3],
          error_message: params.length === 6 ? params[4] : null,
        });
        return [{ insertId: logs.length }];
      }
      return [[]];
    },
  };
}

test('Detects and normalizes all Indonesian & international WA phone formats', () => {
  assert.equal(normalizePhoneNumber('6282282123456'), '6282282123456@c.us');
  assert.equal(normalizePhoneNumber('+6282282123456'), '6282282123456@c.us');
  assert.equal(normalizePhoneNumber('+62 822-8212-3456'), '6282282123456@c.us');
  assert.equal(normalizePhoneNumber('0822-8212-3456'), '6282282123456@c.us');
  assert.equal(normalizePhoneNumber('0822 82 12 34 56'), '6282282123456@c.us');
  assert.equal(normalizePhoneNumber('(0822) 8212-3456'), '6282282123456@c.us');
  assert.equal(normalizePhoneNumber('62082282123456'), '6282282123456@c.us');
  assert.equal(normalizePhoneNumber('+620822-8212-3456'), '6282282123456@c.us');
  assert.equal(normalizePhoneNumber('006282282123456'), '6282282123456@c.us');
  assert.equal(normalizePhoneNumber('82282123456'), '6282282123456@c.us');
  assert.equal(normalizePhoneNumber('https://wa.me/082282123456'), '6282282123456@c.us');
  assert.equal(normalizePhoneNumber('6282282123456@s.whatsapp.net'), '6282282123456@c.us');
  assert.equal(normalizePhoneNumber('120363022222222222@g.us'), '120363022222222222@g.us');
  assert.equal(normalizePhoneNumber('1234'), null);
  assert.equal(normalizePhoneDisplay('0822-8212 3456'), '6282282123456');
});

test('Parses and deduplicates multi-format recipient lists separated by comma, semicolon, or newline', () => {
  const input = '0822-8212-3456; +62 822 8212 3456\n+62 812-3456-7890, 81398765432';
  const list = parseRecipientList(input);
  assert.equal(list.length, 3);
  assert.equal(
    normalizeRecipientString(input),
    '6282282123456, 6281234567890, 6281398765432'
  );
});

test('calculateHumanTypingPlan scales typing delay naturally with character count', () => {
  const shortPlan = calculateHumanTypingPlan('Halo tes', { disableJitter: true });
  const mediumPlan = calculateHumanTypingPlan('A'.repeat(120), { disableJitter: true });
  const veryLongPlan = calculateHumanTypingPlan('A'.repeat(1000), { disableJitter: true });

  assert.equal(shortPlan.charCount, 8);
  assert.ok(mediumPlan.typingDelayMs > shortPlan.typingDelayMs, 'Pesan lebih panjang harus punya jeda mengetik lebih lama');
  assert.ok(veryLongPlan.typingDelayMs <= 35000, 'Durasi mengetik dibatasi batas atas wajar');
  assert.ok(shortPlan.queueDelayMs >= 1200 && shortPlan.queueDelayMs <= 2600);
});

test('Offline messages are saved into outbox queue and auto-delivered with typing simulation on reconnect', async () => {
  const pool = makeOutboxMockPool();
  const sleepCalls = [];
  const typingEvents = [];
  const sentMessages = [];

  const wa = new WhatsAppService({
    getPool: () => pool,
    sleepFn: async (ms) => {
      sleepCalls.push(ms);
    },
    typingOptions: {
      disableJitter: true,
      basePauseMs: 500,
      msPerChar: 80,
      minTypingMs: 1200,
      queueDelayMs: 600,
    },
  });

  // 1. WA sedang disconnected -> pesan masuk kantong (waiting_connection)
  const queued = await wa.sendMessage(pool, {
    recipients: '0822-8212-3456',
    message: 'Tagihan listrik jatuh tempo besok pagi ya.',
    messageType: 'bill_due',
    sentBy: 1,
  });

  assert.equal(queued.ok, true);
  assert.equal(queued.connected, false);
  assert.equal(pool.outbox.length, 1);
  assert.equal(pool.outbox[0].status, 'waiting_connection');
  assert.equal(pool.outbox[0].char_count, 'Tagihan listrik jatuh tempo besok pagi ya.'.length);
  assert.equal(sentMessages.length, 0);

  // 2. Simulasikan WA terkoneksi ulang (ready) -> otomatis memproses kantong dengan typing indicator
  wa.state = 'ready';
  wa.client = {
    async getNumberId(digits) {
      return { _serialized: `${digits}@c.us` };
    },
    async getChatById(chatId) {
      return {
        async sendStateTyping() {
          typingEvents.push(`typing:${chatId}`);
        },
        async clearState() {
          typingEvents.push(`clear:${chatId}`);
        },
      };
    },
    async sendMessage(chatId, text) {
      typingEvents.push(`send:${chatId}`);
      sentMessages.push({ chatId, text });
    },
  };

  const flushRes = await wa.onClientReadyFlush(pool);
  assert.equal(flushRes.sent, 1);
  assert.equal(pool.outbox[0].status, 'sent');
  assert.equal(pool.logs.length, 1);
  assert.equal(pool.logs[0].status, 'sent');
  assert.equal(sentMessages.length, 1);
  assert.deepEqual(typingEvents, [
    'typing:6282282123456@c.us',
    'clear:6282282123456@c.us',
    'send:6282282123456@c.us',
  ]);
  assert.ok(sleepCalls.reduce((a, b) => a + b, 0) >= 1800, 'Jeda antrean + ketik harus dijalankan sebelum kirim');
});

test('Disconnect error during send keeps message in waiting_connection for automatic retry upon reconnect', async () => {
  const pool = makeOutboxMockPool();
  let failOnce = true;

  const wa = new WhatsAppService({
    getPool: () => pool,
    sleepFn: async () => {},
    typingOptions: { disableJitter: true, minTypingMs: 500, queueDelayMs: 100 },
  });

  wa.state = 'ready';
  wa.client = {
    async getNumberId(digits) {
      return { _serialized: `${digits}@c.us` };
    },
    async getChatById() {
      return { sendStateTyping: async () => {}, clearState: async () => {} };
    },
    async sendMessage() {
      if (failOnce) {
        failOnce = false;
        throw new Error('Protocol error: Session closed');
      }
      return { id: { _serialized: 'ok-1' } };
    },
  };

  await wa.sendMessage(pool, {
    recipients: '0812-3456-7890',
    message: 'Cek putus tengah jalan',
    messageType: 'manual',
    sentBy: 1,
  });

  // Tunggu tick background queue jika masih berjalan
  await new Promise((r) => setTimeout(r, 20));
  if (wa._isProcessingQueue) {
    await new Promise((r) => setTimeout(r, 50));
  }

  assert.equal(pool.outbox[0].status, 'waiting_connection');
  assert.equal(pool.logs.length, 0);

  // Ketika WA terkoneksi lagi, auto-flush mengirimkannya dengan sukses
  const flushRes = await wa.onClientReadyFlush(pool);
  assert.equal(flushRes.sent, 1);
  assert.equal(pool.outbox[0].status, 'sent');
  assert.equal(pool.logs.length, 1);
});

test('maybeAutoInitialize resumes saved session, cleans Chromium locks, and respects manual pause', async () => {
  const fs = require('node:fs');
  const os = require('node:os');
  const path = require('node:path');

  const tmpAuth = fs.mkdtempSync(path.join(os.tmpdir(), 'wa-auth-test-'));
  const prevAuthEnv = process.env.WA_AUTH_PATH;
  const prevAutoEnv = process.env.WA_AUTO_INIT;

  try {
    process.env.WA_AUTH_PATH = tmpAuth;
    process.env.WA_AUTO_INIT = 'false';

    const wa = new WhatsAppService();
    let initCalls = 0;
    wa.initialize = async () => {
      initCalls += 1;
      return wa.getStatus();
    };

    // 1. Belum ada sesi & db auto_init = 0 -> tidak auto-init
    const r0 = await wa.maybeAutoInitialize({ query: async () => [[{ auto_init_on_start: 0 }]] });
    assert.equal(r0.started, false);
    assert.equal(initCalls, 0);

    // 2. Buat simulasi sesi WA tersimpan + stale Chromium locks
    const sessionDir = path.join(tmpAuth, 'session');
    fs.mkdirSync(path.join(sessionDir, 'Default', 'IndexedDB', 'https_web.whatsapp.com_0.indexeddb.leveldb'), {
      recursive: true,
    });
    fs.writeFileSync(path.join(sessionDir, 'SingletonLock'), '12345');
    fs.writeFileSync(path.join(sessionDir, 'DevToolsActivePort'), '9222');
    const brokenLink = path.join(sessionDir, 'SingletonCookie');
    try {
      fs.symlinkSync('efc1584d6c4d-31', brokenLink);
    } catch (_) {
      fs.writeFileSync(brokenLink, 'fallback');
    }

    assert.equal(wa.hasSavedPairedSession(), true);
    wa.cleanStaleChromiumLocks();
    assert.equal(fs.readdirSync(sessionDir).includes('SingletonLock'), false);
    assert.equal(fs.readdirSync(sessionDir).includes('SingletonCookie'), false);
    assert.equal(fs.readdirSync(sessionDir).includes('DevToolsActivePort'), false);

    // 3. Walau WA_AUTO_INIT=false, jika sesi sudah pernah scan QR -> otomatis resume!
    const r1 = await wa.maybeAutoInitialize({ query: async () => [[{ auto_init_on_start: 0 }]] });
    assert.equal(r1.started, true);
    assert.equal(initCalls, 1);

    // 4. Jika user klik putus koneksi manual -> tidak auto-init sampai disambungkan lagi
    wa.setManualPause(true);
    const r2 = await wa.maybeAutoInitialize({ query: async () => [[{ auto_init_on_start: 1 }]] });
    assert.equal(r2.started, false);
    assert.equal(r2.reason, 'manual_paused');
    assert.equal(initCalls, 1);
  } finally {
    if (prevAuthEnv === undefined) delete process.env.WA_AUTH_PATH;
    else process.env.WA_AUTH_PATH = prevAuthEnv;
    if (prevAutoEnv === undefined) delete process.env.WA_AUTO_INIT;
    else process.env.WA_AUTO_INIT = prevAutoEnv;
    fs.rmSync(tmpAuth, { recursive: true, force: true });
  }
});
