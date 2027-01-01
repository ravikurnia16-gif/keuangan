const express = require('express');
const { executeSchedule, getNowInTimezone } = require('../services/waScheduler');
const { normalizeRecipientString } = require('../services/whatsappService');

function createSchedulesRouter({ getPool, waService }) {
  const router = express.Router();

  // GET /api/schedules (daftar jadwal pengingat milik user yang login)
  router.get('/', async (req, res, next) => {
    try {
      const pool = getPool();
      const [rows] = await pool.query(
        'SELECT * FROM wa_schedules WHERE user_id = ? ORDER BY id ASC',
        [req.user.id]
      );
      return res.json({ schedules: rows });
    } catch (err) {
      return next(err);
    }
  });

  // POST /api/schedules
  router.post('/', async (req, res, next) => {
    try {
      const userId = req.user.id;
      const {
        title,
        schedule_type = 'bill_due',
        recipient_phone = null,
        run_day = null,
        run_hour = 8,
        run_minute = 0,
        days_before_due = 3,
        custom_message = null,
        is_active = 1,
      } = req.body || {};

      if (!title || !['bill_due', 'weekly_kitchen', 'monthly_salary', 'custom'].includes(schedule_type)) {
        return res.status(400).json({ message: 'Judul dan tipe jadwal wajib valid' });
      }
      if (schedule_type === 'custom' && !String(custom_message || '').trim()) {
        return res.status(400).json({ message: 'Isi pesan custom wajib diisi' });
      }

      const normalizedRecipient =
        recipient_phone && String(recipient_phone).trim() ? normalizeRecipientString(recipient_phone) : null;
      if (recipient_phone && String(recipient_phone).trim() && !normalizedRecipient) {
        return res.status(400).json({ message: 'Format nomor WhatsApp tujuan tidak valid' });
      }

      const pool = getPool();
      const [result] = await pool.query(
        `INSERT INTO wa_schedules
         (user_id, title, schedule_type, recipient_phone, run_day, run_hour, run_minute, days_before_due, custom_message, is_active)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          userId,
          String(title).trim(),
          schedule_type,
          normalizedRecipient,
          run_day !== null && run_day !== '' ? Number(run_day) : null,
          Math.min(23, Math.max(0, Number(run_hour || 8))),
          Math.min(59, Math.max(0, Number(run_minute || 0))),
          Math.max(0, Number(days_before_due ?? 3)),
          custom_message ? String(custom_message).trim() : null,
          Number(is_active) ? 1 : 0,
        ]
      );

      return res.status(201).json({ id: result.insertId, message: 'Jadwal pengingat WhatsApp berhasil ditambahkan' });
    } catch (err) {
      return next(err);
    }
  });

  // PUT /api/schedules/:id
  router.put('/:id', async (req, res, next) => {
    try {
      const userId = req.user.id;
      const pool = getPool();
      const [existing] = await pool.query('SELECT * FROM wa_schedules WHERE id = ? AND user_id = ? LIMIT 1', [req.params.id, userId]);
      if (existing.length === 0) {
        return res.status(404).json({ message: 'Jadwal pengingat tidak ditemukan' });
      }

      const body = req.body || {};
      await pool.query(
        `UPDATE wa_schedules
         SET title = ?,
             schedule_type = ?,
             recipient_phone = ?,
             run_day = ?,
             run_hour = ?,
             run_minute = ?,
             days_before_due = ?,
             custom_message = ?,
             is_active = ?
         WHERE id = ? AND user_id = ?`,
        [
          body.title !== undefined ? String(body.title).trim() : existing[0].title,
          body.schedule_type !== undefined ? body.schedule_type : existing[0].schedule_type,
          body.recipient_phone !== undefined
            ? body.recipient_phone && String(body.recipient_phone).trim()
              ? normalizeRecipientString(body.recipient_phone) || null
              : null
            : existing[0].recipient_phone,
          body.run_day !== undefined ? (body.run_day === null || body.run_day === '' ? null : Number(body.run_day)) : existing[0].run_day,
          body.run_hour !== undefined ? Number(body.run_hour) : existing[0].run_hour,
          body.run_minute !== undefined ? Number(body.run_minute) : existing[0].run_minute,
          body.days_before_due !== undefined ? Number(body.days_before_due) : existing[0].days_before_due,
          body.custom_message !== undefined ? body.custom_message : existing[0].custom_message,
          body.is_active !== undefined ? (Number(body.is_active) ? 1 : 0) : existing[0].is_active,
          req.params.id,
          userId,
        ]
      );

      return res.json({ message: 'Jadwal pengingat berhasil diperbarui' });
    } catch (err) {
      return next(err);
    }
  });

  // DELETE /api/schedules/:id
  router.delete('/:id', async (req, res, next) => {
    try {
      const pool = getPool();
      const [del] = await pool.query('DELETE FROM wa_schedules WHERE id = ? AND user_id = ?', [req.params.id, req.user.id]);
      if (del.affectedRows === 0) {
        return res.status(404).json({ message: 'Jadwal tidak ditemukan' });
      }
      return res.json({ message: 'Jadwal pengingat berhasil dihapus' });
    } catch (err) {
      return next(err);
    }
  });

  // POST /api/schedules/:id/run-now (uji kirim pengingat langsung / mode simulasi bila WA belum connect)
  router.post('/:id/run-now', async (req, res, next) => {
    try {
      const pool = getPool();
      const [rows] = await pool.query(
        `SELECT s.*, u.phone_wa, u.full_name
         FROM wa_schedules s
         JOIN users u ON u.id = s.user_id
         WHERE s.id = ? AND s.user_id = ? LIMIT 1`,
        [req.params.id, req.user.id]
      );
      if (rows.length === 0) {
        return res.status(404).json({ message: 'Jadwal tidak ditemukan' });
      }

      const result = await executeSchedule(pool, waService, rows[0], {
        nowInfo: getNowInTimezone(),
        allowSimulation: true,
        manual: true,
      });

      if (!result.executed) {
        return res.status(400).json({ message: result.reason || 'Jadwal gagal dijalankan' });
      }

      return res.json({
        message:
          result.status === 'sent'
            ? 'Pengingat berhasil dikirim ke WhatsApp'
            : result.status === 'queued'
              ? 'Pengingat masuk ke Kantong Pengiriman & akan dikirim dengan simulasi mengetik'
              : 'WA belum terhubung — pengingat disimpan di Kantong Pengiriman & akan terkirim otomatis saat WA terkoneksi ulang',
        result,
      });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}

module.exports = createSchedulesRouter;
