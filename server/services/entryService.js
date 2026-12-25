const XLSX = require('xlsx');
const { getDb } = require('../db');
const { getProjectDetail, recalculateProjectPool } = require('./projectService');
const { buildCardScores } = require('./cardScoring');

function assertEntryEditable(projectId) {
  const project = getProjectDetail(projectId);
  if (!project) {
    throw new Error('项目不存在');
  }
  if (!['draft', 'ready'].includes(project.status)) {
    throw new Error('当前状态不允许修改作品');
  }
  return project;
}

function normalizeEntryPayload(payload) {
  const entryName = String(payload.entryName ?? payload.entry_name ?? payload.作品名称 ?? '').trim();
  if (!entryName) {
    throw new Error('作品名称不能为空');
  }

  const statusValue = String(payload.status ?? payload.状态 ?? '').trim();
  const normalizedStatus = ['inactive', '停用', '禁用', 'disabled'].includes(statusValue) ? 'inactive' : 'active';

  return {
    entryName,
    teamName: String(payload.teamName ?? payload.team_name ?? payload.团队名称 ?? '').trim(),
    departmentName: String(payload.departmentName ?? payload.department_name ?? payload.部门名称 ?? '').trim(),
    leaderName: String(payload.leaderName ?? payload.leader_name ?? payload.负责人名称 ?? payload.负责人 ?? '').trim(),
    memberNames: String(payload.memberNames ?? payload.member_names ?? payload.成员信息 ?? payload.成员 ?? '').trim(),
    description: String(payload.description ?? payload.作品简介 ?? payload.简介 ?? '').trim(),
    attachmentUrl: String(payload.attachmentUrl ?? payload.attachment_url ?? payload.附件链接 ?? payload.链接 ?? '').trim(),
    sortOrder: Number(payload.sortOrder ?? payload.sort_order ?? payload.排序号 ?? 0) || 0,
    status: normalizedStatus
  };
}

function listEntries(projectId, { keyword = '', status = '' } = {}) {
  const db = getDb();
  const project = getProjectDetail(projectId);
  if (!project) {
    throw new Error('项目不存在');
  }

  const where = ['project_id = ?'];
  const params = [projectId];
  if (keyword) {
    where.push('(entry_name LIKE ? OR team_name LIKE ? OR department_name LIKE ? OR leader_name LIKE ?)');
    params.push(`%${keyword}%`, `%${keyword}%`, `%${keyword}%`, `%${keyword}%`);
  }
  if (status) {
    where.push('status = ?');
    params.push(status);
  }

  const entries = db.prepare(`
    SELECT *
    FROM entries
    WHERE ${where.join(' AND ')}
    ORDER BY sort_order ASC, id ASC
  `).all(...params);
  if (Number(project.rule?.cards_enabled) !== 1) return entries;

  const activeEntries = keyword || status
    ? db.prepare("SELECT id, card_count FROM entries WHERE project_id = ? AND status = 'active'").all(projectId)
    : entries.filter((entry) => entry.status === 'active');
  const cardScores = buildCardScores(activeEntries, project.rule);
  return entries.map((entry) => ({
    ...entry,
    card_rank: cardScores.get(entry.id)?.cardRank ?? null,
    card_score: cardScores.get(entry.id)?.cardScore ?? 0
  }));
}

function getEntry(entryId) {
  const db = getDb();
  return db.prepare('SELECT * FROM entries WHERE id = ?').get(entryId);
}

function createEntry(projectId, payload) {
  const db = getDb();
  assertEntryEditable(projectId);
  const entry = normalizeEntryPayload(payload);
  const result = db.prepare(`
    INSERT INTO entries (
      project_id, entry_name, team_name, department_name, leader_name,
      member_names, description, attachment_url, sort_order, status,
      created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now', 'localtime'), datetime('now', 'localtime'))
  `).run(
    projectId,
    entry.entryName,
    entry.teamName,
    entry.departmentName,
    entry.leaderName,
    entry.memberNames,
    entry.description,
    entry.attachmentUrl,
    entry.sortOrder,
    entry.status
  );
  recalculateProjectPool(projectId);
  db.save();
  return getEntry(result.lastInsertRowid);
}

function updateEntry(entryId, payload) {
  const db = getDb();
  const before = getEntry(entryId);
  if (!before) {
    throw new Error('作品不存在');
  }
  assertEntryEditable(before.project_id);
  const entry = normalizeEntryPayload(payload);

  db.prepare(`
    UPDATE entries
    SET entry_name = ?, team_name = ?, department_name = ?, leader_name = ?,
        member_names = ?, description = ?, attachment_url = ?, sort_order = ?,
        status = ?, updated_at = datetime('now', 'localtime')
    WHERE id = ?
  `).run(
    entry.entryName,
    entry.teamName,
    entry.departmentName,
    entry.leaderName,
    entry.memberNames,
    entry.description,
    entry.attachmentUrl,
    entry.sortOrder,
    entry.status,
    entryId
  );
  recalculateProjectPool(before.project_id);
  db.save();
  return getEntry(entryId);
}

function updateEntryCardCount(entryId, payload) {
  const db = getDb();
  const before = getEntry(entryId);
  if (!before) {
    throw new Error('作品不存在');
  }

  const project = getProjectDetail(before.project_id);
  if (!project) {
    throw new Error('项目不存在');
  }
  if (project.status !== 'voting') {
    throw new Error('仅投票期间允许维护卡牌数量');
  }
  if (!Number(project.rule?.cards_enabled || 0)) {
    throw new Error('当前项目未启用卡牌功能');
  }

  const rawCardCount = payload.cardCount ?? payload.card_count;
  const cardCount = Number(rawCardCount);
  if (rawCardCount === undefined || rawCardCount === '' || !Number.isSafeInteger(cardCount) || cardCount < 0) {
    throw new Error('卡牌数量必须为非负整数');
  }

  db.prepare(`
    UPDATE entries
    SET card_count = ?, updated_at = datetime('now', 'localtime')
    WHERE id = ?
  `).run(cardCount, entryId);
  db.save();
  return { before, after: getEntry(entryId), projectId: Number(before.project_id) };
}

function disableEntry(entryId) {
  const db = getDb();
  const before = getEntry(entryId);
  if (!before) {
    throw new Error('作品不存在');
  }
  assertEntryEditable(before.project_id);

  db.prepare(`
    UPDATE entries
    SET status = 'inactive', updated_at = datetime('now', 'localtime')
    WHERE id = ?
  `).run(entryId);
  recalculateProjectPool(before.project_id);
  db.save();
  return getEntry(entryId);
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

function importEntries(projectId, payload, adminId) {
  const db = getDb();
  assertEntryEditable(projectId);
  const rows = rowsFromImportPayload(payload);
  const fileName = payload.fileName || 'entries.xlsx';

  const tx = db.transaction(() => {
    const batchResult = db.prepare(`
      INSERT INTO import_batches (
        project_id, import_type, file_name, total_rows, success_rows,
        failed_rows, created_by, created_at
      ) VALUES (?, 'entry', ?, ?, 0, 0, ?, datetime('now', 'localtime'))
    `).run(projectId, fileName, rows.length, adminId);

    const batchId = batchResult.lastInsertRowid;
    let successRows = 0;
    let failedRows = 0;
    const items = [];

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const rowNo = i + 2;
      try {
        const entry = normalizeEntryPayload(row);
        db.prepare(`
          INSERT INTO entries (
            project_id, entry_name, team_name, department_name, leader_name,
            member_names, description, attachment_url, sort_order, status,
            created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now', 'localtime'), datetime('now', 'localtime'))
        `).run(
          projectId,
          entry.entryName,
          entry.teamName,
          entry.departmentName,
          entry.leaderName,
          entry.memberNames,
          entry.description,
          entry.attachmentUrl,
          entry.sortOrder,
          entry.status
        );
        successRows++;
        items.push({ rowNo, status: 'success', targetName: entry.entryName, rawData: row, errorMessage: '' });
      } catch (err) {
        failedRows++;
        const targetName = String(row.entryName ?? row.entry_name ?? row.作品名称 ?? '').trim();
        items.push({ rowNo, status: 'failed', targetName, rawData: row, errorMessage: err.message || '导入失败' });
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
    `).run(successRows, failedRows, batchId);

    return { batchId, totalRows: rows.length, successRows, failedRows, items };
  });

  const result = tx();
  recalculateProjectPool(projectId);
  db.save();
  return result;
}

function exportEntries(projectId) {
  const db = getDb();
  const rule = db.prepare('SELECT cards_enabled, card_score_type FROM project_rules WHERE project_id = ?').get(projectId);
  const cardsEnabled = Number(rule?.cards_enabled || 0) === 1;
  const rows = listEntries(projectId).map((entry) => ({
    作品名称: entry.entry_name,
    团队名称: entry.team_name,
    部门名称: entry.department_name,
    负责人名称: entry.leader_name,
    成员信息: entry.member_names,
    作品简介: entry.description,
    附件链接: entry.attachment_url,
    排序号: entry.sort_order,
    状态: entry.status,
    ...(cardsEnabled ? {
      卡牌数量: Number(entry.card_count || 0),
      ...(rule.card_score_type === 'rank' ? { 卡牌排名: entry.card_rank } : {}),
      卡牌分: entry.card_score
    } : {})
  }));
  const worksheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, '作品列表');
  return XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
}

function exportEntryTemplate() {
  const worksheet = XLSX.utils.aoa_to_sheet([[
    '作品名称',
    '团队名称',
    '部门名称',
    '负责人',
    '排序号',
    '状态',
    '简介'
  ]]);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, '作品导入模板');
  return XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
}

module.exports = {
  assertEntryEditable,
  listEntries,
  getEntry,
  createEntry,
  updateEntry,
  updateEntryCardCount,
  disableEntry,
  importEntries,
  exportEntries,
  exportEntryTemplate
};
