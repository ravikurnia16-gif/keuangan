const { formatRupiah } = require('./allocator');

function getNowInTimezone(date = new Date(), timeZone = process.env.APP_TIMEZONE || 'Asia/Jakarta') {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    weekday: 'short',
    hour12: false,
  }).formatToParts(date);

  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  const weekdayMap = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  const hour = Number(map.hour === '24' ? 0 : map.hour);
  const minute = Number(map.minute);

  return {
    timeZone,
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day),
    hour,
    minute,
    dayOfWeek: weekdayMap[map.weekday] ?? date.getDay(),
    dateStr: `${map.year}-${map.month}-${map.day}`,
    monthStr: `${map.year}-${map.month}`,
  };
}

function isScheduleDueToday(schedule, nowInfo) {
  const currentMins = nowInfo.hour * 60 + nowInfo.minute;
  const targetMins = Number(schedule.run_hour || 0) * 60 + Number(schedule.run_minute || 0);
  if (currentMins < targetMins) return false;

  if (schedule.schedule_type === 'weekly_kitchen') {
    const targetWeekday = schedule.run_day !== null && schedule.run_day !== undefined ? Number(schedule.run_day) : 0;
    return nowInfo.dayOfWeek === targetWeekday;
  }

  if (schedule.schedule_type === 'monthly_salary') {
    const targetDay = Number(schedule.run_day || 1);
    return nowInfo.day === targetDay;
  }

  if (schedule.schedule_type === 'custom' && schedule.run_day !== null && schedule.run_day !== undefined && Number(schedule.run_day) > 0) {
    return nowInfo.day === Number(schedule.run_day);
  }

  // bill_due atau custom harian dicek tiap hari
  return true;
}

async function buildScheduleMessage(pool, schedule, nowInfo, { manual = false } = {}) {
  const userId = schedule.user_id;

  if (schedule.schedule_type === 'bill_due') {
    const [bills] = await pool.query(
      `SELECT b.*, p.code AS pocket_code, p.name AS pocket_name, p.current_balance
       FROM bill_items b
       JOIN pockets p ON p.id = b.pocket_id
       WHERE b.user_id = ? AND b.is_active = 1
       ORDER BY b.due_day ASC, b.id ASC`,
      [userId]
    );

    const daysBefore = Number(schedule.days_before_due ?? 3);
    const unpaid = bills.filter((b) => b.last_paid_month !== nowInfo.monthStr);
    const dueOrUpcoming = unpaid.filter((b) => {
      if (!b.due_day) return manual;
      return Number(b.due_day) <= nowInfo.day + daysBefore;
    });

    if (dueOrUpcoming.length === 0) {
      if (!manual) return null;
      return `✅ *CEK TAGIHAN BULAN ${nowInfo.monthStr}*\nTidak ada tagihan jatuh tempo dalam ${daysBefore} hari ke depan (atau semua sudah ditandai lunas).`;
    }

    const totalNeed = dueOrUpcoming.reduce((s, b) => s + Number(b.estimated_amount || 0), 0);
    const lines = dueOrUpcoming.map((b) => {
      const diff = Number(b.due_day || nowInfo.day) - nowInfo.day;
      const statusText = diff < 0 ? `lewat ${Math.abs(diff)} hr` : diff === 0 ? 'hari ini' : `H-${diff}`;
      return `• *${b.name}* (Tgl ${b.due_day || '-'} · ${statusText}): ${formatRupiah(b.estimated_amount)}\n  Sumber: ${b.pocket_code} ${b.pocket_name} (Saldo: ${formatRupiah(b.current_balance)})`;
    });

    return [
      `🔔 *PENGINGAT TAGIHAN & PAJAK (${nowInfo.monthStr})*`,
      `Halo ${schedule.full_name || 'Pengguna'}, berikut tagihan yang perlu segera dibayar:`,
      '',
      ...lines,
      '',
      `Total Estimasi: *${formatRupiah(totalNeed)}*`,
      `_Tandai lunas di Dashboard setelah dibayar._`,
    ].join('\n');
  }

  if (schedule.schedule_type === 'weekly_kitchen') {
    const [pockets] = await pool.query(
      `SELECT id, code, name, monthly_allocation, weekly_budget, current_balance
       FROM pockets
       WHERE user_id = ? AND is_active = 1 AND (weekly_budget > 0 OR code = '1D')
       ORDER BY weekly_budget DESC, sort_order ASC
       LIMIT 1`,
      [userId]
    );

    if (pockets.length === 0) {
      return manual ? 'ℹ️ Belum ada sub-kantong belanja mingguan yang dikonfigurasi.' : null;
    }

    const pocket = pockets[0];
    const currentWeek = Math.min(4, Math.max(1, Math.ceil(nowInfo.day / 7)));
    const weeklyTarget = Number(pocket.weekly_budget || 350000);

    const [weekStats] = await pool.query(
      `SELECT COALESCE(SUM(amount), 0) AS week_spent
       FROM pocket_transactions
       WHERE user_id = ? AND pocket_id = ? AND tx_type = 'expense'
         AND DATE_FORMAT(tx_date, '%Y-%m') = ? AND week_number = ?`,
      [userId, pocket.id, nowInfo.monthStr, currentWeek]
    );
    const [monthStats] = await pool.query(
      `SELECT COALESCE(SUM(amount), 0) AS month_spent
       FROM pocket_transactions
       WHERE user_id = ? AND pocket_id = ? AND tx_type = 'expense'
         AND DATE_FORMAT(tx_date, '%Y-%m') = ?`,
      [userId, pocket.id, nowInfo.monthStr]
    );

    const weekSpent = Number(weekStats[0]?.week_spent || 0);
    const monthSpent = Number(monthStats[0]?.month_spent || 0);
    const weekDiff = weeklyTarget - weekSpent;

    return [
      `🛒 *REKAP BELANJA MINGGUAN (${nowInfo.monthStr})*`,
      `Pos: *${pocket.code} ${pocket.name}*`,
      `Minggu ke-${currentWeek}: *${formatRupiah(weekSpent)}* / ${formatRupiah(weeklyTarget)} (${weekDiff >= 0 ? `hemat ${formatRupiah(weekDiff)}` : `lebih ${formatRupiah(Math.abs(weekDiff))}`})`,
      `Total Keluar Bulan Ini: ${formatRupiah(monthSpent)}`,
      `Sisa Saldo Sub-Kantong: *${formatRupiah(pocket.current_balance)}*`,
    ].join('\n');
  }

  if (schedule.schedule_type === 'monthly_salary') {
    const [batches] = await pool.query(
      'SELECT id, total_amount FROM monthly_income_batches WHERE user_id = ? AND period_month = ? LIMIT 1',
      [userId, nowInfo.monthStr]
    );
    if (batches.length > 0 && !manual) {
      return null;
    }

    const [setRows] = await pool.query(
      "SELECT setting_value FROM app_settings WHERE user_id = ? AND setting_key = 'default_monthly_income' LIMIT 1",
      [userId]
    );
    const stdIncome = Number(setRows[0]?.setting_value || 4500000);

    if (batches.length > 0 && manual) {
      return `✅ Pemasukan bulan *${nowInfo.monthStr}* sudah dialokasikan sebesar *${formatRupiah(batches[0].total_amount)}*.`;
    }

    return [
      `💰 *PENGINGAT PEMBAGIAN GAJI BULANAN*`,
      `Periode: *${nowInfo.monthStr}*`,
      `Halo ${schedule.full_name || 'Pengguna'}, pemasukan bulan ini belum dibagi ke kantong-kantong Anda.`,
      `Anggaran Standar: *${formatRupiah(stdIncome)}*`,
      `Silakan buka menu *Input Uang Bulanan* agar dana langsung terbagi otomatis.`,
    ].join('\n');
  }

  // custom
  return schedule.custom_message || `📌 *Pengingat Keuangan*: ${schedule.title}`;
}

async function executeSchedule(pool, waService, schedule, { nowInfo = getNowInTimezone(), allowSimulation = false, manual = false } = {}) {
  const [waSettingsRows] = await pool.query('SELECT target_numbers FROM wa_settings WHERE id = 1 LIMIT 1');
  const fallbackAdminTarget = waSettingsRows?.[0]?.target_numbers || '';
  const recipients = schedule.recipient_phone || schedule.phone_wa || fallbackAdminTarget;

  const message = await buildScheduleMessage(pool, schedule, nowInfo, { manual });
  if (!message) {
    await pool.query(
      'UPDATE wa_schedules SET last_run_date = ?, last_status = ? WHERE id = ?',
      [nowInfo.dateStr, 'skipped_no_due', schedule.id]
    );
    return { executed: false, reason: 'no_due_items' };
  }

  if (!recipients) {
    await pool.query(
      'UPDATE wa_schedules SET last_run_date = ?, last_status = ? WHERE id = ?',
      [nowInfo.dateStr, 'no_recipient', schedule.id]
    );
    return { executed: false, reason: 'Nomor WhatsApp tujuan belum diisi di profil atau jadwal' };
  }

  const sendResult = await waService.sendMessage(pool, {
    recipients,
    message,
    messageType: `schedule_${schedule.schedule_type}`,
    sentBy: schedule.user_id,
    allowSimulation,
  });

  const statusLabel = sendResult.results?.[0]?.status || (sendResult.ok ? 'sent' : 'failed');
  await pool.query(
    'UPDATE wa_schedules SET last_run_date = ?, last_status = ? WHERE id = ?',
    [nowInfo.dateStr, statusLabel, schedule.id]
  );

  return {
    executed: true,
    status: statusLabel,
    message,
    sendResult,
  };
}

async function runDueSchedules(pool, waService, { now = new Date(), timeZone } = {}) {
  const [waRows] = await pool.query('SELECT is_enabled FROM wa_settings WHERE id = 1 LIMIT 1');
  const isEnabled = waRows.length === 0 ? true : Number(waRows[0].is_enabled) === 1;
  const isReady = waService?.getStatus?.().state === 'ready';
  const canQueueOffline = typeof waService?.hasAuthSession === 'function' && waService.hasAuthSession();
  if (!isEnabled || !waService || (!isReady && !canQueueOffline)) {
    return { checked: 0, executed: 0, skippedReason: 'wa_not_ready_or_disabled' };
  }

  const nowInfo = getNowInTimezone(now, timeZone);
  const [schedules] = await pool.query(
    `SELECT s.*, u.phone_wa, u.full_name
     FROM wa_schedules s
     JOIN users u ON u.id = s.user_id
     WHERE s.is_active = 1 AND u.is_active = 1
       AND (s.last_run_date IS NULL OR s.last_run_date <> ?)`,
    [nowInfo.dateStr]
  );

  let executed = 0;
  for (const sched of schedules) {
    if (!isScheduleDueToday(sched, nowInfo)) continue;
    try {
      const res = await executeSchedule(pool, waService, sched, { nowInfo, allowSimulation: false, manual: false });
      if (res.executed) executed += 1;
    } catch (err) {
      console.error(`[WA Scheduler Error] Schedule #${sched.id}:`, err.message);
    }
  }

  return { checked: schedules.length, executed };
}

function startWaScheduler({ getPool, waService, intervalMs = 60000 }) {
  const timer = setInterval(async () => {
    try {
      const pool = getPool();
      await runDueSchedules(pool, waService);
      if (waService && typeof waService.processQueue === 'function' && waService.getStatus?.().state === 'ready') {
        await waService.processQueue(pool);
      }
    } catch (err) {
      console.warn('[WA Scheduler Tick Warning]', err.message);
    }
  }, intervalMs);

  if (typeof timer.unref === 'function') {
    timer.unref();
  }
  return timer;
}

module.exports = {
  getNowInTimezone,
  isScheduleDueToday,
  buildScheduleMessage,
  executeSchedule,
  runDueSchedules,
  startWaScheduler,
};
