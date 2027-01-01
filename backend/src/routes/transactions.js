const express = require('express');
const { calculateAutoSplit, formatRupiah } = require('../services/allocator');
const { buildAllocationMessage } = require('../services/whatsappService');
const { writeAuditLog } = require('../services/audit');

function createTransactionsRouter({ getPool, waService }) {
  const router = express.Router();

  async function fetchActivePockets(executor, userId) {
    const [rows] = await executor.query(
      `SELECT p.*, a.name AS account_name, a.bank_label
       FROM pockets p
       JOIN accounts a ON a.id = p.account_id
       WHERE p.user_id = ? AND p.is_active = 1
       ORDER BY COALESCE(p.parent_pocket_id, p.id) ASC, p.parent_pocket_id IS NOT NULL ASC, p.sort_order ASC, p.id ASC`,
      [userId]
    );
    return rows;
  }

  // POST /api/transactions/monthly-income/preview
  router.post('/monthly-income/preview', async (req, res, next) => {
    try {
      const { total_amount, mode = 'fixed_surplus', surplus_pocket_id = null, custom_allocations = null } = req.body || {};
      const pool = getPool();
      const pockets = await fetchActivePockets(pool, req.user.id);
      const preview = calculateAutoSplit({
        totalAmount: total_amount,
        pockets,
        mode,
        surplusPocketId: surplus_pocket_id,
        customAllocations: custom_allocations,
      });
      return res.json({ preview });
    } catch (err) {
      return res.status(400).json({ message: err.message });
    }
  });

  // POST /api/transactions/monthly-income
  router.post('/monthly-income', async (req, res, next) => {
    const pool = getPool();
    const conn = await pool.getConnection();
    try {
      const userId = req.user.id;
      const {
        period_month,
        income_date,
        source_name = 'Gaji Bulanan',
        total_amount,
        mode = 'fixed_surplus',
        surplus_pocket_id = null,
        custom_allocations = null,
        notes = '',
        send_wa = true,
      } = req.body || {};

      if (!/^\d{4}-\d{2}$/.test(period_month || '')) {
        return res.status(400).json({ message: 'Format periode harus YYYY-MM (contoh: 2027-01)' });
      }
      const dateStr = /^\d{4}-\d{2}-\d{2}$/.test(income_date || '')
        ? income_date
        : new Date().toISOString().slice(0, 10);

      await conn.beginTransaction();

      const pockets = await fetchActivePockets(conn, userId);
      const splitResult = calculateAutoSplit({
        totalAmount: total_amount,
        pockets,
        mode,
        surplusPocketId: surplus_pocket_id,
        customAllocations: custom_allocations,
      });

      const [batchRes] = await conn.query(
        `INSERT INTO monthly_income_batches
         (user_id, period_month, income_date, source_name, total_amount, split_mode, notes, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          userId,
          period_month,
          dateStr,
          String(source_name).trim(),
          splitResult.total_amount,
          splitResult.mode,
          notes || '',
          userId,
        ]
      );
      const batchId = batchRes.insertId;

      for (const item of splitResult.allocations) {
        if (item.allocated_amount <= 0) continue;

        const [lockedRows] = await conn.query(
          'SELECT current_balance FROM pockets WHERE id = ? AND user_id = ? FOR UPDATE',
          [item.pocket_id, userId]
        );
        if (lockedRows.length === 0) continue;

        const currentBal = Number(lockedRows[0]?.current_balance || 0);
        const nextBal = currentBal + item.allocated_amount;

        await conn.query('UPDATE pockets SET current_balance = ? WHERE id = ? AND user_id = ?', [nextBal, item.pocket_id, userId]);
        await conn.query(
          `INSERT INTO pocket_transactions
           (user_id, pocket_id, batch_id, tx_type, amount, balance_after, tx_date, category_tag, description, created_by)
           VALUES (?, ?, ?, 'allocation', ?, ?, ?, 'Alokasi Bulanan', ?, ?)`,
          [
            userId,
            item.pocket_id,
            batchId,
            item.allocated_amount,
            nextBal,
            dateStr,
            `Alokasi ${period_month} (${source_name}): ${item.name}`,
            userId,
          ]
        );
      }

      await conn.commit();

      await writeAuditLog(pool, {
        userId,
        action: 'MONTHLY_ALLOCATION',
        entity: 'monthly_income_batches',
        entityId: batchId,
        details: { period_month, total_amount: splitResult.total_amount, mode: splitResult.mode },
      });

      let waNotification = null;
      if (send_wa && waService) {
        const [waRows] = await pool.query('SELECT * FROM wa_settings WHERE id = 1 LIMIT 1');
        const waCfg = waRows?.[0];
        const recipients = req.user.phone_wa || waCfg?.target_numbers || '';
        if (waCfg && Number(waCfg.is_enabled) === 1 && Number(waCfg.notify_on_allocation) === 1 && recipients) {
          const msg = buildAllocationMessage(waCfg.allocation_template, {
            period: period_month,
            source: source_name,
            total: splitResult.total_amount,
            allocations: splitResult.allocations,
          });
          waNotification = await waService.sendMessage(pool, {
            recipients,
            message: msg,
            messageType: 'monthly_allocation',
            sentBy: userId,
            allowSimulation: false,
          });
        }
      }

      return res.status(201).json({
        message: `Dana sebesar ${formatRupiah(splitResult.total_amount)} berhasil dibagi otomatis ke ${splitResult.allocations.filter((a) => a.allocated_amount > 0).length} kantong`,
        batch_id: batchId,
        split_result: splitResult,
        wa_notification: waNotification,
      });
    } catch (err) {
      try {
        await conn.rollback();
      } catch (_) {}
      if (err.message && (err.message.includes('Total') || err.message.includes('Mode') || err.message.includes('kantong'))) {
        return res.status(400).json({ message: err.message });
      }
      return next(err);
    } finally {
      conn.release();
    }
  });

  // GET /api/transactions/monthly-batches
  router.get('/monthly-batches', async (req, res, next) => {
    try {
      const pool = getPool();
      const [batches] = await pool.query(
        `SELECT b.*, u.full_name AS created_by_name
         FROM monthly_income_batches b
         LEFT JOIN users u ON u.id = b.created_by
         WHERE b.user_id = ?
         ORDER BY b.income_date DESC, b.id DESC
         LIMIT 24`,
        [req.user.id]
      );
      return res.json({ batches });
    } catch (err) {
      return next(err);
    }
  });

  // GET /api/transactions
  router.get('/', async (req, res, next) => {
    try {
      const userId = req.user.id;
      const { pocket_id, account_id, tx_type, month, search, only_off_budget, limit = 50, offset = 0 } = req.query;
      const conditions = ['t.user_id = ?'];
      const params = [userId];

      if (account_id) {
        conditions.push('p.account_id = ?');
        params.push(Number(account_id));
      }
      if (pocket_id) {
        conditions.push('t.pocket_id = ?');
        params.push(Number(pocket_id));
      }
      if (tx_type) {
        conditions.push('t.tx_type = ?');
        params.push(String(tx_type));
      }
      if (only_off_budget === 'true') {
        conditions.push("t.category_tag LIKE 'Di Luar Pos:%'");
      }
      if (month && /^\d{4}-\d{2}$/.test(month)) {
        conditions.push("DATE_FORMAT(t.tx_date, '%Y-%m') = ?");
        params.push(month);
      }
      if (search) {
        conditions.push('(t.description LIKE ? OR p.name LIKE ? OR p.code LIKE ? OR t.category_tag LIKE ?)');
        const q = `%${String(search).trim()}%`;
        params.push(q, q, q, q);
      }

      const whereSql = `WHERE ${conditions.join(' AND ')}`;
      const safeLimit = Math.min(200, Math.max(1, Number(limit || 50)));
      const safeOffset = Math.max(0, Number(offset || 0));

      const pool = getPool();
      const [rows] = await pool.query(
        `SELECT t.*, p.code AS pocket_code, p.name AS pocket_name, p.category_group, a.bank_label, u.full_name AS created_by_name
         FROM pocket_transactions t
         JOIN pockets p ON p.id = t.pocket_id
         JOIN accounts a ON a.id = p.account_id
         LEFT JOIN users u ON u.id = t.created_by
         ${whereSql}
         ORDER BY t.tx_date DESC, t.id DESC
         LIMIT ? OFFSET ?`,
        [...params, safeLimit, safeOffset]
      );

      const [countRows] = await pool.query(
        `SELECT COUNT(*) AS total
         FROM pocket_transactions t
         JOIN pockets p ON p.id = t.pocket_id
         ${whereSql}`,
        params
      );

      return res.json({
        transactions: rows,
        total: Number(countRows[0]?.total || 0),
      });
    } catch (err) {
      return next(err);
    }
  });

  // POST /api/transactions/expense
  router.post('/expense', async (req, res, next) => {
    const pool = getPool();
    const conn = await pool.getConnection();
    try {
      const userId = req.user.id;
      const {
        pocket_id,
        amount,
        tx_date,
        week_number = null,
        is_off_budget = false,
        off_budget_category = '',
        category_tag = null,
        description,
        allow_negative = false,
      } = req.body || {};

      const numericAmt = Math.round(Number(amount || 0));
      if (!pocket_id || !Number.isFinite(numericAmt) || numericAmt <= 0 || !description) {
        return res.status(400).json({ message: 'Kantong, nominal (>0), dan keterangan wajib diisi' });
      }
      if (is_off_budget && !String(off_budget_category || '').trim()) {
        return res.status(400).json({ message: 'Silakan isi kategori belanja yang tidak sesuai pos sub-kantong' });
      }
      const dateStr = /^\d{4}-\d{2}-\d{2}$/.test(tx_date || '') ? tx_date : new Date().toISOString().slice(0, 10);

      await conn.beginTransaction();
      const [rows] = await conn.query('SELECT * FROM pockets WHERE id = ? AND user_id = ? FOR UPDATE', [Number(pocket_id), userId]);
      if (!rows || rows.length === 0) {
        await conn.rollback();
        return res.status(404).json({ message: 'Kantong tidak ditemukan' });
      }

      const pocket = rows[0];
      const currentBal = Number(pocket.current_balance || 0);
      const nextBal = currentBal - numericAmt;
      if (nextBal < 0 && !allow_negative) {
        await conn.rollback();
        return res.status(400).json({
          message: `Saldo kantong "${pocket.name}" tidak mencukupi (Saldo: ${formatRupiah(currentBal)}, Pengeluaran: ${formatRupiah(numericAmt)})`,
        });
      }

      const finalCategoryTag = is_off_budget
        ? `Di Luar Pos: ${String(off_budget_category).trim()}`
        : category_tag || pocket.name || 'Sesuai Pos';

      await conn.query('UPDATE pockets SET current_balance = ? WHERE id = ? AND user_id = ?', [nextBal, pocket.id, userId]);
      const [txRes] = await conn.query(
        `INSERT INTO pocket_transactions
         (user_id, pocket_id, tx_type, amount, balance_after, tx_date, week_number, category_tag, description, created_by)
         VALUES (?, ?, 'expense', ?, ?, ?, ?, ?, ?, ?)`,
        [
          userId,
          pocket.id,
          numericAmt,
          nextBal,
          dateStr,
          week_number ? Number(week_number) : null,
          finalCategoryTag,
          String(description).trim(),
          userId,
        ]
      );

      await conn.commit();

      if (waService && Number(pocket.monthly_allocation) > 0) {
        const [waRows] = await pool.query('SELECT * FROM wa_settings WHERE id = 1 LIMIT 1');
        const waCfg = waRows?.[0];
        const recipients = req.user.phone_wa || waCfg?.target_numbers || '';
        const threshold = Number(waCfg?.low_balance_threshold_pct || 20);
        const lowLimit = Math.round((Number(pocket.monthly_allocation) * threshold) / 100);
        if (
          waCfg &&
          Number(waCfg.is_enabled) === 1 &&
          Number(waCfg.notify_on_low_balance) === 1 &&
          recipients &&
          nextBal <= lowLimit &&
          waService.getStatus().state === 'ready'
        ) {
          const alertMsg = `⚠️ *PERINGATAN SALDO MENIPIS*\nKantong: *${pocket.code} ${pocket.name}*\nSisa Saldo: *${formatRupiah(nextBal)}*\nPengeluaran terakhir: ${formatRupiah(numericAmt)} (${description})`;
          waService.sendMessage(pool, {
            recipients,
            message: alertMsg,
            messageType: 'low_balance_alert',
            sentBy: userId,
          }).catch(() => {});
        }
      }

      return res.status(201).json({
        id: txRes.insertId,
        balance_after: nextBal,
        message: 'Pengeluaran berhasil dicatat',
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

  // POST /api/transactions/income
  router.post('/income', async (req, res, next) => {
    const pool = getPool();
    const conn = await pool.getConnection();
    try {
      const userId = req.user.id;
      const { pocket_id, amount, tx_date, description = 'Tambahan Dana Kantong' } = req.body || {};
      const numericAmt = Math.round(Number(amount || 0));
      if (!pocket_id || !Number.isFinite(numericAmt) || numericAmt <= 0) {
        return res.status(400).json({ message: 'Kantong dan nominal (>0) wajib diisi' });
      }
      const dateStr = /^\d{4}-\d{2}-\d{2}$/.test(tx_date || '') ? tx_date : new Date().toISOString().slice(0, 10);

      await conn.beginTransaction();
      const [rows] = await conn.query('SELECT * FROM pockets WHERE id = ? AND user_id = ? FOR UPDATE', [Number(pocket_id), userId]);
      if (!rows || rows.length === 0) {
        await conn.rollback();
        return res.status(404).json({ message: 'Kantong tidak ditemukan' });
      }

      const nextBal = Number(rows[0].current_balance || 0) + numericAmt;
      await conn.query('UPDATE pockets SET current_balance = ? WHERE id = ? AND user_id = ?', [nextBal, rows[0].id, userId]);
      const [txRes] = await conn.query(
        `INSERT INTO pocket_transactions
         (user_id, pocket_id, tx_type, amount, balance_after, tx_date, category_tag, description, created_by)
         VALUES (?, ?, 'income', ?, ?, ?, 'Pemasukan Langsung', ?, ?)`,
        [userId, rows[0].id, numericAmt, nextBal, dateStr, String(description).trim(), userId]
      );
      await conn.commit();

      return res.status(201).json({
        id: txRes.insertId,
        balance_after: nextBal,
        message: 'Pemasukan langsung berhasil ditambahkan ke kantong',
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

  // POST /api/transactions/transfer
  router.post('/transfer', async (req, res, next) => {
    const pool = getPool();
    const conn = await pool.getConnection();
    try {
      const userId = req.user.id;
      const { from_pocket_id, to_pocket_id, amount, tx_date, description = 'Mutasi antar kantong' } = req.body || {};
      const numericAmt = Math.round(Number(amount || 0));
      if (!from_pocket_id || !to_pocket_id || Number(from_pocket_id) === Number(to_pocket_id) || !Number.isFinite(numericAmt) || numericAmt <= 0) {
        return res.status(400).json({ message: 'Kantong asal dan tujuan harus berbeda dengan nominal > 0' });
      }
      const dateStr = /^\d{4}-\d{2}-\d{2}$/.test(tx_date || '') ? tx_date : new Date().toISOString().slice(0, 10);

      await conn.beginTransaction();
      const firstId = Math.min(Number(from_pocket_id), Number(to_pocket_id));
      const secondId = Math.max(Number(from_pocket_id), Number(to_pocket_id));
      const [locked] = await conn.query('SELECT * FROM pockets WHERE user_id = ? AND id IN (?, ?) ORDER BY id ASC FOR UPDATE', [userId, firstId, secondId]);

      const fromPocket = locked.find((p) => Number(p.id) === Number(from_pocket_id));
      const toPocket = locked.find((p) => Number(p.id) === Number(to_pocket_id));
      if (!fromPocket || !toPocket) {
        await conn.rollback();
        return res.status(404).json({ message: 'Kantong asal atau tujuan tidak ditemukan' });
      }

      if (Number(fromPocket.current_balance) < numericAmt) {
        await conn.rollback();
        return res.status(400).json({ message: `Saldo kantong "${fromPocket.name}" tidak mencukupi untuk transfer` });
      }

      const nextFromBal = Number(fromPocket.current_balance) - numericAmt;
      const nextToBal = Number(toPocket.current_balance) + numericAmt;

      await conn.query('UPDATE pockets SET current_balance = ? WHERE id = ? AND user_id = ?', [nextFromBal, fromPocket.id, userId]);
      await conn.query('UPDATE pockets SET current_balance = ? WHERE id = ? AND user_id = ?', [nextToBal, toPocket.id, userId]);

      const [outRes] = await conn.query(
        `INSERT INTO pocket_transactions
         (user_id, pocket_id, tx_type, amount, balance_after, tx_date, category_tag, description, created_by)
         VALUES (?, ?, 'transfer_out', ?, ?, ?, 'Transfer', ?, ?)`,
        [userId, fromPocket.id, numericAmt, nextFromBal, dateStr, `Transfer ke ${toPocket.code} ${toPocket.name}: ${description}`, userId]
      );

      await conn.query(
        `INSERT INTO pocket_transactions
         (user_id, pocket_id, tx_type, amount, balance_after, tx_date, category_tag, description, reference_tx_id, created_by)
         VALUES (?, ?, 'transfer_in', ?, ?, ?, 'Transfer', ?, ?, ?)`,
        [userId, toPocket.id, numericAmt, nextToBal, dateStr, `Transfer dari ${fromPocket.code} ${fromPocket.name}: ${description}`, outRes.insertId, userId]
      );

      await conn.commit();
      return res.status(201).json({ message: 'Transfer antar kantong berhasil diproses' });
    } catch (err) {
      try {
        await conn.rollback();
      } catch (_) {}
      return next(err);
    } finally {
      conn.release();
    }
  });

  // POST /api/transactions/reset-demo (reset transaksi milik user yang login ke Rp0)
  router.post('/reset-demo', async (req, res, next) => {
    const pool = getPool();
    const conn = await pool.getConnection();
    try {
      const userId = req.user.id;
      await conn.beginTransaction();
      await conn.query('DELETE FROM pocket_transactions WHERE user_id = ?', [userId]);
      await conn.query('DELETE FROM monthly_income_batches WHERE user_id = ?', [userId]);
      await conn.query('UPDATE pockets SET current_balance = 0 WHERE user_id = ?', [userId]);
      await conn.query('UPDATE bill_items SET last_paid_month = NULL WHERE user_id = ?', [userId]);
      await conn.commit();

      await writeAuditLog(pool, {
        userId,
        action: 'RESET_TRANSACTIONS',
        entity: 'pockets',
        details: { note: 'Reset seluruh transaksi ruang keuangan pribadi' },
      });

      return res.json({ message: 'Semua transaksi Anda berhasil direset ke Rp0. Konfigurasi kantong tetap tersimpan.' });
    } catch (err) {
      try {
        await conn.rollback();
      } catch (_) {}
      return next(err);
    } finally {
      conn.release();
    }
  });

  return router;
}

module.exports = createTransactionsRouter;
