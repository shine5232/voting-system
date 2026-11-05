const express = require('express');
const router = express.Router();
const { adminAuthMiddleware } = require('../middleware/adminAuth');
const { success, fail } = require('../utils/response');
const { writeAdminLog } = require('../utils/adminLog');
const {
  listProjects,
  getProjectDetail,
  createProject,
  updateProject,
  deleteProject,
  changeProjectStatus,
  copyProject
} = require('../services/projectService');

router.use(adminAuthMiddleware);

router.get('/', (req, res) => {
  try {
    const data = listProjects(req.query);
    res.json(success(data));
  } catch (err) {
    console.error('获取项目列表失败:', err);
    res.status(500).json(fail(err.message || '服务器错误'));
  }
});

router.get('/:id', (req, res) => {
  try {
    const project = getProjectDetail(Number(req.params.id));
    if (!project) {
      return res.status(404).json(fail('项目不存在', 404));
    }
    res.json(success(project));
  } catch (err) {
    console.error('获取项目详情失败:', err);
    res.status(500).json(fail(err.message || '服务器错误'));
  }
});

router.post('/', (req, res) => {
  try {
    const projectId = createProject(req.body || {}, req.admin.adminId);
    const project = getProjectDetail(projectId);
    writeAdminLog({
      adminId: req.admin.adminId,
      moduleName: 'project',
      actionType: 'create',
      targetType: 'project',
      targetId: projectId,
      afterData: project,
      ipAddress: req.ip || ''
    });
    res.json(success(project, '创建成功'));
  } catch (err) {
    console.error('创建项目失败:', err);
    res.status(400).json(fail(err.message || '创建失败'));
  }
});

router.put('/:id', (req, res) => {
  try {
    const projectId = Number(req.params.id);
    const before = getProjectDetail(projectId);
    if (!before) {
      return res.status(404).json(fail('项目不存在', 404));
    }
    const after = updateProject(projectId, req.body || {});
    writeAdminLog({
      adminId: req.admin.adminId,
      moduleName: 'project',
      actionType: 'update',
      targetType: 'project',
      targetId: projectId,
      beforeData: before,
      afterData: after,
      ipAddress: req.ip || ''
    });
    res.json(success(after, '保存成功'));
  } catch (err) {
    console.error('更新项目失败:', err);
    res.status(400).json(fail(err.message || '保存失败'));
  }
});

router.delete('/:id', (req, res) => {
  try {
    const projectId = Number(req.params.id);
    const before = getProjectDetail(projectId);
    if (!before) {
      return res.status(404).json(fail('项目不存在', 404));
    }
    const deleted = deleteProject(projectId);
    writeAdminLog({
      adminId: req.admin.adminId,
      moduleName: 'project',
      actionType: 'delete',
      targetType: 'project',
      targetId: projectId,
      beforeData: before,
      afterData: deleted,
      ipAddress: req.ip || ''
    });
    res.json(success(null, '删除成功'));
  } catch (err) {
    console.error('删除项目失败:', err);
    res.status(400).json(fail(err.message || '删除失败'));
  }
});

router.put('/:id/status', (req, res) => {
  try {
    const projectId = Number(req.params.id);
    const { status } = req.body || {};
    const before = getProjectDetail(projectId);
    if (!before) {
      return res.status(404).json(fail('项目不存在', 404));
    }
    const after = changeProjectStatus(projectId, status);
    writeAdminLog({
      adminId: req.admin.adminId,
      moduleName: 'project',
      actionType: 'change_status',
      targetType: 'project',
      targetId: projectId,
      beforeData: before,
      afterData: after,
      ipAddress: req.ip || ''
    });
    res.json(success(after, '状态已更新'));
  } catch (err) {
    console.error('更新项目状态失败:', err);
    res.status(400).json(fail(err.message || '状态更新失败'));
  }
});


router.post('/:id/copy', (req, res) => {
  try {
    const projectId = Number(req.params.id);
    const before = getProjectDetail(projectId);
    if (!before) {
      return res.status(404).json(fail('项目不存在', 404));
    }
    const result = copyProject(projectId, req.body || {});
    const summary = result.summary || {};
    const copiedMessage = summary.skippedDeletedJudgeCount
      ? `已复制 ${summary.entryCount} 个作品、${summary.boundJudgeCount} 个评委绑定，跳过 ${summary.skippedDeletedJudgeCount} 个已删除评委`
      : `已复制 ${summary.entryCount} 个作品、${summary.boundJudgeCount} 个评委绑定`;
    writeAdminLog({
      adminId: req.admin.adminId,
      moduleName: 'project',
      actionType: 'copy',
      targetType: 'project',
      targetId: result.project && result.project.id ? result.project.id : 0,
      beforeData: { id: before.id, project_name: before.project_name },
      afterData: result,
      ipAddress: req.ip || ''
    });
    res.json(success(result, copiedMessage));
  } catch (err) {
    const status = err.message === '项目不存在' ? 404 : 400;
    console.error('复制项目失败:', err);
    res.status(status).json(fail(err.message || '复制失败', status));
  }
});

module.exports = router;
