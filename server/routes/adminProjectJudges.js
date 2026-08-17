const express = require('express');
const router = express.Router();
const { adminAuthMiddleware } = require('../middleware/adminAuth');
const { success, fail } = require('../utils/response');
const { writeAdminLog } = require('../utils/adminLog');
const {
  listProjectJudges,
  getProjectJudge,
  bindJudge,
  updateProjectJudge,
  disableProjectJudge
} = require('../services/projectJudgeService');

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
