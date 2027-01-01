-- ============================================================================
-- Sistem Informasi Keuangan Multi-User & Multi-Kantong (Mendukung Sub-Kantong)
-- Database: MySQL 8.0+ / MariaDB 10.6+
-- Impor file ini ke database target Anda (misal: `keuangan`).
-- ============================================================================

-- 1. Pengguna & Role (admin / user)
CREATE TABLE IF NOT EXISTS `users` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `username` VARCHAR(50) NOT NULL,
  `full_name` VARCHAR(100) NOT NULL,
  `email` VARCHAR(120) NULL,
  `password_hash` VARCHAR(255) NOT NULL,
  `role` ENUM('admin', 'user') NOT NULL DEFAULT 'user',
  `phone_wa` VARCHAR(30) NULL,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `last_login_at` DATETIME NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY `uq_users_username` (`username`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. Rekening / Dompet Penyimpanan (Terpisah per User)
CREATE TABLE IF NOT EXISTS `accounts` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `user_id` INT NOT NULL,
  `code` VARCHAR(30) NOT NULL,
  `name` VARCHAR(120) NOT NULL,
  `bank_label` VARCHAR(80) NOT NULL,
  `account_number` VARCHAR(60) NULL,
  `color` VARCHAR(20) NOT NULL DEFAULT '#0f766e',
  `description` VARCHAR(255) NULL,
  `sort_order` INT NOT NULL DEFAULT 0,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY `uq_accounts_user_code` (`user_id`, `code`),
  KEY `idx_accounts_user` (`user_id`),
  CONSTRAINT `fk_accounts_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. Kantong & Sub-Kantong Anggaran (Terpisah per User)
CREATE TABLE IF NOT EXISTS `pockets` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `user_id` INT NOT NULL,
  `account_id` INT NOT NULL,
  `parent_pocket_id` INT NULL,
  `code` VARCHAR(30) NOT NULL,
  `category_group` VARCHAR(100) NOT NULL,
  `name` VARCHAR(120) NOT NULL,
  `description` TEXT NULL,
  `monthly_allocation` BIGINT NOT NULL DEFAULT 0,
  `recorded_bill_amount` BIGINT NULL,
  `buffer_amount` BIGINT NULL,
  `weekly_budget` BIGINT NULL,
  `target_amount` BIGINT NULL,
  `target_period_label` VARCHAR(80) NULL,
  `current_balance` BIGINT NOT NULL DEFAULT 0,
  `priority` INT NOT NULL DEFAULT 10,
  `is_surplus_target` TINYINT(1) NOT NULL DEFAULT 0,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `sort_order` INT NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY `uq_pockets_user_code` (`user_id`, `code`),
  KEY `idx_pockets_user` (`user_id`),
  KEY `idx_pockets_account` (`account_id`),
  KEY `idx_pockets_parent` (`parent_pocket_id`),
  CONSTRAINT `fk_pockets_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_pockets_account` FOREIGN KEY (`account_id`) REFERENCES `accounts` (`id`) ON UPDATE CASCADE,
  CONSTRAINT `fk_pockets_parent` FOREIGN KEY (`parent_pocket_id`) REFERENCES `pockets` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. Batch Input Pemasukan Bulanan (Auto-Split per User)
CREATE TABLE IF NOT EXISTS `monthly_income_batches` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `user_id` INT NOT NULL,
  `period_month` CHAR(7) NOT NULL,
  `income_date` DATE NOT NULL,
  `source_name` VARCHAR(120) NOT NULL,
  `total_amount` BIGINT NOT NULL,
  `split_mode` ENUM('fixed_surplus', 'proportional', 'custom') NOT NULL DEFAULT 'fixed_surplus',
  `notes` TEXT NULL,
  `created_by` INT NOT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY `idx_batches_user_period` (`user_id`, `period_month`),
  CONSTRAINT `fk_batches_owner` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_batches_user` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. Ledger Transaksi Setiap Kantong / Sub-Kantong (per User)
CREATE TABLE IF NOT EXISTS `pocket_transactions` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `user_id` INT NOT NULL,
  `pocket_id` INT NOT NULL,
  `batch_id` INT NULL,
  `tx_type` ENUM('allocation', 'expense', 'income', 'transfer_in', 'transfer_out', 'adjustment') NOT NULL,
  `amount` BIGINT NOT NULL,
  `balance_after` BIGINT NOT NULL,
  `tx_date` DATE NOT NULL,
  `week_number` TINYINT NULL,
  `category_tag` VARCHAR(60) NULL,
  `description` VARCHAR(255) NOT NULL,
  `reference_tx_id` INT NULL,
  `created_by` INT NOT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY `idx_tx_user_date` (`user_id`, `tx_date`),
  KEY `idx_tx_pocket_date` (`pocket_id`, `tx_date`),
  KEY `idx_tx_batch` (`batch_id`),
  CONSTRAINT `fk_tx_owner` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_tx_pocket` FOREIGN KEY (`pocket_id`) REFERENCES `pockets` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_tx_batch` FOREIGN KEY (`batch_id`) REFERENCES `monthly_income_batches` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_tx_user` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. Rincian Tagihan Wajib & Checklist Bulanan (per User)
CREATE TABLE IF NOT EXISTS `bill_items` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `user_id` INT NOT NULL,
  `pocket_id` INT NOT NULL,
  `name` VARCHAR(100) NOT NULL,
  `estimated_amount` BIGINT NOT NULL DEFAULT 0,
  `due_day` TINYINT NULL,
  `last_paid_month` CHAR(7) NULL,
  `notes` VARCHAR(255) NULL,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY `idx_bills_user` (`user_id`),
  KEY `idx_bills_pocket` (`pocket_id`),
  CONSTRAINT `fk_bills_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_bills_pocket` FOREIGN KEY (`pocket_id`) REFERENCES `pockets` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 7. Pengaturan Aplikasi (per User)
CREATE TABLE IF NOT EXISTS `app_settings` (
  `user_id` INT NOT NULL,
  `setting_key` VARCHAR(80) NOT NULL,
  `setting_value` TEXT NOT NULL,
  `description` VARCHAR(255) NULL,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`user_id`, `setting_key`),
  CONSTRAINT `fk_settings_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 8. Pengaturan WhatsApp Web JS (Admin Gateway)
CREATE TABLE IF NOT EXISTS `wa_settings` (
  `id` INT PRIMARY KEY,
  `is_enabled` TINYINT(1) NOT NULL DEFAULT 1,
  `auto_init_on_start` TINYINT(1) NOT NULL DEFAULT 0,
  `target_numbers` TEXT NULL,
  `notify_on_allocation` TINYINT(1) NOT NULL DEFAULT 1,
  `notify_on_expense` TINYINT(1) NOT NULL DEFAULT 0,
  `notify_on_low_balance` TINYINT(1) NOT NULL DEFAULT 1,
  `low_balance_threshold_pct` INT NOT NULL DEFAULT 20,
  `bill_reminder_day` TINYINT NOT NULL DEFAULT 20,
  `allocation_template` TEXT NOT NULL,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 9. Log Pengiriman WhatsApp Web JS
CREATE TABLE IF NOT EXISTS `wa_logs` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `recipient` VARCHAR(100) NOT NULL,
  `message_type` VARCHAR(50) NOT NULL,
  `message_body` TEXT NOT NULL,
  `status` ENUM('sent', 'failed', 'simulated') NOT NULL DEFAULT 'simulated',
  `error_message` TEXT NULL,
  `sent_by` INT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY `idx_walogs_created` (`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 9b. Kantong Antrean Pengiriman WhatsApp (Queue + Auto-Send Saat Terkoneksi Ulang)
CREATE TABLE IF NOT EXISTS `wa_outbox` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `recipient` VARCHAR(100) NOT NULL,
  `recipient_display` VARCHAR(64) NOT NULL,
  `message_type` VARCHAR(50) NOT NULL DEFAULT 'manual',
  `message_body` TEXT NOT NULL,
  `char_count` INT NOT NULL DEFAULT 0,
  `typing_delay_ms` INT NOT NULL DEFAULT 0,
  `queue_delay_ms` INT NOT NULL DEFAULT 0,
  `status` ENUM('queued', 'waiting_connection', 'typing', 'sending', 'sent', 'failed', 'cancelled') NOT NULL DEFAULT 'queued',
  `retry_count` INT NOT NULL DEFAULT 0,
  `max_retries` INT NOT NULL DEFAULT 5,
  `last_error` TEXT NULL,
  `sent_by` INT NULL,
  `next_attempt_at` DATETIME NULL,
  `sent_at` DATETIME NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY `idx_waoutbox_status` (`status`, `next_attempt_at`, `id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 10. Audit Log Aktivitas
CREATE TABLE IF NOT EXISTS `audit_logs` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `user_id` INT NULL,
  `action` VARCHAR(80) NOT NULL,
  `entity` VARCHAR(80) NOT NULL,
  `entity_id` VARCHAR(64) NULL,
  `details_json` TEXT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY `idx_audit_created` (`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 11. Jadwal Pengingat Otomatis WhatsApp (per User)
CREATE TABLE IF NOT EXISTS `wa_schedules` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `user_id` INT NOT NULL,
  `title` VARCHAR(120) NOT NULL,
  `schedule_type` ENUM('bill_due', 'weekly_kitchen', 'monthly_salary', 'custom') NOT NULL DEFAULT 'bill_due',
  `recipient_phone` VARCHAR(120) NULL,
  `run_day` TINYINT NULL COMMENT 'Untuk weekly_kitchen: 0=Minggu..6=Sabtu; untuk monthly_salary/custom: tanggal 1..31 (NULL=setiap hari)',
  `run_hour` TINYINT NOT NULL DEFAULT 8,
  `run_minute` TINYINT NOT NULL DEFAULT 0,
  `days_before_due` TINYINT NOT NULL DEFAULT 3,
  `custom_message` TEXT NULL,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `last_run_date` DATE NULL,
  `last_status` VARCHAR(40) NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY `idx_wasched_user` (`user_id`),
  CONSTRAINT `fk_wasched_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
