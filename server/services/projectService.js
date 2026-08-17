const { getDb } = require('../db');
const { WEIGHTED_GROUP_MODE } = require('./weightedGroupRule');

const VOTE_MODES = ['vote', 'score', WEIGHTED_GROUP_MODE];

function normalizeStatus(status) {
  return status || 'draft';
}

function listProjects({ page = 1, pageSize = 20, keyword = '', status = '' } = {}) {
  const db = getDb();
  const where = [];
  const params = [];
  where.push('p.deleted_at IS NULL');

  if (keyword) {
    where.push('(project_name LIKE ? OR theme_name LIKE ?)');
    params.push(`%${keyword}%`, `%${keyword}%`);
  }
  if (status) {
    where.push('p.status = ?');
    params.push(status);
  }

  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const limit = Math.max(Number(pageSize) || 20, 1);
  const currentPage = Math.max(Number(page) || 1, 1);
  const offset = (currentPage - 1) * limit;

  const totalParams = [];
  const totalWhere = ['deleted_at IS NULL'];
  if (keyword) {
    totalWhere.push('(project_name LIKE ? OR theme_name LIKE ?)');
    totalParams.push(`%${keyword}%`, `%${keyword}%`);
  }
  if (status) {
    totalWhere.push('status = ?');
    totalParams.push(status);
  }
  const totalWhereSql = totalWhere.length ? `WHERE ${totalWhere.join(' AND ')}` : '';
  const total = db.prepare(`
    SELECT COUNT(*) as total
    FROM projects
    ${totalWhereSql}
  `).get(...totalParams).total;

  const rows = db.prepare(`
    SELECT
      p.*,
      COALESCE((SELECT COUNT(*) FROM entries e WHERE e.project_id = p.id), 0) AS entry_count,
      COALESCE((SELECT COUNT(*) FROM project_judges pj JOIN judges j ON j.id = pj.judge_id WHERE pj.project_id = p.id AND j.deleted_at IS NULL), 0) AS judge_count,
      COALESCE((SELECT COUNT(*) FROM project_judges pj JOIN judges j ON j.id = pj.judge_id WHERE pj.project_id = p.id AND pj.status = 'active' AND j.status = 'active' AND j.deleted_at IS NULL), 0) AS active_judge_count,
      COALESCE((SELECT COUNT(*) FROM evaluation_records er WHERE er.project_id = p.id), 0) AS evaluation_count
    FROM projects p
    ${whereSql}
    ORDER BY p.created_at DESC, p.id DESC
    LIMIT ? OFFSET ?
  `).all(...params, limit, offset);

  return {
    list: rows,
    pagination: { page: currentPage, pageSize: limit, total }
  };
}

function getProjectDetail(projectId) {
  const db = getDb();
  const project = db.prepare('SELECT * FROM projects WHERE id = ? AND deleted_at IS NULL').get(projectId);
  if (!project) return null;

  const rule = db.prepare('SELECT * FROM project_rules WHERE project_id = ?').get(projectId);
  const counts = db.prepare(`
    SELECT
      COALESCE((SELECT COUNT(*) FROM entries WHERE project_id = ?), 0) AS entry_count,
      COALESCE((SELECT COUNT(*) FROM project_judges pj JOIN judges j ON j.id = pj.judge_id WHERE pj.project_id = ? AND j.deleted_at IS NULL), 0) AS judge_count,
      COALESCE((SELECT COUNT(*) FROM project_judges pj JOIN judges j ON j.id = pj.judge_id WHERE pj.project_id = ? AND pj.status = 'active' AND j.status = 'active' AND j.deleted_at IS NULL), 0) AS active_judge_count,
      COALESCE((SELECT COUNT(*) FROM evaluation_records WHERE project_id = ?), 0) AS evaluation_count,
      COALESCE((SELECT SUM(pj.quota) FROM project_judges pj JOIN judges j ON j.id = pj.judge_id WHERE pj.project_id = ? AND pj.status = 'active' AND j.status = 'active' AND j.deleted_at IS NULL), 0) AS pool_total
  `).get(projectId, projectId, projectId, projectId, projectId);

  return { ...project, rule, ...counts };
}

function createProject(payload, adminId) {
  const db = getDb();
  const nowSql = "datetime('now', 'localtime')";
  const projectName = payload.projectName?.trim();
  const themeName = payload.themeName?.trim() || '';
  const voteMode = payload.voteMode;
  const description = payload.description || '';
  const startAt = payload.startAt || null;
  const endAt = payload.endAt || null;

  if (!projectName) {
    throw new Error('项目名称不能为空');
  }
  if (!VOTE_MODES.includes(voteMode)) {
    throw new Error('投票模式无效');
  }

  const insertProject = db.prepare(`
    INSERT INTO projects (
      project_name, theme_name, vote_mode, status, result_status,
      description, start_at, end_at, total_pool, created_at, updated_at
    ) VALUES (?, ?, ?, 'draft', 'unpublished', ?, ?, ?, 0, ${nowSql}, ${nowSql})
  `);
  const insertRule = db.prepare(`
    INSERT INTO project_rules (
      project_id, vote_mode, score_min, score_max, must_score_all_entries,
      must_use_all_votes, allow_draft_save, allow_modify_before_end,
      single_entry_max_votes, allow_negative_votes, negative_vote_quota,
      created_at, updated_at
    ) VALUES (?, ?, 0, 100, 1, 1, 1, 1, 0, ?, ?, ${nowSql}, ${nowSql})
  `);

  const tx = db.transaction((data) => {
    const projectResult = insertProject.run(
      data.projectName,
      data.themeName,
      data.voteMode,
      data.description,
      data.startAt,
      data.endAt
    );
    const projectId = projectResult.lastInsertRowid;
    insertRule.run(projectId, data.voteMode, 0, data.voteMode === 'vote' ? 3 : 0);
    return projectId;
  });

  return tx({
    projectName,
    themeName,
    voteMode,
    description,
    startAt,
    endAt
  });
}

function updateProject(projectId, payload) {
  const db = getDb();
  const project = db.prepare('SELECT * FROM projects WHERE id = ? AND deleted_at IS NULL').get(projectId);
  if (!project) {
    throw new Error('项目不存在');
  }
  if (!['draft', 'ready'].includes(project.status)) {
    throw new Error('当前状态不允许修改项目');
  }

  const projectName = payload.projectName?.trim();
  const themeName = payload.themeName?.trim() || '';
  const voteMode = payload.voteMode;
  const description = payload.description || '';
  const startAt = payload.startAt || null;
  const endAt = payload.endAt || null;

  if (!projectName) {
    throw new Error('项目名称不能为空');
  }
  if (!VOTE_MODES.includes(voteMode)) {
    throw new Error('投票模式无效');
  }

  db.prepare(`
    UPDATE projects
    SET project_name = ?, theme_name = ?, vote_mode = ?, description = ?, start_at = ?, end_at = ?, updated_at = datetime('now', 'localtime')
    WHERE id = ?
  `).run(projectName, themeName, voteMode, description, startAt, endAt, projectId);

  return getProjectDetail(projectId);
}

function deleteProject(projectId) {
  const db = getDb();
  const project = db.prepare('SELECT * FROM projects WHERE id = ? AND deleted_at IS NULL').get(projectId);
  if (!project) {
    throw new Error('项目不存在');
  }

  db.prepare(`
    UPDATE projects
    SET deleted_at = datetime('now', 'localtime'), updated_at = datetime('now', 'localtime')
    WHERE id = ?
  `).run(projectId);
  db.save();
  return project;
}

function changeProjectStatus(projectId, nextStatus) {
  const db = getDb();
  const project = db.prepare('SELECT * FROM projects WHERE id = ? AND deleted_at IS NULL').get(projectId);
  if (!project) {
    throw new Error('项目不存在');
  }
  const allowed = {
    draft: ['ready', 'voting'],
    ready: ['voting', 'draft'],
    voting: ['ended'],
    ended: ['locked'],
    locked: ['published']
  };
  if (!allowed[project.status] || !allowed[project.status].includes(nextStatus)) {
    throw new Error('状态流转不合法');
  }

  if (nextStatus === 'voting') {
    const rule = db.prepare('SELECT * FROM project_rules WHERE project_id = ?').get(projectId);
    const entryCount = db.prepare('SELECT COUNT(*) as total FROM entries WHERE project_id = ? AND status = \'active\'').get(projectId).total;
    const activeJudgeCount = db.prepare(`
      SELECT COUNT(*) as total
      FROM project_judges pj
      JOIN judges j ON j.id = pj.judge_id
      WHERE pj.project_id = ? AND pj.status = 'active'
        AND j.status = 'active' AND j.deleted_at IS NULL
    `).get(projectId).total;
    if (!rule) throw new Error('请先配置项目规则');
    if (!entryCount) throw new Error('请先导入参赛作品');
    if (!activeJudgeCount) throw new Error('请先绑定评委');
  }

  db.prepare(`
    UPDATE projects
    SET status = ?, updated_at = datetime('now', 'localtime')
    WHERE id = ?
  `).run(nextStatus, projectId);

  if (nextStatus === 'published') {
    db.prepare(`
      UPDATE projects
      SET result_status = 'published', updated_at = datetime('now', 'localtime')
      WHERE id = ?
    `).run(projectId);
  }

  return getProjectDetail(projectId);
}

function recalculateProjectPool(projectId) {
  const db = getDb();
  const project = db.prepare('SELECT id, vote_mode FROM projects WHERE id = ? AND deleted_at IS NULL').get(projectId);
  if (!project) {
    throw new Error('项目不存在');
  }

  let total = 0;
  if (project.vote_mode === 'vote' || project.vote_mode === WEIGHTED_GROUP_MODE) {
    total = db.prepare(`
      SELECT COALESCE(SUM(quota), 0) as total
      FROM project_judges pj
      JOIN judges j ON j.id = pj.judge_id
      WHERE pj.project_id = ? AND pj.status = 'active'
        AND j.status = 'active' AND j.deleted_at IS NULL
    `).get(projectId).total;
  } else {
    const rule = db.prepare('SELECT score_max FROM project_rules WHERE project_id = ?').get(projectId);
    const activeJudgeCount = db.prepare(`
      SELECT COUNT(*) as total
      FROM project_judges pj
      JOIN judges j ON j.id = pj.judge_id
      WHERE pj.project_id = ? AND pj.status = 'active'
        AND j.status = 'active' AND j.deleted_at IS NULL
    `).get(projectId).total;
    const activeEntryCount = db.prepare(`
      SELECT COUNT(*) as total
      FROM entries
      WHERE project_id = ? AND status = 'active'
    `).get(projectId).total;
    const scoreMax = rule ? Number(rule.score_max || 0) : 0;
    total = activeJudgeCount * activeEntryCount * scoreMax;
  }
  db.prepare(`
    UPDATE projects
    SET total_pool = ?, updated_at = datetime('now', 'localtime')
    WHERE id = ?
  `).run(total, projectId);
  return total;
}

module.exports = {
  listProjects,
  getProjectDetail,
  createProject,
  updateProject,
  deleteProject,
  changeProjectStatus,
  recalculateProjectPool,
  normalizeStatus
};
