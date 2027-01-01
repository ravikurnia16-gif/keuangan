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

      return res.json({ message: 'Pengaturan WhatsApp Web JS berhasil disimpan' });
    } catch (err) {
      return next(err);
    }
  });

  // POST /api/whatsapp/send-test
  router.post('/send-test', async (req, res, next) => {
    try {
      const { recipient, message, simulate_if_disconnected = true } = req.body || {};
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
        allowSimulation: Boolean(simulate_if_disconnected),
      });

      return res.json({
        message: result.ok ? 'Pesan diproses' : result.error || 'Pengiriman pesan gagal',
        result,
      });
    } catch (err) {
      return next(err);
    }
  });

  // POST /api/whatsapp/send-summary
  router.post('/send-summary', async (req, res, next) => {
    try {
      const { recipient, simulate_if_disconnected = true } = req.body || {};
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
        allowSimulation: Boolean(simulate_if_disconnected),
      });

      return res.json({
        message: result.ok ? 'Ringkasan saldo diproses' : result.error || 'Gagal mengirim ringkasan',
        preview: text,
        result,
      });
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
