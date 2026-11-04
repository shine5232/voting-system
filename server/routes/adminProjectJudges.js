const express = require('express');
const router = express.Router();
const { adminAuthMiddleware } = require('../middleware/adminAuth');
const { success, fail } = require('../utils/response');
const { writeAdminLog } = require('../utils/adminLog');
const {
  listProjectJudges,
  getProjectJudge,
  bindJudge,
  importProjectJudges,
  exportProjectJudgeTemplate,
  exportProjectJudges,
  clearProjectJudges,
  updateProjectJudge,
  disableProjectJudge
} = require('../services/projectJudgeService');
const { getProjectDetail } = require('../services/projectService');

router.use(adminAuthMiddleware);

router.get('/projects/:projectId/judges', (req, res) => {
  try {
    res.json(success(listProjectJudges(Number(req.params.projectId), req.query)));
  } catch (err) {
    console.error('获取项目评委失败:', err);
    res.status(400).json(fail(err.message || '获取失败'));
  }
});

router.post('/projects/:projectId/judges/bind', (req, res) => {
  try {
    const projectId = Number(req.params.projectId);
    const binding = bindJudge(projectId, req.body || {});
    writeAdminLog({
      adminId: req.admin.adminId,
      moduleName: 'project_judge',
      actionType: 'bind',
      targetType: 'project_judge',
      targetId: binding.id,
      afterData: binding,
      ipAddress: req.ip || ''
    });
    try {
      const { broadcastSummary } = require('../index');
      broadcastSummary(projectId);
    } catch (e) {}
    res.json(success(binding, '绑定成功'));
  } catch (err) {
    console.error('绑定项目评委失败:', err);
    res.status(400).json(fail(err.message || '绑定失败'));
  }
});

router.post('/projects/:projectId/judges/import', (req, res) => {
  try {
    const projectId = Number(req.params.projectId);
    const result = importProjectJudges(projectId, req.body || {}, req.admin.adminId);
    writeAdminLog({
      adminId: req.admin.adminId,
      moduleName: 'project_judge',
      actionType: 'import',
      targetType: 'project',
      targetId: projectId,
      afterData: {
        batchId: result.batchId,
        totalRows: result.totalRows,
        successRows: result.successRows,
        skippedRows: result.skippedRows,
        failedRows: result.failedRows
      },
      ipAddress: req.ip || ''
    });
    try {
      const { broadcastSummary } = require('../index');
      broadcastSummary(projectId);
    } catch (e) {}
    res.json(success(result, '导入完成'));
  } catch (err) {
    console.error('批量绑定项目评委失败:', err);
    res.status(400).json(fail(err.message || '导入失败'));
  }
});

router.get('/projects/:projectId/judges/template', (req, res) => {
  try {
    const projectId = Number(req.params.projectId);
    const project = getProjectDetail(projectId);
    if (!project) {
      return res.status(404).json(fail('项目不存在', 404));
    }
    const buffer = exportProjectJudgeTemplate();
    const fileName = encodeURIComponent(`${project.project_name}-项目评委绑定模板.xlsx`);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${fileName}`);
    res.send(buffer);
  } catch (err) {
    console.error('导出项目评委绑定模板失败:', err);
    res.status(400).json(fail(err.message || '导出失败'));
  }
});

router.get('/projects/:projectId/judges/export', (req, res) => {
  try {
    const projectId = Number(req.params.projectId);
    const project = getProjectDetail(projectId);
    if (!project) {
      return res.status(404).json(fail('项目不存在', 404));
    }
    const buffer = exportProjectJudges(projectId);
    const fileName = encodeURIComponent(`${project.project_name}-项目评委.xlsx`);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${fileName}`);
    res.send(buffer);
  } catch (err) {
    console.error('导出项目评委失败:', err);
    res.status(400).json(fail(err.message || '导出失败'));
  }
});

router.delete('/projects/:projectId/judges/clear', (req, res) => {
  try {
    const projectId = Number(req.params.projectId);
    const before = listProjectJudges(projectId, {});
    const result = clearProjectJudges(projectId);
    writeAdminLog({
      adminId: req.admin.adminId,
      moduleName: 'project_judge',
      actionType: 'clear',
      targetType: 'project',
      targetId: projectId,
      beforeData: { count: before.length },
      afterData: result,
      ipAddress: req.ip || ''
    });
    try {
      const { broadcastSummary } = require('../index');
      broadcastSummary(projectId);
    } catch (e) {}
    res.json(success(result, '已清空'));
  } catch (err) {
    console.error('清空项目评委失败:', err);
    res.status(400).json(fail(err.message || '清空失败'));
  }
});

router.put('/project-judges/:id', (req, res) => {
  try {
    const projectJudgeId = Number(req.params.id);
    const before = getProjectJudge(projectJudgeId);
    if (!before) {
      return res.status(404).json(fail('项目评委不存在', 404));
    }
    const after = updateProjectJudge(projectJudgeId, req.body || {});
    writeAdminLog({
      adminId: req.admin.adminId,
      moduleName: 'project_judge',
      actionType: 'update',
      targetType: 'project_judge',
      targetId: projectJudgeId,
      beforeData: before,
      afterData: after,
      ipAddress: req.ip || ''
    });
    try {
      const { broadcastSummary } = require('../index');
      broadcastSummary(after.project_id);
    } catch (e) {}
    res.json(success(after, '保存成功'));
  } catch (err) {
    console.error('更新项目评委失败:', err);
    res.status(400).json(fail(err.message || '保存失败'));
  }
});

router.delete('/project-judges/:id', (req, res) => {
  try {
    const projectJudgeId = Number(req.params.id);
    const before = getProjectJudge(projectJudgeId);
    if (!before) {
      return res.status(404).json(fail('项目评委不存在', 404));
    }
    const after = disableProjectJudge(projectJudgeId);
    writeAdminLog({
      adminId: req.admin.adminId,
      moduleName: 'project_judge',
      actionType: 'disable',
      targetType: 'project_judge',
      targetId: projectJudgeId,
      beforeData: before,
      afterData: after,
      ipAddress: req.ip || ''
    });
    try {
      const { broadcastSummary } = require('../index');
      broadcastSummary(after.project_id);
    } catch (e) {}
    res.json(success(after, '已禁用'));
  } catch (err) {
    console.error('禁用项目评委失败:', err);
    res.status(400).json(fail(err.message || '禁用失败'));
  }
});

module.exports = router;
