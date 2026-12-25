const { getDb } = require('../db');
const { getProjectDetail } = require('./projectService');
const { buildCardScores } = require('./cardScoring');
const { buildRankScores } = require('./rankScoring');
const {
  WEIGHTED_GROUP_MODE,
  buildWeightedGroups
} = require('./weightedGroupRule');

function getProject(projectId) {
  const project = getProjectDetail(projectId);
  if (!project) {
    throw new Error('项目不存在');
  }
  return project;
}

function getLatestAdjustmentsMap(projectId) {
  const db = getDb();
  const rows = db.prepare(`
    SELECT *
    FROM result_adjustments
    WHERE project_id = ?
    ORDER BY created_at DESC, id DESC
  `).all(projectId);

  const map = new Map();
  for (const row of rows) {
    const key = `${row.judge_id}-${row.entry_id}`;
    if (!map.has(key)) {
      map.set(key, row);
    }
  }
  return map;
}

function getEffectiveValue(projectId, judgeId, entryId, rawValue = 0) {
  const map = getLatestAdjustmentsMap(projectId);
  const row = map.get(`${judgeId}-${entryId}`);
  return row ? Number(row.adjusted_value) : Number(rawValue || 0);
}

function roundScore(value) {
  return Number(Number(value || 0).toFixed(2));
}

function sumRawEntryVotes(entryScores) {
  return entryScores.reduce((sum, entry) => {
    if (entry.groupScores) {
      return sum + Object.values(entry.groupScores).reduce((groupSum, group) => groupSum + Number(group.rawTotal || 0), 0);
    }
    return sum + Number(entry.totalScore || 0);
  }, 0);
}

function buildProjectRoleRows(judges) {
  const roleMap = new Map();
  for (const judge of judges) {
    const roleCode = String(judge.project_role || '').trim();
    if (!roleCode) continue;
    if (!roleMap.has(roleCode)) {
      roleMap.set(roleCode, {
        role_code: roleCode,
        role_name: judge.role_name || roleCode,
        default_quota: Number(judge.default_quota || 0),
        sort_order: Number(judge.role_sort_order || 0),
        judgeCount: 0
      });
    }
    roleMap.get(roleCode).judgeCount++;
  }

  return Array.from(roleMap.values()).sort((a, b) => (
    Number(a.sort_order || 0) - Number(b.sort_order || 0)
    || String(a.role_name || '').localeCompare(String(b.role_name || ''), 'zh-Hans-CN')
    || String(a.role_code || '').localeCompare(String(b.role_code || ''))
  ));
}

function buildRoleSummaryRows(roleRows, weightedGroups = []) {
  const weightedMap = new Map(weightedGroups.map((group) => [group.roleCode, group]));
  return roleRows.map((role) => {
    const weighted = weightedMap.get(role.role_code);
    return {
      roleCode: role.role_code,
      roleName: role.role_name,
      defaultQuota: Number(role.default_quota || 0),
      judgeCount: Number(role.judgeCount || 0),
      weight: weighted ? roundScore(Number(weighted.weight || 0) * 100) : 0
    };
  });
}

function createEmptyRoleScores(roleRows) {
  const roleScores = {};
  for (const role of roleRows) {
    roleScores[role.role_code] = {
      roleCode: role.role_code,
      roleName: role.role_name,
      judgeCount: Number(role.judgeCount || 0),
      rawTotal: 0,
      adjustedTotal: 0
    };
  }
  return roleScores;
}

function buildWeightedEntryScores({ entries, judges, recordRows, adjustments, rule, groups }) {
  const recordMap = new Map();
  for (const row of recordRows) {
    recordMap.set(`${row.judge_id}-${row.entry_id}`, row);
  }

  const groupJudgeMap = new Map();
  for (const group of groups) {
    groupJudgeMap.set(group.roleCode, judges.filter((judge) => judge.project_role === group.roleCode));
  }

  const presentWeightTotal = groups.reduce((sum, group) => {
    const groupJudges = groupJudgeMap.get(group.roleCode) || [];
    return groupJudges.length ? sum + Number(group.weight || 0) : sum;
  }, 0);

  return entries.map((entry) => {
    let totalScore = 0;
    let adjustedRawTotalScore = 0;
    let finalScore = 0;
    const groupScores = {};

    for (const group of groups) {
      const groupJudges = groupJudgeMap.get(group.roleCode) || [];
      const originalWeight = Number(group.weight || 0);
      const effectiveWeight = groupJudges.length && presentWeightTotal > 0 ? originalWeight / presentWeightTotal : 0;
      let rawTotal = 0;
      let adjustedTotal = 0;
      let normalizedTotal = 0;

      for (const judge of groupJudges) {
        const record = recordMap.get(`${judge.judge_id}-${entry.id}`);
        const raw = record ? Number(record.score_value) : 0;
        const adjustment = adjustments.get(`${judge.judge_id}-${entry.id}`);
        const adjusted = adjustment ? Number(adjustment.adjusted_value) : raw;
        rawTotal += raw;
        adjustedTotal += adjusted;
        normalizedTotal += Number(judge.quota || 0) > 0 ? (adjusted / Number(judge.quota)) * 100 : 0;
      }

      const groupAverageScore = groupJudges.length ? normalizedTotal / groupJudges.length : 0;
      const weightedScore = groupAverageScore * effectiveWeight;
      finalScore += weightedScore;
      totalScore += rawTotal;
      adjustedRawTotalScore += adjustedTotal;
      groupScores[group.roleCode] = {
        roleCode: group.roleCode,
        roleName: group.roleName,
        judgeCount: groupJudges.length,
        rawTotal,
        adjustedTotal,
        groupScore: roundScore(groupAverageScore),
        originalWeight: roundScore(originalWeight * 100),
        effectiveWeight: roundScore(effectiveWeight * 100),
        weightedScore: roundScore(weightedScore)
      };
    }

    return {
      entryId: entry.id,
      entryName: entry.entry_name,
      teamName: entry.team_name,
      departmentName: entry.department_name,
      leaderName: entry.leader_name,
      sortOrder: entry.sort_order,
      totalScore,
      adjustedRawTotalScore,
      finalScore: roundScore(finalScore),
      adjustedTotalScore: roundScore(finalScore),
      groupScores,
      rank: 0
    };
  });
}

function buildProjectSummary(projectId) {
  const db = getDb();
  const project = getProject(projectId);
  const rule = db.prepare('SELECT * FROM project_rules WHERE project_id = ?').get(projectId);
  const entries = db.prepare(`
    SELECT id, entry_name, team_name, department_name, leader_name, sort_order, card_count
    FROM entries
    WHERE project_id = ? AND status = 'active'
    ORDER BY sort_order ASC, id ASC
  `).all(projectId);
  const judges = db.prepare(`
    SELECT
      pj.judge_id,
      j.username,
      j.real_name,
      pj.project_role,
      jr.role_name,
      jr.default_quota,
      jr.sort_order as role_sort_order,
      pj.quota,
      pj.used_quota
    FROM project_judges pj
    JOIN judges j ON j.id = pj.judge_id
    LEFT JOIN judge_roles jr ON jr.role_code = pj.project_role AND jr.deleted_at IS NULL
    WHERE pj.project_id = ? AND pj.status = 'active'
      AND j.status = 'active' AND j.deleted_at IS NULL
  `).all(projectId);
  const roleRows = buildProjectRoleRows(judges);
  const weightedGroups = buildWeightedGroups(rule, roleRows);

  const adjustments = getLatestAdjustmentsMap(projectId);
  const recordRows = db.prepare(`
    SELECT judge_id, entry_id, score_value
    FROM evaluation_records
    WHERE project_id = ?
  `).all(projectId);

  const entryScores = project.vote_mode === WEIGHTED_GROUP_MODE ? buildWeightedEntryScores({
    entries,
    judges,
    recordRows,
    adjustments,
    rule,
    groups: weightedGroups
  }) : entries.map((entry) => {
    let totalScore = 0;
    let positiveTotalScore = 0;
    let negativeTotalScore = 0;
    let adjustedTotalScore = 0;
    const roleScores = createEmptyRoleScores(roleRows);
    for (const judge of judges) {
      const record = recordRows.find((row) => Number(row.judge_id) === Number(judge.judge_id) && Number(row.entry_id) === Number(entry.id));
      const raw = record ? Number(record.score_value) : 0;
      totalScore += raw;
      if (raw > 0) positiveTotalScore += raw;
      if (raw < 0) negativeTotalScore += raw;
      const adjusted = adjustments.get(`${judge.judge_id}-${entry.id}`);
      const effective = adjusted ? Number(adjusted.adjusted_value) : raw;
      adjustedTotalScore += effective;
      if (roleScores[judge.project_role]) {
        roleScores[judge.project_role].rawTotal += raw;
        roleScores[judge.project_role].adjustedTotal += effective;
        roleScores[judge.project_role].positiveTotal = Number(roleScores[judge.project_role].positiveTotal || 0) + (raw > 0 ? raw : 0);
        roleScores[judge.project_role].negativeTotal = Number(roleScores[judge.project_role].negativeTotal || 0) + (raw < 0 ? raw : 0);
      }
    }
    for (const score of Object.values(roleScores)) {
      score.rawTotal = roundScore(score.rawTotal);
      score.adjustedTotal = roundScore(score.adjustedTotal);
      score.positiveTotal = roundScore(score.positiveTotal);
      score.negativeTotal = roundScore(score.negativeTotal);
    }
    return {
      entryId: entry.id,
      entryName: entry.entry_name,
      teamName: entry.team_name,
      departmentName: entry.department_name,
      leaderName: entry.leader_name,
      sortOrder: entry.sort_order,
      totalScore,
      positiveTotalScore,
      negativeTotalScore,
      adjustedTotalScore,
      roleScores,
      rank: 0
    };
  });

  const cardScorePerCard = Number(rule?.card_score_per_card ?? 1);
  const cardsEnabled = Number(rule?.cards_enabled || 0) === 1;
  const cardScoreType = rule?.card_score_type ?? 'rank';
  const cardScores = buildCardScores(entries, rule);
  const voteScoreType = rule?.vote_score_type ?? 'rank';
  const voteScores = new Map(entryScores.map((entry) => [entry.entryId, roundScore(entry.adjustedTotalScore)]));
  const voteRanks = voteScoreType === 'rank' ? buildRankScores(voteScores, rule?.vote_rank_scores) : null;
  for (const entry of entryScores) {
    entry.voteScore = voteScores.get(entry.entryId);
    const voteRank = voteRanks?.get(entry.entryId);
    entry.voteRank = voteRank?.rank ?? null;
    entry.votePoints = voteRanks ? (voteRank?.points ?? 0) : entry.voteScore;
    Object.assign(entry, cardScores.get(entry.entryId));
    entry.finalScore = roundScore(entry.votePoints + entry.cardScore);
  }

  entryScores.sort((a, b) => b.finalScore - a.finalScore || a.sortOrder - b.sortOrder || a.entryId - b.entryId);
  entryScores.forEach((entry, index) => {
    entry.rank = index + 1;
  });

  const totalVotes = sumRawEntryVotes(entryScores);
  const totalQuota = project.total_pool || 0;
  const judgeCount = judges.length;
  const entryCount = entries.length;

  return {
    project: {
      id: project.id,
      projectName: project.project_name,
      themeName: project.theme_name,
      voteMode: project.vote_mode,
      status: project.status,
      resultStatus: project.result_status,
      description: project.description,
      totalPool: totalQuota,
      voteScoreType,
      cardsEnabled,
      cardScoreType,
      cardScorePerCard
    },
    rule,
    totalVotes,
    totalQuota,
    judgeCount,
    entryCount,
    entries: entryScores,
    roleGroups: buildRoleSummaryRows(roleRows, weightedGroups),
    weightedGroups: project.vote_mode === WEIGHTED_GROUP_MODE ? weightedGroups.map((group) => ({
      roleCode: group.roleCode,
      roleName: group.roleName,
      defaultQuota: group.defaultQuota,
      judgeCount: roleRows.find((role) => role.role_code === group.roleCode)?.judgeCount || 0,
      weight: roundScore(Number(group.weight || 0) * 100)
    })) : [],
    updatedAt: new Date().toISOString()
  };
}

function buildProjectDetail(projectId) {
  const db = getDb();
  const project = getProject(projectId);
  const rule = db.prepare('SELECT * FROM project_rules WHERE project_id = ?').get(projectId);
  const summaryEntries = new Map(buildProjectSummary(projectId).entries.map((entry) => [Number(entry.entryId), entry]));
  const entries = db.prepare(`
    SELECT id, entry_name, team_name, department_name, leader_name, sort_order, card_count
    FROM entries
    WHERE project_id = ? AND status = 'active'
    ORDER BY sort_order ASC, id ASC
  `).all(projectId);
  const judges = db.prepare(`
    SELECT
      pj.id as projectJudgeId,
      pj.project_id,
      pj.judge_id,
      pj.project_role,
      pj.quota,
      pj.negative_vote_quota,
      pj.used_quota,
      pj.finished_flag,
      pj.status,
      j.username,
      j.real_name,
      jr.role_name
    FROM project_judges pj
    JOIN judges j ON j.id = pj.judge_id
    LEFT JOIN judge_roles jr ON jr.role_code = pj.project_role AND jr.deleted_at IS NULL
    WHERE pj.project_id = ? AND j.deleted_at IS NULL
    ORDER BY pj.created_at DESC, pj.id DESC
  `).all(projectId);
  const records = db.prepare(`
    SELECT er.*
    FROM evaluation_records er
    WHERE er.project_id = ?
    ORDER BY er.judge_id ASC, er.entry_id ASC
  `).all(projectId);
  const adjustments = db.prepare(`
    SELECT *
    FROM result_adjustments
    WHERE project_id = ?
    ORDER BY created_at DESC, id DESC
  `).all(projectId);

  const recordMap = new Map();
  for (const row of records) {
    recordMap.set(`${row.judge_id}-${row.entry_id}`, row);
  }
  const adjustmentMap = new Map();
  for (const row of adjustments) {
    const key = `${row.judge_id}-${row.entry_id}`;
    if (!adjustmentMap.has(key)) {
      adjustmentMap.set(key, row);
    }
  }

  const judgeRows = judges.map((judge) => {
    const votes = {};
    let used = 0;
    let positiveUsed = 0;
    let negativeUsed = 0;
    for (const entry of entries) {
      const record = recordMap.get(`${judge.judge_id}-${entry.id}`);
      const raw = record ? Number(record.score_value) : 0;
      const adjustment = adjustmentMap.get(`${judge.judge_id}-${entry.id}`);
      const effective = adjustment ? Number(adjustment.adjusted_value) : raw;
      votes[entry.id] = {
        raw,
        adjusted: adjustment ? Number(adjustment.adjusted_value) : null,
        effective
      };
      used += effective;
      if (raw > 0) positiveUsed += raw;
      if (raw < 0) negativeUsed += Math.abs(raw);
    }
    return {
      ...judge,
      votes,
      used,
      positiveUsed,
      negativeUsed,
      netUsed: positiveUsed - negativeUsed
    };
  });

  const entryTotals = entries.map((entry) => {
    let positiveTotal = 0;
    let negativeTotal = 0;
    let netTotal = 0;
    for (const judge of judges) {
      const record = recordMap.get(`${judge.judge_id}-${entry.id}`);
      const raw = record ? Number(record.score_value) : 0;
      if (raw > 0) positiveTotal += raw;
      if (raw < 0) negativeTotal += raw;
      netTotal += raw;
    }
    return {
      entryId: entry.id,
      positiveTotal,
      negativeTotal,
      netTotal,
      ...(summaryEntries.get(Number(entry.id)) || {})
    };
  });

  return {
    project,
    rule,
    judges: judgeRows,
    entries,
    entryTotals,
    adjustments
  };
}

function createAdjustment(projectId, payload, adminId) {
  const db = getDb();
  const project = getProject(projectId);
  if (!['locked'].includes(project.status)) {
    throw new Error('仅已锁榜项目允许修正');
  }

  const judgeId = Number(payload.judgeId ?? payload.judge_id);
  const entryId = Number(payload.entryId ?? payload.entry_id);
  const adjustedValue = Number(payload.adjustedValue ?? payload.adjusted_value);
  const reason = String(payload.reason ?? '').trim();
  if (!judgeId || !entryId) {
    throw new Error('评委和作品不能为空');
  }
  if (reason.length === 0) {
    throw new Error('修正原因不能为空');
  }

  const record = db.prepare(`
    SELECT *
    FROM evaluation_records
    WHERE project_id = ? AND judge_id = ? AND entry_id = ?
  `).get(projectId, judgeId, entryId);
  const originalValue = record ? Number(record.score_value) : 0;

  const result = db.prepare(`
    INSERT INTO result_adjustments (
      project_id, judge_id, entry_id, original_value, adjusted_value,
      adjust_type, reason, admin_id, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now', 'localtime'), datetime('now', 'localtime'))
  `).run(
    projectId,
    judgeId,
    entryId,
    originalValue,
    adjustedValue,
    project.vote_mode === WEIGHTED_GROUP_MODE ? 'vote' : project.vote_mode,
    reason,
    adminId
  );
  db.save();
  return db.prepare('SELECT * FROM result_adjustments WHERE id = ?').get(result.lastInsertRowid);
}

function listAdjustments(projectId) {
  const db = getDb();
  return db.prepare(`
    SELECT ra.*, j.username as judge_username, j.real_name as judge_real_name, e.entry_name
    FROM result_adjustments ra
    JOIN judges j ON j.id = ra.judge_id
    JOIN entries e ON e.id = ra.entry_id
    WHERE ra.project_id = ?
    ORDER BY ra.created_at DESC, ra.id DESC
  `).all(projectId);
}

function lockProject(projectId) {
  const db = getDb();
  const project = getProject(projectId);
  if (!['ended'].includes(project.status)) {
    throw new Error('仅已结束项目可锁榜');
  }
  db.prepare(`
    UPDATE projects
    SET status = 'locked', updated_at = datetime('now', 'localtime')
    WHERE id = ?
  `).run(projectId);
  db.save();
  return getProject(projectId);
}

function publishProject(projectId) {
  const db = getDb();
  const project = getProject(projectId);
  if (!['locked'].includes(project.status)) {
    throw new Error('仅已锁榜项目可发布');
  }
  db.prepare(`
    UPDATE projects
    SET status = 'published', result_status = 'published', updated_at = datetime('now', 'localtime')
    WHERE id = ?
  `).run(projectId);
  db.save();
  return getProject(projectId);
}

module.exports = {
  buildProjectSummary,
  buildProjectDetail,
  getEffectiveValue,
  createAdjustment,
  listAdjustments,
  lockProject,
  publishProject
};
