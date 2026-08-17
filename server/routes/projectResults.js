const express = require('express');
const router = express.Router();
const { success, fail } = require('../utils/response');
const { buildProjectSummary } = require('../services/resultService');

router.get('/:projectId/results/summary', (req, res) => {
  try {
    res.json(success(buildProjectSummary(Number(req.params.projectId))));
  } catch (err) {
    console.error('获取项目公开汇总失败:', err);
    res.status(400).json(fail(err.message || '获取失败'));
  }
});

module.exports = router;
