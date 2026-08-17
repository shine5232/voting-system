const express = require('express');
const router = express.Router();
const { getDb } = require('../db');
const { authMiddleware } = require('../middleware/auth');
const { success, fail } = require('../utils/response');
const { MAX_PER_PROJECT } = require('../db/schema');

// GET /api/teams
router.get('/teams', authMiddleware, (req, res) => {
  try {
    const db = getDb();
    const teams = db.prepare('SELECT id, name, project_name, entry_order, sort_order FROM teams ORDER BY CASE WHEN entry_order IS NOT NULL THEN 0 ELSE 1 END, entry_order ASC, sort_order ASC').all();
    res.json(success(teams));
  } catch (err) {
    console.error('获取队伍错误:', err);
    res.status(500).json(fail('服务器错误'));
  }
});

// GET /api/votes/my
router.get('/votes/my', authMiddleware, (req, res) => {
  try {
    const db = getDb();
    const votes = db.prepare(
      'SELECT v.team_id, v.score, t.name as team_name FROM votes v JOIN teams t ON v.team_id = t.id WHERE v.user_id = ? ORDER BY t.sort_order'
    ).all(req.user.userId);
    res.json(success(votes));
  } catch (err) {
    console.error('获取投票记录错误:', err);
    res.status(500).json(fail('服务器错误'));
  }
});

// POST /api/votes/save - Save a single vote (auto-save per change)
router.post('/votes/save', authMiddleware, (req, res) => {
  try {
    const { teamId, score } = req.body;
    const db = getDb();

    if (!teamId) {
      return res.status(400).json(fail('缺少队伍 ID'));
    }
    if (typeof score !== 'number' || score < 0) {
      return res.status(400).json(fail('票数无效'));
    }

    const team = db.prepare('SELECT id FROM teams WHERE id = ?').get(teamId);
    if (!team) {
      return res.status(400).json(fail('队伍不存在'));
    }

    // Check quota: sum of other teams' scores + new score must not exceed quota
    const user = db.prepare('SELECT quota, role FROM users WHERE id = ?').get(req.user.userId);
    if (user && user.quota < 999999) {
      // Check per-project limit
      const maxPerProject = MAX_PER_PROJECT[user.role];
      if (maxPerProject && score > maxPerProject) {
        return res.status(400).json(fail(`每个项目最多投 ${maxPerProject} 票`));
      }
      const otherScore = db.prepare(
        'SELECT COALESCE(SUM(score), 0) as total FROM votes WHERE user_id = ? AND team_id != ?'
      ).get(req.user.userId, teamId);
      if (score + otherScore.total > user.quota) {
        return res.status(400).json(fail(`超出额度，最多可分配 ${user.quota - otherScore.total} 票`));
      }
    }

    db.prepare(`
      INSERT OR REPLACE INTO votes (user_id, team_id, score, created_at, updated_at)
      VALUES (?, ?, ?, datetime('now', 'localtime'), datetime('now', 'localtime'))
    `).run(req.user.userId, teamId, score);
    db.save();

    // Broadcast to WebSocket clients
    try {
      const { broadcastSummary } = require('../index');
      broadcastSummary();
    } catch (e) {}

    res.json(success(null, '保存成功'));
  } catch (err) {
    console.error('投票保存错误:', err);
    res.status(500).json(fail('服务器错误'));
  }
});

module.exports = router;
