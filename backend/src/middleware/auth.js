const jwt = require('jsonwebtoken');
const { getPool } = require('../config/db');

function getJwtSecret() {
  return process.env.JWT_SECRET || 'dev-local-keuangan-keluarga-secret-key';
}

function signUserToken(user) {
  return jwt.sign(
    {
      id: user.id,
      username: user.username,
      role: user.role,
    },
    getJwtSecret(),
    { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
  );
}

function createAuthMiddleware(getPoolFn = getPool) {
  return async function authenticateToken(req, res, next) {
    try {
      const authHeader = req.headers.authorization || '';
      const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
      if (!token) {
        return res.status(401).json({ message: 'Silakan login terlebih dahulu' });
      }

      const decoded = jwt.verify(token, getJwtSecret());
      const pool = typeof getPoolFn === 'function' ? getPoolFn() : getPoolFn;
      const [rows] = await pool.query(
        'SELECT id, username, full_name, email, role, phone_wa, is_active FROM users WHERE id = ? LIMIT 1',
        [decoded.id]
      );

      if (!rows || rows.length === 0 || Number(rows[0].is_active) !== 1) {
        return res.status(401).json({ message: 'Sesi tidak valid atau akun dinonaktifkan' });
      }

      req.user = rows[0];
      return next();
    } catch (err) {
      return res.status(401).json({ message: 'Token login kedaluwarsa atau tidak valid' });
    }
  };
}

function requireRole(...roles) {
  return function roleGuard(req, res, next) {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({
        message: 'Akses ditolak: menu ini khusus Administrator',
      });
    }
    return next();
  };
}

module.exports = {
  getJwtSecret,
  signUserToken,
  createAuthMiddleware,
  requireRole,
};
