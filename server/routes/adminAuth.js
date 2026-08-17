const express = require('express');
const bcrypt = require('bcryptjs');
const router = express.Router();
const { getDb } = require('../db');
const { generateAdminToken } = require('../middleware/adminAuth');
const { success, fail } = require('../utils/response');

router.post('/login', (req, res) => {
  try {
    const { username, password } = req.body;
    const db = getDb();

    if (!username || !password) {
      return res.status(400).json(fail('用户名和密码不能为空'));
    }

    const admin = db.prepare('SELECT * FROM users WHERE username = ? AND role = \'admin\'').get(username);
    if (!admin) {
      return res.status(400).json(fail('用户名或密码错误'));
    }

    const valid = bcrypt.compareSync(password, admin.password);
    if (!valid) {
      return res.status(400).json(fail('用户名或密码错误'));
    }

    const token = generateAdminToken({
      adminId: admin.id,
      username: admin.username,
      role: 'admin'
    });

    const adminData = {
      id: admin.id,
      username: admin.username,
      realName: '系统管理员',
      status: 'active'
    };

    res.json(success({ token, admin: adminData }, '登录成功'));
  } catch (err) {
    console.error('后台登录错误:', err);
    res.status(500).json(fail('服务器错误'));
  }
});

router.post('/logout', (req, res) => {
  res.json(success(null, '退出成功'));
});

module.exports = router;
