-- ============================================================================
-- Data Awal Sistem Informasi Keuangan Multi-User & Multi-Kantong
-- Impor file ini setelah schema.sql ke database target Anda (misal: `keuangan`).
-- ============================================================================

-- Seed Users (Password default: admin -> admin123, user -> user123)
INSERT IGNORE INTO `users` (`id`, `username`, `full_name`, `email`, `password_hash`, `role`, `phone_wa`, `is_active`) VALUES
(1, 'admin', 'Administrator Keluarga', 'admin@keluarga.local', '$2a$10$8QA4ydFk/Ev81.rm4mJVSu5VJqp.rOoaGfQenhvUrLDHuk0LLCHmW', 'admin', '6281200000001', 1),
(2, 'user', 'Anggota Keluarga', 'user@keluarga.local', '$2a$10$mV2HnDocTt0ecclcMBGX9.R.Y6OaEWjf2RRRzAYNmoLcnEDl6/eJS', 'user', '6281200000002', 1);

-- Seed 4 Kantong Utama / Rekening Penyimpanan milik User #1 (admin)
INSERT IGNORE INTO `accounts` (`id`, `user_id`, `code`, `name`, `bank_label`, `account_number`, `color`, `description`, `sort_order`, `is_active`) VALUES
(1, 1, 'ACC-OP', '1. Dana Operasional Bulanan', 'Tabungan 1 BSI/SEABANK', '', '#0f766e', 'Kantong utama dana operasional rutin bulanan', 1, 1),
(2, 1, 'ACC-EDU', '2. Tabungan Pendidikan Anak', 'BSI 2', '', '#1d4ed8', 'Kantong terpusat Tabungan Pendidikan Anak TAUD/MIT 2027–2031', 2, 1),
(3, 1, 'ACC-ASSET', '3. Dana Tahunan dan Aset', 'NAGARI', '', '#b45309', 'Kantong dana tahunan, pajak, servis motor, & pemeliharaan rumah', 3, 1),
(4, 1, 'ACC-EMG', '4. Dana Darurat', 'DANA / Jago', '', '#be123c', 'Kantong dana darurat keluarga & persiapan persalinan', 4, 1);

-- Seed 13 Kantong Keuangan milik User #1 (Total = Rp4.500.000)
INSERT IGNORE INTO `pockets`
(`id`, `user_id`, `account_id`, `parent_pocket_id`, `code`, `category_group`, `name`, `description`, `monthly_allocation`, `recorded_bill_amount`, `buffer_amount`, `weekly_budget`, `target_amount`, `target_period_label`, `current_balance`, `priority`, `is_surplus_target`, `is_active`, `sort_order`)
VALUES
(1, 1, 1, NULL, '1A', 'Dana Operasional Bulanan', 'Tagihan Wajib (Listrik, Air, Internet)', 'Tagihan tercatat Rp433.000 + penyangga Rp17.000', 450000, 433000, 17000, NULL, 450000, 'Bulanan', 34000, 1, 0, 1, 1),
(2, 1, 1, NULL, '1B', 'Dana Operasional Bulanan', 'BBM 2 Motor', 'Operasional harian Honda Vario 2012 & Yamaha Vega 2004', 400000, NULL, NULL, NULL, 400000, 'Bulanan', 30000, 2, 0, 1, 2),
(3, 1, 1, NULL, '1C', 'Dana Operasional Bulanan', 'Susu', 'Susu formula anak kedua', 110000, NULL, NULL, NULL, 110000, 'Bulanan', 5000, 3, 0, 1, 3),
(4, 1, 1, NULL, '1D', 'Dana Operasional Bulanan', 'Kebutuhan Dapur', '±Rp350.000/minggu untuk 4 anggota keluarga', 1400000, NULL, NULL, 350000, 1400000, '±Rp350.000/minggu', 10000, 4, 0, 1, 4),
(5, 1, 1, NULL, '1E', 'Dana Operasional Bulanan', 'Zakat, Infak, Sosial', 'Sedekah & keperluan sosial bulanan', 75000, NULL, NULL, NULL, 75000, 'Bulanan', 0, 5, 0, 1, 5),
(6, 1, 1, NULL, '1F', 'Dana Operasional Bulanan', 'Pegangan Pribadi & Tidak Terduga', 'Kebutuhan pribadi, pulsa/kuota, jajan, dan tak terduga ringan', 450000, NULL, NULL, NULL, 450000, 'Bulanan', 70000, 6, 0, 1, 6),
(7, 1, 2, NULL, '2A', 'Tabungan Pendidikan Anak', 'Tabungan Pendidikan Anak', 'Dana terpusat untuk uang daftar ulang & uang pangkal TAUD/MIT 2027–2031', 650000, NULL, NULL, NULL, 31200000, 'TAUD/MIT 2027–2031', 1300000, 7, 0, 1, 7),
(8, 1, 3, NULL, '3A', 'Dana Tahunan dan Aset', 'Perawatan Motor dan Pajak', 'Servis/oli/suku cadang + pajak tahunan Honda Vario 2012 & Yamaha Vega 2004', 225000, NULL, NULL, NULL, 2700000, 'Per Tahun', 355000, 8, 0, 1, 8),
(9, 1, 3, NULL, '3B', 'Dana Tahunan dan Aset', 'Kerusakan Rumah', 'Cadangan perbaikan ringan atap, keran, listrik, dan pemeliharaan rumah', 100000, NULL, NULL, NULL, 1200000, 'Per Tahun', 155000, 9, 0, 1, 9),
(10, 1, 3, NULL, '3C', 'Dana Tahunan dan Aset', 'Pulang Kampung', 'Target terkumpul Rp1.500.000/tahun', 125000, NULL, NULL, NULL, 1500000, 'Rp1.500.000/tahun', 250000, 10, 0, 1, 10),
(11, 1, 3, NULL, '3D', 'Dana Tahunan dan Aset', 'Lebaran', 'Target terkumpul Rp1.500.000/tahun', 125000, NULL, NULL, NULL, 1500000, 'Rp1.500.000/tahun', 250000, 11, 0, 1, 11),
(12, 1, 4, NULL, '4A', 'Dana Darurat', 'Lahiran Anak Ketiga', 'Cadangan persiapan persalinan & perlengkapan bayi', 300000, NULL, NULL, NULL, 6000000, 'Persiapan Persalinan', 600000, 12, 0, 1, 12),
(13, 1, 4, NULL, '4B', 'Dana Darurat', 'Dana Darurat Keluarga', 'Cadangan darurat inti keluarga (penerima sisa otomatis jika pemasukan berlebih)', 90000, NULL, NULL, NULL, 5000000, 'Dana Darurat Inti', 180000, 13, 1, 1, 13);

-- Rincian Tagihan Wajib & Aset (User #1)
INSERT IGNORE INTO `bill_items` (`id`, `user_id`, `pocket_id`, `name`, `estimated_amount`, `due_day`, `last_paid_month`, `notes`) VALUES
(1, 1, 1, 'Listrik (Token / Tagihan PLN)', 175000, 15, '2026-12', 'Estimasi rutin bulanan'),
(2, 1, 1, 'Air (PDAM)', 88000, 18, '2026-12', 'Estimasi tagihan PDAM'),
(3, 1, 1, 'Internet Rumah', 170000, 20, '2026-12', 'Total tercatat Rp433.000 (+ penyangga Rp17.000)'),
(4, 1, 8, 'Pajak Tahunan Honda Vario 2012', 220000, 10, NULL, 'Pajak tahunan motor 1'),
(5, 1, 8, 'Pajak Tahunan Yamaha Vega 2004', 150000, 10, NULL, 'Pajak tahunan motor 2');

-- Pengaturan Aplikasi Default (User #1)
INSERT IGNORE INTO `app_settings` (`user_id`, `setting_key`, `setting_value`, `description`) VALUES
(1, 'family_name', 'Keuangan Keluarga', 'Nama identitas ruang keuangan'),
(1, 'default_monthly_income', '4500000', 'Referensi pemasukan bulanan standar (Rp)'),
(1, 'default_split_mode', 'fixed_surplus', 'Mode pembagian otomatis: fixed_surplus | proportional | custom'),
(1, 'weekly_kitchen_budget', '350000', 'Referensi belanja dapur mingguan'),
(1, 'low_balance_alert_pct', '20', 'Batas persentase saldo menipis terhadap alokasi bulanan'),
(1, 'currency_code', 'IDR', 'Mata uang sistem');

-- Pengaturan WhatsApp Web JS Default (Gateway Admin)
INSERT IGNORE INTO `wa_settings`
(`id`, `is_enabled`, `auto_init_on_start`, `target_numbers`, `notify_on_allocation`, `notify_on_expense`, `notify_on_low_balance`, `low_balance_threshold_pct`, `bill_reminder_day`, `allocation_template`)
VALUES
(1, 1, 0, '', 1, 0, 1, 20, 20,
'*LAPORAN ALOKASI KEUANGAN BULANAN*\nPeriode: {{period}}\nSumber: {{source}}\nTotal Masuk: *{{total}}*\n\n{{breakdown}}\n\n_Dikirim otomatis oleh Sistem Informasi Keuangan_');

-- Contoh Riwayat 2 Bulan Sebelumnya milik User #1 (Nov & Des 2026)
INSERT IGNORE INTO `monthly_income_batches` (`id`, `user_id`, `period_month`, `income_date`, `source_name`, `total_amount`, `split_mode`, `notes`, `created_by`) VALUES
(1, 1, '2026-11', '2026-11-01', 'Gaji Bulanan November', 4500000, 'fixed_surplus', 'Alokasi awal November 2026', 1),
(2, 1, '2026-12', '2026-12-01', 'Gaji Bulanan Desember', 4500000, 'fixed_surplus', 'Alokasi awal Desember 2026', 1);

INSERT IGNORE INTO `pocket_transactions`
(`id`, `user_id`, `pocket_id`, `batch_id`, `tx_type`, `amount`, `balance_after`, `tx_date`, `week_number`, `category_tag`, `description`, `created_by`)
VALUES
(1, 1, 1, 1, 'allocation', 450000, 450000, '2026-11-01', NULL, 'Alokasi Bulanan', 'Alokasi Gaji 2026-11: Tagihan Wajib', 1),
(2, 1, 2, 1, 'allocation', 400000, 400000, '2026-11-01', NULL, 'Alokasi Bulanan', 'Alokasi Gaji 2026-11: BBM 2 Motor', 1),
(3, 1, 3, 1, 'allocation', 110000, 110000, '2026-11-01', NULL, 'Alokasi Bulanan', 'Alokasi Gaji 2026-11: Susu', 1),
(4, 1, 4, 1, 'allocation', 1400000, 1400000, '2026-11-01', NULL, 'Alokasi Bulanan', 'Alokasi Gaji 2026-11: Kebutuhan Dapur', 1),
(5, 1, 5, 1, 'allocation', 75000, 75000, '2026-11-01', NULL, 'Alokasi Bulanan', 'Alokasi Gaji 2026-11: Zakat, Infak, Sosial', 1),
(6, 1, 6, 1, 'allocation', 450000, 450000, '2026-11-01', NULL, 'Alokasi Bulanan', 'Alokasi Gaji 2026-11: Pegangan Pribadi', 1),
(7, 1, 7, 1, 'allocation', 650000, 650000, '2026-11-01', NULL, 'Alokasi Bulanan', 'Alokasi Gaji 2026-11: Tabungan Pendidikan Anak', 1),
(8, 1, 8, 1, 'allocation', 225000, 225000, '2026-11-01', NULL, 'Alokasi Bulanan', 'Alokasi Gaji 2026-11: Perawatan Motor & Pajak', 1),
(9, 1, 9, 1, 'allocation', 100000, 100000, '2026-11-01', NULL, 'Alokasi Bulanan', 'Alokasi Gaji 2026-11: Kerusakan Rumah', 1),
(10, 1, 10, 1, 'allocation', 125000, 125000, '2026-11-01', NULL, 'Alokasi Bulanan', 'Alokasi Gaji 2026-11: Pulang Kampung', 1),
(11, 1, 11, 1, 'allocation', 125000, 125000, '2026-11-01', NULL, 'Alokasi Bulanan', 'Alokasi Gaji 2026-11: Lebaran', 1),
(12, 1, 12, 1, 'allocation', 300000, 300000, '2026-11-01', NULL, 'Alokasi Bulanan', 'Alokasi Gaji 2026-11: Lahiran Anak Ketiga', 1),
(13, 1, 13, 1, 'allocation', 90000, 90000, '2026-11-01', NULL, 'Alokasi Bulanan', 'Alokasi Gaji 2026-11: Dana Darurat Keluarga', 1),
(14, 1, 1, NULL, 'expense', 433000, 17000, '2026-11-18', NULL, 'Tagihan', 'Bayar listrik, air, dan internet Nov', 1),
(15, 1, 2, NULL, 'expense', 380000, 20000, '2026-11-25', NULL, 'BBM', 'BBM Vario 2012 & Vega 2004 Nov', 1),
(16, 1, 3, NULL, 'expense', 110000, 0, '2026-11-10', NULL, 'Anak', 'Beli susu formula anak kedua Nov', 1),
(17, 1, 4, NULL, 'expense', 350000, 1050000, '2026-11-03', 1, 'Dapur', 'Belanja dapur minggu ke-1 Nov', 1),
(18, 1, 4, NULL, 'expense', 345000, 705000, '2026-11-10', 2, 'Dapur', 'Belanja dapur minggu ke-2 Nov', 1),
(19, 1, 4, NULL, 'expense', 355000, 350000, '2026-11-17', 3, 'Dapur', 'Belanja dapur minggu ke-3 Nov', 1),
(20, 1, 4, NULL, 'expense', 340000, 10000, '2026-11-24', 4, 'Dapur', 'Belanja dapur minggu ke-4 Nov', 1),
(21, 1, 5, NULL, 'expense', 75000, 0, '2026-11-14', NULL, 'Sosial', 'Infak & sedekah bulanan Nov', 1),
(22, 1, 6, NULL, 'expense', 410000, 40000, '2026-11-27', NULL, 'Pribadi', 'Pulsa, kuota & keperluan pribadi Nov', 1),
(23, 1, 8, NULL, 'expense', 95000, 130000, '2026-11-20', NULL, 'Motor', 'Ganti oli & servis ringan Honda Vario 2012', 1),
(24, 1, 1, 2, 'allocation', 450000, 467000, '2026-12-01', NULL, 'Alokasi Bulanan', 'Alokasi Gaji 2026-12: Tagihan Wajib', 1),
(25, 1, 2, 2, 'allocation', 400000, 420000, '2026-12-01', NULL, 'Alokasi Bulanan', 'Alokasi Gaji 2026-12: BBM 2 Motor', 1),
(26, 1, 3, 2, 'allocation', 110000, 110000, '2026-12-01', NULL, 'Alokasi Bulanan', 'Alokasi Gaji 2026-12: Susu', 1),
(27, 1, 4, 2, 'allocation', 1400000, 1410000, '2026-12-01', NULL, 'Alokasi Bulanan', 'Alokasi Gaji 2026-12: Kebutuhan Dapur', 1),
(28, 1, 5, 2, 'allocation', 75000, 75000, '2026-12-01', NULL, 'Alokasi Bulanan', 'Alokasi Gaji 2026-12: Zakat, Infak, Sosial', 1),
(29, 1, 6, 2, 'allocation', 450000, 490000, '2026-12-01', NULL, 'Alokasi Bulanan', 'Alokasi Gaji 2026-12: Pegangan Pribadi', 1),
(30, 1, 7, 2, 'allocation', 650000, 1300000, '2026-12-01', NULL, 'Alokasi Bulanan', 'Alokasi Gaji 2026-12: Tabungan Pendidikan Anak', 1),
(31, 1, 8, 2, 'allocation', 225000, 355000, '2026-12-01', NULL, 'Alokasi Bulanan', 'Alokasi Gaji 2026-12: Perawatan Motor & Pajak', 1),
(32, 1, 9, 2, 'allocation', 100000, 200000, '2026-12-01', NULL, 'Alokasi Bulanan', 'Alokasi Gaji 2026-12: Kerusakan Rumah', 1),
(33, 1, 10, 2, 'allocation', 125000, 250000, '2026-12-01', NULL, 'Alokasi Bulanan', 'Alokasi Gaji 2026-12: Pulang Kampung', 1),
(34, 1, 11, 2, 'allocation', 125000, 250000, '2026-12-01', NULL, 'Alokasi Bulanan', 'Alokasi Gaji 2026-12: Lebaran', 1),
(35, 1, 12, 2, 'allocation', 300000, 600000, '2026-12-01', NULL, 'Alokasi Bulanan', 'Alokasi Gaji 2026-12: Lahiran Anak Ketiga', 1),
(36, 1, 13, 2, 'allocation', 90000, 180000, '2026-12-01', NULL, 'Alokasi Bulanan', 'Alokasi Gaji 2026-12: Dana Darurat Keluarga', 1),
(37, 1, 1, NULL, 'expense', 433000, 34000, '2026-12-18', NULL, 'Tagihan', 'Bayar listrik, air, dan internet Des', 1),
(38, 1, 2, NULL, 'expense', 390000, 30000, '2026-12-26', NULL, 'BBM', 'BBM Vario 2012 & Vega 2004 Des', 1),
(39, 1, 3, NULL, 'expense', 105000, 5000, '2026-12-11', NULL, 'Anak', 'Beli susu formula anak kedua Des', 1),
(40, 1, 4, NULL, 'expense', 350000, 1060000, '2026-12-04', 1, 'Dapur', 'Belanja dapur minggu ke-1 Des', 1),
(41, 1, 4, NULL, 'expense', 360000, 700000, '2026-12-11', 2, 'Dapur', 'Belanja dapur minggu ke-2 Des', 1),
(42, 1, 4, NULL, 'expense', 340000, 360000, '2026-12-18', 3, 'Dapur', 'Belanja dapur minggu ke-3 Des', 1),
(43, 1, 4, NULL, 'expense', 350000, 10000, '2026-12-25', 4, 'Dapur', 'Belanja dapur minggu ke-4 Des', 1),
(44, 1, 5, NULL, 'expense', 75000, 0, '2026-12-15', NULL, 'Sosial', 'Infak & sedekah bulanan Des', 1),
(45, 1, 6, NULL, 'expense', 420000, 70000, '2026-12-28', NULL, 'Pribadi', 'Pulsa, kuota & keperluan pribadi Des', 1),
(46, 1, 9, NULL, 'expense', 45000, 155000, '2026-12-22', NULL, 'Rumah', 'Ganti keran kamar mandi bocor', 1);

-- Jadwal Pengingat Otomatis WhatsApp Default (User #1)
INSERT IGNORE INTO `wa_schedules` (`id`, `user_id`, `title`, `schedule_type`, `recipient_phone`, `run_day`, `run_hour`, `run_minute`, `days_before_due`, `custom_message`, `is_active`) VALUES
(1, 1, 'Pengingat Tagihan Wajib (H-3 Jatuh Tempo)', 'bill_due', NULL, NULL, 8, 0, 3, NULL, 1),
(2, 1, 'Rekap Belanja Dapur Mingguan (Tiap Minggu)', 'weekly_kitchen', NULL, 0, 19, 0, 0, NULL, 1),
(3, 1, 'Pengingat Input Uang Bulanan (Tgl 1)', 'monthly_salary', NULL, 1, 9, 0, 0, NULL, 1);
