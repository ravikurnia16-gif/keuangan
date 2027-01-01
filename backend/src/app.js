const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');

const { getPool: defaultGetPool } = require('./config/db');
const { createAuthMiddleware, requireRole } = require('./middleware/auth');
const { WhatsAppService } = require('./services/whatsappService');

const createAuthRouter = require('./routes/auth');
const createDashboardRouter = require('./routes/dashboard');
const createPocketsRouter = require('./routes/pockets');
const createTransactionsRouter = require('./routes/transactions');
const createAnalyticsRouter = require('./routes/analytics');
const createSettingsRouter = require('./routes/settings');
const createUsersRouter = require('./routes/users');
const createWhatsAppRouter = require('./routes/whatsapp');
const createSchedulesRouter = require('./routes/schedules');

function createApp({ getPool = defaultGetPool, waService = new WhatsAppService() } = {}) {
  const app = express();

  const allowedOrigins = (process.env.CORS_ORIGIN || 'http://localhost:5173,http://localhost:8080')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  app.use(helmet({ contentSecurityPolicy: false }));
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || allowedOrigins.includes('*') || allowedOrigins.includes(origin)) {
          return callback(null, true);
        }
        return callback(null, true); // Izinkan origin proxy Nginx lokal / server
      },
      credentials: true,
    })
  );
  app.use(express.json({ limit: '2mb' }));
  if (process.env.NODE_ENV !== 'test') {
    app.use(morgan('dev'));
  }

  // Healthcheck (juga dipakai Docker / Nginx)
  app.get('/api/health', async (req, res) => {
    try {
      const pool = getPool();
      await pool.query('SELECT 1 AS ok');
      return res.json({
        status: 'ok',
        database: 'connected',
        whatsapp: waService.getStatus().state,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      return res.status(503).json({
        status: 'degraded',
        database: 'disconnected',
        error: err.message,
      });
    }
  });

  const authMiddleware = createAuthMiddleware(getPool);

  app.use('/api/auth', createAuthRouter({ getPool }));
  app.use('/api/dashboard', authMiddleware, createDashboardRouter({ getPool }));
  app.use('/api/pockets', authMiddleware, createPocketsRouter({ getPool }));
  app.use('/api/transactions', authMiddleware, createTransactionsRouter({ getPool, waService }));
  app.use('/api/analytics', authMiddleware, createAnalyticsRouter({ getPool }));
  app.use('/api/settings', authMiddleware, createSettingsRouter({ getPool }));
  app.use('/api/users', authMiddleware, requireRole('admin'), createUsersRouter({ getPool }));
  app.use('/api/whatsapp', authMiddleware, requireRole('admin'), createWhatsAppRouter({ getPool, waService }));
  app.use('/api/schedules', authMiddleware, createSchedulesRouter({ getPool, waService }));

  // Error handler
  app.use((err, req, res, _next) => {
    console.error('[API Error]', err);
    return res.status(err.status || 500).json({
      message: err.message || 'Terjadi kesalahan pada server',
    });
  });

  app.locals.waService = waService;
  return app;
}

module.exports = {
  createApp,
};
