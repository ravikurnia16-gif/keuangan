const express = require('express');
const bcrypt = require('bcryptjs');
const { signUserToken, createAuthMiddleware } = require('../middleware/auth');
const { writeAuditLog } = require('../services/audit');
const { provisionUserWorkspace } = require('../services/userProvisioner');
const { normalizePhoneDisplay } = require('../services/whatsappService');

function createAuthRouter({ getPool }) {
  const router = express.Router();
  const authenticate = createAuthMiddleware(getPool);

  // POST /api/auth/register (pendaftaran mandiri user baru)
  router.post('/register', async (req, res, next) => {
    const pool = getPool();
    const conn = await pool.getConnection();
    try {
      const {
        username,
        full_name,
        email = null,
        phone_wa = null,
        password,
        starter_template = 'family_13',
      } = req.body || {};

      const cleanUsername = String(username || '').trim().toLowerCase();
      const cleanName = String(full_name || '').trim();
      if (!/^[a-z0-9._-]{3,40}$/.test(cleanUsername)) {
        return res.status(400).json({
          message: 'Username minimal 3 karakter (hanya huruf kecil, angka, titik, garis bawah, atau strip)',
        });
      }
      if (!cleanName) {
        return res.status(400).json({ message: 'Nama lengkap wajib diisi' });
      }
      if (!password || String(password).length < 6) {
        return res.status(400).json({ message: 'Password minimal 6 karakter' });
      }

      const allowedTemplates = ['family_13', 'simple_3', 'empty'];
      const chosenTemplate = allowedTemplates.includes(starter_template) ? starter_template : 'family_13';

      await conn.beginTransaction();
      const [existing] = await conn.query('SELECT id FROM users WHERE username = ? LIMIT 1', [cleanUsername]);
      if (existing.length > 0) {
        await conn.rollback();
        return res.status(409).json({ message: 'Username sudah dipakai. Silakan pilih username lain.' });
      }

      const normalizedPhone = phone_wa && String(phone_wa).trim() ? normalizePhoneDisplay(phone_wa) : null;
      if (phone_wa && String(phone_wa).trim() && !normalizedPhone) {
        return res.status(400).json({ message: 'Format nomor WhatsApp tidak valid (contoh: 0822-xxx, +62822xxx, atau 62822xxx)' });
      }

      const hash = await bcrypt.hash(String(password), 10);
      const [insertRes] = await conn.query(
        'INSERT INTO users (username, full_name, email, password_hash, role, phone_wa, is_active) VALUES (?, ?, ?, ?, ?, ?, 1)',
        [cleanUsername, cleanName, email ? String(email).trim() : null, hash, 'user', normalizedPhone]
      );

      const newUserId = insertRes.insertId;
      await provisionUserWorkspace(conn, newUserId, chosenTemplate, cleanName);
      await conn.commit();

      const newUser = {
        id: newUserId,
        username: cleanUsername,
        full_name: cleanName,
        email: email ? String(email).trim() : null,
        role: 'user',
        phone_wa: normalizedPhone,
      };

      await writeAuditLog(pool, {
        userId: newUserId,
        action: 'REGISTER',
        entity: 'users',
        entityId: newUserId,
        details: { username: cleanUsername, starter_template: chosenTemplate },
      });

      const token = signUserToken(newUser);
      return res.status(201).json({
        message: 'Pendaftaran berhasil! Ruang keuangan pribadi Anda siap digunakan.',
        token,
        user: newUser,
      });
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

  // POST /api/auth/login
  router.post('/login', async (req, res, next) => {
    try {
      const { username, password } = req.body || {};
      if (!username || !password) {
        return res.status(400).json({ message: 'Username dan password wajib diisi' });
      }

      const pool = getPool();
      const [rows] = await pool.query(
        'SELECT id, username, full_name, email, password_hash, role, phone_wa, is_active FROM users WHERE username = ? LIMIT 1',
        [String(username).trim()]
      );

      if (!rows || rows.length === 0) {
        return res.status(401).json({ message: 'Username atau password salah' });
      }

      const user = rows[0];
      if (Number(user.is_active) !== 1) {
        return res.status(403).json({ message: 'Akun Anda sedang dinonaktifkan oleh admin' });
      }

      const valid = await bcrypt.compare(String(password), user.password_hash);
      if (!valid) {
        return res.status(401).json({ message: 'Username atau password salah' });
      }

      await pool.query('UPDATE users SET last_login_at = NOW() WHERE id = ?', [user.id]);
      await provisionUserWorkspace(pool, user.id, 'family_13', user.full_name || user.username);
      await writeAuditLog(pool, {
        userId: user.id,
        action: 'LOGIN',
        entity: 'users',
        entityId: user.id,
        details: { username: user.username, role: user.role },
      });

      const token = signUserToken(user);
      return res.json({
        token,
        user: {
          id: user.id,
          username: user.username,
          full_name: user.full_name,
          email: user.email,
          role: user.role,
          phone_wa: user.phone_wa,
        },
      });
    } catch (err) {
      return next(err);
    }
  });

  // GET /api/auth/me
  router.get('/me', authenticate, async (req, res) => {
    return res.json({ user: req.user });
  });

  // PUT /api/auth/profile
  router.put('/profile', authenticate, async (req, res, next) => {
    try {
      const { full_name, email, phone_wa } = req.body || {};
      if (!full_name || !String(full_name).trim()) {
        return res.status(400).json({ message: 'Nama lengkap wajib diisi' });
      }
      const normalizedPhone = phone_wa && String(phone_wa).trim() ? normalizePhoneDisplay(phone_wa) : null;
      if (phone_wa && String(phone_wa).trim() && !normalizedPhone) {
        return res.status(400).json({ message: 'Format nomor WhatsApp tidak valid (contoh: 0822-xxx, +62822xxx, atau 62822xxx)' });
      }
      const pool = getPool();
      await pool.query(
        'UPDATE users SET full_name = ?, email = ?, phone_wa = ? WHERE id = ?',
        [String(full_name).trim(), email ? String(email).trim() : null, normalizedPhone, req.user.id]
      );
      const [rows] = await pool.query(
        'SELECT id, username, full_name, email, role, phone_wa, is_active FROM users WHERE id = ? LIMIT 1',
        [req.user.id]
      );
      return res.json({ message: 'Profil berhasil diperbarui', user: rows[0] });
    } catch (err) {
      return next(err);
    }
  });

  // PUT /api/auth/password
  router.put('/password', authenticate, async (req, res, next) => {
    try {
      const { current_password, new_password } = req.body || {};
      if (!current_password || !new_password || String(new_password).length < 6) {
        return res.status(400).json({ message: 'Password lama wajib diisi dan password baru minimal 6 karakter' });
      }

      const pool = getPool();
      const [rows] = await pool.query('SELECT password_hash FROM users WHERE id = ? LIMIT 1', [req.user.id]);
      if (!rows || rows.length === 0) {
        return res.status(404).json({ message: 'Pengguna tidak ditemukan' });
      }

      const match = await bcrypt.compare(String(current_password), rows[0].password_hash);
      if (!match) {
        return res.status(400).json({ message: 'Password lama tidak sesuai' });
      }

      const newHash = await bcrypt.hash(String(new_password), 10);
      await pool.query('UPDATE users SET password_hash = ? WHERE id = ?', [newHash, req.user.id]);
      await writeAuditLog(pool, {
        userId: req.user.id,
        action: 'CHANGE_PASSWORD',
        entity: 'users',
        entityId: req.user.id,
      });

      return res.json({ message: 'Password berhasil diperbarui' });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}

module.exports = createAuthRouter;
