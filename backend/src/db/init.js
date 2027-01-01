require('dotenv').config();
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const bcrypt = require('bcryptjs');
const { getDbConfigFromEnv } = require('../config/db');
const { provisionUserWorkspace } = require('../services/userProvisioner');
const { normalizePhoneDisplay } = require('../services/whatsappService');

async function columnExists(executor, dbName, tableName, columnName) {
  const [rows] = await executor.query(
    'SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = ?',
    [dbName, tableName, columnName]
  );
  return rows.length > 0;
}

async function indexExists(executor, dbName, tableName, indexName) {
  const [rows] = await executor.query(
    'SELECT INDEX_NAME FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND INDEX_NAME = ?',
    [dbName, tableName, indexName]
  );
  return rows.length > 0;
}

async function migrateExistingSchemaIfNeeded(executor, dbName) {
  // 1. accounts.user_id + uq_accounts_user_code
  if (!(await columnExists(executor, dbName, 'accounts', 'user_id'))) {
    await executor.query('ALTER TABLE `accounts` ADD COLUMN `user_id` INT NOT NULL DEFAULT 1 AFTER `id`');
    if (await indexExists(executor, dbName, 'accounts', 'uq_accounts_code')) {
      await executor.query('ALTER TABLE `accounts` DROP INDEX `uq_accounts_code`');
    }
    if (!(await indexExists(executor, dbName, 'accounts', 'uq_accounts_user_code'))) {
      await executor.query('ALTER TABLE `accounts` ADD UNIQUE KEY `uq_accounts_user_code` (`user_id`, `code`)');
    }
    await executor.query('ALTER TABLE `accounts` ADD KEY `idx_accounts_user` (`user_id`)');
  }

  // 2. pockets.user_id + parent_pocket_id + uq_pockets_user_code
  if (!(await columnExists(executor, dbName, 'pockets', 'user_id'))) {
    await executor.query('ALTER TABLE `pockets` ADD COLUMN `user_id` INT NOT NULL DEFAULT 1 AFTER `id`');
    if (await indexExists(executor, dbName, 'pockets', 'uq_pockets_code')) {
      await executor.query('ALTER TABLE `pockets` DROP INDEX `uq_pockets_code`');
    }
    if (!(await indexExists(executor, dbName, 'pockets', 'uq_pockets_user_code'))) {
      await executor.query('ALTER TABLE `pockets` ADD UNIQUE KEY `uq_pockets_user_code` (`user_id`, `code`)');
    }
    await executor.query('ALTER TABLE `pockets` ADD KEY `idx_pockets_user` (`user_id`)');
  }

  if (!(await columnExists(executor, dbName, 'pockets', 'parent_pocket_id'))) {
    await executor.query('ALTER TABLE `pockets` ADD COLUMN `parent_pocket_id` INT NULL AFTER `account_id`');
    await executor.query('ALTER TABLE `pockets` ADD KEY `idx_pockets_parent` (`parent_pocket_id`)');
  }

  // 3. monthly_income_batches.user_id
  if (!(await columnExists(executor, dbName, 'monthly_income_batches', 'user_id'))) {
    await executor.query('ALTER TABLE `monthly_income_batches` ADD COLUMN `user_id` INT NOT NULL DEFAULT 1 AFTER `id`');
    await executor.query('UPDATE `monthly_income_batches` SET `user_id` = `created_by`');
    await executor.query('ALTER TABLE `monthly_income_batches` ADD KEY `idx_batches_user_period` (`user_id`, `period_month`)');
  }

  // 4. pocket_transactions.user_id
  if (!(await columnExists(executor, dbName, 'pocket_transactions', 'user_id'))) {
    await executor.query('ALTER TABLE `pocket_transactions` ADD COLUMN `user_id` INT NOT NULL DEFAULT 1 AFTER `id`');
    await executor.query('UPDATE `pocket_transactions` SET `user_id` = 1');
    await executor.query('ALTER TABLE `pocket_transactions` ADD KEY `idx_tx_user_date` (`user_id`, `tx_date`)');
  }

  // 5. bill_items.user_id
  if (!(await columnExists(executor, dbName, 'bill_items', 'user_id'))) {
    await executor.query('ALTER TABLE `bill_items` ADD COLUMN `user_id` INT NOT NULL DEFAULT 1 AFTER `id`');
    await executor.query('ALTER TABLE `bill_items` ADD KEY `idx_bills_user` (`user_id`)');
  }

  // 6. app_settings.user_id + composite PK (user_id, setting_key)
  if (!(await columnExists(executor, dbName, 'app_settings', 'user_id'))) {
    await executor.query('ALTER TABLE `app_settings` ADD COLUMN `user_id` INT NOT NULL DEFAULT 1 FIRST');
    await executor.query('ALTER TABLE `app_settings` DROP PRIMARY KEY, ADD PRIMARY KEY (`user_id`, `setting_key`)');
  }

  // 7. wa_schedules table (scheduler pengingat otomatis via WA)
  const [schedTable] = await executor.query(
    'SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?',
    [dbName, 'wa_schedules']
  );
  if (schedTable.length === 0) {
    await executor.query(`
      CREATE TABLE IF NOT EXISTS \`wa_schedules\` (
        \`id\` INT AUTO_INCREMENT PRIMARY KEY,
        \`user_id\` INT NOT NULL,
        \`title\` VARCHAR(120) NOT NULL,
        \`schedule_type\` ENUM('bill_due', 'weekly_kitchen', 'monthly_salary', 'custom') NOT NULL DEFAULT 'bill_due',
        \`recipient_phone\` VARCHAR(120) NULL,
        \`run_day\` TINYINT NULL,
        \`run_hour\` TINYINT NOT NULL DEFAULT 8,
        \`run_minute\` TINYINT NOT NULL DEFAULT 0,
        \`days_before_due\` TINYINT NOT NULL DEFAULT 3,
        \`custom_message\` TEXT NULL,
        \`is_active\` TINYINT(1) NOT NULL DEFAULT 1,
        \`last_run_date\` DATE NULL,
        \`last_status\` VARCHAR(40) NULL,
        \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        \`updated_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        KEY \`idx_wasched_user\` (\`user_id\`),
        CONSTRAINT \`fk_wasched_user\` FOREIGN KEY (\`user_id\`) REFERENCES \`users\` (\`id\`) ON DELETE CASCADE ON UPDATE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    const [allUsers] = await executor.query('SELECT id FROM users');
    for (const u of allUsers) {
      await executor.query(
        `INSERT INTO wa_schedules (user_id, title, schedule_type, recipient_phone, run_day, run_hour, run_minute, days_before_due, is_active)
         VALUES
         (?, 'Pengingat Tagihan Rutin (H-3 Jatuh Tempo)', 'bill_due', NULL, NULL, 8, 0, 3, 1),
         (?, 'Rekap Belanja Mingguan (Tiap Minggu)', 'weekly_kitchen', NULL, 0, 19, 0, 0, 1),
         (?, 'Pengingat Input Gaji Bulanan (Tgl 1)', 'monthly_salary', NULL, 1, 9, 0, 0, 1)`,
        [u.id, u.id, u.id]
      );
    }
  }

  // 8. wa_outbox table (kantong antrean pengiriman WA & auto-flush saat reconnect)
  const [outboxTable] = await executor.query(
    'SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?',
    [dbName, 'wa_outbox']
  );
  if (outboxTable.length === 0) {
    await executor.query(`
      CREATE TABLE IF NOT EXISTS \`wa_outbox\` (
        \`id\` INT AUTO_INCREMENT PRIMARY KEY,
        \`recipient\` VARCHAR(100) NOT NULL,
        \`recipient_display\` VARCHAR(64) NOT NULL,
        \`message_type\` VARCHAR(50) NOT NULL DEFAULT 'manual',
        \`message_body\` TEXT NOT NULL,
        \`char_count\` INT NOT NULL DEFAULT 0,
        \`typing_delay_ms\` INT NOT NULL DEFAULT 0,
        \`queue_delay_ms\` INT NOT NULL DEFAULT 0,
        \`status\` ENUM('queued', 'waiting_connection', 'typing', 'sending', 'sent', 'failed', 'cancelled') NOT NULL DEFAULT 'queued',
        \`retry_count\` INT NOT NULL DEFAULT 0,
        \`max_retries\` INT NOT NULL DEFAULT 5,
        \`last_error\` TEXT NULL,
        \`sent_by\` INT NULL,
        \`next_attempt_at\` DATETIME NULL,
        \`sent_at\` DATETIME NULL,
        \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        \`updated_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        KEY \`idx_waoutbox_status\` (\`status\`, \`next_attempt_at\`, \`id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
  }
}

async function syncEnvAdminAccount(executor) {
  const envUsername = (process.env.ADMIN_USERNAME || '').trim();
  const envPassword = process.env.ADMIN_PASSWORD || '';
  const envFullName = (process.env.ADMIN_FULL_NAME || '').trim();
  const envEmail = (process.env.ADMIN_EMAIL || '').trim();
  const rawEnvPhoneWa = (process.env.ADMIN_PHONE_WA || '').trim();
  const envPhoneWa = rawEnvPhoneWa ? (normalizePhoneDisplay(rawEnvPhoneWa) || rawEnvPhoneWa) : '';

  const [admins] = await executor.query(
    "SELECT id, username, full_name, email, phone_wa, password_hash FROM users WHERE role = 'admin' ORDER BY id ASC LIMIT 1"
  );

  if (admins.length === 0) {
    const username = envUsername || 'admin';
    const password = envPassword || 'admin123';
    const fullName = envFullName || 'Administrator Keluarga';
    const hash = bcrypt.hashSync(password, 10);
    await executor.query(
      'INSERT INTO users (username, full_name, email, password_hash, role, phone_wa, is_active) VALUES (?, ?, ?, ?, ?, ?, 1)',
      [username, fullName, envEmail || 'admin@keluarga.local', hash, 'admin', envPhoneWa || null]
    );
    return;
  }

  const admin = admins[0];

  if (envUsername && envUsername !== admin.username) {
    const [conflict] = await executor.query('SELECT id FROM users WHERE username = ? AND id <> ? LIMIT 1', [
      envUsername,
      admin.id,
    ]);
    if (conflict.length === 0) {
      await executor.query('UPDATE users SET username = ? WHERE id = ?', [envUsername, admin.id]);
    }
  }

  if (envFullName) {
    await executor.query('UPDATE users SET full_name = ? WHERE id = ?', [envFullName, admin.id]);
  }
  if (envEmail) {
    await executor.query('UPDATE users SET email = ? WHERE id = ?', [envEmail, admin.id]);
  }
  if (envPhoneWa) {
    await executor.query('UPDATE users SET phone_wa = ? WHERE id = ?', [envPhoneWa, admin.id]);
  }

  if (envPassword) {
    const same = admin.password_hash ? bcrypt.compareSync(envPassword, admin.password_hash) : false;
    if (!same) {
      const newHash = bcrypt.hashSync(envPassword, 10);
      await executor.query('UPDATE users SET password_hash = ? WHERE id = ?', [newHash, admin.id]);
    }
  }
}

async function ensureDatabaseSchemaAndSeed(poolOverride = null) {
  const cfg = getDbConfigFromEnv();
  const dbName = cfg.database;

  let pool = poolOverride;
  let tempConnection = null;

  if (!pool) {
    try {
      tempConnection = await mysql.createConnection({
        host: cfg.host,
        port: cfg.port,
        user: cfg.user,
        password: cfg.password,
        database: dbName,
        multipleStatements: true,
      });
    } catch (err) {
      if (err.code !== 'ER_BAD_DB_ERROR') {
        throw err;
      }
      tempConnection = await mysql.createConnection({
        host: cfg.host,
        port: cfg.port,
        user: cfg.user,
        password: cfg.password,
        multipleStatements: true,
      });
      await tempConnection.query(
        `CREATE DATABASE IF NOT EXISTS \`${dbName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
      );
      await tempConnection.query(`USE \`${dbName}\``);
    }
  }

  const executor = pool || tempConnection;

  const schemaCandidates = [
    path.resolve(__dirname, '../../database/schema.sql'),
    path.resolve(process.cwd(), 'database/schema.sql'),
  ];
  const seedCandidates = [
    path.resolve(__dirname, '../../database/seed.sql'),
    path.resolve(process.cwd(), 'database/seed.sql'),
  ];
  const schemaPath = schemaCandidates.find((p) => fs.existsSync(p));
  const seedPath = seedCandidates.find((p) => fs.existsSync(p));

  const [tables] = await executor.query(
    'SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?',
    [dbName, 'users']
  );

  if (tables.length === 0 && schemaPath) {
    const schemaSql = fs.readFileSync(schemaPath, 'utf8');
    if (tempConnection) {
      await tempConnection.query(schemaSql);
    }
  } else if (tables.length > 0) {
    await migrateExistingSchemaIfNeeded(executor, dbName);
  }

  const [existingUsers] = await executor.query('SELECT id, username, full_name, password_hash FROM users');
  if (existingUsers.length === 0 && seedPath && tempConnection) {
    const seedSql = fs.readFileSync(seedPath, 'utf8');
    await tempConnection.query(seedSql);
  }

  await syncEnvAdminAccount(executor);

  // Pastikan semua user punya hash password valid & ruang kantong masing-masing
  const [usersAfterSeed] = await executor.query('SELECT id, username, full_name, password_hash FROM users ORDER BY id ASC');
  for (const u of usersAfterSeed) {
    if (!u.password_hash || u.password_hash.includes('PLACEHOLDER')) {
      const defaultPass = u.username === 'admin' ? 'admin123' : 'user123';
      const hash = bcrypt.hashSync(defaultPass, 10);
      await executor.query('UPDATE users SET password_hash = ? WHERE id = ?', [hash, u.id]);
    }
    await provisionUserWorkspace(executor, u.id, 'family_13', u.full_name || u.username);
  }

  if (tempConnection) {
    await tempConnection.end();
  }
}

if (require.main === module) {
  ensureDatabaseSchemaAndSeed()
    .then(() => {
      console.log('Database MySQL berhasil diinisialisasi, dimigrasi, & di-seed.');
      process.exit(0);
    })
    .catch((err) => {
      console.error('Gagal menginisialisasi database MySQL:', err.message);
      process.exit(1);
    });
}

module.exports = {
  ensureDatabaseSchemaAndSeed,
  migrateExistingSchemaIfNeeded,
  syncEnvAdminAccount,
};
