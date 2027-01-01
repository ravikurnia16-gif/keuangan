async function writeAuditLog(pool, { userId = null, action, entity, entityId = null, details = null }) {
  try {
    await pool.query(
      'INSERT INTO audit_logs (user_id, action, entity, entity_id, details_json) VALUES (?, ?, ?, ?, ?)',
      [userId, action, entity, entityId ? String(entityId) : null, details ? JSON.stringify(details) : null]
    );
  } catch (err) {
    // Jangan gagalkan transaksi utama bila audit log gagal menulis
    console.error('[AuditLog Warning]', err.message);
  }
}

module.exports = {
  writeAuditLog,
};
