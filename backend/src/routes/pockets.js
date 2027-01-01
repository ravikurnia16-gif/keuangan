const express = require('express');
const { writeAuditLog } = require('../services/audit');

function createPocketsRouter({ getPool }) {
  const router = express.Router();

  async function syncParentAllocation(executor, userId, parentPocketId) {
    if (!parentPocketId) return;
    const [sumRows] = await executor.query(
      'SELECT COALESCE(SUM(monthly_allocation), 0) AS total_sub FROM pockets WHERE user_id = ? AND parent_pocket_id = ? AND is_active = 1',
      [userId, parentPocketId]
    );
    const totalSub = Number(sumRows[0]?.total_sub || 0);
    await executor.query(
      'UPDATE pockets SET monthly_allocation = ? WHERE id = ? AND user_id = ?',
      [totalSub, parentPocketId, userId]
    );
  }

  // GET /api/pockets
  router.get('/', async (req, res, next) => {
    try {
      const includeInactive = req.query.include_inactive === 'true';
      const userId = req.user.id;
      const pool = getPool();
      const whereClause = includeInactive ? 'WHERE p.user_id = ?' : 'WHERE p.user_id = ? AND p.is_active = 1';
      const [rows] = await pool.query(
        `SELECT p.*, a.name AS account_name, a.bank_label, a.color AS account_color,
                parent.code AS parent_code, parent.name AS parent_name
         FROM pockets p
         JOIN accounts a ON a.id = p.account_id
         LEFT JOIN pockets parent ON parent.id = p.parent_pocket_id
         ${whereClause}
         ORDER BY COALESCE(p.parent_pocket_id, p.id) ASC, p.parent_pocket_id IS NOT NULL ASC, p.sort_order ASC, p.id ASC`,
        [userId]
      );

      const parentIdsWithChildren = new Set(
        rows.filter((r) => Number(r.is_active) === 1 && r.parent_pocket_id).map((r) => Number(r.parent_pocket_id))
      );

      const enriched = rows.map((r) => ({
        ...r,
        has_children: parentIdsWithChildren.has(Number(r.id)),
      }));

      return res.json({ pockets: enriched });
    } catch (err) {
      return next(err);
    }
  });

  // GET /api/pockets/accounts
  router.get('/accounts', async (req, res, next) => {
    try {
      const userId = req.user.id;
      const pool = getPool();
      const [rows] = await pool.query(
        `SELECT a.*,
                COALESCE(SUM(CASE WHEN p.is_active = 1 THEN p.current_balance ELSE 0 END), 0) AS total_balance,
                COALESCE(SUM(CASE WHEN p.is_active = 1 AND NOT EXISTS (
                  SELECT 1 FROM pockets c WHERE c.parent_pocket_id = p.id AND c.is_active = 1
                ) THEN p.monthly_allocation ELSE 0 END), 0) AS total_monthly_allocation,
                COUNT(DISTINCT CASE WHEN p.is_active = 1 THEN p.id END) AS pocket_count
         FROM accounts a
         LEFT JOIN pockets p ON p.account_id = a.id AND p.user_id = a.user_id
         WHERE a.user_id = ?
         GROUP BY a.id, a.user_id, a.code, a.name, a.bank_label, a.account_number, a.color, a.description, a.sort_order, a.is_active, a.created_at, a.updated_at
         ORDER BY a.sort_order ASC, a.id ASC`,
        [userId]
      );
      return res.json({ accounts: rows });
    } catch (err) {
      return next(err);
    }
  });

  // POST /api/pockets/accounts (semua user untuk ruang keuangannya sendiri)
  router.post('/accounts', async (req, res, next) => {
    try {
      const userId = req.user.id;
      const { code, name, bank_label, account_number = '', color = '#0f766e', description = '', sort_order = 10 } = req.body || {};
      if (!code || !name || !bank_label) {
        return res.status(400).json({ message: 'Kode, nama rekening, dan label bank wajib diisi' });
      }
      const pool = getPool();
      const [result] = await pool.query(
        'INSERT INTO accounts (user_id, code, name, bank_label, account_number, color, description, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        [userId, String(code).trim(), String(name).trim(), String(bank_label).trim(), String(account_number || ''), color, description, Number(sort_order || 10)]
      );
      await writeAuditLog(pool, {
        userId,
        action: 'CREATE_ACCOUNT',
        entity: 'accounts',
        entityId: result.insertId,
        details: { code, name },
      });
      return res.status(201).json({ id: result.insertId, message: 'Rekening / kelompok penyimpanan berhasil ditambahkan' });
    } catch (err) {
      if (err.code === 'ER_DUP_ENTRY') {
        return res.status(409).json({ message: 'Kode rekening sudah Anda gunakan' });
      }
      return next(err);
    }
  });

  // PUT /api/pockets/accounts/:id
  router.put('/accounts/:id', async (req, res, next) => {
    try {
      const userId = req.user.id;
      const { name, bank_label, account_number, color, description, sort_order, is_active } = req.body || {};
      const pool = getPool();
      const [existing] = await pool.query('SELECT id FROM accounts WHERE id = ? AND user_id = ? LIMIT 1', [req.params.id, userId]);
      if (!existing || existing.length === 0) {
        return res.status(404).json({ message: 'Rekening tidak ditemukan' });
      }
      await pool.query(
        `UPDATE accounts
         SET name = COALESCE(?, name),
             bank_label = COALESCE(?, bank_label),
             account_number = COALESCE(?, account_number),
             color = COALESCE(?, color),
             description = COALESCE(?, description),
             sort_order = COALESCE(?, sort_order),
             is_active = COALESCE(?, is_active)
         WHERE id = ? AND user_id = ?`,
        [name ?? null, bank_label ?? null, account_number ?? null, color ?? null, description ?? null, sort_order ?? null, is_active ?? null, req.params.id, userId]
      );
      return res.json({ message: 'Data rekening berhasil diperbarui' });
    } catch (err) {
      return next(err);
    }
  });

  // DELETE /api/pockets/accounts/:id
  router.delete('/accounts/:id', async (req, res, next) => {
    try {
      const userId = req.user.id;
      const pool = getPool();
      const [used] = await pool.query('SELECT id FROM pockets WHERE account_id = ? AND user_id = ? LIMIT 1', [req.params.id, userId]);
      if (used.length > 0) {
        return res.status(400).json({ message: 'Rekening masih memiliki kantong. Hapus atau pindahkan kantongnya terlebih dahulu.' });
      }
      const [del] = await pool.query('DELETE FROM accounts WHERE id = ? AND user_id = ?', [req.params.id, userId]);
      if (del.affectedRows === 0) {
        return res.status(404).json({ message: 'Rekening tidak ditemukan' });
      }
      return res.json({ message: 'Rekening berhasil dihapus' });
    } catch (err) {
      return next(err);
    }
  });

  // PUT /api/pockets/bulk (edit massal anggaran banyak kantong sekaligus)
  router.put('/bulk', async (req, res, next) => {
    const pool = getPool();
    const conn = await pool.getConnection();
    try {
      const userId = req.user.id;
      const items = req.body?.items;
      if (!Array.isArray(items) || items.length === 0) {
        return res.status(400).json({ message: 'Daftar pembaruan kantong tidak boleh kosong' });
      }

      await conn.beginTransaction();
      const touchedParents = new Set();

      for (const item of items) {
        const alloc = Math.round(Number(item.monthly_allocation || 0));
        if (!Number.isFinite(alloc) || alloc < 0) {
          await conn.rollback();
          return res.status(400).json({ message: 'Nominal alokasi tidak boleh negatif' });
        }
        const [rows] = await conn.query(
          'SELECT id, parent_pocket_id FROM pockets WHERE id = ? AND user_id = ? LIMIT 1',
          [Number(item.id), userId]
        );
        if (rows.length === 0) continue;

        await conn.query(
          `UPDATE pockets
           SET monthly_allocation = ?,
               priority = COALESCE(?, priority),
               is_active = COALESCE(?, is_active)
           WHERE id = ? AND user_id = ?`,
          [
            alloc,
            item.priority !== undefined ? Number(item.priority) : null,
            item.is_active !== undefined ? (Number(item.is_active) === 1 ? 1 : 0) : null,
            Number(item.id),
            userId,
          ]
        );

        if (rows[0].parent_pocket_id) {
          touchedParents.add(Number(rows[0].parent_pocket_id));
        }
      }

      for (const parentId of touchedParents) {
        await syncParentAllocation(conn, userId, parentId);
      }

      await conn.commit();
      await writeAuditLog(pool, {
        userId,
        action: 'BULK_UPDATE_POCKETS',
        entity: 'pockets',
        details: { count: items.length },
      });

      return res.json({ message: `${items.length} kantong berhasil diperbarui sekaligus` });
    } catch (err) {
      try {
        await conn.rollback();
      } catch (_) {}
      return next(err);
    } finally {
      conn.release();
    }
  });

  // POST /api/pockets (tambah kantong atau sub-kantong baru)
  router.post('/', async (req, res, next) => {
    const pool = getPool();
    const conn = await pool.getConnection();
    try {
      const userId = req.user.id;
      const {
        account_id,
        parent_pocket_id = null,
        code,
        category_group,
        name,
        description = '',
        monthly_allocation = 0,
        recorded_bill_amount = null,
        buffer_amount = null,
        weekly_budget = null,
        target_amount = null,
        target_period_label = null,
        priority = 20,
        is_surplus_target = 0,
        sort_order = 20,
      } = req.body || {};

      let resolvedAccountId = account_id ? Number(account_id) : null;
      let resolvedGroup = category_group ? String(category_group).trim() : '';
      let resolvedParentId = parent_pocket_id ? Number(parent_pocket_id) : null;

      if (resolvedParentId) {
        const [parentRows] = await conn.query(
          'SELECT id, account_id, category_group, parent_pocket_id FROM pockets WHERE id = ? AND user_id = ? LIMIT 1',
          [resolvedParentId, userId]
        );
        if (parentRows.length === 0) {
          return res.status(404).json({ message: 'Kantong induk tidak ditemukan' });
        }
        if (parentRows[0].parent_pocket_id) {
          return res.status(400).json({ message: 'Sub-kantong hanya mendukung maksimal 1 tingkat di bawah kantong induk' });
        }
        if (!resolvedAccountId) resolvedAccountId = parentRows[0].account_id;
        if (!resolvedGroup) resolvedGroup = parentRows[0].category_group;
      }

      if (!resolvedAccountId || !code || !resolvedGroup || !name) {
        return res.status(400).json({ message: 'Rekening, kode kantong, kelompok, dan nama kantong wajib diisi' });
      }

      const [accCheck] = await conn.query('SELECT id FROM accounts WHERE id = ? AND user_id = ? LIMIT 1', [resolvedAccountId, userId]);
      if (accCheck.length === 0) {
        return res.status(404).json({ message: 'Rekening penyimpanan tidak ditemukan' });
      }

      await conn.beginTransaction();
      if (Number(is_surplus_target) === 1) {
        await conn.query('UPDATE pockets SET is_surplus_target = 0 WHERE user_id = ?', [userId]);
      }

      const [result] = await conn.query(
        `INSERT INTO pockets
         (user_id, account_id, parent_pocket_id, code, category_group, name, description, monthly_allocation, recorded_bill_amount, buffer_amount, weekly_budget, target_amount, target_period_label, priority, is_surplus_target, sort_order)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          userId,
          resolvedAccountId,
          resolvedParentId,
          String(code).trim(),
          resolvedGroup,
          String(name).trim(),
          description,
          Math.round(Number(monthly_allocation || 0)),
          recorded_bill_amount !== null && recorded_bill_amount !== '' ? Math.round(Number(recorded_bill_amount)) : null,
          buffer_amount !== null && buffer_amount !== '' ? Math.round(Number(buffer_amount)) : null,
          weekly_budget !== null && weekly_budget !== '' ? Math.round(Number(weekly_budget)) : null,
          target_amount !== null && target_amount !== '' ? Math.round(Number(target_amount)) : null,
          target_period_label || null,
          Number(priority || 20),
          Number(is_surplus_target) === 1 ? 1 : 0,
          Number(sort_order || 20),
        ]
      );

      if (resolvedParentId) {
        await syncParentAllocation(conn, userId, resolvedParentId);
      }

      await conn.commit();
      await writeAuditLog(pool, {
        userId,
        action: resolvedParentId ? 'CREATE_SUB_POCKET' : 'CREATE_POCKET',
        entity: 'pockets',
        entityId: result.insertId,
        details: { code, name, monthly_allocation, parent_pocket_id: resolvedParentId },
      });

      return res.status(201).json({
        id: result.insertId,
        message: resolvedParentId ? 'Sub-kantong baru berhasil ditambahkan' : 'Kantong baru berhasil dibuat',
      });
    } catch (err) {
      try {
        await conn.rollback();
      } catch (_) {}
      if (err.code === 'ER_DUP_ENTRY') {
        return res.status(409).json({ message: 'Kode kantong sudah Anda gunakan' });
      }
      return next(err);
    } finally {
      conn.release();
    }
  });

  // PUT /api/pockets/:id
  router.put('/:id', async (req, res, next) => {
    const pool = getPool();
    const conn = await pool.getConnection();
    try {
      const userId = req.user.id;
      const [existing] = await conn.query('SELECT * FROM pockets WHERE id = ? AND user_id = ? LIMIT 1', [req.params.id, userId]);
      if (!existing || existing.length === 0) {
        return res.status(404).json({ message: 'Kantong tidak ditemukan' });
      }

      const body = req.body || {};
      const nextParentId =
        body.parent_pocket_id !== undefined
          ? body.parent_pocket_id
            ? Number(body.parent_pocket_id)
            : null
          : existing[0].parent_pocket_id;

      if (nextParentId && Number(nextParentId) === Number(req.params.id)) {
        return res.status(400).json({ message: 'Kantong tidak dapat menjadi induk dirinya sendiri' });
      }

      const nextAlloc =
        body.monthly_allocation !== undefined ? Math.round(Number(body.monthly_allocation)) : existing[0].monthly_allocation;
      if (!Number.isFinite(nextAlloc) || nextAlloc < 0) {
        return res.status(400).json({ message: 'Nominal alokasi bulanan tidak valid' });
      }

      await conn.beginTransaction();
      if (Number(body.is_surplus_target) === 1) {
        await conn.query('UPDATE pockets SET is_surplus_target = 0 WHERE user_id = ? AND id <> ?', [userId, req.params.id]);
      }

      await conn.query(
        `UPDATE pockets
         SET account_id = ?,
             parent_pocket_id = ?,
             category_group = ?,
             name = ?,
             description = ?,
             monthly_allocation = ?,
             recorded_bill_amount = ?,
             buffer_amount = ?,
             weekly_budget = ?,
             target_amount = ?,
             target_period_label = ?,
             priority = ?,
             is_surplus_target = ?,
             is_active = ?,
             sort_order = ?
         WHERE id = ? AND user_id = ?`,
        [
          body.account_id !== undefined ? Number(body.account_id) : existing[0].account_id,
          nextParentId,
          body.category_group !== undefined ? String(body.category_group).trim() : existing[0].category_group,
          body.name !== undefined ? String(body.name).trim() : existing[0].name,
          body.description !== undefined ? body.description : existing[0].description,
          nextAlloc,
          body.recorded_bill_amount !== undefined
            ? body.recorded_bill_amount === null || body.recorded_bill_amount === ''
              ? null
              : Math.round(Number(body.recorded_bill_amount))
            : existing[0].recorded_bill_amount,
          body.buffer_amount !== undefined
            ? body.buffer_amount === null || body.buffer_amount === ''
              ? null
              : Math.round(Number(body.buffer_amount))
            : existing[0].buffer_amount,
          body.weekly_budget !== undefined
            ? body.weekly_budget === null || body.weekly_budget === ''
              ? null
              : Math.round(Number(body.weekly_budget))
            : existing[0].weekly_budget,
          body.target_amount !== undefined
            ? body.target_amount === null || body.target_amount === ''
              ? null
              : Math.round(Number(body.target_amount))
            : existing[0].target_amount,
          body.target_period_label !== undefined ? body.target_period_label : existing[0].target_period_label,
          body.priority !== undefined ? Number(body.priority) : existing[0].priority,
          body.is_surplus_target !== undefined ? (Number(body.is_surplus_target) === 1 ? 1 : 0) : existing[0].is_surplus_target,
          body.is_active !== undefined ? (Number(body.is_active) === 1 ? 1 : 0) : existing[0].is_active,
          body.sort_order !== undefined ? Number(body.sort_order) : existing[0].sort_order,
          req.params.id,
          userId,
        ]
      );

      if (existing[0].parent_pocket_id) {
        await syncParentAllocation(conn, userId, existing[0].parent_pocket_id);
      }
      if (nextParentId) {
        await syncParentAllocation(conn, userId, nextParentId);
      }

      await conn.commit();
      await writeAuditLog(pool, {
        userId,
        action: 'UPDATE_POCKET',
        entity: 'pockets',
        entityId: req.params.id,
        details: { monthly_allocation: nextAlloc, name: body.name ?? existing[0].name },
      });

      return res.json({ message: 'Pengaturan kantong berhasil diperbarui' });
    } catch (err) {
      try {
        await conn.rollback();
      } catch (_) {}
      return next(err);
    } finally {
      conn.release();
    }
  });

  // DELETE /api/pockets/:id
  router.delete('/:id', async (req, res, next) => {
    const pool = getPool();
    const conn = await pool.getConnection();
    try {
      const userId = req.user.id;
      const [rows] = await conn.query('SELECT * FROM pockets WHERE id = ? AND user_id = ? LIMIT 1', [req.params.id, userId]);
      if (rows.length === 0) {
        return res.status(404).json({ message: 'Kantong tidak ditemukan' });
      }
      const pocket = rows[0];

      const [children] = await conn.query('SELECT id FROM pockets WHERE parent_pocket_id = ? AND user_id = ? AND is_active = 1 LIMIT 1', [pocket.id, userId]);
      if (children.length > 0) {
        return res.status(400).json({ message: 'Kantong ini masih memiliki sub-kantong aktif. Hapus atau nonaktifkan sub-kantong terlebih dahulu.' });
      }

      const [txRows] = await conn.query('SELECT id FROM pocket_transactions WHERE pocket_id = ? AND user_id = ? LIMIT 1', [pocket.id, userId]);
      await conn.beginTransaction();
      if (txRows.length > 0 || Number(pocket.current_balance) !== 0) {
        // Nonaktifkan saja agar riwayat transaksi lama tetap utuh
        await conn.query('UPDATE pockets SET is_active = 0 WHERE id = ? AND user_id = ?', [pocket.id, userId]);
      } else {
        await conn.query('DELETE FROM pockets WHERE id = ? AND user_id = ?', [pocket.id, userId]);
      }

      if (pocket.parent_pocket_id) {
        await syncParentAllocation(conn, userId, pocket.parent_pocket_id);
      }
      await conn.commit();

      return res.json({
        message: txRows.length > 0
          ? 'Kantong dinonaktifkan (riwayat transaksi terdahulu tetap aman)'
          : 'Kantong berhasil dihapus permanen',
      });
    } catch (err) {
      try {
        await conn.rollback();
      } catch (_) {}
      return next(err);
    } finally {
      conn.release();
    }
  });

  // GET /api/pockets/bills
  router.get('/bills', async (req, res, next) => {
    try {
      const userId = req.user.id;
      const pool = getPool();
      const [rows] = await pool.query(
        `SELECT b.*, p.code AS pocket_code, p.name AS pocket_name
         FROM bill_items b
         JOIN pockets p ON p.id = b.pocket_id
         WHERE b.user_id = ? AND b.is_active = 1
         ORDER BY b.due_day ASC, b.id ASC`,
        [userId]
      );
      return res.json({ bills: rows });
    } catch (err) {
      return next(err);
    }
  });

  // POST /api/pockets/bills
  router.post('/bills', async (req, res, next) => {
    try {
      const userId = req.user.id;
      const { pocket_id, name, estimated_amount = 0, due_day = 15, notes = '' } = req.body || {};
      if (!pocket_id || !name) {
        return res.status(400).json({ message: 'Kantong dan nama tagihan wajib diisi' });
      }
      const pool = getPool();
      const [pCheck] = await pool.query('SELECT id FROM pockets WHERE id = ? AND user_id = ? LIMIT 1', [Number(pocket_id), userId]);
      if (pCheck.length === 0) {
        return res.status(404).json({ message: 'Kantong tidak ditemukan' });
      }
      const [result] = await pool.query(
        'INSERT INTO bill_items (user_id, pocket_id, name, estimated_amount, due_day, notes) VALUES (?, ?, ?, ?, ?, ?)',
        [userId, Number(pocket_id), String(name).trim(), Math.round(Number(estimated_amount || 0)), Number(due_day || 15), notes]
      );
      return res.status(201).json({ id: result.insertId, message: 'Item tagihan berhasil ditambahkan' });
    } catch (err) {
      return next(err);
    }
  });

  // POST /api/pockets/bills/:id/toggle
  router.post('/bills/:id/toggle', async (req, res, next) => {
    try {
      const userId = req.user.id;
      const { month } = req.body || {};
      const targetMonth = /^\d{4}-\d{2}$/.test(month || '') ? month : new Date().toISOString().slice(0, 7);
      const pool = getPool();
      const [rows] = await pool.query('SELECT * FROM bill_items WHERE id = ? AND user_id = ? LIMIT 1', [req.params.id, userId]);
      if (!rows || rows.length === 0) {
        return res.status(404).json({ message: 'Tagihan tidak ditemukan' });
      }
      const isPaid = rows[0].last_paid_month === targetMonth;
      const nextMonth = isPaid ? null : targetMonth;
      await pool.query('UPDATE bill_items SET last_paid_month = ? WHERE id = ? AND user_id = ?', [nextMonth, req.params.id, userId]);
      return res.json({
        is_paid_this_month: !isPaid,
        last_paid_month: nextMonth,
        message: !isPaid ? 'Tagihan ditandai sudah dibayar bulan ini' : 'Status pembayaran tagihan dibatalkan',
      });
    } catch (err) {
      return next(err);
    }
  });

  // DELETE /api/pockets/bills/:id
  router.delete('/bills/:id', async (req, res, next) => {
    try {
      const userId = req.user.id;
      const pool = getPool();
      const [del] = await pool.query('DELETE FROM bill_items WHERE id = ? AND user_id = ?', [req.params.id, userId]);
      if (del.affectedRows === 0) {
        return res.status(404).json({ message: 'Item tagihan tidak ditemukan' });
      }
      return res.json({ message: 'Item tagihan dihapus' });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}

module.exports = createPocketsRouter;
