const express = require('express');
const bcrypt = require('bcryptjs');
const { writeAuditLog } = require('../services/audit');
const { provisionUserWorkspace } = require('../services/userProvisioner');
const { normalizePhoneDisplay } = require('../services/whatsappService');

function createUsersRouter({ getPool }) {
  const router = express.Router();

  // GET /api/users
  router.get('/', async (req, res, next) => {
    try {
      const pool = getPool();
      const [rows] = await pool.query(
        'SELECT id, username, full_name, email, role, phone_wa, is_active, last_login_at, created_at FROM users ORDER BY id ASC'
      );
      return res.json({ users: rows });
    } catch (err) {
      return next(err);
    }
  });

  // POST /api/users
  router.post('/', async (req, res, next) => {
    const pool = getPool();
    const conn = await pool.getConnection();
    try {
      const {
        username,
        full_name,
        email = null,
        password,
        role = 'user',
        phone_wa = null,
        starter_template = 'family_13',
      } = req.body || {};

      if (!username || !full_name || !password || String(password).length < 6) {
        return res.status(400).json({ message: 'Username, nama lengkap, dan password (min 6 karakter) wajib diisi' });
      }
      if (!['admin', 'user'].includes(role)) {
        return res.status(400).json({ message: 'Role harus admin atau user' });
      }

      const normalizedPhone = phone_wa && String(phone_wa).trim() ? normalizePhoneDisplay(phone_wa) : null;
      if (phone_wa && String(phone_wa).trim() && !normalizedPhone) {
        return res.status(400).json({ message: 'Format nomor WhatsApp tidak valid (contoh: 0822-xxx, +62822xxx, atau 62822xxx)' });
      }

      const hash = await bcrypt.hash(String(password), 10);
      await conn.beginTransaction();
      const [result] = await conn.query(
        'INSERT INTO users (username, full_name, email, password_hash, role, phone_wa) VALUES (?, ?, ?, ?, ?, ?)',
        [String(username).trim(), String(full_name).trim(), email, hash, role, normalizedPhone]
      );

      await provisionUserWorkspace(conn, result.insertId, starter_template, String(full_name).trim());
      await conn.commit();

      await writeAuditLog(pool, {
        userId: req.user.id,
        action: 'CREATE_USER',
        entity: 'users',
        entityId: result.insertId,
        details: { username, role, starter_template },
      });

      return res.status(201).json({ id: result.insertId, message: 'Pengguna berhasil ditambahkan dengan ruang kantong sendiri' });
    } catch (err) {
      try {
        await conn.rollback();
      } catch (_) {}
      if (err.code === 'ER_DUP_ENTRY') {
        return res.status(409).json({ message: 'Username sudah terdaftar' });
      }
      return next(err);
    } finally {
      conn.release();
    }
  });

  // PUT /api/users/:id
  router.put('/:id', async (req, res, next) => {
    try {
      const { full_name, email, role, phone_wa, is_active, new_password } = req.body || {};
      const pool = getPool();

      const [existing] = await pool.query('SELECT id, username, role FROM users WHERE id = ? LIMIT 1', [req.params.id]);
      if (!existing || existing.length === 0) {
        return res.status(404).json({ message: 'Pengguna tidak ditemukan' });
      }

      if (Number(req.params.id) === Number(req.user.id) && is_active !== undefined && Number(is_active) === 0) {
        return res.status(400).json({ message: 'Tidak dapat menonaktifkan akun yang sedang Anda gunakan' });
      }

      let nextPhone = null;
      if (phone_wa !== undefined) {
        if (phone_wa && String(phone_wa).trim()) {
          nextPhone = normalizePhoneDisplay(phone_wa);
          if (!nextPhone) {
            return res.status(400).json({ message: 'Format nomor WhatsApp tidak valid' });
          }
        }
      }

      await pool.query(
        `UPDATE users
         SET full_name = COALESCE(?, full_name),
             email = COALESCE(?, email),
             role = COALESCE(?, role),
             phone_wa = COALESCE(?, phone_wa),
             is_active = COALESCE(?, is_active)
         WHERE id = ?`,
        [full_name ?? null, email ?? null, role ?? null, phone_wa !== undefined ? nextPhone : null, is_active ?? null, req.params.id]
      );

      if (new_password && String(new_password).length >= 6) {
        const hash = await bcrypt.hash(String(new_password), 10);
        await pool.query('UPDATE users SET password_hash = ? WHERE id = ?', [hash, req.params.id]);
      }

      await writeAuditLog(pool, {
        userId: req.user.id,
        action: 'UPDATE_USER',
        entity: 'users',
        entityId: req.params.id,
      });

      return res.json({ message: 'Data pengguna berhasil diperbarui' });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}

module.exports = createUsersRouter;
