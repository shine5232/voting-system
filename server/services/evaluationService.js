const { getDb } = require('../db');
const { refreshJudgeUsage } = require('./projectJudgeService');
const { WEIGHTED_GROUP_MODE, getSingleEntryMaxVotes } = require('./weightedGroupRule');
const { syncProjectsStartStatus } = require('./projectService');

function resolveJudgeId(authUser) {
  if (authUser?.judgeId) return Number(authUser.judgeId);
  return 0;
}

function getProject(projectId) {
  const db = getDb();
  return db.prepare('SELECT * FROM projects WHERE id = ? AND deleted_at IS NULL').get(projectId);
}

function getProjectRule(projectId) {
  const db = getDb();
  return db.prepare('SELECT * FROM project_rules WHERE project_id = ?').get(projectId);
}

function getActiveProjectJudge(projectId, judgeId) {
  const db = getDb();
  return db.prepare(`
    SELECT pj.*, jr.role_name, jr.default_quota
    FROM project_judges pj
    JOIN judges j ON j.id = pj.judge_id
    LEFT JOIN judge_roles jr ON jr.role_code = pj.project_role AND jr.deleted_at IS NULL
    WHERE pj.project_id = ? AND pj.judge_id = ? AND pj.status = 'active'
      AND j.status = 'active' AND j.deleted_at IS NULL
  `).get(projectId, judgeId);
}

function assertJudgeProjectAccess(projectId, judgeId) {
  syncProjectsStartStatus();
  const project = getProject(projectId);
  if (!project) {
    throw new Error('项目不存在');
  }
  const projectJudge = getActiveProjectJudge(projectId, judgeId);
  if (!projectJudge) {
    throw new Error('无权访问该项目');
  }
  return { project, projectJudge };
}

function listAvailableProjects(judgeId) {
  const db = getDb();
  return db.prepare(`
    SELECT
      p.id,
      p.project_name,
      p.theme_name,
      p.vote_mode,
      p.status,
      p.result_status,
      p.description,
      p.start_at,
      p.end_at,
      p.total_pool,
      pj.project_role,
      jr.role_name,
      pj.quota,
      pj.used_quota,
      pj.finished_flag
    FROM project_judges pj
    JOIN projects p ON p.id = pj.project_id
    JOIN judges j ON j.id = pj.judge_id
    LEFT JOIN judge_roles jr ON jr.role_code = pj.project_role AND jr.deleted_at IS NULL
    WHERE pj.judge_id = ? AND pj.status = 'active'
      AND j.status = 'active' AND j.deleted_at IS NULL
      AND p.deleted_at IS NULL
    ORDER BY p.created_at DESC, p.id DESC
  `).all(judgeId);
}

function getProjectInfo(projectId, judgeId) {
  const { project, projectJudge } = assertJudgeProjectAccess(projectId, judgeId);
  const rule = getProjectRule(projectId);
  return { ...project, projectJudge, rule };
}

function getProjectEntries(projectId, judgeId) {
  const db = getDb();
  assertJudgeProjectAccess(projectId, judgeId);
  return db.prepare(`
    SELECT *
    FROM entries
    WHERE project_id = ? AND status = 'active'
    ORDER BY sort_order ASC, id ASC
  `).all(projectId);
}

function getMyEvaluation(projectId, judgeId) {
  const db = getDb();
  const { projectJudge } = assertJudgeProjectAccess(projectId, judgeId);
  const records = db.prepare(`
    SELECT er.*, e.entry_name
    FROM evaluation_records er
    JOIN entries e ON e.id = er.entry_id
    WHERE er.project_id = ? AND er.judge_id = ?
    ORDER BY e.sort_order ASC, e.id ASC
  `).all(projectId, judgeId);
  return { projectJudge, records };
}

function normalizeSaveItems(payload) {
  if (Array.isArray(payload.items)) {
    return payload.items.map((item) => ({
      entryId: Number(item.entryId ?? item.entry_id),
      scoreValue: Number(item.scoreValue ?? item.score_value ?? item.score ?? 0)
    }));
  }
  return [{
    entryId: Number(payload.entryId ?? payload.entry_id),
    scoreValue: Number(payload.scoreValue ?? payload.score_value ?? payload.score ?? 0)
  }];
}

function assertCanSubmit(project) {
  if (project.status !== 'voting') {
    throw new Error('项目当前不允许提交');
  }
}

function validateVoteItems(projectId, judgeId, projectJudge, rule, items, voteMode = 'vote') {
  const db = getDb();
  let singleEntryMax = Number(rule.single_entry_max_votes || 0);
  const allowNegativeVotes = voteMode === 'vote' && Number(rule.allow_negative_votes || 0) === 1;
  const negativeVoteQuota = allowNegativeVotes ? Number(projectJudge.negative_vote_quota || 0) : 0;
  const negativeSingleEntryMax = allowNegativeVotes
    ? (Number(projectJudge.negative_single_entry_no_limit || 0) ? 0 : Number(rule.negative_single_entry_max_votes || 0))
    : 0;
  if (Number(projectJudge.single_entry_no_limit || 0)) {
    singleEntryMax = 0;
  } else if (voteMode === WEIGHTED_GROUP_MODE) {
    singleEntryMax = getSingleEntryMaxVotes(projectJudge.quota, rule);
  }
  for (const item of items) {
    if (!item.entryId) throw new Error('作品不能为空');
    if (!Number.isInteger(item.scoreValue)) {
      throw new Error('票数必须为整数');
    }
    if (!allowNegativeVotes && item.scoreValue < 0) {
      throw new Error('票数必须为非负整数');
    }
    if (allowNegativeVotes && negativeSingleEntryMax > 0 && item.scoreValue < -negativeSingleEntryMax) {
      throw new Error(`单作品最多可投 ${negativeSingleEntryMax} 张负票`);
    }
    if (singleEntryMax > 0 && item.scoreValue > singleEntryMax) {
      throw new Error(`单作品最多可投 ${singleEntryMax} 票`);
    }
    const entry = db.prepare('SELECT id FROM entries WHERE id = ? AND project_id = ? AND status = \'active\'').get(item.entryId, projectId);
    if (!entry) throw new Error('作品不存在或已停用');
  }

  const currentRows = db.prepare(`
    SELECT entry_id, score_value
    FROM evaluation_records
    WHERE project_id = ? AND judge_id = ?
  `).all(projectId, judgeId);
  const scoreMap = new Map(currentRows.map((row) => [Number(row.entry_id), Number(row.score_value)]));
  for (const item of items) {
    scoreMap.set(item.entryId, item.scoreValue);
  }
  const values = Array.from(scoreMap.values());
  const positiveTotal = values.reduce((sum, value) => sum + (value > 0 ? value : 0), 0);
  const negativeTotal = values.reduce((sum, value) => sum + (value < 0 ? Math.abs(value) : 0), 0);
  if (positiveTotal > projectJudge.quota) {
    throw new Error(`超出额度，最多可分配 ${projectJudge.quota} 票`);
  }
  if (negativeTotal > negativeVoteQuota) {
    throw new Error(`负票超出额度，最多可分配 ${negativeVoteQuota} 张负票`);
  }
}

function validateScoreItems(projectId, rule, items) {
  const db = getDb();
  for (const item of items) {
    if (!item.entryId) throw new Error('作品不能为空');
    if (!Number.isInteger(item.scoreValue)) {
      throw new Error('评分必须为整数');
    }
    if (item.scoreValue < rule.score_min || item.scoreValue > rule.score_max) {
      throw new Error(`评分必须在 ${rule.score_min}-${rule.score_max} 之间`);
    }
    const entry = db.prepare('SELECT id FROM entries WHERE id = ? AND project_id = ? AND status = \'active\'').get(item.entryId, projectId);
    if (!entry) throw new Error('作品不存在或已停用');
  }
}

function refreshFinishedFlag(projectId, judgeId) {
  const db = getDb();
  const project = getProject(projectId);
  const projectJudge = getActiveProjectJudge(projectId, judgeId);
  if (!project || !projectJudge) return;

  if (project.vote_mode === 'vote' || project.vote_mode === WEIGHTED_GROUP_MODE) {
    refreshJudgeUsage(projectId, judgeId);
    return;
  }

  const activeEntryCount = db.prepare('SELECT COUNT(*) as total FROM entries WHERE project_id = ? AND status = \'active\'').get(projectId).total;
  const scoredEntryCount = db.prepare(`
    SELECT COUNT(*) as total
    FROM evaluation_records er
    JOIN entries e ON e.id = er.entry_id
    WHERE er.project_id = ? AND er.judge_id = ? AND e.status = 'active'
  `).get(projectId, judgeId).total;
  const used = db.prepare(`
    SELECT COALESCE(SUM(CASE WHEN score_value > 0 THEN score_value ELSE 0 END), 0) as total
    FROM evaluation_records
    WHERE project_id = ? AND judge_id = ?
  `).get(projectId, judgeId).total;
  const finishedFlag = activeEntryCount > 0 && scoredEntryCount === activeEntryCount ? 1 : 0;
  db.prepare(`
    UPDATE project_judges
    SET used_quota = ?, finished_flag = ?, updated_at = datetime('now', 'localtime')
    WHERE project_id = ? AND judge_id = ?
  `).run(used, finishedFlag, projectId, judgeId);
}

function saveEvaluation(projectId, judgeId, payload) {
  const db = getDb();
  const { project, projectJudge } = assertJudgeProjectAccess(projectId, judgeId);
  assertCanSubmit(project);

  const rule = getProjectRule(projectId);
  if (!rule) {
    throw new Error('项目规则不存在');
  }
  const items = normalizeSaveItems(payload);
  if (!items.length) {
    throw new Error('缺少提交内容');
  }

  if (project.vote_mode === 'vote' || project.vote_mode === WEIGHTED_GROUP_MODE) {
    validateVoteItems(projectId, judgeId, projectJudge, rule, items, project.vote_mode);
  } else {
    validateScoreItems(projectId, rule, items);
  }

  const upsert = db.prepare(`
    INSERT INTO evaluation_records (
      project_id, judge_id, entry_id, mode, score_value, first_submitted_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, datetime('now', 'localtime'), datetime('now', 'localtime'))
    ON CONFLICT(project_id, judge_id, entry_id) DO UPDATE SET
      score_value = excluded.score_value,
      updated_at = datetime('now', 'localtime')
  `);

  const tx = db.transaction(() => {
    for (const item of items) {
      upsert.run(projectId, judgeId, item.entryId, project.vote_mode === WEIGHTED_GROUP_MODE ? 'vote' : project.vote_mode, item.scoreValue);
    }
    refreshFinishedFlag(projectId, judgeId);
  });
  tx();
  db.save();

  return getMyEvaluation(projectId, judgeId);
}

module.exports = {
  resolveJudgeId,
  listAvailableProjects,
  getProjectInfo,
  getProjectEntries,
  getMyEvaluation,
  saveEvaluation
};
