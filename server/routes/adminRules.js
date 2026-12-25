const express = require('express');
const router = express.Router();
const { adminAuthMiddleware } = require('../middleware/adminAuth');
const { success, fail } = require('../utils/response');
const { writeAdminLog } = require('../utils/adminLog');
const { getProjectDetail } = require('../services/projectService');
const { getRule, saveRule } = require('../services/ruleService');

router.use(adminAuthMiddleware);

router.get('/:projectId/rules', (req, res) => {
  try {
    const projectId = Number(req.params.projectId);
    const project = getProjectDetail(projectId);
    if (!project) {
      return res.status(404).json(fail('项目不存在', 404));
    }
    res.json(success(getRule(projectId)));
  } catch (err) {
    console.error('获取项目规则失败:', err);
    res.status(500).json(fail(err.message || '服务器错误'));
  }
});

router.put('/:projectId/rules', (req, res) => {
  try {
    const projectId = Number(req.params.projectId);
    const project = getProjectDetail(projectId);
    if (!project) {
      return res.status(404).json(fail('项目不存在', 404));
    }
    const before = getRule(projectId);
    const after = saveRule(projectId, req.body || {});
    writeAdminLog({
      adminId: req.admin.adminId,
      moduleName: 'rule',
      actionType: before ? 'update' : 'create',
      targetType: 'project_rule',
      targetId: after.id,
      beforeData: before,
      afterData: after,
      ipAddress: req.ip || ''
    });
    const { broadcastSummary } = require('../index');
    broadcastSummary(projectId);
    res.json(success(after, '规则已保存'));
  } catch (err) {
    console.error('保存项目规则失败:', err);
    res.status(400).json(fail(err.message || '保存失败'));
  }
});

module.exports = router;
