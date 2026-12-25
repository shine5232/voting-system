const express = require('express');
const router = express.Router();
const { adminAuthMiddleware } = require('../middleware/adminAuth');
const { success, fail } = require('../utils/response');
const { writeAdminLog } = require('../utils/adminLog');
const { getProjectDetail } = require('../services/projectService');
const {
  listEntries,
  getEntry,
  createEntry,
  updateEntry,
  updateEntryCardCount,
  disableEntry,
  importEntries,
  exportEntries,
  exportEntryTemplate
} = require('../services/entryService');

router.use(adminAuthMiddleware);

router.get('/projects/:projectId/entries', (req, res) => {
  try {
    const projectId = Number(req.params.projectId);
    const project = getProjectDetail(projectId);
    if (!project) {
      return res.status(404).json(fail('项目不存在', 404));
    }
    res.json(success(listEntries(projectId, req.query)));
  } catch (err) {
    console.error('获取作品列表失败:', err);
    res.status(500).json(fail(err.message || '服务器错误'));
  }
});

router.post('/projects/:projectId/entries', (req, res) => {
  try {
    const projectId = Number(req.params.projectId);
    const entry = createEntry(projectId, req.body || {});
    writeAdminLog({
      adminId: req.admin.adminId,
      moduleName: 'entry',
      actionType: 'create',
      targetType: 'entry',
      targetId: entry.id,
      afterData: entry,
      ipAddress: req.ip || ''
    });
    res.json(success(entry, '创建成功'));
  } catch (err) {
    console.error('创建作品失败:', err);
    res.status(400).json(fail(err.message || '创建失败'));
  }
});

router.put('/entries/:id', (req, res) => {
  try {
    const entryId = Number(req.params.id);
    const before = getEntry(entryId);
    if (!before) {
      return res.status(404).json(fail('作品不存在', 404));
    }
    const after = updateEntry(entryId, req.body || {});
    writeAdminLog({
      adminId: req.admin.adminId,
      moduleName: 'entry',
      actionType: 'update',
      targetType: 'entry',
      targetId: entryId,
      beforeData: before,
      afterData: after,
      ipAddress: req.ip || ''
    });
    res.json(success(after, '保存成功'));
  } catch (err) {
    console.error('更新作品失败:', err);
    res.status(400).json(fail(err.message || '保存失败'));
  }
});

router.put('/entries/:id/cards', (req, res) => {
  try {
    const entryId = Number(req.params.id);
    const result = updateEntryCardCount(entryId, req.body || {});
    writeAdminLog({
      adminId: req.admin.adminId,
      moduleName: 'entry',
      actionType: 'update',
      targetType: 'entry',
      targetId: entryId,
      beforeData: { projectId: result.projectId, cardCount: result.before.card_count },
      afterData: { projectId: result.projectId, cardCount: result.after.card_count },
      ipAddress: req.ip || ''
    });
    try {
      const { broadcastSummary } = require('../index');
      broadcastSummary(result.projectId);
    } catch (err) {}
    res.json(success(result.after, '卡牌数量已保存'));
  } catch (err) {
    console.error('更新作品卡牌数量失败:', err);
    const status = err.message === '作品不存在' ? 404 : 400;
    res.status(status).json(fail(err.message || '保存失败', status));
  }
});

router.delete('/entries/:id', (req, res) => {
  try {
    const entryId = Number(req.params.id);
    const before = getEntry(entryId);
    if (!before) {
      return res.status(404).json(fail('作品不存在', 404));
    }
    const after = disableEntry(entryId);
    writeAdminLog({
      adminId: req.admin.adminId,
      moduleName: 'entry',
      actionType: 'disable',
      targetType: 'entry',
      targetId: entryId,
      beforeData: before,
      afterData: after,
      ipAddress: req.ip || ''
    });
    res.json(success(after, '已停用'));
  } catch (err) {
    console.error('停用作品失败:', err);
    res.status(400).json(fail(err.message || '停用失败'));
  }
});

router.post('/projects/:projectId/entries/import', (req, res) => {
  try {
    const projectId = Number(req.params.projectId);
    const result = importEntries(projectId, req.body || {}, req.admin.adminId);
    writeAdminLog({
      adminId: req.admin.adminId,
      moduleName: 'entry',
      actionType: 'import',
      targetType: 'project',
      targetId: projectId,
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
    console.error('导入作品失败:', err);
    res.status(400).json(fail(err.message || '导入失败'));
  }
});

router.get('/projects/:projectId/entries/export', (req, res) => {
  try {
    const projectId = Number(req.params.projectId);
    const project = getProjectDetail(projectId);
    if (!project) {
      return res.status(404).json(fail('项目不存在', 404));
    }
    const buffer = exportEntries(projectId);
    const fileName = encodeURIComponent(`${project.project_name}-作品列表.xlsx`);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${fileName}`);
    res.send(buffer);
  } catch (err) {
    console.error('导出作品失败:', err);
    res.status(400).json(fail(err.message || '导出失败'));
  }
});

router.get('/projects/:projectId/entries/template', (req, res) => {
  try {
    const projectId = Number(req.params.projectId);
    const project = getProjectDetail(projectId);
    if (!project) {
      return res.status(404).json(fail('项目不存在', 404));
    }
    const buffer = exportEntryTemplate();
    const fileName = encodeURIComponent(`${project.project_name}-作品导入模板.xlsx`);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${fileName}`);
    res.send(buffer);
  } catch (err) {
    console.error('导出作品模板失败:', err);
    res.status(400).json(fail(err.message || '导出失败'));
  }
});

module.exports = router;
