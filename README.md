# Deepseek-local-WEB-chat

> **基于 DeepSeek 官方开源项目 [`deepseek-ai/chat-demo`](https://github.com/deepseek-ai/chat-demo) v0.1.4 的静态聊天前端改造而来。**
>
> 原版只提供「浏览器直连 DeepSeek API + 本地 IndexedDB」的静态示例；本仓库在其源码基础上重新构建，增加了**登录鉴权、服务端共享 Key、多人共享聊天记录、设备管理、主题化**等能力，并做了性能优化。

## 功能

- **登录鉴权**：scrypt 密码 + HMAC 签名 Cookie（180 天，HttpOnly / SameSite=Lax），连续失败 5 次锁定 5 分钟
- **服务端共享 API Key**：Node 反向代理 `api.deepseek.com` 并注入 Key，**Key 不下发浏览器**
- **共享聊天记录**：IndexedDB → 节流增量上传、按消息 id 求并集、SSE 实时广播、多设备同步
- **设备管理**：登录设备列表（UA/IP/登录时间/最后活跃），单设备踢出 / 退出其他所有设备
- **按需加载**：会话摘要与正文分离，避免一次拉取全部历史
- **主题**：鲸鱼蓝 / 猫娘粉 两套色板（配置化），深色模式适配，双 logo
- **设置**：默认隐藏思考过程、修改管理员密码、清空共享记录、管理共享 Key

## 目录结构

```
Deepseek-local-WEB-chat/
├── app/                 # 前端构建产物（含 brand logo，可直接部署）
├── server/              # 零依赖 Node 后端
│   ├── server.mjs       # HTTP 服务 / 静态资源 / API / SSE
│   ├── auth.mjs         # 密码、Cookie 签名、登录限流
│   ├── config.mjs       # 数据目录与配置
│   ├── store.mjs        # 会话/设备持久化
│   └── pages.mjs        # 登录页与错误页
├── src/                 # 前端源码（官方 v0.1.4 + 本项目改动）
│   ├── src/             # React 源码
│   ├── public/          # 静态资源 / brand
│   ├── rspack.config.ts # 构建配置
│   └── package.json
├── deploy/
│   └── deepseek-local-chat.service  # systemd 单元示例
└── LICENSE              # MIT
```

## 快速开始

需要 Node.js ≥ 18，**无需安装任何 npm 依赖**（后端零依赖）。

```bash
node server/server.mjs --port 9780 --root ./app
```

浏览器打开 <http://127.0.0.1:9780/>。

首次启动会在数据目录生成 `initial-password.txt`（初始管理员密码），登录后可在设置中修改。
数据目录默认 `../data`，可用环境变量 `DLC_DATA_DIR` 指定。

| 参数 / 环境变量 | 默认 | 说明 |
|---|---|---|
| `--port` / `PORT` | `9781` | 监听端口 |
| `--root` | `../app` | 前端静态资源目录 |
| `--host` | 未指定 | 指定后只监听该地址；默认双栈 |
| `DLC_DATA_DIR` | `../data` | 配置、设备、聊天数据目录 |
| `DLC_INITIAL_PASSWORD` | 随机 | 初始密码（可选） |

## 从源码构建前端

```bash
cd src
pnpm install
pnpm build          # 产物在 src/dist
# 将 src/dist/* 覆盖到 app/ ，并按需保留 app/brand
```

## 安全 / 使用须知

- 仓库**不包含**任何 API Key、设备凭据、聊天数据；这些都在运行时数据目录中生成。
- 上线前请在设置/管理中填入你自己的 DeepSeek API Key。
- 建议置于反向代理之后并启用 HTTPS（Cookie 已设 HttpOnly / SameSite=Lax）。

## 许可证

沿用上游 MIT 许可证，见 [`LICENSE`](./LICENSE)。本项目与 DeepSeek 官方无隶属关系，相关商标归其所有者。
