const express = require('express');
const router = express.Router();
const { adminAuthMiddleware } = require('../middleware/adminAuth');
const { success, fail } = require('../utils/response');
const { writeAdminLog } = require('../utils/adminLog');
const { getProjectDetail } = require('../services/projectService');
const {
  buildProjectSummary,
  buildProjectDetail,
  createAdjustment,
  listAdjustments,
  lockProject,
  publishProject
} = require('../services/resultService');

router.use(adminAuthMiddleware);

router.get('/:projectId/results/summary', (req, res) => {
  try {
    const projectId = Number(req.params.projectId);
    const project = getProjectDetail(projectId);
    if (!project) {
      return res.status(404).json(fail('项目不存在', 404));
    }
    res.json(success(buildProjectSummary(projectId)));
  } catch (err) {
    console.error('获取项目结果汇总失败:', err);
    res.status(400).json(fail(err.message || '获取失败'));
  }
});

router.get('/:projectId/results/detail', (req, res) => {
  try {
    const projectId = Number(req.params.projectId);
    const project = getProjectDetail(projectId);
    if (!project) {
      return res.status(404).json(fail('项目不存在', 404));
    }
    res.json(success(buildProjectDetail(projectId)));
  } catch (err) {
    console.error('获取项目结果明细失败:', err);
    res.status(400).json(fail(err.message || '获取失败'));
  }
});

router.get('/:projectId/adjustments', (req, res) => {
  try {
    const projectId = Number(req.params.projectId);
    const project = getProjectDetail(projectId);
    if (!project) {
      return res.status(404).json(fail('项目不存在', 404));
    }
    res.json(success(listAdjustments(projectId)));
  } catch (err) {
    console.error('获取修正记录失败:', err);
    res.status(400).json(fail(err.message || '获取失败'));
  }
});

router.post('/:projectId/adjustments', (req, res) => {
  try {
    const projectId = Number(req.params.projectId);
    const before = buildProjectSummary(projectId);
    const after = createAdjustment(projectId, req.body || {}, req.admin.adminId);
    const project = getProjectDetail(projectId);
    writeAdminLog({
      adminId: req.admin.adminId,
      moduleName: 'result_adjustment',
      actionType: 'create',
      targetType: 'project',
      targetId: projectId,
      beforeData: before,
      afterData: { project, adjustment: after },
      ipAddress: req.ip || ''
    });
    try {
      const { broadcastSummary } = require('../index');
      broadcastSummary(projectId);
    } catch (e) {}
    res.json(success(after, '修正已保存'));
  } catch (err) {
    console.error('保存结果修正失败:', err);
    res.status(400).json(fail(err.message || '保存失败'));
  }
});

router.post('/:projectId/results/lock', (req, res) => {
  try {
    const projectId = Number(req.params.projectId);
    const before = getProjectDetail(projectId);
    if (!before) {
      return res.status(404).json(fail('项目不存在', 404));
    }
    const after = lockProject(projectId);
    writeAdminLog({
      adminId: req.admin.adminId,
      moduleName: 'result',
      actionType: 'lock',
      targetType: 'project',
      targetId: projectId,
      beforeData: before,
      afterData: after,
      ipAddress: req.ip || ''
    });
    try {
      const { broadcastSummary } = require('../index');
      broadcastSummary(projectId);
    } catch (e) {}
    res.json(success(after, '已锁榜'));
  } catch (err) {
    console.error('锁榜失败:', err);
    res.status(400).json(fail(err.message || '锁榜失败'));
  }
});

router.post('/:projectId/results/publish', (req, res) => {
  try {
    const projectId = Number(req.params.projectId);
    const before = getProjectDetail(projectId);
    if (!before) {
      return res.status(404).json(fail('项目不存在', 404));
    }
    const after = publishProject(projectId);
    writeAdminLog({
      adminId: req.admin.adminId,
      moduleName: 'result',
      actionType: 'publish',
      targetType: 'project',
      targetId: projectId,
      beforeData: before,
      afterData: after,
      ipAddress: req.ip || ''
    });
    try {
      const { broadcastSummary } = require('../index');
      broadcastSummary(projectId);
    } catch (e) {}
    res.json(success(after, '已发布'));
  } catch (err) {
    console.error('发布结果失败:', err);
    res.status(400).json(fail(err.message || '发布失败'));
  }
});

module.exports = router;
