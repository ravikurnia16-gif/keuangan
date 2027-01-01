const express = require('express');

function createAnalyticsRouter({ getPool }) {
  const router = express.Router();

  // GET /api/analytics?month=YYYY-MM&months=6
  router.get('/', async (req, res, next) => {
    try {
      const userId = req.user.id;
      const month = /^\d{4}-\d{2}$/.test(req.query.month || '')
        ? req.query.month
        : new Date().toISOString().slice(0, 7);
      const limitMonths = Math.min(24, Math.max(3, Number(req.query.months || 6)));
      const pool = getPool();

      const [monthlyTrend] = await pool.query(
        `SELECT
           DATE_FORMAT(tx_date, '%Y-%m') AS period,
           COALESCE(SUM(CASE WHEN tx_type IN ('allocation', 'income') THEN amount ELSE 0 END), 0) AS total_inflow,
           COALESCE(SUM(CASE WHEN tx_type = 'expense' THEN amount ELSE 0 END), 0) AS total_outflow
         FROM pocket_transactions
         WHERE user_id = ?
         GROUP BY DATE_FORMAT(tx_date, '%Y-%m')
         ORDER BY period DESC
         LIMIT ?`,
        [userId, limitMonths]
      );

      const [accountSummary] = await pool.query(
        `SELECT
           a.id,
           a.name,
           a.bank_label,
           a.color,
           COALESCE(SUM(CASE WHEN p.is_active = 1 THEN p.current_balance ELSE 0 END), 0) AS total_balance,
           COALESCE(SUM(CASE WHEN p.is_active = 1 AND NOT EXISTS (
             SELECT 1 FROM pockets c WHERE c.parent_pocket_id = p.id AND c.is_active = 1
           ) THEN p.monthly_allocation ELSE 0 END), 0) AS total_allocation
         FROM accounts a
         LEFT JOIN pockets p ON p.account_id = a.id AND p.user_id = a.user_id
         WHERE a.user_id = ? AND a.is_active = 1
         GROUP BY a.id, a.name, a.bank_label, a.color, a.sort_order
         ORDER BY a.sort_order ASC`,
        [userId]
      );

      const [batchRows] = await pool.query(
        'SELECT COUNT(*) AS cnt FROM monthly_income_batches WHERE user_id = ? AND period_month = ?',
        [userId, month]
      );
      const hasBatchForMonth = Number(batchRows[0]?.cnt || 0) > 0;

      const [pocketComparison] = await pool.query(
        `SELECT
           p.id,
           p.parent_pocket_id,
           p.code,
           p.name,
           p.category_group,
           p.monthly_allocation,
           p.current_balance,
           p.target_amount,
           p.target_period_label,
           p.weekly_budget,
           a.bank_label,
           a.color AS account_color,
           COALESCE(tx.month_alloc, 0) AS month_alloc,
           COALESCE(tx.month_in, 0) AS month_inflow,
           COALESCE(tx.month_out, 0) AS month_outflow
         FROM pockets p
         JOIN accounts a ON a.id = p.account_id
         LEFT JOIN (
           SELECT
             pocket_id,
             SUM(CASE WHEN tx_type = 'allocation' THEN amount ELSE 0 END) AS month_alloc,
             SUM(CASE WHEN tx_type IN ('allocation', 'income', 'transfer_in') THEN amount ELSE 0 END) AS month_in,
             SUM(CASE WHEN tx_type IN ('expense', 'transfer_out') THEN amount ELSE 0 END) AS month_out
           FROM pocket_transactions
           WHERE user_id = ? AND DATE_FORMAT(tx_date, '%Y-%m') = ?
           GROUP BY pocket_id
         ) tx ON tx.pocket_id = p.id
         WHERE p.user_id = ? AND p.is_active = 1
         ORDER BY p.sort_order ASC`,
        [userId, month, userId]
      );

      const parentIdsWithChildren = new Set(
        pocketComparison.filter((p) => p.parent_pocket_id).map((p) => Number(p.parent_pocket_id))
      );
      const leafComparison = pocketComparison.filter((p) => !parentIdsWithChildren.has(Number(p.id)));

      const weeklyPocket =
        pocketComparison.find((p) => Number(p.weekly_budget || 0) > 0) ||
        pocketComparison.find((p) => p.code === '1D');

      let kitchenWeekly = [];
      if (weeklyPocket) {
        const [kwRows] = await pool.query(
          `SELECT
             DATE_FORMAT(tx_date, '%Y-%m') AS period,
             week_number,
             COALESCE(SUM(amount), 0) AS spent
           FROM pocket_transactions
           WHERE user_id = ?
             AND pocket_id = ?
             AND tx_type = 'expense'
             AND week_number IS NOT NULL
           GROUP BY DATE_FORMAT(tx_date, '%Y-%m'), week_number
           ORDER BY period DESC, week_number ASC
           LIMIT 24`,
          [userId, weeklyPocket.id]
        );
        kitchenWeekly = kwRows;
      }

      const weeklyBudget =
        hasBatchForMonth && weeklyPocket && Number(weeklyPocket.month_alloc || 0) > 0 && Number(weeklyPocket.month_alloc) !== Number(weeklyPocket.monthly_allocation)
          ? Math.round(Number(weeklyPocket.month_alloc) / 4)
          : Number(weeklyPocket?.weekly_budget || 350000);

      const goalTrackers = leafComparison
        .filter((p) => Number(p.target_amount || 0) > 0 && Number(p.target_amount) > Number(p.monthly_allocation))
        .map((p) => {
          const target = Number(p.target_amount);
          const balance = Number(p.current_balance);
          const monthly = Number(p.monthly_allocation);
          const remaining = Math.max(0, target - balance);
          const pct = Math.min(100, Math.round((balance / target) * 100));
          const monthsLeft = remaining > 0 && monthly > 0 ? Math.ceil(remaining / monthly) : 0;
          return {
            id: p.id,
            code: p.code,
            name: p.name,
            bank_label: p.bank_label,
            category_group: p.category_group,
            target_amount: target,
            current_balance: balance,
            monthly_allocation: monthly,
            target_period_label: p.target_period_label,
            progress_pct: pct,
            remaining_amount: remaining,
            estimated_months_left: monthsLeft,
          };
        });

      return res.json({
        month,
        has_batch_for_month: hasBatchForMonth,
        weekly_pocket_name: weeklyPocket?.name || 'Belanja Mingguan',
        weekly_budget: weeklyBudget,
        monthly_trend: [...monthlyTrend].reverse().map((r) => ({
          ...r,
          total_inflow: Number(r.total_inflow),
          total_outflow: Number(r.total_outflow),
          net_savings: Number(r.total_inflow) - Number(r.total_outflow),
        })),
        account_summary: accountSummary.map((a) => ({
          ...a,
          total_balance: Number(a.total_balance),
          total_allocation: Number(a.total_allocation),
        })),
        pocket_comparison: leafComparison.map((p) => ({
          ...p,
          monthly_allocation: Number(p.monthly_allocation),
          budget_for_month: hasBatchForMonth ? Number(p.month_alloc || 0) : Number(p.monthly_allocation),
          current_balance: Number(p.current_balance),
          month_inflow: Number(p.month_inflow),
          month_outflow: Number(p.month_outflow),
        })),
        kitchen_weekly: kitchenWeekly.map((k) => ({
          ...k,
          spent: Number(k.spent),
          budget: weeklyBudget,
        })),
        goal_trackers: goalTrackers,
      });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}

module.exports = createAnalyticsRouter;
