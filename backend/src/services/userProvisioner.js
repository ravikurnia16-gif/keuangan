/**
 * Menyiapkan ruang keuangan awal (rekening, kantong, dan pengaturan) untuk user baru.
 * Mendukung 3 pilihan template awal:
 *  - 'family_13': Template standar 4 rekening & 13 kantong (Rp4.500.000)
 *  - 'simple_3' : Template ringkas 3 kantong (Operasional, Tabungan, Darurat)
 *  - 'empty'    : 1 Rekening Utama kosong agar user menyusun 100% dari awal
 */

async function provisionUserWorkspace(executor, userId, template = 'family_13', ownerName = 'Pribadi') {
  const [existingAccounts] = await executor.query(
    'SELECT id FROM accounts WHERE user_id = ? LIMIT 1',
    [userId]
  );
  if (existingAccounts.length > 0) {
    return;
  }

  let defaultMonthlyIncome = '4500000';

  if (template === 'empty') {
    defaultMonthlyIncome = '0';
    await executor.query(
      'INSERT INTO accounts (user_id, code, name, bank_label, color, description, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [userId, 'ACC-1', 'Rekening Utama', 'Utama', '#0f766e', 'Rekening utama yang dapat Anda ubah sesuai kebutuhan', 1]
    );
  } else if (template === 'simple_3') {
    defaultMonthlyIncome = '3000000';
    const [acc1] = await executor.query(
      'INSERT INTO accounts (user_id, code, name, bank_label, color, description, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [userId, 'ACC-OP', 'Rekening Operasional', 'Operasional', '#0f766e', 'Kebutuhan hidup & tagihan rutin', 1]
    );
    const [acc2] = await executor.query(
      'INSERT INTO accounts (user_id, code, name, bank_label, color, description, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [userId, 'ACC-SAV', 'Rekening Tabungan & Darurat', 'Tabungan', '#1d4ed8', 'Dana tabungan masa depan & darurat', 2]
    );
    await executor.query(
      `INSERT INTO pockets (user_id, account_id, code, category_group, name, description, monthly_allocation, priority, is_surplus_target, sort_order)
       VALUES
       (?, ?, '1A', 'Kebutuhan Pokok', 'Biaya Hidup & Tagihan', 'Pengeluaran rutin bulanan', 1500000, 1, 0, 1),
       (?, ?, '2A', 'Tabungan', 'Tabungan & Investasi', 'Dana simpanan tujuan jangka panjang', 900000, 2, 0, 2),
       (?, ?, '3A', 'Dana Darurat', 'Dana Darurat & Cadangan', 'Cadangan kebutuhan mendesak', 600000, 3, 1, 3)`,
      [userId, acc1.insertId, userId, acc2.insertId, userId, acc2.insertId]
    );
  } else {
    // family_13 (default starter template — saldo mulai dari Rp0)
    const [a1] = await executor.query(
      'INSERT INTO accounts (user_id, code, name, bank_label, color, description, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [userId, 'ACC-OP', '1. Dana Operasional Bulanan', 'Tabungan 1 BSI/SEABANK', '#0f766e', 'Kantong utama dana operasional rutin bulanan', 1]
    );
    const [a2] = await executor.query(
      'INSERT INTO accounts (user_id, code, name, bank_label, color, description, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [userId, 'ACC-EDU', '2. Tabungan Pendidikan Anak', 'BSI 2', '#1d4ed8', 'Kantong terpusat Tabungan Pendidikan Anak TAUD/MIT 2027–2031', 2]
    );
    const [a3] = await executor.query(
      'INSERT INTO accounts (user_id, code, name, bank_label, color, description, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [userId, 'ACC-ASSET', '3. Dana Tahunan dan Aset', 'NAGARI', '#b45309', 'Kantong dana tahunan, pajak, servis motor, & pemeliharaan rumah', 3]
    );
    const [a4] = await executor.query(
      'INSERT INTO accounts (user_id, code, name, bank_label, color, description, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [userId, 'ACC-EMG', '4. Dana Darurat', 'DANA / Jago', '#be123c', 'Kantong dana darurat keluarga & persiapan persalinan', 4]
    );

    const starterPockets = [
      [a1.insertId, '1A', 'Dana Operasional Bulanan', 'Tagihan Wajib (Listrik, Air, Internet)', 'Tagihan tercatat Rp433.000 + penyangga Rp17.000', 450000, null, 450000, 'Bulanan', 1, 0, 1],
      [a1.insertId, '1B', 'Dana Operasional Bulanan', 'BBM 2 Motor', 'Operasional harian kendaraan', 400000, null, 400000, 'Bulanan', 2, 0, 2],
      [a1.insertId, '1C', 'Dana Operasional Bulanan', 'Susu', 'Kebutuhan susu anak', 110000, null, 110000, 'Bulanan', 3, 0, 3],
      [a1.insertId, '1D', 'Dana Operasional Bulanan', 'Kebutuhan Dapur', '±Rp350.000/minggu untuk belanja dapur', 1400000, 350000, 1400000, '±Rp350.000/minggu', 4, 0, 4],
      [a1.insertId, '1E', 'Dana Operasional Bulanan', 'Zakat, Infak, Sosial', 'Sedekah & keperluan sosial bulanan', 75000, null, 75000, 'Bulanan', 5, 0, 5],
      [a1.insertId, '1F', 'Dana Operasional Bulanan', 'Pegangan Pribadi & Tidak Terduga', 'Kebutuhan pribadi, pulsa/kuota, dan tak terduga ringan', 450000, null, 450000, 'Bulanan', 6, 0, 6],
      [a2.insertId, '2A', 'Tabungan Pendidikan Anak', 'Tabungan Pendidikan Anak', 'Dana terpusat pendidikan anak', 650000, null, 31200000, '2027–2031', 7, 0, 7],
      [a3.insertId, '3A', 'Dana Tahunan dan Aset', 'Perawatan Motor dan Pajak', 'Servis/oli/suku cadang + pajak tahunan', 225000, null, 2700000, 'Per Tahun', 8, 0, 8],
      [a3.insertId, '3B', 'Dana Tahunan dan Aset', 'Kerusakan Rumah', 'Cadangan perbaikan ringan & pemeliharaan rumah', 100000, null, 1200000, 'Per Tahun', 9, 0, 9],
      [a3.insertId, '3C', 'Dana Tahunan dan Aset', 'Pulang Kampung', 'Target terkumpul Rp1.500.000/tahun', 125000, null, 1500000, 'Rp1.500.000/tahun', 10, 0, 10],
      [a3.insertId, '3D', 'Dana Tahunan dan Aset', 'Lebaran', 'Target terkumpul Rp1.500.000/tahun', 125000, null, 1500000, 'Rp1.500.000/tahun', 11, 0, 11],
      [a4.insertId, '4A', 'Dana Darurat', 'Persiapan Lahiran / Khusus', 'Cadangan persiapan keluarga', 300000, null, 6000000, 'Target Persiapan', 12, 0, 12],
      [a4.insertId, '4B', 'Dana Darurat', 'Dana Darurat Keluarga', 'Cadangan darurat inti (penerima sisa otomatis)', 90000, null, 5000000, 'Dana Darurat Inti', 13, 1, 13],
    ];

    for (const p of starterPockets) {
      await executor.query(
        `INSERT INTO pockets
         (user_id, account_id, parent_pocket_id, code, category_group, name, description, monthly_allocation, weekly_budget, target_amount, target_period_label, priority, is_surplus_target, sort_order)
         VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [userId, ...p]
      );
    }
  }

  const defaultSettings = [
    ['family_name', `Keuangan ${ownerName}`, 'Nama identitas ruang keuangan'],
    ['default_monthly_income', defaultMonthlyIncome, 'Referensi pemasukan bulanan standar (Rp)'],
    ['default_split_mode', 'fixed_surplus', 'Mode pembagian otomatis: fixed_surplus | proportional | custom'],
    ['weekly_kitchen_budget', '350000', 'Referensi belanja dapur mingguan'],
    ['low_balance_alert_pct', '20', 'Batas persentase saldo menipis terhadap alokasi bulanan'],
    ['currency_code', 'IDR', 'Mata uang sistem'],
  ];

  for (const [k, v, desc] of defaultSettings) {
    await executor.query(
      'INSERT IGNORE INTO app_settings (user_id, setting_key, setting_value, description) VALUES (?, ?, ?, ?)',
      [userId, k, v, desc]
    );
  }

  const [existingScheds] = await executor.query('SELECT id FROM wa_schedules WHERE user_id = ? LIMIT 1', [userId]);
  if (existingScheds.length === 0) {
    await executor.query(
      `INSERT INTO wa_schedules (user_id, title, schedule_type, recipient_phone, run_day, run_hour, run_minute, days_before_due, is_active)
       VALUES
       (?, 'Pengingat Tagihan Rutin (H-3 Jatuh Tempo)', 'bill_due', NULL, NULL, 8, 0, 3, 1),
       (?, 'Rekap Belanja Mingguan (Tiap Minggu)', 'weekly_kitchen', NULL, 0, 19, 0, 0, 1),
       (?, 'Pengingat Input Gaji Bulanan (Tgl 1)', 'monthly_salary', NULL, 1, 9, 0, 0, 1)`,
      [userId, userId, userId]
    );
  }
}

module.exports = {
  provisionUserWorkspace,
};
