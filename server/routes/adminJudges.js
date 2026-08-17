const express = require('express');
const router = express.Router();
const { adminAuthMiddleware } = require('../middleware/adminAuth');
const { success, fail } = require('../utils/response');
const { writeAdminLog } = require('../utils/adminLog');
const {
  listJudges,
  getJudge,
  createJudge,
  updateJudge,
  deleteJudge,
  importJudges,
  exportJudges,
  exportJudgeTemplate
} = require('../services/judgeService');

router.use(adminAuthMiddleware);

router.get('/judges', (req, res) => {
  try {
    res.json(success(listJudges(req.query)));
  } catch (err) {
    console.error('获取评委列表失败:', err);
    res.status(500).json(fail(err.message || '服务器错误'));
  }
});

router.post('/judges', (req, res) => {
  try {
    const judge = createJudge(req.body || {});
    writeAdminLog({
      adminId: req.admin.adminId,
      moduleName: 'judge',
      actionType: 'create',
      targetType: 'judge',
      targetId: judge.id,
      afterData: judge,
      ipAddress: req.ip || ''
    });
    res.json(success(judge, '创建成功'));
  } catch (err) {
    console.error('创建评委失败:', err);
    res.status(400).json(fail(err.message || '创建失败'));
  }
});

router.put('/judges/:id', (req, res) => {
  try {
    const judgeId = Number(req.params.id);
    const before = getJudge(judgeId);
    if (!before) {
      return res.status(404).json(fail('评委不存在', 404));
    }
    const after = updateJudge(judgeId, req.body || {});
    writeAdminLog({
      adminId: req.admin.adminId,
      moduleName: 'judge',
      actionType: 'update',
      targetType: 'judge',
      targetId: judgeId,
      beforeData: before,
      afterData: after,
      ipAddress: req.ip || ''
    });
    res.json(success(after, '保存成功'));
  } catch (err) {
    console.error('更新评委失败:', err);
    res.status(400).json(fail(err.message || '保存失败'));
  }
});

router.delete('/judges/:id', (req, res) => {
  try {
    const judgeId = Number(req.params.id);
    const before = getJudge(judgeId);
    if (!before || before.deleted_at) {
      return res.status(404).json(fail('评委不存在', 404));
    }
    const after = deleteJudge(judgeId);
    writeAdminLog({
      adminId: req.admin.adminId,
      moduleName: 'judge',
      actionType: 'delete',
      targetType: 'judge',
      targetId: judgeId,
      beforeData: before,
      afterData: after,
      ipAddress: req.ip || ''
    });
    res.json(success(null, '删除成功'));
  } catch (err) {
    console.error('删除评委失败:', err);
    res.status(400).json(fail(err.message || '删除失败'));
  }
});

router.post('/judges/import', (req, res) => {
  try {
    const result = importJudges(req.body || {}, req.admin.adminId);
    writeAdminLog({
      adminId: req.admin.adminId,
      moduleName: 'judge',
      actionType: 'import',
      targetType: 'judge',
      targetId: 0,
      afterData: {
        batchId: result.batchId,
        totalRows: result.totalRows,
        successRows: result.successRows,
        failedRows: result.failedRows
      },
      ipAddress: req.ip || ''
    });
    res.json(success(result, '导入完成'));
  } catch (err) {
    console.error('导入评委失败:', err);
    res.status(400).json(fail(err.message || '导入失败'));
  }
});

router.get('/judges/export', (req, res) => {
  try {
    const buffer = exportJudges();
    const fileName = encodeURIComponent('评委账号.xlsx');
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${fileName}`);
    res.send(buffer);
  } catch (err) {
    console.error('导出评委失败:', err);
    res.status(400).json(fail(err.message || '导出失败'));
  }
});

router.get('/judges/template', (req, res) => {
  try {
    const buffer = exportJudgeTemplate();
    const fileName = encodeURIComponent('评委导入模板.xlsx');
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${fileName}`);
    res.send(buffer);
  } catch (err) {
    console.error('导出评委模板失败:', err);
    res.status(400).json(fail(err.message || '导出失败'));
  }
});

module.exports = router;
