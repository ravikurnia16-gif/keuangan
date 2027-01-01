const express = require('express');
const { requireRole } = require('../middleware/auth');
const { writeAuditLog } = require('../services/audit');

function createSettingsRouter({ getPool }) {
  const router = express.Router();

  // GET /api/settings (pengaturan milik user yang login)
  router.get('/', async (req, res, next) => {
    try {
      const pool = getPool();
      const [rows] = await pool.query(
        'SELECT setting_key, setting_value, description FROM app_settings WHERE user_id = ? ORDER BY setting_key ASC',
        [req.user.id]
      );
      const settingsObj = {};
      for (const r of rows) {
        settingsObj[r.setting_key] = r.setting_value;
      }
      return res.json({ settings: settingsObj, items: rows });
    } catch (err) {
      return next(err);
    }
  });

  // PUT /api/settings (setiap user dapat mengatur preferensi ruang keuangannya sendiri)
  router.put('/', async (req, res, next) => {
    try {
      const userId = req.user.id;
      const updates = req.body?.settings || req.body || {};
      const pool = getPool();
      const allowedKeys = [
        'family_name',
        'default_monthly_income',
        'default_split_mode',
        'weekly_kitchen_budget',
        'low_balance_alert_pct',
        'currency_code',
      ];

      for (const key of allowedKeys) {
        if (updates[key] !== undefined) {
          await pool.query(
            'INSERT INTO app_settings (user_id, setting_key, setting_value) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)',
            [userId, key, String(updates[key])]
          );
        }
      }

      await writeAuditLog(pool, {
        userId,
        action: 'UPDATE_SETTINGS',
        entity: 'app_settings',
        details: updates,
      });

      return res.json({ message: 'Pengaturan Anda berhasil disimpan' });
    } catch (err) {
      return next(err);
    }
  });

  // GET /api/settings/export (backup data milik user yang login)
  router.get('/export', async (req, res, next) => {
    try {
      const userId = req.user.id;
      const pool = getPool();
      const [accounts] = await pool.query('SELECT * FROM accounts WHERE user_id = ? ORDER BY sort_order ASC', [userId]);
      const [pockets] = await pool.query('SELECT * FROM pockets WHERE user_id = ? ORDER BY sort_order ASC', [userId]);
      const [batches] = await pool.query('SELECT * FROM monthly_income_batches WHERE user_id = ? ORDER BY id DESC', [userId]);
      const [transactions] = await pool.query('SELECT * FROM pocket_transactions WHERE user_id = ? ORDER BY id DESC', [userId]);
      const [bills] = await pool.query('SELECT * FROM bill_items WHERE user_id = ? ORDER BY id ASC', [userId]);

      return res.json({
        exported_at: new Date().toISOString(),
        exported_by: req.user.username,
        data: { accounts, pockets, batches, transactions, bills },
      });
    } catch (err) {
      return next(err);
    }
  });

  // GET /api/settings/audit-logs (admin)
  router.get('/audit-logs', requireRole('admin'), async (req, res, next) => {
    try {
      const pool = getPool();
      const [logs] = await pool.query(
        `SELECT a.*, u.username, u.full_name
         FROM audit_logs a
         LEFT JOIN users u ON u.id = a.user_id
         ORDER BY a.id DESC
         LIMIT 50`
      );
      return res.json({ logs });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}

module.exports = createSettingsRouter;
