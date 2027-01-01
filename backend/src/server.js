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

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`[API] Backend Keuangan Keluarga berjalan di http://localhost:${PORT}`);
  });

  let autoInitAttempted = false;
  async function initAndResume() {
    const ready = await tryInitDatabase(waService);
    if (ready && !autoInitAttempted) {
      autoInitAttempted = true;
      waService.maybeAutoInitialize(getPool()).catch((err) => {
        console.error('[WA] Gagal auto-resume sesi WA:', err.message);
      });
    }
    return ready;
  }

  let dbReady = await initAndResume();
  if (!dbReady) {
    // Jika WA_AUTO_INIT=true atau sesi WA sudah tersimpan di disk, langsung sambungkan tanpa tunggu DB siap
    if (process.env.WA_AUTO_INIT === 'true' || waService.hasSavedPairedSession()) {
      waService.maybeAutoInitialize(null).catch((err) => {
        console.error('[WA] Gagal auto-init awal:', err.message);
      });
    }
    const timer = setInterval(async () => {
      dbReady = await initAndResume();
      if (dbReady) {
        clearInterval(timer);
      }
    }, 5000);
    timer.unref();
  }

  const schedulerTimer = startWaScheduler({ getPool, waService, intervalMs: 60000 });

  let shuttingDown = false;
  async function gracefulShutdown(signal) {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[API] Menerima ${signal}, menutup sesi WhatsApp & server dengan aman...`);
    clearInterval(schedulerTimer);
    await Promise.race([
      waService.shutdownGracefully(),
      new Promise((resolve) => setTimeout(resolve, 4000)),
    ]);
    try {
      server.close();
    } catch (_) {}
    process.exit(0);
  }

  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
  process.on('SIGINT', () => gracefulShutdown('SIGINT'));
}

start();
