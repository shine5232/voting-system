const { getDb } = require('../db');
const { getProjectDetail, recalculateProjectPool } = require('./projectService');
const { getJudge } = require('./judgeService');
const { getJudgeRoleByCode } = require('./judgeRoleService');
const { WEIGHTED_GROUP_MODE } = require('./weightedGroupRule');

function normalizeProjectJudgePayload(payload) {
  const judgeId = Number(payload.judgeId ?? payload.judge_id);
  if (!judgeId) {
    throw new Error('评委不能为空');
  }
  const quota = Number(payload.quota ?? 0);
  if (quota < 0) {
    throw new Error('配额不能小于 0');
  }
  return {
    judgeId,
    projectRole: String(payload.projectRole ?? payload.project_role ?? payload.评委角色 ?? payload.项目角色 ?? 'normal').trim() || 'normal',
    quota,
    status: payload.status === 'disabled' ? 'disabled' : 'active'
  };
}

function listProjectJudges(projectId, { keyword = '', status = '' } = {}) {
  const db = getDb();
  const project = getProjectDetail(projectId);
  if (!project) {
    throw new Error('项目不存在');
  }

  const where = ['pj.project_id = ?', 'j.deleted_at IS NULL'];
  const params = [projectId];
  if (keyword) {
    where.push('(j.username LIKE ? OR j.real_name LIKE ? OR j.department_name LIKE ?)');
    params.push(`%${keyword}%`, `%${keyword}%`, `%${keyword}%`);
  }
  if (status) {
    where.push('pj.status = ?');
    params.push(status);
  }

  return db.prepare(`
    SELECT
      pj.*,
      j.username,
      j.real_name,
      j.phone,
      j.department_name,
      jr.role_name,
      jr.default_quota
    FROM project_judges pj
    JOIN judges j ON j.id = pj.judge_id
    LEFT JOIN judge_roles jr ON jr.role_code = pj.project_role AND jr.deleted_at IS NULL
    WHERE ${where.join(' AND ')}
    ORDER BY pj.created_at DESC, pj.id DESC
  `).all(...params);
}

function getProjectJudge(projectJudgeId) {
  const db = getDb();
  return db.prepare(`
    SELECT
      pj.*,
      j.username,
      j.real_name,
      j.phone,
      j.department_name,
      jr.role_name,
      jr.default_quota
    FROM project_judges pj
    JOIN judges j ON j.id = pj.judge_id
    LEFT JOIN judge_roles jr ON jr.role_code = pj.project_role AND jr.deleted_at IS NULL
    WHERE pj.id = ?
  `).get(projectJudgeId);
}

function refreshJudgeUsage(projectId, judgeId) {
  const db = getDb();
  const row = db.prepare(`
    SELECT COALESCE(SUM(score_value), 0) as used
    FROM evaluation_records
    WHERE project_id = ? AND judge_id = ?
  `).get(projectId, judgeId);
  const binding = db.prepare(`
    SELECT id, quota FROM project_judges
    WHERE project_id = ? AND judge_id = ?
  `).get(projectId, judgeId);
  if (!binding) return 0;

  const finishedFlag = binding.quota > 0 && row.used === binding.quota ? 1 : 0;
  db.prepare(`
    UPDATE project_judges
    SET used_quota = ?, finished_flag = ?, updated_at = datetime('now', 'localtime')
    WHERE id = ?
  `).run(row.used, finishedFlag, binding.id);
  return row.used;
}

function bindJudge(projectId, payload) {
  const db = getDb();
  const project = getProjectDetail(projectId);
  if (!project) {
    throw new Error('项目不存在');
  }
  if (['ended', 'locked', 'published'].includes(project.status)) {
    throw new Error('当前状态不允许新增评委');
  }

  const normalized = normalizeProjectJudgePayload(payload);
  const judge = getJudge(normalized.judgeId);
  if (!judge) {
    throw new Error('评委不存在');
  }
  if (judge.status !== 'active' || judge.deleted_at) {
    throw new Error('评委账号已停用');
  }
  const role = getJudgeRoleByCode(normalized.projectRole);
  if (!role || role.status !== 'active') {
    throw new Error('评委角色不存在或已停用');
  }
  const quota = project.vote_mode === WEIGHTED_GROUP_MODE
    ? Number(role.default_quota || 0)
    : payload.quota === undefined || payload.quota === null || payload.quota === ''
    ? Number(role.default_quota || 0)
    : normalized.quota;

  const result = db.prepare(`
    INSERT INTO project_judges (
      project_id, judge_id, project_role, quota, used_quota, status,
      finished_flag, created_at, updated_at
    ) VALUES (?, ?, ?, ?, 0, ?, 0, datetime('now', 'localtime'), datetime('now', 'localtime'))
  `).run(
    projectId,
    normalized.judgeId,
    normalized.projectRole,
    quota,
    normalized.status
  );
  recalculateProjectPool(projectId);
  db.save();
  return getProjectJudge(result.lastInsertRowid);
}

function updateProjectJudge(projectJudgeId, payload) {
  const db = getDb();
  const before = getProjectJudge(projectJudgeId);
  if (!before) {
    throw new Error('项目评委不存在');
  }
  const project = getProjectDetail(before.project_id);
  if (!project) {
    throw new Error('项目不存在');
  }
  if (['ended', 'locked', 'published'].includes(project.status)) {
    throw new Error('当前状态不允许修改项目评委');
  }

  const projectRole = String(payload.projectRole ?? payload.project_role ?? before.project_role ?? 'normal').trim() || 'normal';
  const role = getJudgeRoleByCode(projectRole);
  if (!role || role.status !== 'active') {
    throw new Error('评委角色不存在或已停用');
  }
  const quota = project.vote_mode === WEIGHTED_GROUP_MODE
    ? Number(role.default_quota || 0)
    : payload.quota === undefined || payload.quota === null || payload.quota === ''
    ? Number(role.default_quota || 0)
    : Number(payload.quota ?? before.quota);
  if (quota < 0) {
    throw new Error('配额不能小于 0');
  }
  const status = payload.status === 'disabled' ? 'disabled' : 'active';

  db.prepare(`
    UPDATE project_judges
    SET project_role = ?, quota = ?, status = ?, updated_at = datetime('now', 'localtime')
    WHERE id = ?
  `).run(projectRole, quota, status, projectJudgeId);
  refreshJudgeUsage(before.project_id, before.judge_id);
  recalculateProjectPool(before.project_id);
  db.save();
  return getProjectJudge(projectJudgeId);
}

function disableProjectJudge(projectJudgeId) {
  const db = getDb();
  const before = getProjectJudge(projectJudgeId);
  if (!before) {
    throw new Error('项目评委不存在');
  }
  const project = getProjectDetail(before.project_id);
  if (!project) {
    throw new Error('项目不存在');
  }
  if (['ended', 'locked', 'published'].includes(project.status)) {
    throw new Error('当前状态不允许禁用项目评委');
  }

  db.prepare(`
    UPDATE project_judges
    SET status = 'disabled', updated_at = datetime('now', 'localtime')
    WHERE id = ?
  `).run(projectJudgeId);
  recalculateProjectPool(before.project_id);
  db.save();
  return getProjectJudge(projectJudgeId);
}

module.exports = {
  listProjectJudges,
  getProjectJudge,
  bindJudge,
  updateProjectJudge,
  disableProjectJudge,
  refreshJudgeUsage
};
