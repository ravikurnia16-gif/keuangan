require('dotenv').config();
const { createApp } = require('./app');
const { getPool, getDbConfigFromEnv } = require('./config/db');
const { ensureDatabaseSchemaAndSeed } = require('./db/init');
const { WhatsAppService } = require('./services/whatsappService');
const { startWaScheduler } = require('./services/waScheduler');

const PORT = Number(process.env.INTERNAL_API_PORT || process.env.PORT || 5000);

async function tryInitDatabase(waService = null) {
  try {
    await ensureDatabaseSchemaAndSeed();
    const pool = getPool();
    await pool.query('SELECT 1');
    const cfg = getDbConfigFromEnv();
    console.log(`[DB] Terhubung ke MySQL (${cfg.host}:${cfg.port}/${cfg.database})`);
    if (waService && typeof waService.attachPool === 'function') {
      waService.attachPool(getPool);
    }
    return true;
  } catch (err) {
    console.warn(`[DB] Koneksi MySQL belum siap: ${err.message}`);
    return false;
  }
}

async function start() {
  const waService = new WhatsAppService({ getPool });
  const app = createApp({ getPool, waService });

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[API] Backend Keuangan Keluarga berjalan di http://localhost:${PORT}`);
  });

  let dbReady = await tryInitDatabase(waService);
  if (!dbReady) {
    const timer = setInterval(async () => {
      dbReady = await tryInitDatabase(waService);
      if (dbReady) {
        clearInterval(timer);
      }
    }, 5000);
    timer.unref();
  }

  if (process.env.WA_AUTO_INIT === 'true') {
    waService.initialize().catch((err) => {
      console.error('[WA] Gagal auto-init:', err.message);
    });
  }

  startWaScheduler({ getPool, waService, intervalMs: 60000 });
}

start();
