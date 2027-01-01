const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const bcrypt = require('bcryptjs');
const { createApp } = require('../src/app');

function makeMockPool() {
  const users = [
    {
      id: 1,
      username: 'admin',
      full_name: 'Administrator Keluarga',
      email: 'admin@keluarga.local',
      password_hash: bcrypt.hashSync('admin123', 4),
      role: 'admin',
      phone_wa: '6281200000001',
      is_active: 1,
    },
    {
      id: 2,
      username: 'user',
      full_name: 'Anggota Keluarga',
      email: 'user@keluarga.local',
      password_hash: bcrypt.hashSync('user123', 4),
      role: 'user',
      phone_wa: '6281200000002',
      is_active: 1,
    },
  ];

  const accounts = [
    { id: 1, user_id: 1, code: 'ACC-OP', name: 'BSI', bank_label: 'BSI' },
    { id: 2, user_id: 2, code: 'ACC-OP', name: 'Mandiri User', bank_label: 'Mandiri' },
  ];

  const pockets = [
    { id: 1, user_id: 1, account_id: 1, parent_pocket_id: null, code: '1A', category_group: 'Operasional', name: 'Tagihan', monthly_allocation: 450000, current_balance: 34000, priority: 1, sort_order: 1, is_surplus_target: 0, is_active: 1, account_name: 'BSI', bank_label: 'BSI' },
    { id: 2, user_id: 2, account_id: 2, parent_pocket_id: null, code: 'U1', category_group: 'Pribadi', name: 'Kost', monthly_allocation: 1000000, current_balance: 0, priority: 1, sort_order: 1, is_surplus_target: 1, is_active: 1, account_name: 'Mandiri User', bank_label: 'Mandiri' },
  ];

  const queryHandler = async (sql, params = []) => {
    const s = sql.trim();
    if (s.startsWith('SELECT 1')) return [[{ ok: 1 }]];
    if (s.includes('FROM users WHERE username = ?')) {
      return [users.filter((u) => u.username === params[0])];
    }
    if (s.includes('FROM users WHERE id = ?')) {
      return [users.filter((u) => u.id === Number(params[0]))];
    }
    if (s.startsWith('INSERT INTO users')) {
      const nextId = users.length + 1;
      users.push({
        id: nextId,
        username: params[0],
        full_name: params[1],
        email: params[2],
        password_hash: params[3],
        role: params[4],
        phone_wa: params[5],
        is_active: 1,
      });
      return [{ insertId: nextId }];
    }
    if (s.includes('FROM accounts a') || s.startsWith('SELECT id FROM accounts WHERE user_id = ?')) {
      return [accounts.filter((a) => a.user_id === Number(params[0]))];
    }
    if (s.startsWith('SELECT id FROM accounts WHERE id = ? AND user_id = ?')) {
      return [accounts.filter((a) => a.id === Number(params[0]) && a.user_id === Number(params[1]))];
    }
    if (s.startsWith('INSERT INTO accounts')) {
      const nextId = accounts.length + 1;
      accounts.push({ id: nextId, user_id: Number(params[0]), code: params[1], name: params[2], bank_label: params[3] });
      return [{ insertId: nextId }];
    }
    if (s.includes('FROM pockets p')) {
      return [pockets.filter((p) => p.user_id === Number(params[0]))];
    }
    if (s.startsWith('INSERT INTO pockets')) {
      const nextId = pockets.length + 1;
      pockets.push({
        id: nextId,
        user_id: Number(params[0]),
        account_id: Number(params[1]),
        parent_pocket_id: params[2],
        code: params[3],
        category_group: params[4],
        name: params[5],
        monthly_allocation: Number(params[7]),
        current_balance: 0,
        priority: 10,
        sort_order: 10,
        is_surplus_target: 0,
        is_active: 1,
      });
      return [{ insertId: nextId }];
    }
    if (s.startsWith('SELECT current_balance FROM pockets WHERE id = ? AND user_id = ?')) {
      return [pockets.filter((p) => p.id === Number(params[0]) && p.user_id === Number(params[1]))];
    }
    if (s.startsWith('UPDATE pockets SET current_balance = ?')) {
      const p = pockets.find((x) => x.id === Number(params[1]) && x.user_id === Number(params[2]));
      if (p) p.current_balance = Number(params[0]);
      return [{ affectedRows: 1 }];
    }
    if (s.startsWith('INSERT INTO monthly_income_batches')) return [{ insertId: 99 }];
    if (s.startsWith('INSERT INTO pocket_transactions')) return [{ insertId: 101 }];
    if (s.includes('FROM wa_settings')) return [[]];
    return [[]];
  };

  return {
    query: queryHandler,
    async getConnection() {
      return {
        query: queryHandler,
        async beginTransaction() {},
        async commit() {},
        async rollback() {},
        release() {},
      };
    },
  };
}

async function requestJson(server, method, urlPath, body = null, token = null) {
  const addr = server.address();
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`http://127.0.0.1:${addr.port}${urlPath}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json();
  return { status: res.status, data };
}

test('Seed SQL contains exact Rp4.500.000 sum across 13 pockets and has no hardcoded DB name', () => {
  const schemaSql = fs.readFileSync(path.resolve(__dirname, '../database/schema.sql'), 'utf8');
  const seedSql = fs.readFileSync(path.resolve(__dirname, '../database/seed.sql'), 'utf8');
  assert.equal(/^\s*USE\s+/im.test(schemaSql), false, 'schema.sql tidak boleh meng-hardcode USE db');
  assert.equal(/^\s*USE\s+/im.test(seedSql), false, 'seed.sql tidak boleh meng-hardcode USE db');

  const pocketSection = seedSql.split('INSERT IGNORE INTO `pockets`')[1].split('INSERT IGNORE INTO `bill_items`')[0];
  const matches = [...pocketSection.matchAll(/\(\d+,\s*1,\s*\d+,\s*NULL,\s*'[^']+',\s*'[^']+',\s*'[^']+',\s*'[^']*',\s*(\d+),/g)];
  assert.equal(matches.length, 13, 'Harus ada tepat 13 kantong pada seed.sql');
  const total = matches.reduce((sum, m) => sum + Number(m[1]), 0);
  assert.equal(total, 4500000, 'Total alokasi bulanan 13 kantong harus tepat Rp4.500.000');

  assert.equal(seedSql.includes('monthly_income_batches'), false, 'seed.sql tidak boleh berisi batch dummy');
  assert.equal(seedSql.includes('pocket_transactions'), false, 'seed.sql tidak boleh berisi transaksi dummy');
  assert.equal(seedSql.includes('user@keluarga.local'), false, 'seed.sql tidak boleh berisi akun user dummy');
});

test('getDbConfigFromEnv parses DATABASE_URL cleanly', () => {
  const { getDbConfigFromEnv } = require('../src/config/db');
  const prev = process.env.DATABASE_URL;
  try {
    process.env.DATABASE_URL = 'mysql://mysql:secret123@db_host_internal:3306/keuangan';
    const cfg = getDbConfigFromEnv();
    assert.equal(cfg.host, 'db_host_internal');
    assert.equal(cfg.port, 3306);
    assert.equal(cfg.user, 'mysql');
    assert.equal(cfg.password, 'secret123');
    assert.equal(cfg.database, 'keuangan');
  } finally {
    if (prev === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = prev;
  }
});

test('syncEnvAdminAccount syncs ADMIN_USERNAME and ADMIN_PASSWORD from env', async () => {
  const { syncEnvAdminAccount } = require('../src/db/init');
  const row = { id: 1, username: 'admin', full_name: 'Old', email: 'old@local', phone_wa: '', password_hash: bcrypt.hashSync('oldpass', 4), role: 'admin' };
  const fakeExecutor = {
    async query(sql, params = []) {
      const s = sql.trim();
      if (s.includes("WHERE role = 'admin'")) return [[row]];
      if (s.includes('WHERE username = ? AND id <> ?')) return [[]];
      if (s.startsWith('UPDATE users SET username = ?')) { row.username = params[0]; return [{ affectedRows: 1 }]; }
      if (s.startsWith('UPDATE users SET full_name = ?')) { row.full_name = params[0]; return [{ affectedRows: 1 }]; }
      if (s.startsWith('UPDATE users SET password_hash = ?')) { row.password_hash = params[0]; return [{ affectedRows: 1 }]; }
      return [[]];
    },
  };
  const prevU = process.env.ADMIN_USERNAME;
  const prevP = process.env.ADMIN_PASSWORD;
  const prevN = process.env.ADMIN_FULL_NAME;
  try {
    process.env.ADMIN_USERNAME = 'superadmin';
    process.env.ADMIN_PASSWORD = 'SecretEnvPassword123';
    process.env.ADMIN_FULL_NAME = 'Super Admin';
    await syncEnvAdminAccount(fakeExecutor);
    assert.equal(row.username, 'superadmin');
    assert.equal(row.full_name, 'Super Admin');
    assert.equal(bcrypt.compareSync('SecretEnvPassword123', row.password_hash), true);
  } finally {
    if (prevU === undefined) delete process.env.ADMIN_USERNAME; else process.env.ADMIN_USERNAME = prevU;
    if (prevP === undefined) delete process.env.ADMIN_PASSWORD; else process.env.ADMIN_PASSWORD = prevP;
    if (prevN === undefined) delete process.env.ADMIN_FULL_NAME; else process.env.ADMIN_FULL_NAME = prevN;
  }
});

test('Register, Role Guard, Per-User Pocket Creation, and Auto-Split API work end-to-end', async () => {
  const pool = makeMockPool();
  const fakeWa = { getStatus: () => ({ state: 'disconnected' }) };
  const app = createApp({ getPool: () => pool, waService: fakeWa });
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

  try {
    // 1. Register user baru (otomatis role = 'user' & workspace terisolasi)
    const reg = await requestJson(server, 'POST', '/api/auth/register', {
      username: 'budi99',
      full_name: 'Budi Santoso',
      password: 'password123',
      starter_template: 'empty',
    });
    assert.equal(reg.status, 201);
    assert.equal(reg.data.user.role, 'user');

    // 2. User biasa ditolak mengakses endpoint admin (/api/whatsapp/status & /api/users)
    const userForbiddenWa = await requestJson(server, 'GET', '/api/whatsapp/status', null, reg.data.token);
    assert.equal(userForbiddenWa.status, 403);
    const userForbiddenUsers = await requestJson(server, 'GET', '/api/users', null, reg.data.token);
    assert.equal(userForbiddenUsers.status, 403);

    // 3. User biasa BISA membuat kantong di ruang keuangannya sendiri
    const userPockets = await requestJson(server, 'GET', '/api/pockets/accounts', null, reg.data.token);
    assert.equal(userPockets.status, 200);
    const accId = userPockets.data.accounts[0].id;
    const createPocket = await requestJson(
      server,
      'POST',
      '/api/pockets',
      {
        account_id: accId,
        code: 'B1',
        category_group: 'Kebutuhan Pribadi',
        name: 'Kost & Makan',
        monthly_allocation: 1200000,
      },
      reg.data.token
    );
    assert.equal(createPocket.status, 201);

    // 4. Admin tetap dapat mengakses WhatsApp Web JS endpoint
    const adminLogin = await requestJson(server, 'POST', '/api/auth/login', { username: 'admin', password: 'admin123' });
    assert.equal(adminLogin.status, 200);
    const adminWa = await requestJson(server, 'GET', '/api/whatsapp/status', null, adminLogin.data.token);
    assert.equal(adminWa.status, 200);

    // 5. User biasa mengeksekusi auto-split ke kantong miliknya sendiri
    const splitExec = await requestJson(
      server,
      'POST',
      '/api/transactions/monthly-income',
      {
        period_month: '2027-01',
        income_date: '2027-01-01',
        source_name: 'Gaji Budi',
        total_amount: 1200000,
        mode: 'fixed_surplus',
        send_wa: false,
      },
      reg.data.token
    );
    assert.equal(splitExec.status, 201);
    assert.equal(splitExec.data.split_result.total_amount, 1200000);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('cleanupSeedDummyData removes initial seed dummy records once and keeps system clean on next boots', async () => {
  const { cleanupSeedDummyData } = require('../src/db/init');
  let cleanedFlag = null;
  let dummyBatchesDeleted = 0;
  let balancesRecalculated = 0;
  let dummyUserDeleted = 0;

  const fakeExecutor = {
    async query(sql, params = []) {
      const s = sql.trim().replace(/\s+/g, ' ');
      if (s.startsWith('SELECT id FROM users WHERE role')) return [[{ id: 1 }]];
      if (s.includes("setting_key = 'seed_dummy_cleaned_v1'")) {
        return [cleanedFlag ? [{ setting_value: cleanedFlag }] : []];
      }
      if (s.startsWith('SELECT id FROM monthly_income_batches')) {
        return [!cleanedFlag && Number(params[0]) === 1 ? [{ id: 1 }, { id: 2 }] : []];
      }
      if (s.startsWith('DELETE FROM monthly_income_batches')) {
        dummyBatchesDeleted += params.length - 1;
        return [{ affectedRows: params.length - 1 }];
      }
      if (s.startsWith('UPDATE pockets p')) {
        balancesRecalculated += 1;
        return [{ affectedRows: 13 }];
      }
      if (s.startsWith('SELECT id FROM users WHERE username')) {
        return [dummyUserDeleted ? [] : [{ id: 2 }]];
      }
      if (s.startsWith('DELETE FROM users WHERE id = ?')) {
        dummyUserDeleted += 1;
        return [{ affectedRows: 1 }];
      }
      if (s.startsWith('INSERT INTO app_settings')) {
        cleanedFlag = '1';
        return [{ affectedRows: 1 }];
      }
      return [[]];
    },
  };

  const firstRun = await cleanupSeedDummyData(fakeExecutor);
  assert.equal(firstRun.cleaned, true);
  assert.equal(dummyBatchesDeleted, 2);
  assert.equal(balancesRecalculated, 1);
  assert.equal(dummyUserDeleted, 1);
  assert.equal(cleanedFlag, '1');

  const secondRun = await cleanupSeedDummyData(fakeExecutor);
  assert.equal(secondRun.cleaned, false);
  assert.equal(secondRun.reason, 'already_cleaned');
});
