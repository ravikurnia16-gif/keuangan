const mysql = require('mysql2/promise');

let pool = null;

function getDbConfigFromEnv() {
  if (process.env.DATABASE_URL) {
    const parsed = new URL(process.env.DATABASE_URL);
    return {
      host: parsed.hostname,
      port: Number(parsed.port || 3306),
      user: decodeURIComponent(parsed.username || 'root'),
      password: decodeURIComponent(parsed.password || ''),
      database: parsed.pathname.replace(/^\//, '') || 'keuangan',
    };
  }
  return {
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD ?? '',
    database: process.env.DB_NAME || 'keuangan',
  };
}

function createPoolFromEnv() {
  const cfg = getDbConfigFromEnv();
  return mysql.createPool({
    host: cfg.host,
    port: cfg.port,
    user: cfg.user,
    password: cfg.password,
    database: cfg.database,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    decimalNumbers: true,
    dateStrings: true,
    multipleStatements: false,
  });
}

function getPool() {
  if (!pool) {
    pool = createPoolFromEnv();
  }
  return pool;
}

function setPool(customPool) {
  pool = customPool;
}

async function closePool() {
  if (pool && typeof pool.end === 'function') {
    await pool.end();
    pool = null;
  }
}

module.exports = {
  getDbConfigFromEnv,
  getPool,
  setPool,
  closePool,
  createPoolFromEnv,
};
