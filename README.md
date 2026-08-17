# 方片AI应用大赛投票系统

在线投票系统，支持评委登录、为参赛队伍分配票数、大屏实时展示投票排行。

> 评委账号由管理员预设（姓名为用户名，自动生成8位密码），不提供自助注册功能。

## 技术栈

| 层级 | 技术 | 版本 |
|------|------|------|
| 前端框架 | Vue 3 (Composition API `<script setup>`) | ^3.4 |
| UI 组件库 | Vant（按需自动导入） | ^4.8 |
| 状态管理 | Pinia | ^2.1 |
| 路由 | Vue Router (History 模式) | ^4.3 |
| HTTP 客户端 | Axios | ^1.6 |
| 构建工具 | Vite | ^5.0 |
| 后端框架 | Express | ^4.18 |
| 数据库 | SQLite (sql.js，数据文件 `server/voting.db`) | ^1.10 |
| 认证 | JWT (jsonwebtoken) | ^9.0 |
| 密码加密 | bcryptjs | ^2.4 |
| 跨域 | cors | ^2.8 |
| 并发启动 | concurrently | ^8.2 |

## 项目结构

```
voting-system/
├── package.json                    # 根配置，统一启动脚本
├── README.md
├── client/                         # 前端项目
│   ├── package.json
│   ├── vite.config.js              # Vite 配置 + 代理 + Vant 按需导入
│   ├── index.html                  # 入口 HTML
│   └── src/
│       ├── main.js                 # Vue 应用入口，挂载 Pinia + Router
│       ├── App.vue                 # 根组件（<router-view />）
│       ├── router/index.js         # 路由定义 + 导航守卫
│       ├── stores/user.js          # Pinia 用户状态
│       ├── api/
│       │   ├── request.js          # Axios 实例封装（拦截器）
│       │   ├── auth.js             # 认证 API（登录）
│       │   └── vote.js             # 投票 API（队伍/投票/汇总）
│       ├── styles/global.css       # 全局深色主题 CSS 变量 + 通用样式
│       └── views/
│           ├── Home.vue            # 首页
│           ├── Login.vue           # 登录页
│           ├── Voting.vue          # 投票页（需登录）
│           └── BigScreen.vue       # 大屏展示页
└── server/                         # 后端项目
    ├── package.json
    ├── index.js                    # Express 入口，挂载路由 + 静态文件
    ├── voting.db                   # SQLite 数据文件（运行时生成）
    ├── db/
    │   ├── index.js                # 数据库连接封装
    │   └── schema.js               # 建表 + 种子数据
    ├── routes/
    │   ├── auth.js                 # 认证路由（登录）
    │   ├── vote.js                 # 投票路由（队伍/投票/提交）
    │   └── result.js               # 结果路由（汇总排行）
    ├── middleware/
    │   └── auth.js                 # JWT 认证中间件
    └── utils/
        └── response.js             # 统一响应格式
```

## 页面路由

| 路径 | 页面 | 认证 | 说明 |
|------|------|------|------|
| `/` | Home.vue | 否 | 首页，根据登录状态显示不同入口 |
| `/login` | Login.vue | 否 | 评委登录 |
| `/voting` | Voting.vue | **是** | 投票操作页 |
| `/bigscreen` | BigScreen.vue | 否 | 大屏实时排行展示 |

## API 接口

| 方法 | 路径 | 认证 | 说明 |
|------|------|------|------|
| POST | `/api/auth/login` | 否 | 登录，返回 JWT + 用户信息 |
| GET | `/api/teams` | JWT | 获取参赛队伍列表 |
| GET | `/api/votes/my` | JWT | 获取当前用户投票记录 |
| POST | `/api/votes/save` | JWT | 保存单条投票（自动保存） |
| GET | `/api/result/summary` | 否 | 投票汇总排行数据 |

统一响应格式：

```json
{ "success": true, "message": "操作成功", "data": {} }
{ "success": false, "message": "错误信息", "code": 400 }
```

## 数据库

### users 表

| 字段 | 类型 | 说明 |
|------|------|------|
| id | INTEGER PK | 自增主键 |
| username | TEXT UNIQUE | 用户名 (2-20 字符) |
| password | TEXT | bcrypt 加密 |
| role | TEXT | `expert` / `executive` / `admin` |
| quota | INTEGER | 票数配额 |
| created_at | TEXT | 注册时间 |

### teams 表

| 字段 | 类型 | 说明 |
|------|------|------|
| id | INTEGER PK | 自增主键 |
| name | TEXT | 队伍名称 |
| sort_order | INTEGER | 排序序号 |

### votes 表

| 字段 | 类型 | 说明 |
|------|------|------|
| id | INTEGER PK | 自增主键 |
| user_id | INTEGER FK → users.id | 评委 |
| team_id | INTEGER FK → teams.id | 队伍 |
| score | INTEGER | 分配票数 (>=0) |
| created_at | TEXT | 创建时间 |
| updated_at | TEXT | 更新时间 |

唯一约束：`(user_id, team_id)`

## 业务规则

### 角色与配额

| 角色 | 创建方式 | 配额 |
|------|----------|------|
| 专家评委 (expert) | 管理员预设（姓名为用户名） | 200 票 |
| 高管评委 (executive) | 管理员预设（姓名为用户名） | 100 票 |
| 管理员 (admin) | 种子数据（admin / admin123） | 999999 票 |

> 评委账号在 `server/db/schema.js` 的 `SEED_JUDGES` 数组中配置，系统启动时自动写入数据库。

### 投票机制

- 每次修改票数自动保存，无需手动提交
- 不允许给负数票
- 前后端双重校验，不允许超出配额
- 使用防抖（500ms）减少请求频率

### 认证流程

- 登录成功签发 JWT（24h 有效期）
- 前端存入 `localStorage`，Axios 拦截器自动附加 `Authorization: Bearer <token>`
- 401 响应自动清除 token 并跳转登录页
- 路由守卫拦截需要认证的页面

### 大屏展示

- 无需登录，WebSocket 实时推送投票数据
- 支持列表/柱状图两种展示模式，每 2 分钟自动切换
- 按总分降序排列，前三名金银铜高亮

### 种子队伍（18 支）

详见 `server/db/schema.js` 中的 `TEAMS` 数组。

## 快速开始（本地开发）

```bash
# 安装所有依赖（前后端）
npm run install:all

# 开发模式（同时启动前后端）
npm run dev
# 后端 http://localhost:3000
# 前端 http://localhost:5173

# 单独启动后端
npm run dev:server

# 单独启动前端
npm run dev:client

# 构建前端生产包
cd client && npm run build
# 产出目录 client/dist/，Express 自动托管静态文件
```

本地访问地址：

| 功能 | 地址 |
|------|------|
| 投票页面 | http://localhost:5173 |
| 大屏展示 | http://localhost:5173/bigscreen |
| API 接口 | http://localhost:3000/api/* |
| WebSocket | ws://localhost:3000/ws |

## 服务器部署

### 1. 上传项目

将整个 `voting-system` 文件夹上传到服务器，如 `/www/wwwroot/voting-system`

### 2. 安装 Node.js（需 >= 18）

```bash
# 安装 nvm
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.39.7/install.sh | bash
source ~/.bashrc

# 安装 Node 22
nvm install 22
nvm alias default 22
```

宝塔面板可通过「软件商店」安装 Node 版本管理器。

### 3. 构建前端

```bash
cd /www/wwwroot/voting-system/client
npm install
npm run build
```

构建产物生成到 `client/dist/` 目录，Express 自动托管，无需额外配置。

### 4. 安装后端依赖

```bash
cd /www/wwwroot/voting-system/server
npm install
```

### 5. 使用 PM2 启动服务

```bash
# 安装 PM2
npm install -g pm2

# 启动项目（指定 Node 版本路径，根据实际路径调整）
pm2 start index.js --name voting --interpreter /root/.nvm/versions/node/v22.22.0/bin/node
pm2 save

# 设置开机自启
pm2 startup
```

常用命令：

```bash
pm2 status          # 查看状态
pm2 logs voting     # 查看日志
pm2 restart voting  # 重启
pm2 stop voting     # 停止
pm2 delete voting   # 删除
```

### 6. 宝塔面板配置（可选）

宝塔 → 网站 → Node项目 → 添加项目：

- 项目名称：voting
- 根目录：`/www/wwwroot/voting-system/server`
- 启动文件：`index.js`
- Node 版本：选择 v22

### 7. Nginx 反向代理

宝塔 → 网站 → 添加站点 → 域名填 IP 或域名 → 设置 → 反向代理：

- 目标URL：`http://127.0.0.1:3000`

在 Nginx 配置文件中确保包含 WebSocket 支持：

```nginx
server {
    listen 8090;  # 根据实际需要修改端口

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;

        # WebSocket 支持（必须配置，否则连接约60秒后断开）
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";

        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;

        # WS 长连接超时
        proxy_read_timeout 3600s;
        proxy_send_timeout 3600s;
    }
}
```

### 8. 放行端口

需要同时在两处放行端口：

1. **宝塔防火墙**：安全 → 放行对应端口（如 8090）
2. **云服务器安全组**（腾讯云/阿里云/华为云控制台）→ 添加入站规则，放行 TCP 对应端口

> 注意：宝塔防火墙和云服务器安全组是两层防火墙，两者都要放行才能访问。

### 部署后访问地址

| 功能 | 地址 |
|------|------|
| 投票页面 | http://服务器IP:端口 |
| 大屏展示 | http://服务器IP:端口/bigscreen |

### 架构说明

```
本地开发：
  localhost:5173 (Vite前端) → proxy → localhost:3000 (后端API)
  localhost:5173/ws → proxy → localhost:3000/ws

服务器生产：
  Nginx(:对外端口) → Express(:3000)
    ├── 前端静态文件（client/dist/）
    ├── API 接口（/api/*）
    └── WebSocket（/ws）
```

生产环境只需启动一个 Express 进程（端口 3000），Nginx 负责对外暴露。
Vite 的 5173 端口和 proxy 配置仅用于本地开发，生产环境不使用。

## 清空投票数据

```bash
pm2 stop voting
rm /www/wwwroot/voting-system/server/voting.db
pm2 restart voting
```

重启后会自动重建数据库并写入队伍和评委数据。

## 更新部署

当项目代码有更新时，按以下步骤同步到服务器：

### 仅后端更新

```bash
# 1. 将更新的后端文件上传到 /www/wwwroot/voting-system/server 覆盖原文件
# 2. 安装新增依赖（如有）
cd /www/wwwroot/voting-system/server
npm install
# 3. 重启服务
pm2 restart voting
```

### 仅前端更新

```bash
# 1. 将更新的前端文件上传到 /www/wwwroot/voting-system/client 覆盖原文件
# 2. 安装新增依赖（如有）
cd /www/wwwroot/voting-system/client
npm install
# 3. 重新构建
npm run build
# 不需要重启 Node 服务，构建产物自动生效
```

### 前后端都有更新

```bash
# 1. 将整个项目文件上传覆盖
# 2. 安装依赖并构建前端
cd /www/wwwroot/voting-system/client
npm install
npm run build
# 3. 安装后端依赖并重启
cd /www/wwwroot/voting-system/server
npm install
pm2 restart voting
```

> 注意：上传文件时不要覆盖 `server/voting.db` 数据库文件，否则投票数据会丢失。

## 开发规范

### 前端

- 使用 Vue 3 Composition API（`<script setup>` 语法），不使用 Options API
- 使用 Pinia 管理全局状态，不使用 Vuex
- API 调用统一封装在 `src/api/` 目录下，不直接在组件中写 Axios 调用
- 路由定义在 `src/router/index.js`，需要认证的页面设置 `meta: { requiresAuth: true }`
- 全局样式使用 CSS 变量（定义在 `src/styles/global.css`），保持深色主题一致
- Vant 组件按需自动导入，不需要手动 import

### 后端

- 路由按功能拆分到 `routes/` 目录，新功能新建路由文件并在 `index.js` 中挂载
- 所有需要认证的接口使用 `authMiddleware` 中间件
- 响应统一使用 `utils/response.js` 的 `success()` / `fail()` 方法
- 数据库操作使用 `db.prepare().get()` / `.all()` / `.run()`，写入后调用 `db.save()`
- 批量写入操作使用 `db.transaction()` 包裹

### 数据库

- 使用 sql.js（SQLite JS 实现），数据文件为 `server/voting.db`
- 表结构变更在 `server/db/schema.js` 中维护
- 每 5 秒自动保存，写入操作后也立即保存
