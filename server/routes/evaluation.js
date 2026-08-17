const express = require('express');
const router = express.Router();
const { authMiddleware } = require('../middleware/auth');
const { success, fail } = require('../utils/response');
const {
  resolveJudgeId,
  listAvailableProjects,
  getProjectInfo,
  getProjectEntries,
  getMyEvaluation,
  saveEvaluation
} = require('../services/evaluationService');

function requireJudge(req, res) {
  const judgeId = resolveJudgeId(req.user);
  if (!judgeId) {
    res.status(403).json(fail('当前账号不是评委账号', 403));
    return null;
  }
  return judgeId;
}

router.use(authMiddleware);

router.get('/my', (req, res) => {
  try {
    const judgeId = requireJudge(req, res);
    if (!judgeId) return;
    res.json(success(listAvailableProjects(judgeId)));
  } catch (err) {
    console.error('获取可参与项目失败:', err);
    res.status(400).json(fail(err.message || '获取失败'));
  }
});

router.get('/:projectId/info', (req, res) => {
  try {
    const judgeId = requireJudge(req, res);
    if (!judgeId) return;
    res.json(success(getProjectInfo(Number(req.params.projectId), judgeId)));
  } catch (err) {
    console.error('获取项目信息失败:', err);
    res.status(400).json(fail(err.message || '获取失败'));
  }
});

router.get('/:projectId/entries', (req, res) => {
  try {
    const judgeId = requireJudge(req, res);
    if (!judgeId) return;
    res.json(success(getProjectEntries(Number(req.params.projectId), judgeId)));
  } catch (err) {
    console.error('获取项目作品失败:', err);
    res.status(400).json(fail(err.message || '获取失败'));
  }
});

router.get('/:projectId/my-evaluation', (req, res) => {
  try {
    const judgeId = requireJudge(req, res);
    if (!judgeId) return;
    res.json(success(getMyEvaluation(Number(req.params.projectId), judgeId)));
  } catch (err) {
    console.error('获取我的评价失败:', err);
    res.status(400).json(fail(err.message || '获取失败'));
  }
});

router.post('/:projectId/evaluation/save', (req, res) => {
  try {
    const judgeId = requireJudge(req, res);
    if (!judgeId) return;
    const data = saveEvaluation(Number(req.params.projectId), judgeId, req.body || {});
    try {
      const { broadcastSummary } = require('../index');
      broadcastSummary(Number(req.params.projectId));
    } catch (e) {}
    res.json(success(data, '保存成功'));
  } catch (err) {
    console.error('保存评价失败:', err);
    res.status(400).json(fail(err.message || '保存失败'));
  }
});

module.exports = router;
