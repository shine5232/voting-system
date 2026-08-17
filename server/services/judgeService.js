const bcrypt = require('bcryptjs');
const XLSX = require('xlsx');
const { getDb } = require('../db');

function normalizeJudgePayload(payload) {
  const username = String(payload.username ?? payload.账号 ?? payload.用户名 ?? '').trim();
  const rawPassword = String(payload.password ?? payload.密码 ?? '').trim();
  const realName = String(payload.realName ?? payload.real_name ?? payload.姓名 ?? payload.评委姓名 ?? username).trim();
  const statusValue = String(payload.status ?? payload.状态 ?? '').trim();

  if (!username) {
    throw new Error('账号不能为空');
  }

  return {
    username,
    rawPassword,
    realName,
    phone: String(payload.phone ?? payload.手机号 ?? '').trim(),
    departmentName: String(payload.departmentName ?? payload.department_name ?? payload.部门名称 ?? payload.部门 ?? '').trim(),
    status: ['disabled', '停用', '禁用'].includes(statusValue) ? 'disabled' : 'active',
    remark: String(payload.remark ?? payload.备注 ?? '').trim()
  };
}

function listJudges({ keyword = '', status = '', page = 1, pageSize = 20 } = {}) {
  const db = getDb();
  const normalizedKeyword = String(keyword || '').trim();
  const normalizedStatus = String(status || '').trim();
  const where = ['deleted_at IS NULL'];
  const params = [];

  if (normalizedKeyword) {
    where.push('(username LIKE ? OR real_name LIKE ? OR department_name LIKE ? OR phone LIKE ?)');
    params.push(`%${normalizedKeyword}%`, `%${normalizedKeyword}%`, `%${normalizedKeyword}%`, `%${normalizedKeyword}%`);
  }
  if (normalizedStatus) {
    where.push('status = ?');
    params.push(normalizedStatus);
  }

  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const limit = Math.max(Number(pageSize) || 20, 1);
  const currentPage = Math.max(Number(page) || 1, 1);
  const offset = (currentPage - 1) * limit;

  const total = db.prepare(`SELECT COUNT(*) as total FROM judges ${whereSql}`).get(...params).total;
  const rows = db.prepare(`
    SELECT id, username, real_name, phone, department_name, status, remark, deleted_at, created_at, updated_at
    FROM judges
    ${whereSql}
    ORDER BY created_at DESC, id DESC
    LIMIT ? OFFSET ?
  `).all(...params, limit, offset);

  return {
    list: rows,
    pagination: { page: currentPage, pageSize: limit, total }
  };
}

function getJudge(judgeId) {
  const db = getDb();
  return db.prepare(`
    SELECT id, username, real_name, phone, department_name, status, remark, deleted_at, created_at, updated_at
    FROM judges
    WHERE id = ?
  `).get(judgeId);
}

function createJudge(payload) {
  const db = getDb();
  const judge = normalizeJudgePayload(payload);
  if (!judge.rawPassword) {
    throw new Error('密码不能为空');
  }

  const hash = bcrypt.hashSync(judge.rawPassword, 10);
  const result = db.prepare(`
    INSERT INTO judges (
      username, password_hash, real_name, phone, department_name,
      status, remark, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now', 'localtime'), datetime('now', 'localtime'))
  `).run(
    judge.username,
    hash,
    judge.realName,
    judge.phone,
    judge.departmentName,
    judge.status,
    judge.remark
  );
  db.save();
  return getJudge(result.lastInsertRowid);
}

function updateJudge(judgeId, payload) {
  const db = getDb();
  const before = getJudge(judgeId);
  if (!before) {
    throw new Error('评委不存在');
  }
  if (before.deleted_at) {
    throw new Error('已删除的评委不可编辑');
  }

  const judge = normalizeJudgePayload({ ...before, ...payload });
  const rawPassword = String(payload.password ?? payload.密码 ?? '').trim();
  if (rawPassword) {
    db.prepare(`
      UPDATE judges
      SET username = ?, password_hash = ?, real_name = ?, phone = ?, department_name = ?,
          status = ?, remark = ?, updated_at = datetime('now', 'localtime')
      WHERE id = ?
    `).run(
      judge.username,
      bcrypt.hashSync(rawPassword, 10),
      judge.realName,
      judge.phone,
      judge.departmentName,
      judge.status,
      judge.remark,
      judgeId
    );
  } else {
    db.prepare(`
      UPDATE judges
      SET username = ?, real_name = ?, phone = ?, department_name = ?,
          status = ?, remark = ?, updated_at = datetime('now', 'localtime')
      WHERE id = ?
    `).run(
      judge.username,
      judge.realName,
      judge.phone,
      judge.departmentName,
      judge.status,
      judge.remark,
      judgeId
    );
  }
  db.save();
  return getJudge(judgeId);
}

function deleteJudge(judgeId) {
  const db = getDb();
  const before = getJudge(judgeId);
  if (!before || before.deleted_at) {
    throw new Error('评委不存在或已删除');
  }

  const tx = db.transaction(() => {
    db.prepare(`
      UPDATE judges
      SET status = 'disabled', deleted_at = datetime('now', 'localtime'),
          updated_at = datetime('now', 'localtime')
      WHERE id = ?
    `).run(judgeId);
    db.prepare(`
      UPDATE project_judges
      SET status = 'disabled', updated_at = datetime('now', 'localtime')
      WHERE judge_id = ? AND status = 'active'
    `).run(judgeId);
  });
  tx();
  db.save();

  return getJudge(judgeId);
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

function importJudges(payload, adminId) {
  const db = getDb();
  const rows = rowsFromImportPayload(payload);
  const fileName = payload.fileName || 'judges.xlsx';

  const tx = db.transaction(() => {
    const batchResult = db.prepare(`
      INSERT INTO import_batches (
        project_id, import_type, file_name, total_rows, success_rows,
        failed_rows, created_by, created_at
      ) VALUES (NULL, 'judge', ?, ?, 0, 0, ?, datetime('now', 'localtime'))
    `).run(fileName, rows.length, adminId);

    const batchId = batchResult.lastInsertRowid;
    let successRows = 0;
    let failedRows = 0;
    const items = [];
    const insertJudge = db.prepare(`
      INSERT INTO judges (
        username, password_hash, real_name, phone, department_name,
        status, remark, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now', 'localtime'), datetime('now', 'localtime'))
    `);
    const findJudgeByUsername = db.prepare(`
      SELECT id, username, deleted_at
      FROM judges
      WHERE username = ?
    `);
    const restoreJudge = db.prepare(`
      UPDATE judges
      SET password_hash = ?, real_name = ?, phone = ?, department_name = ?,
          status = ?, remark = ?, deleted_at = NULL, updated_at = datetime('now', 'localtime')
      WHERE id = ?
    `);

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const rowNo = i + 2;
      try {
        const judge = normalizeJudgePayload(row);
        if (!judge.rawPassword) {
          throw new Error('密码不能为空');
        }
        const passwordHash = bcrypt.hashSync(judge.rawPassword, 10);
        const existed = findJudgeByUsername.get(judge.username);
        if (existed && !existed.deleted_at) {
          throw new Error('账号已存在');
        }
        if (existed?.deleted_at) {
          restoreJudge.run(
            passwordHash,
            judge.realName,
            judge.phone,
            judge.departmentName,
            judge.status,
            judge.remark,
            existed.id
          );
        } else {
          insertJudge.run(
            judge.username,
            passwordHash,
            judge.realName,
            judge.phone,
            judge.departmentName,
            judge.status,
            judge.remark
          );
        }
        successRows++;
        items.push({ rowNo, status: 'success', targetName: judge.username, rawData: { ...row, 密码: undefined, password: undefined }, errorMessage: '' });
      } catch (err) {
        failedRows++;
        const targetName = String(row.username ?? row.账号 ?? row.用户名 ?? '').trim();
        items.push({ rowNo, status: 'failed', targetName, rawData: { ...row, 密码: undefined, password: undefined }, errorMessage: err.message || '导入失败' });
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
  db.save();
  return result;
}

function exportJudges() {
  const db = getDb();
  const rows = db.prepare(`
    SELECT username, real_name, phone, department_name, status, remark
    FROM judges
    WHERE deleted_at IS NULL
    ORDER BY created_at DESC, id DESC
  `).all().map((judge) => ({
    账号: judge.username,
    姓名: judge.real_name,
    手机号: judge.phone,
    部门名称: judge.department_name,
    状态: judge.status,
    备注: judge.remark
  }));

  const worksheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, '评委账号');
  return XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
}

function exportJudgeTemplate() {
  const worksheet = XLSX.utils.aoa_to_sheet([[
    '账号',
    '密码',
    '姓名',
    '手机号',
    '部门',
    '状态',
    '备注'
  ]]);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, '评委导入模板');
  return XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
}

module.exports = {
  listJudges,
  getJudge,
  createJudge,
  updateJudge,
  deleteJudge,
  importJudges,
  exportJudges,
  exportJudgeTemplate
};
