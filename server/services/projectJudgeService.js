const XLSX = require('xlsx');
const { getDb } = require('../db');
const { getProjectDetail, recalculateProjectPool } = require('./projectService');
const { getJudge } = require('./judgeService');
const { getJudgeRoleByCode } = require('./judgeRoleService');

const PROJECT_JUDGE_TEMPLATE_HEADERS = [
  '账号',
  '姓名',
  '评委角色',
  '配额',
  '负票配额',
  '负票单项不限',
  '正票单项不限',
  '状态'
];

function normalizeFlag(value) {
  if (value === undefined || value === null || value === '') {
    return 0;
  }
  if (value === true || value === 1 || value === '1' || value === 'true' || value === 'yes' || value === 'on') {
    return 1;
  }
  if (value === false || value === 0 || value === '0' || value === 'false' || value === 'no' || value === 'off') {
    return 0;
  }
  return Number(Boolean(value));
}

function normalizeProjectJudgePayload(payload) {
  const judgeId = Number(payload.judgeId ?? payload.judge_id);
  if (!judgeId) {
    throw new Error('评委不能为空');
  }
  const quota = Number(payload.quota ?? 0);
  if (quota < 0) {
    throw new Error('配额不能小于 0');
  }
  const negativeVoteQuota = Number(payload.negativeVoteQuota ?? payload.negative_vote_quota ?? payload.负票配额 ?? payload.负票额度 ?? 0);
  if (!Number.isInteger(negativeVoteQuota) || negativeVoteQuota < 0) {
    throw new Error('负票配额必须为非负整数');
  }
  return {
    judgeId,
    projectRole: String(payload.projectRole ?? payload.project_role ?? payload.评委角色 ?? payload.项目角色 ?? 'normal').trim() || 'normal',
    quota,
    negativeVoteQuota,
    negativeSingleEntryNoLimit: normalizeFlag(payload.negativeSingleEntryNoLimit ?? payload.negative_single_entry_no_limit ?? payload.negativeSingleEntryUnlimited ?? payload.negative_single_entry_unlimited ?? payload.负票单项不限 ?? payload.负票单作品不限),
    singleEntryNoLimit: normalizeFlag(payload.singleEntryNoLimit ?? payload.single_entry_no_limit ?? payload.singleEntryUnlimited ?? payload.single_entry_unlimited),
    status: payload.status === 'disabled' ? 'disabled' : 'active'
  };
}

function rowsFromImportPayload(payload) {
  if (Array.isArray(payload.rows)) {
    return payload.rows;
  }
  if (!payload.fileBase64) {
    throw new Error('缺少导入数据');
  }

  const buffer = Buffer.from(payload.fileBase64, 'base64');
  const workbook = XLSX.read(buffer, { type: 'buffer' });
  const firstSheet = workbook.SheetNames[0];
  if (!firstSheet) {
    throw new Error('Excel 文件没有工作表');
  }
  return XLSX.utils.sheet_to_json(workbook.Sheets[firstSheet], { defval: '' });
}

function normalizeProjectJudgeImportRow(row) {
  return {
    username: String(row.username ?? row.账号 ?? row.用户名 ?? '').trim(),
    realName: String(row.realName ?? row.real_name ?? row.姓名 ?? row.评委姓名 ?? '').trim(),
    projectRole: String(row.projectRole ?? row.project_role ?? row.评委角色 ?? row.角色 ?? '').trim(),
    quota: row.quota ?? row.配额 ?? '',
    negativeVoteQuota: row.negativeVoteQuota ?? row.negative_vote_quota ?? row.负票配额 ?? row.负票额度 ?? '',
    negativeSingleEntryNoLimit: row.negativeSingleEntryNoLimit ?? row.negative_single_entry_no_limit ?? row.负票单项不限 ?? row.负票单作品不限 ?? '',
    singleEntryNoLimit: row.singleEntryNoLimit ?? row.single_entry_no_limit ?? row.正票单项不限 ?? row.单项不限 ?? row.单作品不限 ?? '',
    status: row.status ?? row.状态 ?? 'active'
  };
}

function getImportRole(roleValue) {
  const db = getDb();
  const normalized = String(roleValue || '').trim();
  if (normalized) {
    return db.prepare(`
      SELECT id, role_code, role_name, default_quota, status, sort_order, remark
      FROM judge_roles
      WHERE deleted_at IS NULL AND status = 'active'
        AND (role_code = ? OR role_name = ?)
      ORDER BY sort_order ASC, id ASC
      LIMIT 1
    `).get(normalized, normalized);
  }
  return getJudgeRoleByCode('normal') || db.prepare(`
    SELECT id, role_code, role_name, default_quota, status, sort_order, remark
    FROM judge_roles
    WHERE deleted_at IS NULL AND status = 'active'
    ORDER BY sort_order ASC, id ASC
    LIMIT 1
  `).get();
}

function findImportJudge(row) {
  const db = getDb();
  if (row.username) {
    const judge = db.prepare(`
      SELECT id, username, real_name, phone, department_name, status, remark, deleted_at
      FROM judges
      WHERE username = ?
      ORDER BY id ASC
      LIMIT 1
    `).get(row.username);
    return { judge, ambiguous: false };
  }
  if (row.realName) {
    const judges = db.prepare(`
      SELECT id, username, real_name, phone, department_name, status, remark, deleted_at
      FROM judges
      WHERE real_name = ?
      ORDER BY id ASC
      LIMIT 2
    `).all(row.realName);
    return { judge: judges[0], ambiguous: judges.length > 1 };
  }
  return { judge: null, ambiguous: false };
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
      jr.default_quota,
      COALESCE((
        SELECT SUM(CASE WHEN er.score_value < 0 THEN ABS(er.score_value) ELSE 0 END)
        FROM evaluation_records er
        WHERE er.project_id = pj.project_id AND er.judge_id = pj.judge_id
      ), 0) as negative_used_quota,
      COALESCE(pr.allow_negative_votes, 0) as allow_negative_votes
    FROM project_judges pj
    JOIN judges j ON j.id = pj.judge_id
    LEFT JOIN judge_roles jr ON jr.role_code = pj.project_role AND jr.deleted_at IS NULL
    LEFT JOIN project_rules pr ON pr.project_id = pj.project_id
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
    SELECT COALESCE(SUM(CASE WHEN score_value > 0 THEN score_value ELSE 0 END), 0) as used
    FROM evaluation_records
    WHERE project_id = ? AND judge_id = ?
  `).get(projectId, judgeId);
  const negativeRow = db.prepare(`
    SELECT COALESCE(SUM(CASE WHEN score_value < 0 THEN ABS(score_value) ELSE 0 END), 0) as used
    FROM evaluation_records
    WHERE project_id = ? AND judge_id = ?
  `).get(projectId, judgeId);
  const rule = db.prepare(`
    SELECT allow_negative_votes
    FROM project_rules
    WHERE project_id = ?
  `).get(projectId);
  const binding = db.prepare(`
    SELECT id, quota, negative_vote_quota FROM project_judges
    WHERE project_id = ? AND judge_id = ?
  `).get(projectId, judgeId);
  if (!binding) return 0;

  const positiveFinished = Number(row.used || 0) === Number(binding.quota || 0);
  const negativeFinished = !Number(rule?.allow_negative_votes || 0)
    || Number(negativeRow.used || 0) === Number(binding.negative_vote_quota || 0);
  const finishedFlag = positiveFinished && negativeFinished ? 1 : 0;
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
  const quota = payload.quota === undefined || payload.quota === null || payload.quota === ''
    ? Number(role.default_quota || 0)
    : normalized.quota;
  const negativeVoteQuota = payload.negativeVoteQuota === undefined && payload.negative_vote_quota === undefined
    ? 0
    : normalized.negativeVoteQuota;

  const result = db.prepare(`
    INSERT INTO project_judges (
      project_id, judge_id, project_role, quota, negative_vote_quota, negative_single_entry_no_limit, single_entry_no_limit, used_quota, status,
      finished_flag, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, 0, datetime('now', 'localtime'), datetime('now', 'localtime'))
  `).run(
    projectId,
    normalized.judgeId,
    normalized.projectRole,
    quota,
    negativeVoteQuota,
    normalized.negativeSingleEntryNoLimit,
    normalized.singleEntryNoLimit,
    normalized.status
  );
  recalculateProjectPool(projectId);
  db.save();
  return getProjectJudge(result.lastInsertRowid);
}

function importProjectJudges(projectId, payload, adminId) {
  const db = getDb();
  const project = getProjectDetail(projectId);
  if (!project) {
    throw new Error('项目不存在');
  }
  if (['ended', 'locked', 'published'].includes(project.status)) {
    throw new Error('当前状态不允许批量绑定评委');
  }

  const rows = rowsFromImportPayload(payload);
  const fileName = payload.fileName || 'project-judges.xlsx';

  const tx = db.transaction(() => {
    const batchResult = db.prepare(`
      INSERT INTO import_batches (
        project_id, import_type, file_name, total_rows, success_rows,
        failed_rows, created_by, created_at
      ) VALUES (?, 'project_judge', ?, ?, 0, 0, ?, datetime('now', 'localtime'))
    `).run(projectId, fileName, rows.length, adminId);

    const batchId = batchResult.lastInsertRowid;
    let successRows = 0;
    let skippedRows = 0;
    let failedRows = 0;
    const items = [];
    const existingBinding = db.prepare(`
      SELECT id, status
      FROM project_judges
      WHERE project_id = ? AND judge_id = ?
    `);
    const insertBinding = db.prepare(`
      INSERT INTO project_judges (
        project_id, judge_id, project_role, quota, negative_vote_quota, negative_single_entry_no_limit, single_entry_no_limit, used_quota, status,
        finished_flag, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, 0, datetime('now', 'localtime'), datetime('now', 'localtime'))
    `);

    const pushItem = (item) => {
      items.push(item);
      if (item.status === 'success') successRows++;
      else if (item.status === 'skipped') skippedRows++;
      else failedRows++;
    };

    for (let i = 0; i < rows.length; i++) {
      const rawRow = rows[i];
      const rowNo = i + 2;
      const row = normalizeProjectJudgeImportRow(rawRow);
      const targetName = row.username || row.realName;
      try {
        if (!row.username && !row.realName) {
          pushItem({ rowNo, status: 'skipped', targetName, rawData: rawRow, errorMessage: '账号和姓名均为空，已跳过' });
          continue;
        }

        const { judge, ambiguous } = findImportJudge(row);
        if (ambiguous) {
          pushItem({ rowNo, status: 'skipped', targetName, rawData: rawRow, errorMessage: '姓名匹配到多个评委，请填写账号' });
          continue;
        }
        if (!judge) {
          pushItem({ rowNo, status: 'skipped', targetName, rawData: rawRow, errorMessage: '评委数据表中不存在该人员' });
          continue;
        }
        if (judge.deleted_at) {
          pushItem({ rowNo, status: 'skipped', targetName: judge.username || targetName, rawData: rawRow, errorMessage: '评委已删除，已跳过' });
          continue;
        }
        if (judge.status !== 'active') {
          pushItem({ rowNo, status: 'skipped', targetName: judge.username || targetName, rawData: rawRow, errorMessage: '评委未启用，已跳过' });
          continue;
        }
        if (existingBinding.get(projectId, judge.id)) {
          pushItem({ rowNo, status: 'skipped', targetName: judge.username || targetName, rawData: rawRow, errorMessage: '评委已绑定当前项目' });
          continue;
        }

        const role = getImportRole(row.projectRole);
        if (!role || role.status !== 'active') {
          pushItem({ rowNo, status: 'skipped', targetName: judge.username || targetName, rawData: rawRow, errorMessage: '评委角色不存在或已停用' });
          continue;
        }

        const hasQuota = row.quota !== undefined && row.quota !== null && row.quota !== '';
        const quota = hasQuota ? Number(row.quota) : Number(role.default_quota || 0);
        if (!Number.isFinite(quota) || quota < 0) {
          pushItem({ rowNo, status: 'failed', targetName: judge.username || targetName, rawData: rawRow, errorMessage: '配额必须为大于等于 0 的数字' });
          continue;
        }
        const hasNegativeVoteQuota = row.negativeVoteQuota !== undefined && row.negativeVoteQuota !== null && row.negativeVoteQuota !== '';
        const negativeVoteQuota = hasNegativeVoteQuota ? Number(row.negativeVoteQuota) : 0;
        if (!Number.isInteger(negativeVoteQuota) || negativeVoteQuota < 0) {
          pushItem({ rowNo, status: 'failed', targetName: judge.username || targetName, rawData: rawRow, errorMessage: '负票配额必须为非负整数' });
          continue;
        }

        insertBinding.run(
          projectId,
          judge.id,
          role.role_code,
          quota,
          negativeVoteQuota,
          normalizeFlag(row.negativeSingleEntryNoLimit),
          normalizeFlag(row.singleEntryNoLimit),
          row.status === 'disabled' || row.status === '停用' || row.status === '禁用' ? 'disabled' : 'active'
        );
        pushItem({ rowNo, status: 'success', targetName: judge.username || targetName, rawData: rawRow, errorMessage: '' });
      } catch (err) {
        pushItem({ rowNo, status: 'failed', targetName, rawData: rawRow, errorMessage: err.message || '绑定失败' });
      }
    }

    const insertItem = db.prepare(`
      INSERT INTO import_batch_items (
        batch_id, row_no, status, target_name, raw_data, error_message, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, datetime('now', 'localtime'))
    `);
    for (const item of items) {
      insertItem.run(
        batchId,
        item.rowNo,
        item.status,
        item.targetName,
        JSON.stringify(item.rawData),
        item.errorMessage
      );
    }

    db.prepare(`
      UPDATE import_batches
      SET success_rows = ?, failed_rows = ?
      WHERE id = ?
    `).run(successRows, skippedRows + failedRows, batchId);

    return { batchId, totalRows: rows.length, successRows, skippedRows, failedRows, items };
  });

  const result = tx();
  recalculateProjectPool(projectId);
  db.save();
  return result;
}

function exportProjectJudgeTemplate() {
  const worksheet = XLSX.utils.aoa_to_sheet([PROJECT_JUDGE_TEMPLATE_HEADERS]);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, '项目评委绑定模板');
  return XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
}

function exportProjectJudges(projectId) {
  const db = getDb();
  const project = getProjectDetail(projectId);
  if (!project) {
    throw new Error('项目不存在');
  }

  const rows = db.prepare(`
    SELECT
      j.username,
      j.real_name,
      COALESCE(jr.role_name, pj.project_role) as role_name,
      pj.quota,
      pj.negative_vote_quota,
      pj.negative_single_entry_no_limit,
      pj.single_entry_no_limit,
      pj.status
    FROM project_judges pj
    JOIN judges j ON j.id = pj.judge_id
    LEFT JOIN judge_roles jr ON jr.role_code = pj.project_role AND jr.deleted_at IS NULL
    WHERE pj.project_id = ? AND j.deleted_at IS NULL
    ORDER BY pj.created_at DESC, pj.id DESC
  `).all(projectId);

  const worksheet = XLSX.utils.aoa_to_sheet([
    PROJECT_JUDGE_TEMPLATE_HEADERS,
    ...rows.map((judge) => [
      judge.username,
      judge.real_name,
      judge.role_name,
      judge.quota,
      judge.negative_vote_quota,
      judge.negative_single_entry_no_limit,
      judge.single_entry_no_limit,
      judge.status
    ])
  ]);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, '项目评委');
  return XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
}

function clearProjectJudges(projectId) {
  const db = getDb();
  const project = getProjectDetail(projectId);
  if (!project) {
    throw new Error('项目不存在');
  }
  if (['ended', 'locked', 'published'].includes(project.status)) {
    throw new Error('当前状态不允许清空项目评委');
  }

  const tx = db.transaction(() => {
    const deletedRows = db.prepare(`
      SELECT COUNT(*) as total
      FROM project_judges
      WHERE project_id = ?
    `).get(projectId).total;
    const deletedEvaluationRows = db.prepare(`
      SELECT COUNT(*) as total
      FROM evaluation_records
      WHERE project_id = ?
        AND judge_id IN (SELECT judge_id FROM project_judges WHERE project_id = ?)
    `).get(projectId, projectId).total;
    const deletedAdjustmentRows = db.prepare(`
      SELECT COUNT(*) as total
      FROM result_adjustments
      WHERE project_id = ?
        AND judge_id IN (SELECT judge_id FROM project_judges WHERE project_id = ?)
    `).get(projectId, projectId).total;

    db.prepare(`
      DELETE FROM result_adjustments
      WHERE project_id = ?
        AND judge_id IN (SELECT judge_id FROM project_judges WHERE project_id = ?)
    `).run(projectId, projectId);
    db.prepare(`
      DELETE FROM evaluation_records
      WHERE project_id = ?
        AND judge_id IN (SELECT judge_id FROM project_judges WHERE project_id = ?)
    `).run(projectId, projectId);
    db.prepare('DELETE FROM project_judges WHERE project_id = ?').run(projectId);

    return {
      projectId,
      deletedRows,
      deletedEvaluationRows,
      deletedAdjustmentRows
    };
  });

  const result = tx();
  recalculateProjectPool(projectId);
  db.save();
  return result;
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

  const normalized = {
    ...normalizeProjectJudgePayload({
      judgeId: before.judge_id,
      projectRole: payload.projectRole ?? payload.project_role ?? before.project_role,
      quota: payload.quota ?? before.quota,
      negativeVoteQuota: payload.negativeVoteQuota ?? payload.negative_vote_quota ?? before.negative_vote_quota,
      negativeSingleEntryNoLimit: payload.negativeSingleEntryNoLimit ?? payload.negative_single_entry_no_limit ?? before.negative_single_entry_no_limit,
      singleEntryNoLimit: payload.singleEntryNoLimit ?? payload.single_entry_no_limit ?? before.single_entry_no_limit,
      status: payload.status ?? before.status
    })
  };
  const projectRole = normalized.projectRole;
  const role = getJudgeRoleByCode(projectRole);
  if (!role || role.status !== 'active') {
    throw new Error('评委角色不存在或已停用');
  }
  const quota = payload.quota === undefined || payload.quota === null || payload.quota === ''
    ? Number((before.quota ?? role.default_quota) || 0)
    : normalized.quota;
  if (quota < 0) {
    throw new Error('配额不能小于 0');
  }
  const negativeVoteQuota = payload.negativeVoteQuota === undefined && payload.negative_vote_quota === undefined
    ? Number(before.negative_vote_quota || 0)
    : normalized.negativeVoteQuota;
  const negativeSingleEntryNoLimitValue = payload.negativeSingleEntryNoLimit ?? payload.negative_single_entry_no_limit ?? payload.negativeSingleEntryUnlimited ?? payload.negative_single_entry_unlimited;
  const negativeSingleEntryNoLimit = negativeSingleEntryNoLimitValue === undefined
    ? Number(before.negative_single_entry_no_limit || 0)
    : normalized.negativeSingleEntryNoLimit;
  const singleEntryNoLimitValue = payload.singleEntryNoLimit ?? payload.single_entry_no_limit ?? payload.singleEntryUnlimited ?? payload.single_entry_unlimited;
  const singleEntryNoLimit = singleEntryNoLimitValue === undefined
    ? Number(before.single_entry_no_limit || 0)
    : normalized.singleEntryNoLimit;
  const status = normalized.status;

  db.prepare(`
    UPDATE project_judges
    SET project_role = ?, quota = ?, negative_vote_quota = ?, negative_single_entry_no_limit = ?, single_entry_no_limit = ?, status = ?, updated_at = datetime('now', 'localtime')
    WHERE id = ?
  `).run(projectRole, quota, negativeVoteQuota, negativeSingleEntryNoLimit, singleEntryNoLimit, status, projectJudgeId);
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
  importProjectJudges,
  exportProjectJudgeTemplate,
  exportProjectJudges,
  clearProjectJudges,
  updateProjectJudge,
  disableProjectJudge,
  refreshJudgeUsage
};
