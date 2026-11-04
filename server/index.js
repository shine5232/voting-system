const express = require('express');
const http = require('http');
const { WebSocketServer } = require('ws');
const cors = require('cors');
const path = require('path');
const { initDatabase, getDb } = require('./db');
const { initSchema } = require('./db/schema');
const { syncProjectsStartStatus } = require('./services/projectService');

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json({ limit: '20mb' }));

// WebSocket clients
const wsClients = new Set();
const wsClientsByProject = new Map();

function broadcastSummary(projectId = null) {
  try {
    if (projectId) {
      const clients = wsClientsByProject.get(Number(projectId));
      if (!clients || clients.size === 0) return;
      const { buildProjectSummary } = require('./services/resultService');
      const data = buildProjectSummary(Number(projectId));
      const msg = JSON.stringify({ type: 'summary', projectId: Number(projectId), data });
      clients.forEach(ws => {
        if (ws.readyState === 1) {
          ws.send(msg);
        }
      });
      return;
    }

    if (wsClients.size === 0) return;
    const { buildSummary } = require('./routes/result');
    const data = buildSummary();
    const msg = JSON.stringify({ type: 'summary', data });
    wsClients.forEach(ws => {
      if (ws.readyState === 1) {
        ws.send(msg);
      }
    });
  } catch (err) {
    console.error('WebSocket 广播错误:', err);
  }
}

async function start() {
  // Initialize database
  await initDatabase();
  const db = getDb();
  initSchema(db);
  syncProjectsStartStatus();
  setInterval(() => {
    try {
      syncProjectsStartStatus();
    } catch (err) {
      console.error('自动开始项目同步失败:', err);
    }
  }, 30 * 1000);

  // API routes
  app.use('/api/auth', require('./routes/auth'));
  app.use('/api/admin/auth', require('./routes/adminAuth'));
  app.use('/api/admin/logs', require('./routes/adminLogs'));
  app.use('/api/admin/projects', require('./routes/adminProjects'));
  app.use('/api/admin/projects', require('./routes/adminRules'));
  app.use('/api/admin/projects', require('./routes/adminResults'));
  app.use('/api/admin', require('./routes/adminEntries'));
  app.use('/api/admin', require('./routes/adminJudges'));
  app.use('/api/admin', require('./routes/adminJudgeRoles'));
  app.use('/api/admin', require('./routes/adminProjectJudges'));
  app.use('/api/projects', require('./routes/projectResults'));
  app.use('/api/projects', require('./routes/evaluation'));
  app.use('/api', require('./routes/vote'));
  app.use('/api/result', require('./routes/result').router);

  // Serve static frontend (production)
  const clientDist = path.join(__dirname, '..', 'client', 'dist');
  app.use(express.static(clientDist));
  app.get('*', (req, res) => {
    if (!req.path.startsWith('/api')) {
      res.sendFile(path.join(clientDist, 'index.html'));
    }
  });

  // Create HTTP server and attach WebSocket
  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws, req) => {
    const requestUrl = new URL(req.url, `http://${req.headers.host}`);
    const projectId = Number(requestUrl.searchParams.get('projectId') || 0);

    if (projectId) {
      if (!wsClientsByProject.has(projectId)) {
        wsClientsByProject.set(projectId, new Set());
      }
      wsClientsByProject.get(projectId).add(ws);
      console.log(`WebSocket 项目 ${projectId} 连接，当前项目客户端数: ${wsClientsByProject.get(projectId).size}`);
    } else {
      wsClients.add(ws);
      console.log(`WebSocket 连接，当前客户端数: ${wsClients.size}`);
    }

    // Send initial data on connect
    try {
      if (projectId) {
        const { buildProjectSummary } = require('./services/resultService');
        const data = buildProjectSummary(projectId);
        ws.send(JSON.stringify({ type: 'summary', projectId, data }));
      } else {
        const { buildSummary } = require('./routes/result');
        const data = buildSummary();
        ws.send(JSON.stringify({ type: 'summary', data }));
      }
    } catch (err) {
      console.error('发送初始数据错误:', err);
    }

    ws.on('close', () => {
      if (projectId && wsClientsByProject.has(projectId)) {
        wsClientsByProject.get(projectId).delete(ws);
        console.log(`WebSocket 项目 ${projectId} 断开，当前项目客户端数: ${wsClientsByProject.get(projectId).size}`);
      } else {
        wsClients.delete(ws);
        console.log(`WebSocket 断开，当前客户端数: ${wsClients.size}`);
      }
    });

    ws.on('error', () => {
      if (projectId && wsClientsByProject.has(projectId)) {
        wsClientsByProject.get(projectId).delete(ws);
      } else {
        wsClients.delete(ws);
      }
    });
  });

  server.listen(PORT, () => {
    console.log(`投票系统服务器运行在 http://localhost:${PORT}`);
    console.log(`WebSocket 端点: ws://localhost:${PORT}/ws`);
  });
}

start().catch(err => {
  console.error('启动失败:', err);
  process.exit(1);
});

module.exports = { broadcastSummary };
