const { getDb } = require('../db');
const { recalculateProjectPool } = require('./projectService');
const { WEIGHTED_GROUP_MODE, LEGACY_DEFAULT_WEIGHTS } = require('./weightedGroupRule');

const VOTE_MODES = ['vote', 'score', WEIGHTED_GROUP_MODE];

function assertRuleEditable(projectId) {
  const db = getDb();
  const project = db.prepare('SELECT id, status FROM projects WHERE id = ? AND deleted_at IS NULL').get(projectId);
  if (!project) {
    throw new Error('项目不存在');
  }
  if (!['draft', 'ready'].includes(project.status)) {
    throw new Error('当前状态不允许修改规则');
  }
  return project;
}

function getRule(projectId) {
  const db = getDb();
  return db.prepare('SELECT * FROM project_rules WHERE project_id = ?').get(projectId);
}

function validateRule(payload) {
  const voteMode = payload.voteMode;
  if (!VOTE_MODES.includes(voteMode)) {
    throw new Error('投票模式无效');
  }

  const scoreMin = Number(payload.scoreMin ?? 0);
  const scoreMax = Number(payload.scoreMax ?? 100);
  if (voteMode === 'score' && scoreMin > scoreMax) {
    throw new Error('评分下限不能大于上限');
  }

  if (voteMode === 'vote') {
    const singleEntryMaxVotes = Number(payload.singleEntryMaxVotes ?? 0);
    if (singleEntryMaxVotes < 0) {
      throw new Error('单作品票数上限不能小于 0');
    }
    const negativeSingleEntryMaxVotes = Number(payload.negativeSingleEntryMaxVotes ?? payload.negative_single_entry_max_votes ?? 0);
    if (!Number.isInteger(negativeSingleEntryMaxVotes) || negativeSingleEntryMaxVotes < 0) {
      throw new Error('负票单作品上限必须为非负整数');
    }
  }

  const allowNegativeVotes = voteMode === 'vote' && (payload.allowNegativeVotes ?? payload.allow_negative_votes) ? 1 : 0;

  const normalizeRatio = (ratio, percent, defaultValue = 0.2) => {
    let value = ratio ?? (percent === undefined || percent === null ? undefined : Number(percent) / 100);
    if (value === undefined || value === null || value === '') return defaultValue;
    value = Number(value);
    if (value > 1) value = value / 100;
    if (!Number.isFinite(value) || value <= 0 || value > 1) {
      throw new Error('单作品上限比例必须在 0-100% 之间');
    }
    return value;
  };

  const normalizeWeight = (value, defaultValue) => {
    let next = value === undefined || value === null || value === '' ? defaultValue : Number(value);
    if (next > 1) next = next / 100;
    if (!Number.isFinite(next) || next < 0) {
      throw new Error('角色组权重必须为非负数');
    }
    return next;
  };

  const singleEntryMaxRatio = normalizeRatio(payload.singleEntryMaxRatio, payload.singleEntryMaxPercent);
  const rawRoleWeights = payload.roleWeights ?? payload.groupWeights ?? {};
  const groupWeights = {};
  if (Array.isArray(rawRoleWeights)) {
    for (const item of rawRoleWeights) {
      const roleCode = String(item.roleCode ?? item.role_code ?? '').trim();
      if (!roleCode) continue;
      groupWeights[roleCode] = normalizeWeight(item.weight ?? item.weightPercent, 0);
    }
  } else if (rawRoleWeights && typeof rawRoleWeights === 'object') {
    for (const [roleCode, value] of Object.entries(rawRoleWeights)) {
      groupWeights[roleCode] = normalizeWeight(value, 0);
    }
  }
  if (!Object.keys(groupWeights).length) {
    groupWeights.expert = normalizeWeight(payload.groupWeightExpert ?? payload.group_weight_expert, LEGACY_DEFAULT_WEIGHTS.expert);
    groupWeights.guest = normalizeWeight(payload.groupWeightGuest ?? payload.group_weight_guest, LEGACY_DEFAULT_WEIGHTS.guest);
    groupWeights.shareholder = normalizeWeight(payload.groupWeightShareholder ?? payload.group_weight_shareholder, LEGACY_DEFAULT_WEIGHTS.shareholder);
  }
  if (voteMode === WEIGHTED_GROUP_MODE) {
    const weightTotal = Object.values(groupWeights).reduce((sum, value) => sum + value, 0);
    if (weightTotal <= 0) {
      throw new Error('加权分组投票至少需要配置一个有效角色组权重');
    }
  }

  const boolFlag = (value, defaultValue = 1) => {
    if (value === undefined || value === null) return defaultValue;
    return value ? 1 : 0;
  };

  return {
    voteMode,
    scoreMin,
    scoreMax,
    mustScoreAllEntries: boolFlag(payload.mustScoreAllEntries),
    mustUseAllVotes: boolFlag(payload.mustUseAllVotes),
    allowDraftSave: boolFlag(payload.allowDraftSave),
    allowModifyBeforeEnd: boolFlag(payload.allowModifyBeforeEnd),
    singleEntryMaxVotes: Number(payload.singleEntryMaxVotes ?? 0),
    negativeSingleEntryMaxVotes: Number(payload.negativeSingleEntryMaxVotes ?? payload.negative_single_entry_max_votes ?? 0),
    singleEntryMaxRatio,
    allowNegativeVotes,
    negativeVoteQuota: 0,
    groupWeightExpert: Number(groupWeights.expert || 0),
    groupWeightGuest: Number(groupWeights.guest || 0),
    groupWeightShareholder: Number(groupWeights.shareholder || 0),
    groupWeightsJson: JSON.stringify(groupWeights)
  };
}

function saveRule(projectId, payload) {
  const db = getDb();
  assertRuleEditable(projectId);

  const normalized = validateRule(payload);
  const existed = getRule(projectId);
  const nowSql = "datetime('now', 'localtime')";

  if (existed) {
    db.prepare(`
      UPDATE project_rules
      SET vote_mode = ?, score_min = ?, score_max = ?, must_score_all_entries = ?,
          must_use_all_votes = ?, allow_draft_save = ?, allow_modify_before_end = ?,
          single_entry_max_votes = ?, single_entry_max_ratio = ?,
          allow_negative_votes = ?, negative_vote_quota = ?, negative_single_entry_max_votes = ?,
          group_weight_expert = ?, group_weight_guest = ?, group_weight_shareholder = ?,
          group_weights_json = ?,
          updated_at = ${nowSql}
      WHERE project_id = ?
    `).run(
      normalized.voteMode,
      normalized.scoreMin,
      normalized.scoreMax,
      normalized.mustScoreAllEntries,
      normalized.mustUseAllVotes,
      normalized.allowDraftSave,
      normalized.allowModifyBeforeEnd,
      normalized.singleEntryMaxVotes,
      normalized.singleEntryMaxRatio,
      normalized.allowNegativeVotes,
      normalized.negativeVoteQuota,
      normalized.negativeSingleEntryMaxVotes,
      normalized.groupWeightExpert,
      normalized.groupWeightGuest,
      normalized.groupWeightShareholder,
      normalized.groupWeightsJson,
      projectId
    );
  } else {
    db.prepare(`
      INSERT INTO project_rules (
        project_id, vote_mode, score_min, score_max, must_score_all_entries,
        must_use_all_votes, allow_draft_save, allow_modify_before_end,
        single_entry_max_votes, single_entry_max_ratio,
        allow_negative_votes, negative_vote_quota, negative_single_entry_max_votes,
        group_weight_expert, group_weight_guest, group_weight_shareholder,
        group_weights_json,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ${nowSql}, ${nowSql})
    `).run(
      projectId,
      normalized.voteMode,
      normalized.scoreMin,
      normalized.scoreMax,
      normalized.mustScoreAllEntries,
      normalized.mustUseAllVotes,
      normalized.allowDraftSave,
      normalized.allowModifyBeforeEnd,
      normalized.singleEntryMaxVotes,
      normalized.singleEntryMaxRatio,
      normalized.allowNegativeVotes,
      normalized.negativeVoteQuota,
      normalized.negativeSingleEntryMaxVotes,
      normalized.groupWeightExpert,
      normalized.groupWeightGuest,
      normalized.groupWeightShareholder,
      normalized.groupWeightsJson
    );
  }

  db.prepare(`
    UPDATE projects
    SET vote_mode = ?, updated_at = datetime('now', 'localtime')
    WHERE id = ?
  `).run(normalized.voteMode, projectId);
  recalculateProjectPool(projectId);

  return getRule(projectId);
}

module.exports = {
  assertRuleEditable,
  getRule,
  saveRule,
  validateRule
};
