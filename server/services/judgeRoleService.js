const { getDb } = require('../db');

function normalizeRolePayload(payload, before = {}) {
  const roleCode = String(payload.roleCode ?? payload.role_code ?? before.role_code ?? '').trim();
  const roleName = String(payload.roleName ?? payload.role_name ?? before.role_name ?? '').trim();
  const defaultQuota = Number(payload.defaultQuota ?? payload.default_quota ?? before.default_quota ?? 0);
  const sortOrder = Number(payload.sortOrder ?? payload.sort_order ?? before.sort_order ?? 0);

  if (!roleCode) {
    throw new Error('角色编码不能为空');
  }
  if (!/^[A-Za-z0-9_-]{1,32}$/.test(roleCode)) {
    throw new Error('角色编码仅支持字母、数字、下划线和中划线，最长 32 位');
  }
  if (!roleName) {
    throw new Error('角色名称不能为空');
  }
  if (!Number.isInteger(defaultQuota) || defaultQuota < 0) {
    throw new Error('默认配额必须为非负整数');
  }
  if (!Number.isInteger(sortOrder)) {
    throw new Error('排序号必须为整数');
  }

  return {
    roleCode,
    roleName,
    defaultQuota,
    sortOrder,
    status: payload.status === 'disabled' ? 'disabled' : (before.status || 'active'),
    remark: String(payload.remark ?? before.remark ?? '').trim()
  };
}

function listJudgeRoles({ keyword = '', status = '', activeOnly = false } = {}) {
  const db = getDb();
  const where = ['deleted_at IS NULL'];
  const params = [];

  if (keyword) {
    where.push('(role_code LIKE ? OR role_name LIKE ?)');
    params.push(`%${keyword}%`, `%${keyword}%`);
  }
  if (activeOnly) {
    where.push("status = 'active'");
  } else if (status) {
    where.push('status = ?');
    params.push(status);
  }

  return db.prepare(`
    SELECT id, role_code, role_name, default_quota, status, sort_order, remark, created_at, updated_at
    FROM judge_roles
    WHERE ${where.join(' AND ')}
    ORDER BY sort_order ASC, id ASC
  `).all(...params);
}

function getJudgeRole(roleId) {
  const db = getDb();
  return db.prepare(`
    SELECT id, role_code, role_name, default_quota, status, sort_order, remark, deleted_at, created_at, updated_at
    FROM judge_roles
    WHERE id = ?
  `).get(roleId);
}

function getJudgeRoleByCode(roleCode) {
  const db = getDb();
  return db.prepare(`
    SELECT id, role_code, role_name, default_quota, status, sort_order, remark, deleted_at, created_at, updated_at
    FROM judge_roles
    WHERE role_code = ? AND deleted_at IS NULL
  `).get(roleCode);
}

function createJudgeRole(payload) {
  const db = getDb();
  const role = normalizeRolePayload(payload);
  const result = db.prepare(`
    INSERT INTO judge_roles (
      role_code, role_name, default_quota, status, sort_order, remark,
      created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, datetime('now', 'localtime'), datetime('now', 'localtime'))
  `).run(
    role.roleCode,
    role.roleName,
    role.defaultQuota,
    role.status,
    role.sortOrder,
    role.remark
  );
  db.save();
  return getJudgeRole(result.lastInsertRowid);
}

function updateJudgeRole(roleId, payload) {
  const db = getDb();
  const before = getJudgeRole(roleId);
  if (!before || before.deleted_at) {
    throw new Error('评委角色不存在');
  }

  const role = normalizeRolePayload(payload, before);
  db.prepare(`
    UPDATE judge_roles
    SET role_code = ?, role_name = ?, default_quota = ?, status = ?,
        sort_order = ?, remark = ?, updated_at = datetime('now', 'localtime')
    WHERE id = ?
  `).run(
    role.roleCode,
    role.roleName,
    role.defaultQuota,
    role.status,
    role.sortOrder,
    role.remark,
    roleId
  );
  db.save();
  return getJudgeRole(roleId);
}

function deleteJudgeRole(roleId) {
  const db = getDb();
  const before = getJudgeRole(roleId);
  if (!before || before.deleted_at) {
    throw new Error('评委角色不存在或已删除');
  }

  db.prepare(`
    UPDATE judge_roles
    SET status = 'disabled', deleted_at = datetime('now', 'localtime'),
        updated_at = datetime('now', 'localtime')
    WHERE id = ?
  `).run(roleId);
  db.save();
  return getJudgeRole(roleId);
}

module.exports = {
  listJudgeRoles,
  getJudgeRole,
  getJudgeRoleByCode,
  createJudgeRole,
  updateJudgeRole,
  deleteJudgeRole
};
