const express = require('express');
const bcrypt = require('bcryptjs');
const router = express.Router();
const { getDb } = require('../db');
const { generateToken } = require('../middleware/auth');
const { success, fail } = require('../utils/response');

// POST /api/auth/login
router.post('/login', (req, res) => {
  try {
    const username = String(req.body?.username || '').trim();
    const password = String(req.body?.password || '').trim();
    const db = getDb();

    if (!username || !password) {
      return res.status(400).json(fail('用户名和密码不能为空'));
    }

    const judge = db.prepare(`
      SELECT *
      FROM judges
      WHERE username = ? AND status = 'active' AND deleted_at IS NULL
    `).get(username);
    if (!judge) {
      return res.status(400).json(fail('用户名或密码错误'));
    }

    const validJudge = bcrypt.compareSync(password, judge.password_hash);
    if (!validJudge) {
      return res.status(400).json(fail('用户名或密码错误'));
    }

    const token = generateToken({ judgeId: judge.id, accountType: 'judge' });
    const userData = {
      id: judge.id,
      username: judge.username,
      realName: judge.real_name,
      role: 'judge',
      quota: 0,
      accountType: 'judge'
    };

    res.json(success({ token, user: userData }, '登录成功'));
  } catch (err) {
    console.error('登录错误:', err);
    res.status(500).json(fail('服务器错误'));
  }
});

// POST /api/auth/reset-password（临时接口，修复后删除）
router.post('/reset-password', (req, res) => {
  try {
    const { username, newPassword } = req.body;
    if (!username || !newPassword) {
      return res.status(400).json(fail('参数不完整'));
    }
    const db = getDb();
    const user = db.prepare('SELECT id FROM users WHERE username = ?').get(username);
    if (!user) {
      return res.status(404).json(fail('用户不存在'));
    }
    const hash = bcrypt.hashSync(newPassword, 10);
    db.prepare('UPDATE users SET password = ? WHERE username = ?').run(hash, username);
    db.save();
    const valid = bcrypt.compareSync(newPassword, hash);
    console.log(`密码已重置: ${username}, 验证: ${valid}`);
    res.json(success({ username, verified: valid }, '密码重置成功'));
  } catch (err) {
    console.error('重置密码错误:', err);
    res.status(500).json(fail('服务器错误'));
  }
});

module.exports = router;
