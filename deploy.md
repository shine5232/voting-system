# 投票系统部署文档

## 环境要求

- Node.js >= 18
- npm
- Nginx（反向代理）

## 1. 构建前端

```bash
cd client
npm install
npm run build
```

构建产物在 `client/dist/` 目录，Express 已配置静态文件托管。

## 2. 启动服务端

```bash
cd server
npm install
node index.js
```

服务监听 3000 端口，HTTP 和 WebSocket 共用同一端口。

### 使用 PM2 守护进程

```bash
npm install -g pm2
pm2 start server/index.js --name voting
pm2 save
pm2 startup    # 开机自启
```

常用命令：

```bash
pm2 status          # 查看状态
pm2 logs voting     # 查看日志
pm2 restart voting  # 重启
pm2 stop voting     # 停止
```

## 3. Nginx 反向代理配置

WebSocket 需要额外的 `Upgrade` 头配置，否则连接约 60 秒后会断开。

```nginx
server {
    listen 80;
    server_name your-domain.com;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;

        # WebSocket 支持（必须配置）
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";

        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;

        # WS 长连接超时，默认 60 秒会断开
        proxy_read_timeout 3600s;
        proxy_send_timeout 3600s;
    }
}
```

### HTTPS 配置

如果使用 HTTPS，WebSocket 对应使用 `wss://` 协议：

```nginx
server {
    listen 443 ssl;
    server_name your-domain.com;

    ssl_certificate     /path/to/cert.pem;
    ssl_certificate_key /path/to/key.pem;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;

        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";

        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;

        proxy_read_timeout 3600s;
        proxy_send_timeout 3600s;
    }
}
```

## 4. 整体架构

```
互联网
   │
   ▼
 Nginx (:80/:443)
   │
   ├─ HTTP ──→ Express (:3000) ──→ SQLite
   └─ WS  ──→ WebSocketServer (:3000)
                   ▲
                   │ 投票写入后主动推送
             POST /votes/save
```
