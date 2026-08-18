const express = require('express');
const router = express.Router();
const { getDb } = require('../db');
const { success, fail } = require('../utils/response');
const { buildProjectDetail } = require('../services/resultService');

function buildSummary() {
  const db = getDb();
  const teams = db.prepare('SELECT id, team_name, name, project_name, entry_order, sort_order FROM teams ORDER BY CASE WHEN entry_order IS NOT NULL THEN 0 ELSE 1 END, entry_order ASC, sort_order ASC').all();

  const totalScoreRow = db.prepare('SELECT COALESCE(SUM(score), 0) as total FROM votes').get();
  const expertScoreRow = db.prepare(
    `SELECT COALESCE(SUM(v.score), 0) as total FROM votes v JOIN users u ON v.user_id = u.id WHERE u.role = 'expert'`
  ).get();
  const executiveScoreRow = db.prepare(
    `SELECT COALESCE(SUM(v.score), 0) as total FROM votes v JOIN users u ON v.user_id = u.id WHERE u.role = 'executive'`
  ).get();

  const teamScores = teams.map(team => {
    const total = db.prepare('SELECT COALESCE(SUM(score), 0) as score FROM votes WHERE team_id = ?').get(team.id).score;
    const expert = db.prepare(
      `SELECT COALESCE(SUM(v.score), 0) as score FROM votes v JOIN users u ON v.user_id = u.id WHERE v.team_id = ? AND u.role = 'expert'`
    ).get(team.id).score;
    const executive = db.prepare(
      `SELECT COALESCE(SUM(v.score), 0) as score FROM votes v JOIN users u ON v.user_id = u.id WHERE v.team_id = ? AND u.role = 'executive'`
    ).get(team.id).score;
    return {
      teamId: team.id,
      teamName: team.team_name,
      name: team.name,
      projectName: team.project_name,
      entryOrder: team.entry_order,
      totalScore: total,
      expertScore: expert,
      executiveScore: executive
    };
  });

  teamScores.sort((a, b) => b.totalScore - a.totalScore);
  teamScores.forEach((t, i) => { t.rank = i + 1; });

  // Total quota pool: sum of all judges' quotas
  const totalQuotaRow = db.prepare('SELECT COALESCE(SUM(quota), 0) as total FROM users WHERE role != \'admin\'').get();

  return {
    totalVotes: totalScoreRow.total,
    totalQuota: totalQuotaRow.total,
    expertTotal: expertScoreRow.total,
    executiveTotal: executiveScoreRow.total,
    teams: teamScores,
    updatedAt: new Date().toISOString()
  };
}

// GET /api/result/summary
router.get('/summary', (req, res) => {
  try {
    const data = buildSummary();
    res.json(success(data));
  } catch (err) {
    console.error('获取汇总错误:', err);
    res.status(500).json(fail('服务器错误'));
  }
});

// GET /api/result/vote-detail
router.get('/vote-detail', (req, res) => {
  try {
    const projectId = Number(req.query.projectId || req.query.project_id || 0);
    if (projectId) {
      return res.json(success(buildProjectDetail(projectId)));
    }

    const db = getDb();
    const judges = db.prepare('SELECT id, username, role, quota FROM users WHERE role != \'admin\' ORDER BY CASE WHEN role = \'expert\' THEN 0 ELSE 1 END, id').all();
    const teams = db.prepare('SELECT id, project_name, team_name, entry_order FROM teams ORDER BY CASE WHEN entry_order IS NOT NULL THEN 0 ELSE 1 END, entry_order ASC, id ASC').all();
    const votes = db.prepare('SELECT user_id, team_id, score FROM votes WHERE score > 0').all();

    // Build vote map: { "userId-teamId": score }
    const voteMap = {};
    for (const v of votes) {
      voteMap[`${v.user_id}-${v.team_id}`] = v.score;
    }

    // Build detail: each judge with their votes per team + used/total quota
    const detail = judges.map(judge => {
      const judgeVotes = {};
      let used = 0;
      for (const team of teams) {
        const score = voteMap[`${judge.id}-${team.id}`] || 0;
        judgeVotes[team.id] = score;
        used += score;
      }
      return {
        userId: judge.id,
        username: judge.username,
        role: judge.role,
        quota: judge.quota,
        used: used,
        votes: judgeVotes
      };
    });

    res.json(success({
      judges: detail,
      teams: teams.map(t => ({ id: t.id, projectName: t.project_name, teamName: t.team_name, entryOrder: t.entry_order }))
    }));
  } catch (err) {
    console.error('获取投票明细错误:', err);
    res.status(500).json(fail('服务器错误'));
  }
});

module.exports = { router, buildSummary };
