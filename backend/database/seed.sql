-- ============================================================================
-- Data Awal Sistem Informasi Keuangan Multi-User & Multi-Kantong
-- Impor file ini setelah schema.sql ke database target Anda (misal: `keuangan`).
-- Seluruh saldo awal dimulai dari Rp0 tanpa data transaksi dummy.
-- ============================================================================

-- Seed Admin Awal (Username, password, email, & no WA disinkronkan dari .env saat startup)
INSERT IGNORE INTO `users` (`id`, `username`, `full_name`, `email`, `password_hash`, `role`, `phone_wa`, `is_active`) VALUES
(1, 'admin', 'Administrator Keuangan', 'admin@keluarga.local', '$2a$10$8QA4ydFk/Ev81.rm4mJVSu5VJqp.rOoaGfQenhvUrLDHuk0LLCHmW', 'admin', '6281200000001', 1);

-- Seed 4 Kantong Utama / Rekening Penyimpanan milik User #1 (admin)
INSERT IGNORE INTO `accounts` (`id`, `user_id`, `code`, `name`, `bank_label`, `account_number`, `color`, `description`, `sort_order`, `is_active`) VALUES
(1, 1, 'ACC-OP', '1. Dana Operasional Bulanan', 'Tabungan 1 BSI/SEABANK', '', '#0f766e', 'Kantong utama dana operasional rutin bulanan', 1, 1),
(2, 1, 'ACC-EDU', '2. Tabungan Pendidikan Anak', 'BSI 2', '', '#1d4ed8', 'Kantong terpusat Tabungan Pendidikan Anak TAUD/MIT 2027–2031', 2, 1),
(3, 1, 'ACC-ASSET', '3. Dana Tahunan dan Aset', 'NAGARI', '', '#b45309', 'Kantong dana tahunan, pajak, servis motor, & pemeliharaan rumah', 3, 1),
(4, 1, 'ACC-EMG', '4. Dana Darurat', 'DANA / Jago', '', '#be123c', 'Kantong dana darurat keluarga & persiapan persalinan', 4, 1);

-- Seed 13 Kantong Keuangan milik User #1 (Total target alokasi = Rp4.500.000, saldo awal = Rp0)
INSERT IGNORE INTO `pockets`
(`id`, `user_id`, `account_id`, `parent_pocket_id`, `code`, `category_group`, `name`, `description`, `monthly_allocation`, `recorded_bill_amount`, `buffer_amount`, `weekly_budget`, `target_amount`, `target_period_label`, `current_balance`, `priority`, `is_surplus_target`, `is_active`, `sort_order`)
VALUES
(1, 1, 1, NULL, '1A', 'Dana Operasional Bulanan', 'Tagihan Wajib (Listrik, Air, Internet)', 'Tagihan tercatat Rp433.000 + penyangga Rp17.000', 450000, 433000, 17000, NULL, 450000, 'Bulanan', 0, 1, 0, 1, 1),
(2, 1, 1, NULL, '1B', 'Dana Operasional Bulanan', 'BBM 2 Motor', 'Operasional harian Honda Vario 2012 & Yamaha Vega 2004', 400000, NULL, NULL, NULL, 400000, 'Bulanan', 0, 2, 0, 1, 2),
(3, 1, 1, NULL, '1C', 'Dana Operasional Bulanan', 'Susu', 'Susu formula anak kedua', 110000, NULL, NULL, NULL, 110000, 'Bulanan', 0, 3, 0, 1, 3),
(4, 1, 1, NULL, '1D', 'Dana Operasional Bulanan', 'Kebutuhan Dapur', '±Rp350.000/minggu untuk 4 anggota keluarga', 1400000, NULL, NULL, 350000, 1400000, '±Rp350.000/minggu', 0, 4, 0, 1, 4),
(5, 1, 1, NULL, '1E', 'Dana Operasional Bulanan', 'Zakat, Infak, Sosial', 'Sedekah & keperluan sosial bulanan', 75000, NULL, NULL, NULL, 75000, 'Bulanan', 0, 5, 0, 1, 5),
(6, 1, 1, NULL, '1F', 'Dana Operasional Bulanan', 'Pegangan Pribadi & Tidak Terduga', 'Kebutuhan pribadi, pulsa/kuota, jajan, dan tak terduga ringan', 450000, NULL, NULL, NULL, 450000, 'Bulanan', 0, 6, 0, 1, 6),
(7, 1, 2, NULL, '2A', 'Tabungan Pendidikan Anak', 'Tabungan Pendidikan Anak', 'Dana terpusat untuk uang daftar ulang & uang pangkal TAUD/MIT 2027–2031', 650000, NULL, NULL, NULL, 31200000, 'TAUD/MIT 2027–2031', 0, 7, 0, 1, 7),
(8, 1, 3, NULL, '3A', 'Dana Tahunan dan Aset', 'Perawatan Motor dan Pajak', 'Servis/oli/suku cadang + pajak tahunan Honda Vario 2012 & Yamaha Vega 2004', 225000, NULL, NULL, NULL, 2700000, 'Per Tahun', 0, 8, 0, 1, 8),
(9, 1, 3, NULL, '3B', 'Dana Tahunan dan Aset', 'Kerusakan Rumah', 'Cadangan perbaikan ringan atap, keran, listrik, dan pemeliharaan rumah', 100000, NULL, NULL, NULL, 1200000, 'Per Tahun', 0, 9, 0, 1, 9),
(10, 1, 3, NULL, '3C', 'Dana Tahunan dan Aset', 'Pulang Kampung', 'Target terkumpul Rp1.500.000/tahun', 125000, NULL, NULL, NULL, 1500000, 'Rp1.500.000/tahun', 0, 10, 0, 1, 10),
(11, 1, 3, NULL, '3D', 'Dana Tahunan dan Aset', 'Lebaran', 'Target terkumpul Rp1.500.000/tahun', 125000, NULL, NULL, NULL, 1500000, 'Rp1.500.000/tahun', 0, 11, 0, 1, 11),
(12, 1, 4, NULL, '4A', 'Dana Darurat', 'Lahiran Anak Ketiga', 'Cadangan persiapan persalinan & perlengkapan bayi', 300000, NULL, NULL, NULL, 6000000, 'Persiapan Persalinan', 0, 12, 0, 1, 12),
(13, 1, 4, NULL, '4B', 'Dana Darurat', 'Dana Darurat Keluarga', 'Cadangan darurat inti keluarga (penerima sisa otomatis jika pemasukan berlebih)', 90000, NULL, NULL, NULL, 5000000, 'Dana Darurat Inti', 0, 13, 1, 1, 13);

-- Rincian Tagihan Wajib & Aset (User #1)
INSERT IGNORE INTO `bill_items` (`id`, `user_id`, `pocket_id`, `name`, `estimated_amount`, `due_day`, `last_paid_month`, `notes`) VALUES
(1, 1, 1, 'Listrik (Token / Tagihan PLN)', 175000, 15, NULL, 'Estimasi rutin bulanan'),
(2, 1, 1, 'Air (PDAM)', 88000, 18, NULL, 'Estimasi tagihan PDAM'),
(3, 1, 1, 'Internet Rumah', 170000, 20, NULL, 'Total tercatat Rp433.000 (+ penyangga Rp17.000)'),
(4, 1, 8, 'Pajak Tahunan Honda Vario 2012', 220000, 10, NULL, 'Pajak tahunan motor 1'),
(5, 1, 8, 'Pajak Tahunan Yamaha Vega 2004', 150000, 10, NULL, 'Pajak tahunan motor 2');

-- Pengaturan Aplikasi Default (User #1)
INSERT IGNORE INTO `app_settings` (`user_id`, `setting_key`, `setting_value`, `description`) VALUES
(1, 'family_name', 'Keuangan Keluarga', 'Nama identitas ruang keuangan'),
(1, 'default_monthly_income', '4500000', 'Referensi pemasukan bulanan standar (Rp)'),
(1, 'default_split_mode', 'fixed_surplus', 'Mode pembagian otomatis: fixed_surplus | proportional | custom'),
(1, 'weekly_kitchen_budget', '350000', 'Referensi belanja dapur mingguan'),
(1, 'low_balance_alert_pct', '20', 'Batas persentase saldo menipis terhadap alokasi bulanan'),
(1, 'currency_code', 'IDR', 'Mata uang sistem'),
(1, 'seed_dummy_cleaned_v1', '1', 'Penanda database bebas data transaksi dummy');

-- Pengaturan WhatsApp Web JS Default (Gateway Admin)
INSERT IGNORE INTO `wa_settings`
(`id`, `is_enabled`, `auto_init_on_start`, `target_numbers`, `notify_on_allocation`, `notify_on_expense`, `notify_on_low_balance`, `low_balance_threshold_pct`, `bill_reminder_day`, `allocation_template`)
VALUES
(1, 1, 0, '', 1, 0, 1, 20, 20,
'*LAPORAN ALOKASI KEUANGAN BULANAN*\nPeriode: {{period}}\nSumber: {{source}}\nTotal Masuk: *{{total}}*\n\n{{breakdown}}\n\n_Dikirim otomatis oleh Sistem Informasi Keuangan_');

-- Jadwal Pengingat Otomatis WhatsApp Default (User #1)
INSERT IGNORE INTO `wa_schedules` (`id`, `user_id`, `title`, `schedule_type`, `recipient_phone`, `run_day`, `run_hour`, `run_minute`, `days_before_due`, `custom_message`, `is_active`) VALUES
(1, 1, 'Pengingat Tagihan Wajib (H-3 Jatuh Tempo)', 'bill_due', NULL, NULL, 8, 0, 3, NULL, 1),
(2, 1, 'Rekap Belanja Dapur Mingguan (Tiap Minggu)', 'weekly_kitchen', NULL, 0, 19, 0, 0, NULL, 1),
(3, 1, 'Pengingat Input Uang Bulanan (Tgl 1)', 'monthly_salary', NULL, 1, 9, 0, 0, NULL, 1);
