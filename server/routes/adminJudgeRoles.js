const express = require('express');
const router = express.Router();
const { adminAuthMiddleware } = require('../middleware/adminAuth');
const { success, fail } = require('../utils/response');
const { writeAdminLog } = require('../utils/adminLog');
const {
  listJudgeRoles,
  getJudgeRole,
  createJudgeRole,
  updateJudgeRole,
  deleteJudgeRole
} = require('../services/judgeRoleService');

router.use(adminAuthMiddleware);

router.get('/judge-roles', (req, res) => {
  try {
    res.json(success(listJudgeRoles(req.query)));
  } catch (err) {
    console.error('获取评委角色失败:', err);
    res.status(400).json(fail(err.message || '获取失败'));
  }
});

router.post('/judge-roles', (req, res) => {
  try {
    const role = createJudgeRole(req.body || {});
    writeAdminLog({
      adminId: req.admin.adminId,
      moduleName: 'judge_role',
      actionType: 'create',
      targetType: 'judge_role',
      targetId: role.id,
      afterData: role,
      ipAddress: req.ip || ''
    });
    res.json(success(role, '创建成功'));
  } catch (err) {
    console.error('创建评委角色失败:', err);
    res.status(400).json(fail(err.message || '创建失败'));
  }
});

router.put('/judge-roles/:id', (req, res) => {
  try {
    const roleId = Number(req.params.id);
    const before = getJudgeRole(roleId);
    if (!before || before.deleted_at) {
      return res.status(404).json(fail('评委角色不存在', 404));
    }
    const after = updateJudgeRole(roleId, req.body || {});
    writeAdminLog({
      adminId: req.admin.adminId,
      moduleName: 'judge_role',
      actionType: 'update',
      targetType: 'judge_role',
      targetId: roleId,
      beforeData: before,
      afterData: after,
      ipAddress: req.ip || ''
    });
    res.json(success(after, '保存成功'));
  } catch (err) {
    console.error('更新评委角色失败:', err);
    res.status(400).json(fail(err.message || '保存失败'));
  }
});

router.delete('/judge-roles/:id', (req, res) => {
  try {
    const roleId = Number(req.params.id);
    const before = getJudgeRole(roleId);
    if (!before || before.deleted_at) {
      return res.status(404).json(fail('评委角色不存在', 404));
    }
    const after = deleteJudgeRole(roleId);
    writeAdminLog({
      adminId: req.admin.adminId,
      moduleName: 'judge_role',
      actionType: 'delete',
      targetType: 'judge_role',
      targetId: roleId,
      beforeData: before,
      afterData: after,
      ipAddress: req.ip || ''
    });
    res.json(success(null, '删除成功'));
  } catch (err) {
    console.error('删除评委角色失败:', err);
    res.status(400).json(fail(err.message || '删除失败'));
  }
});

module.exports = router;
