const express = require('express');
const router = express.Router();
const { getDb } = require('../db');
const { adminAuthMiddleware } = require('../middleware/adminAuth');
const { success, fail } = require('../utils/response');

router.get('/', adminAuthMiddleware, (req, res) => {
  try {
    const db = getDb();
    const {
      moduleName = '',
      actionType = '',
      targetType = '',
      adminId = '',
      page = 1,
      pageSize = 20
    } = req.query;

    const where = [];
    const params = [];

    if (moduleName) {
      where.push('module_name = ?');
      params.push(moduleName);
    }
    if (actionType) {
      where.push('action_type = ?');
      params.push(actionType);
    }
    if (targetType) {
      where.push('target_type = ?');
      params.push(targetType);
    }
    if (adminId) {
      where.push('admin_id = ?');
      params.push(Number(adminId));
    }

    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const offset = (Math.max(Number(page), 1) - 1) * Math.max(Number(pageSize), 1);
    const limit = Math.max(Number(pageSize), 1);

    const totalRow = db.prepare(`SELECT COUNT(*) as total FROM operation_logs ${whereSql}`).get(...params);
    const rows = db.prepare(`
      SELECT *
      FROM operation_logs
      ${whereSql}
      ORDER BY created_at DESC, id DESC
      LIMIT ? OFFSET ?
    `).all(...params, limit, offset);

    res.json(success({
      list: rows,
      pagination: {
        page: Number(page),
        pageSize: limit,
        total: totalRow.total
      }
    }));
  } catch (err) {
    console.error('获取操作日志失败:', err);
    res.status(500).json(fail('服务器错误'));
  }
});

router.get('/:id', adminAuthMiddleware, (req, res) => {
  try {
    const db = getDb();
    const row = db.prepare('SELECT * FROM operation_logs WHERE id = ?').get(Number(req.params.id));
    if (!row) {
      return res.status(404).json(fail('日志不存在', 404));
    }
    res.json(success(row));
  } catch (err) {
    console.error('获取日志详情失败:', err);
    res.status(500).json(fail('服务器错误'));
  }
});

module.exports = router;
