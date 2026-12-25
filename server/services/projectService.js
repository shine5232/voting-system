const { getDb } = require('../db');
const { WEIGHTED_GROUP_MODE } = require('./weightedGroupRule');

const VOTE_MODES = ['vote', 'score', WEIGHTED_GROUP_MODE];

function normalizeStatus(status) {
  return status || 'draft';
}

function parseProjectTime(value) {
  const text = String(value || '').trim();
  if (!text) return NaN;
  const normalized = text.includes('T') ? text : text.replace(' ', 'T');
  const withTimezone = /(?:Z|[+-]\d{2}:\d{2})$/.test(normalized)
    ? normalized
    : `${normalized}+08:00`;
  return new Date(withTimezone).getTime();
}

function tryStartProjectByTime(projectId, db = getDb()) {
  const project = db.prepare(`
    SELECT id, status, start_at
    FROM projects
    WHERE id = ? AND deleted_at IS NULL
  `).get(projectId);
  if (!project || project.status !== 'ready' || !project.start_at) return false;

  const startTime = parseProjectTime(project.start_at);
  if (!Number.isFinite(startTime) || Date.now() < startTime) return false;

  const rule = db.prepare('SELECT id FROM project_rules WHERE project_id = ?').get(projectId);
  const entryCount = db.prepare(`
    SELECT COUNT(*) as total
    FROM entries
    WHERE project_id = ? AND status = 'active'
  `).get(projectId).total;
  const activeJudgeCount = db.prepare(`
    SELECT COUNT(*) as total
    FROM project_judges pj
    JOIN judges j ON j.id = pj.judge_id
    WHERE pj.project_id = ? AND pj.status = 'active'
      AND j.status = 'active' AND j.deleted_at IS NULL
  `).get(projectId).total;

  if (!rule || !entryCount || !activeJudgeCount) return false;

  db.prepare(`
    UPDATE projects
    SET status = 'voting', result_status = 'unpublished', updated_at = datetime('now', 'localtime')
    WHERE id = ? AND status = 'ready'
  `).run(projectId);
  return true;
}

function syncProjectsStartStatus() {
  const db = getDb();
  const projects = db.prepare(`
    SELECT id
    FROM projects
    WHERE status = 'ready' AND start_at IS NOT NULL AND deleted_at IS NULL
  `).all();
  let changed = 0;
  for (const project of projects) {
    if (tryStartProjectByTime(project.id, db)) changed++;
  }
  if (changed) db.save();
  return changed;
}

function listProjects({ page = 1, pageSize = 20, keyword = '', status = '' } = {}) {
  const db = getDb();
  syncProjectsStartStatus();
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
  syncProjectsStartStatus();
  const project = db.prepare('SELECT * FROM projects WHERE id = ? AND deleted_at IS NULL').get(projectId);
  if (!project) return null;

  const rule = db.prepare('SELECT * FROM project_rules WHERE project_id = ?').get(projectId);
  const counts = db.prepare(`
    SELECT
      COALESCE((SELECT COUNT(*) FROM entries WHERE project_id = ?), 0) AS entry_count,
      (SELECT COUNT(*) FROM entries WHERE project_id = ? AND status = 'active') AS active_entry_count,
      COALESCE((SELECT COUNT(*) FROM project_judges pj JOIN judges j ON j.id = pj.judge_id WHERE pj.project_id = ? AND j.deleted_at IS NULL), 0) AS judge_count,
      COALESCE((SELECT COUNT(*) FROM project_judges pj JOIN judges j ON j.id = pj.judge_id WHERE pj.project_id = ? AND pj.status = 'active' AND j.status = 'active' AND j.deleted_at IS NULL), 0) AS active_judge_count,
      COALESCE((SELECT COUNT(*) FROM evaluation_records WHERE project_id = ?), 0) AS evaluation_count,
      COALESCE((SELECT SUM(pj.quota) FROM project_judges pj JOIN judges j ON j.id = pj.judge_id WHERE pj.project_id = ? AND pj.status = 'active' AND j.status = 'active' AND j.deleted_at IS NULL), 0) AS pool_total
  `).get(projectId, projectId, projectId, projectId, projectId, projectId);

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
    insertRule.run(projectId, data.voteMode, 0, 0);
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

function isProjectNameConflict(err) {
  const message = String(err && err.message || '');
  return message.includes('UNIQUE constraint failed') && message.includes('projects');
}

function copyProject(projectId, payload = {}) {
  const db = getDb();
  const source = db.prepare('SELECT * FROM projects WHERE id = ? AND deleted_at IS NULL').get(projectId);
  if (!source) {
    throw new Error('项目不存在');
  }

  const projectName = String(payload.projectName || '').trim();
  if (!projectName) {
    throw new Error('项目名称不能为空');
  }
  const themeName = payload.themeName === undefined || payload.themeName === null
    ? String(source.theme_name || '')
    : String(payload.themeName).trim();
  const description = payload.description === undefined || payload.description === null
    ? String(source.description || '')
    : String(payload.description);
  const startAt = String(payload.startAt || '').trim();
  const endAt = String(payload.endAt || '').trim();
  if (!startAt) {
    throw new Error('请填写开始时间');
  }
  if (!endAt) {
    throw new Error('请填写结束时间');
  }
  const startTime = parseProjectTime(startAt);
  const endTime = parseProjectTime(endAt);
  if (!Number.isFinite(startTime) || !Number.isFinite(endTime)) {
    throw new Error('开始时间或结束时间无效');
  }
  if (endTime <= startTime) {
    throw new Error('结束时间必须晚于开始时间');
  }

  const duplicated = db.prepare(`
    SELECT id
    FROM projects
    WHERE project_name = ? AND theme_name = ? AND deleted_at IS NULL
  `).get(projectName, themeName);
  if (duplicated) {
    throw new Error('项目名称和比赛主题已存在，请修改后再复制');
  }

  const rule = db.prepare('SELECT * FROM project_rules WHERE project_id = ?').get(projectId);
  if (!rule) {
    throw new Error('源项目缺少规则，无法复制');
  }

  const entries = db.prepare(`
    SELECT *
    FROM entries
    WHERE project_id = ?
    ORDER BY sort_order, id
  `).all(projectId);
  const bindings = db.prepare(`
    SELECT pj.*, j.id AS judge_row_id, j.deleted_at AS judge_deleted_at
    FROM project_judges pj
    LEFT JOIN judges j ON j.id = pj.judge_id
    WHERE pj.project_id = ?
    ORDER BY pj.id
  `).all(projectId);

  const nowSql = "datetime('now', 'localtime')";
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
      single_entry_max_votes, single_entry_max_ratio,
      allow_negative_votes, negative_vote_quota, negative_single_entry_max_votes,
      group_weight_expert, group_weight_guest, group_weight_shareholder,
      group_weights_json, cards_enabled, card_score_per_card, card_score_type, card_rank_scores,
      vote_score_type, vote_rank_scores, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ${nowSql}, ${nowSql})
  `);
  const insertEntry = db.prepare(`
    INSERT INTO entries (
      project_id, entry_name, team_name, department_name, leader_name,
      member_names, description, attachment_url, sort_order, status,
      card_count, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ${nowSql}, ${nowSql})
  `);
  const insertBinding = db.prepare(`
    INSERT INTO project_judges (
      project_id, judge_id, project_role, quota, negative_vote_quota,
      negative_single_entry_no_limit, single_entry_no_limit, used_quota,
      status, finished_flag, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, 0, ${nowSql}, ${nowSql})
  `);

  const tx = db.transaction(() => {
    const projectResult = insertProject.run(
      projectName,
      themeName,
      source.vote_mode,
      description,
      startAt,
      endAt
    );
    const newProjectId = projectResult.lastInsertRowid;
    insertRule.run(
      newProjectId,
      rule.vote_mode || source.vote_mode,
      rule.score_min ?? 0,
      rule.score_max ?? 100,
      rule.must_score_all_entries ?? 1,
      rule.must_use_all_votes ?? 1,
      rule.allow_draft_save ?? 1,
      rule.allow_modify_before_end ?? 1,
      rule.single_entry_max_votes ?? 0,
      rule.single_entry_max_ratio ?? 0.2,
      rule.allow_negative_votes ?? 0,
      rule.negative_vote_quota ?? 0,
      rule.negative_single_entry_max_votes ?? 0,
      rule.group_weight_expert ?? 0,
      rule.group_weight_guest ?? 0,
      rule.group_weight_shareholder ?? 0,
      rule.group_weights_json || '{}',
      rule.cards_enabled ?? 0,
      rule.card_score_per_card ?? 1,
      rule.card_score_type ?? 'rank',
      rule.card_rank_scores ?? '{}',
      rule.vote_score_type ?? 'rank',
      rule.vote_rank_scores ?? '{}'
    );
    for (const entry of entries) {
      insertEntry.run(
        newProjectId,
        entry.entry_name,
        entry.team_name || '',
        entry.department_name || '',
        entry.leader_name || '',
        entry.member_names || '',
        entry.description || '',
        entry.attachment_url || '',
        Number(entry.sort_order || 0),
        entry.status || 'active',
        Number(entry.card_count || 0)
      );
    }

    let boundJudgeCount = 0;
    let skippedDeletedJudgeCount = 0;
    for (const binding of bindings) {
      if (!binding.judge_row_id || binding.judge_deleted_at) {
        skippedDeletedJudgeCount += 1;
        continue;
      }
      insertBinding.run(
        newProjectId,
        binding.judge_id,
        binding.project_role || 'judge',
        Number(binding.quota || 0),
        Number(binding.negative_vote_quota || 0),
        Number(binding.negative_single_entry_no_limit || 0),
        Number(binding.single_entry_no_limit || 0),
        binding.status || 'active'
      );
      boundJudgeCount += 1;
    }

    recalculateProjectPool(newProjectId);
    return {
      projectId: newProjectId,
      entryCount: entries.length,
      boundJudgeCount,
      skippedDeletedJudgeCount
    };
  });

  let copied;
  try {
    copied = tx();
  } catch (err) {
    if (isProjectNameConflict(err)) {
      throw new Error('项目名称和比赛主题已存在，请修改后再复制');
    }
    throw err;
  }

  db.save();
  const project = getProjectDetail(copied.projectId);
  return {
    project,
    summary: {
      entryCount: copied.entryCount,
      boundJudgeCount: copied.boundJudgeCount,
      skippedDeletedJudgeCount: copied.skippedDeletedJudgeCount
    }
  };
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
  const statuses = ['draft', 'ready', 'voting', 'ended', 'locked', 'published'];
  if (!statuses.includes(nextStatus)) {
    throw new Error('状态流转不合法');
  }
  if (nextStatus === project.status) {
    return getProjectDetail(projectId);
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

  db.prepare(`
    UPDATE projects
    SET result_status = ?, updated_at = datetime('now', 'localtime')
    WHERE id = ?
  `).run(nextStatus === 'published' ? 'published' : 'unpublished', projectId);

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
  syncProjectsStartStatus,
  tryStartProjectByTime,
  createProject,
  updateProject,
  deleteProject,
  changeProjectStatus,
  copyProject,
  recalculateProjectPool,
  normalizeStatus
};
