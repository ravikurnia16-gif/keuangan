const express = require('express');
const { buildSaldoSummaryMessage, normalizeRecipientString } = require('../services/whatsappService');
const { writeAuditLog } = require('../services/audit');

function createWhatsAppRouter({ getPool, waService }) {
  const router = express.Router();

  // GET /api/whatsapp/status
  router.get('/status', (req, res) => {
    return res.json({ status: waService.getStatus() });
  });

  // POST /api/whatsapp/init
  router.post('/init', async (req, res, next) => {
    try {
      const status = await waService.initialize();
      return res.json({
        message: 'WhatsApp Web JS sedang diinisialisasi. Tunggu beberapa detik hingga QR Code muncul.',
        status,
      });
    } catch (err) {
      return next(err);
    }
  });

  // POST /api/whatsapp/disconnect
  router.post('/disconnect', async (req, res, next) => {
    try {
      const clearAuth = Boolean(req.body?.logout);
      const status = await waService.disconnect(clearAuth);
      return res.json({
        message: clearAuth ? 'Sesi WhatsApp berhasil di-logout' : 'Koneksi WhatsApp Web JS diputus',
        status,
      });
    } catch (err) {
      return next(err);
    }
  });

  // GET /api/whatsapp/settings
  router.get('/settings', async (req, res, next) => {
    try {
      const pool = getPool();
      const [rows] = await pool.query('SELECT * FROM wa_settings WHERE id = 1 LIMIT 1');
      return res.json({ settings: rows?.[0] || null });
    } catch (err) {
      return next(err);
    }
  });

  // PUT /api/whatsapp/settings
  router.put('/settings', async (req, res, next) => {
    try {
      const {
        is_enabled = 1,
        auto_init_on_start = 0,
        target_numbers = '',
        notify_on_allocation = 1,
        notify_on_expense = 0,
        notify_on_low_balance = 1,
        low_balance_threshold_pct = 20,
        bill_reminder_day = 20,
        allocation_template = '',
      } = req.body || {};

      const normalizedTargets = normalizeRecipientString(target_numbers);

      const pool = getPool();
      await pool.query(
        `UPDATE wa_settings
         SET is_enabled = ?,
             auto_init_on_start = ?,
             target_numbers = ?,
             notify_on_allocation = ?,
             notify_on_expense = ?,
             notify_on_low_balance = ?,
             low_balance_threshold_pct = ?,
             bill_reminder_day = ?,
             allocation_template = ?
         WHERE id = 1`,
        [
          Number(is_enabled) ? 1 : 0,
          Number(auto_init_on_start) ? 1 : 0,
          normalizedTargets,
          Number(notify_on_allocation) ? 1 : 0,
          Number(notify_on_expense) ? 1 : 0,
          Number(notify_on_low_balance) ? 1 : 0,
          Number(low_balance_threshold_pct || 20),
          Number(bill_reminder_day || 20),
          String(allocation_template || ''),
        ]
      );

      await writeAuditLog(pool, {
        userId: req.user.id,
        action: 'UPDATE_WA_SETTINGS',
        entity: 'wa_settings',
        entityId: '1',
      });

      if (typeof waService.setManualPause === 'function') {
        waService.setManualPause(!Number(auto_init_on_start));
      }

      return res.json({ message: 'Pengaturan WhatsApp Web JS berhasil disimpan' });
    } catch (err) {
      return next(err);
    }
  });

  // POST /api/whatsapp/send-test
  router.post('/send-test', async (req, res, next) => {
    try {
      const { recipient, message } = req.body || {};
      const pool = getPool();
      let targets = recipient;
      if (!targets) {
        const [rows] = await pool.query('SELECT target_numbers FROM wa_settings WHERE id = 1 LIMIT 1');
        targets = rows?.[0]?.target_numbers || '';
      }

      const text =
        message ||
        '✅ Uji koneksi *WhatsApp Web JS* dari Sistem Informasi Keuangan Keluarga berhasil!';

      const result = await waService.sendMessage(pool, {
        recipients: targets,
        message: text,
        messageType: 'test_message',
        sentBy: req.user.id,
      });

      const msgCount = result.results?.length || 0;
      const responseMsg = !result.ok
        ? result.error || 'Pengiriman pesan gagal'
        : result.connected
          ? `${msgCount} pesan masuk ke Kantong Pengiriman & sedang dikirim bertahap (simulasi mengetik).`
          : `WA belum terhubung — ${msgCount} pesan disimpan di Kantong Pengiriman & akan terkirim otomatis saat WA terkoneksi ulang.`;

      return res.json({
        message: responseMsg,
        result,
      });
    } catch (err) {
      return next(err);
    }
  });

  // POST /api/whatsapp/send-summary
  router.post('/send-summary', async (req, res, next) => {
    try {
      const { recipient } = req.body || {};
      const pool = getPool();

      let targets = recipient;
      if (!targets) {
        const [rows] = await pool.query('SELECT target_numbers FROM wa_settings WHERE id = 1 LIMIT 1');
        targets = rows?.[0]?.target_numbers || '';
      }

      const [accounts] = await pool.query('SELECT * FROM accounts WHERE user_id = ? AND is_active = 1 ORDER BY sort_order ASC', [req.user.id]);
      const [pockets] = await pool.query('SELECT * FROM pockets WHERE user_id = ? AND is_active = 1 ORDER BY sort_order ASC', [req.user.id]);
      const text = buildSaldoSummaryMessage(accounts, pockets);

      const result = await waService.sendMessage(pool, {
        recipients: targets,
        message: text,
        messageType: 'saldo_summary',
        sentBy: req.user.id,
      });

      const msgCount = result.results?.length || 0;
      const responseMsg = !result.ok
        ? result.error || 'Gagal memasukkan ringkasan ke kantong'
        : result.connected
          ? `Ringkasan saldo masuk ke Kantong Pengiriman (${msgCount} penerima) & dikirim bertahap dengan simulasi mengetik.`
          : `WA belum terhubung — ringkasan saldo disimpan di Kantong Pengiriman (${msgCount} penerima) & terkirim otomatis saat WA terkoneksi ulang.`;

      return res.json({
        message: responseMsg,
        preview: text,
        result,
      });
    } catch (err) {
      return next(err);
    }
  });

  // GET /api/whatsapp/outbox (daftar kantong antrean pengiriman WA)
  router.get('/outbox', async (req, res, next) => {
    try {
      const pool = getPool();
      const [items] = await pool.query(
        `SELECT q.*, u.username AS sent_by_username
         FROM wa_outbox q
         LEFT JOIN users u ON u.id = q.sent_by
         ORDER BY q.id DESC
         LIMIT 100`
      );
      const [countRows] = await pool.query(
        'SELECT status, COUNT(*) AS total FROM wa_outbox GROUP BY status'
      );
      const summary = {
        queued: 0,
        waiting_connection: 0,
        typing: 0,
        sending: 0,
        sent: 0,
        failed: 0,
        cancelled: 0,
      };
      for (const row of countRows) {
        if (Object.prototype.hasOwnProperty.call(summary, row.status)) {
          summary[row.status] = Number(row.total || 0);
        }
      }
      return res.json({ items, summary, wa_status: waService.getStatus() });
    } catch (err) {
      return next(err);
    }
  });

  // POST /api/whatsapp/outbox/process (picu pengiriman ulang antrean saat WA ready)
  router.post('/outbox/process', async (req, res, next) => {
    try {
      if (waService.getStatus().state !== 'ready') {
        return res.status(400).json({
          message: 'WhatsApp belum terhubung. Pesan tetap aman tersimpan di kantong hingga WA ready.',
        });
      }
      const pool = getPool();
      waService.onClientReadyFlush(pool).catch((err) => {
        console.warn('[WA Outbox Manual Process]', err.message);
      });
      return res.json({ message: 'Pemrosesan Kantong Pengiriman WA dimulai (bertahap + simulasi mengetik).' });
    } catch (err) {
      return next(err);
    }
  });

  // POST /api/whatsapp/outbox/:id/retry
  router.post('/outbox/:id/retry', async (req, res, next) => {
    try {
      const pool = getPool();
      const [rows] = await pool.query('SELECT * FROM wa_outbox WHERE id = ? LIMIT 1', [req.params.id]);
      if (rows.length === 0) {
        return res.status(404).json({ message: 'Item kantong pesan tidak ditemukan' });
      }
      const isReady = waService.getStatus().state === 'ready';
      const nextStatus = isReady ? 'queued' : 'waiting_connection';
      await pool.query(
        'UPDATE wa_outbox SET status = ?, retry_count = 0, next_attempt_at = NULL, last_error = NULL WHERE id = ?',
        [nextStatus, req.params.id]
      );
      if (isReady && typeof waService.processQueue === 'function') {
        waService.processQueue(pool).catch(() => {});
      }
      return res.json({
        message: isReady
          ? 'Pesan dijadwalkan ulang ke antrean & segera dikirim.'
          : 'Pesan dimasukkan ke Kantong menunggu koneksi WA.',
      });
    } catch (err) {
      return next(err);
    }
  });

  // DELETE /api/whatsapp/outbox/:id
  router.delete('/outbox/:id', async (req, res, next) => {
    try {
      const pool = getPool();
      const [rows] = await pool.query('SELECT id, status FROM wa_outbox WHERE id = ? LIMIT 1', [req.params.id]);
      if (rows.length === 0) {
        return res.status(404).json({ message: 'Item kantong pesan tidak ditemukan' });
      }
      if (['typing', 'sending'].includes(rows[0].status)) {
        return res.status(409).json({ message: 'Pesan sedang diketik/dikirim dan tidak bisa dihapus saat ini.' });
      }
      await pool.query('DELETE FROM wa_outbox WHERE id = ?', [req.params.id]);
      return res.json({ message: 'Item berhasil dihapus dari Kantong Pengiriman WA.' });
    } catch (err) {
      return next(err);
    }
  });

  // GET /api/whatsapp/logs
  router.get('/logs', async (req, res, next) => {
    try {
      const pool = getPool();
      const [logs] = await pool.query(
        `SELECT l.*, u.username AS sent_by_username
         FROM wa_logs l
         LEFT JOIN users u ON u.id = l.sent_by
         ORDER BY l.id DESC
         LIMIT 50`
      );
      return res.json({ logs });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}

module.exports = createWhatsAppRouter;
