const express = require('express');

function getCurrentMonthStr() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

function createDashboardRouter({ getPool }) {
  const router = express.Router();

  // GET /api/dashboard?month=YYYY-MM
  router.get('/', async (req, res, next) => {
    try {
      const month = /^\d{4}-\d{2}$/.test(req.query.month || '') ? req.query.month : getCurrentMonthStr();
      const userId = req.user.id;
      const pool = getPool();

      const [accounts] = await pool.query(
        'SELECT id, user_id, code, name, bank_label, account_number, color, description, sort_order FROM accounts WHERE user_id = ? AND is_active = 1 ORDER BY sort_order ASC, id ASC',
        [userId]
      );

      const [pockets] = await pool.query(
        `SELECT p.*, a.name AS account_name, a.bank_label, a.color AS account_color
         FROM pockets p
         JOIN accounts a ON a.id = p.account_id
         WHERE p.user_id = ? AND p.is_active = 1
         ORDER BY p.sort_order ASC, p.id ASC`,
        [userId]
      );

      const [monthlyPocketStats] = await pool.query(
        `SELECT
           pocket_id,
           COALESCE(SUM(CASE WHEN tx_type IN ('allocation', 'income', 'transfer_in') THEN amount ELSE 0 END), 0) AS inflow_month,
           COALESCE(SUM(CASE WHEN tx_type IN ('expense', 'transfer_out') THEN amount ELSE 0 END), 0) AS outflow_month
         FROM pocket_transactions
         WHERE user_id = ? AND DATE_FORMAT(tx_date, '%Y-%m') = ?
         GROUP BY pocket_id`,
        [userId, month]
      );

      const statMap = new Map(monthlyPocketStats.map((r) => [Number(r.pocket_id), r]));

      // Cari kantong mingguan (misal Kebutuhan Dapur dengan weekly_budget > 0)
      const weeklyPocket = pockets.find((p) => Number(p.weekly_budget || 0) > 0) || pockets.find((p) => p.code === '1D');
      let weeklyRows = [];
      if (weeklyPocket) {
        const [wRows] = await pool.query(
          `SELECT week_number, COALESCE(SUM(amount), 0) AS spent
           FROM pocket_transactions
           WHERE user_id = ?
             AND pocket_id = ?
             AND tx_type = 'expense'
             AND DATE_FORMAT(tx_date, '%Y-%m') = ?
             AND week_number IS NOT NULL
           GROUP BY week_number
           ORDER BY week_number ASC`,
          [userId, weeklyPocket.id, month]
        );
        weeklyRows = wRows;
      }

      const [bills] = await pool.query(
        `SELECT b.*, p.code AS pocket_code, p.name AS pocket_name
         FROM bill_items b
         JOIN pockets p ON p.id = b.pocket_id
         WHERE b.user_id = ? AND b.is_active = 1
         ORDER BY b.due_day ASC, b.id ASC`,
        [userId]
      );

      const [recentTx] = await pool.query(
        `SELECT t.*, p.code AS pocket_code, p.name AS pocket_name, a.bank_label, u.full_name AS created_by_name
         FROM pocket_transactions t
         JOIN pockets p ON p.id = t.pocket_id
         JOIN accounts a ON a.id = p.account_id
         LEFT JOIN users u ON u.id = t.created_by
         WHERE t.user_id = ?
         ORDER BY t.tx_date DESC, t.id DESC
         LIMIT 12`,
        [userId]
      );

      const [batchesThisMonth] = await pool.query(
        `SELECT b.*, u.full_name AS created_by_name
         FROM monthly_income_batches b
         LEFT JOIN users u ON u.id = b.created_by
         WHERE b.user_id = ? AND b.period_month = ?
         ORDER BY b.id DESC`,
        [userId, month]
      );

      const [settingRows] = await pool.query(
        'SELECT setting_key, setting_value FROM app_settings WHERE user_id = ?',
        [userId]
      );
      const userSettings = Object.fromEntries(settingRows.map((r) => [r.setting_key, r.setting_value]));
      const lowPct = Number(userSettings.low_balance_alert_pct || 20);

      // Identifikasi parent pocket yang punya sub-kantong aktif agar tidak terhitung ganda
      const childrenByParent = new Map();
      for (const p of pockets) {
        if (p.parent_pocket_id) {
          const pid = Number(p.parent_pocket_id);
          if (!childrenByParent.has(pid)) childrenByParent.set(pid, []);
          childrenByParent.get(pid).push(p);
        }
      }

      const enrichedPockets = pockets.map((p) => {
        const st = statMap.get(Number(p.id)) || { inflow_month: 0, outflow_month: 0 };
        const children = childrenByParent.get(Number(p.id)) || [];
        const hasChildren = children.length > 0;
        const effectiveAllocation = hasChildren
          ? children.reduce((s, c) => s + Number(c.monthly_allocation || 0), 0)
          : Number(p.monthly_allocation || 0);
        const effectiveBalance = hasChildren
          ? Number(p.current_balance || 0) + children.reduce((s, c) => s + Number(c.current_balance || 0), 0)
          : Number(p.current_balance || 0);
        const target = Number(p.target_amount || 0);
        const isLowBalance = !hasChildren && effectiveAllocation > 0 && effectiveBalance <= Math.round((effectiveAllocation * lowPct) / 100);
        const targetProgressPct = target > 0 ? Math.min(100, Math.round((effectiveBalance / target) * 100)) : null;

        return {
          ...p,
          has_children: hasChildren,
          children_count: children.length,
          effective_allocation: effectiveAllocation,
          effective_balance: effectiveBalance,
          inflow_month: Number(st.inflow_month || 0),
          outflow_month: Number(st.outflow_month || 0),
          is_low_balance: isLowBalance,
          target_progress_pct: targetProgressPct,
        };
      });

      const leafPockets = enrichedPockets.filter((p) => !p.has_children);

      const accountGroups = accounts.map((acc) => {
        const items = enrichedPockets.filter((p) => Number(p.account_id) === Number(acc.id));
        const accLeafs = items.filter((p) => !p.has_children);
        // Total saldo rekening = seluruh saldo aktual semua kantong & sub-kantong di rekening tsb
        const totalBalance = items.reduce((s, p) => s + Number(p.current_balance || 0), 0);
        const totalMonthlyTarget = accLeafs.reduce((s, p) => s + Number(p.monthly_allocation || 0), 0);
        const totalOutflowMonth = items.reduce((s, p) => s + Number(p.outflow_month || 0), 0);
        return {
          ...acc,
          total_balance: totalBalance,
          total_monthly_allocation: totalMonthlyTarget,
          total_outflow_month: totalOutflowMonth,
          pockets: items,
        };
      });

      const totalBalance = enrichedPockets.reduce((s, p) => s + Number(p.current_balance || 0), 0);
      const totalMonthlyTarget = leafPockets.reduce((s, p) => s + Number(p.monthly_allocation || 0), 0);
      const totalInflowMonth = enrichedPockets.reduce((s, p) => s + Number(p.inflow_month || 0), 0);
      const totalOutflowMonth = enrichedPockets.reduce((s, p) => s + Number(p.outflow_month || 0), 0);

      const weeklyBudget = Number(weeklyPocket?.weekly_budget || userSettings.weekly_kitchen_budget || 350000);
      const kitchenWeeks = [1, 2, 3, 4].map((w) => {
        const found = weeklyRows.find((r) => Number(r.week_number) === w);
        return { week_number: w, spent: Number(found?.spent || 0), budget: weeklyBudget };
      });

      return res.json({
        month,
        workspace_name: userSettings.family_name || 'Keuangan Pribadi',
        weekly_pocket_name: weeklyPocket?.name || 'Kebutuhan Dapur',
        summary: {
          total_balance: totalBalance,
          total_monthly_allocation: totalMonthlyTarget,
          total_inflow_month: totalInflowMonth,
          total_outflow_month: totalOutflowMonth,
          has_allocated_this_month: batchesThisMonth.length > 0,
          batches_this_month: batchesThisMonth,
          low_balance_count: leafPockets.filter((p) => p.is_low_balance).length,
        },
        accounts: accountGroups,
        pockets: enrichedPockets,
        kitchen_weeks: kitchenWeeks,
        bills: bills.map((b) => ({
          ...b,
          is_paid_this_month: b.last_paid_month === month,
        })),
        recent_transactions: recentTx,
      });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}

module.exports = createDashboardRouter;
