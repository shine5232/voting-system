const { getDb } = require('../db');

function toJsonString(value) {
  if (value === undefined || value === null) return '';
  if (typeof value === 'string') return value;
  try {
    return JSON.stringify(value);
  } catch (err) {
    return '';
  }
}

function writeAdminLog({
  adminId,
  moduleName,
  actionType,
  targetType,
  targetId = 0,
  beforeData = '',
  afterData = '',
  ipAddress = ''
}) {
  try {
    if (!adminId) return;
    const db = getDb();
    if (!db) return;
    db.prepare(`
      INSERT INTO operation_logs (
        admin_id, module_name, action_type, target_type, target_id,
        before_data, after_data, ip_address, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now', 'localtime'))
    `).run(
      adminId,
      moduleName,
      actionType,
      targetType,
      targetId,
      toJsonString(beforeData),
      toJsonString(afterData),
      ipAddress
    );
    db.save();
  } catch (err) {
    console.error('写入管理员日志失败:', err);
  }
}

module.exports = { writeAdminLog };
