# Deepseek-local-WEB-chat

> 基于 DeepSeek 官方开源项目 [`deepseek-ai/chat-demo`](https://github.com/deepseek-ai/chat-demo) **v0.1.4** 构建。
>
> 原版是「浏览器直连 API + 本地 IndexedDB」的纯静态示例；本仓库在其源码基础上重新构建，增加了**登录鉴权、服务端共享 Key、多设备共享聊天、设备管理、主题化、首次设置向导、关于页**等能力，并做了性能优化。

## 功能

在原版（多会话、流式回复、深度思考、搜索、附件、Markdown/KaTeX/Mermaid、中英文、明暗主题、导入导出）之上新增：

- **首次设置向导**：未设置管理员密码时，首次打开自动进入设置页面（与登录页同款 UI），设置后直接登录
- **登录鉴权**：scrypt 密码 + HMAC 签名 Cookie（180 天，HttpOnly / SameSite=Lax），连续失败 5 次锁定 5 分钟
- **服务端共享 API Key**：Node 反向代理上游 API 并注入 Key，**Key 不下发浏览器**
- **支持非 DeepSeek 官方 API**：可在设置 / 管理后台配置上游 `API 地址` 与 `模型名称`，对接任何兼容 Anthropic / DeepSeek 接口的第三方或自建端点（支持 `http://` 与带路径前缀的地址）
- **共享聊天记录**：IndexedDB → 节流增量上传、按消息 id 求并集、SSE 实时广播、多设备同步、按需加载
- **设备管理**：登录设备列表（UA/IP/登录时间/最后活跃），单设备踢出 / 退出其他所有设备
- **主题**：鲸鱼蓝 / 猫娘粉 两套色板（配置化），深色模式适配，双 logo
- **关于页**：设置 →「关于」，显示版本、上游项目、技术栈与许可证

## 快速开始

需要 Node.js ≥ 18，**后端零依赖，无需 `npm install`**。

```bash
git clone https://github.com/VlisiyiV/Deepseek-local-WEB-chat.git
cd Deepseek-local-WEB-chat
node server/server.mjs --port 9780 --root ./app
```

打开 <http://127.0.0.1:9780/>。首次启动没有管理员密码，会进入**首次设置**页面。

### 参数 / 环境变量

| 参数 / 环境变量 | 默认 | 说明 |
|---|---|---|
| `--port` / `PORT` | `9781` | 监听端口 |
| `--root` | `../app` | 前端静态资源目录 |
| `--host` | 未指定 | 指定后只监听该地址；**默认同时监听 `0.0.0.0`（IPv4）与 `::`（IPv6）** |
| `DLC_DATA_DIR` | `../data` | 配置、设备、聊天数据目录 |
| `DLC_INITIAL_PASSWORD` | 无 | 可选：跳过首次设置，直接指定初始密码 |

## 持久化运行

### systemd（推荐，Linux）

1. 把项目放到固定目录，例如 `/opt/deepseek-local-chat`（`app/`、`server/` 同级）。
2. 复制仓库内示例单元并启用：

```bash
sudo cp deploy/deepseek-local-chat.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now deepseek-local-chat
```

3. 查看状态与日志：

```bash
systemctl status deepseek-local-chat
journalctl -u deepseek-local-chat -f
```

> 示例单元使用 `DynamicUser=yes` + `StateDirectory=deepseek-local-chat`，数据位于 `/var/lib/deepseek-local-chat`。
> 如放在其他路径，请同步修改单元里的 `WorkingDirectory` 与 `ExecStart`。

### 手动后台运行

```bash
nohup node server/server.mjs --port 9780 --root ./app > deepseek-local-chat.log 2>&1 &
```

### 反向代理 / HTTPS

建议放在 nginx/Caddy 之后并启用 TLS；SSE（`/api/sync/events`）需关闭代理缓冲（服务端已返回 `X-Accel-Buffering: no`）。

## 配置上游 API（非官方 / 自建端点）

登录后在 **设置 → 数据管理**，或直接访问 `/admin`：

- **API 地址**：默认 `https://api.deepseek.com`，可填任意兼容 Anthropic / DeepSeek 接口的端点，例如 `https://your-gateway.example.com` 或 `http://127.0.0.1:8080/v1`
- **模型名称（可选）**：填写后会改写请求体里的 `model` 字段；留空则沿用前端请求中的模型名

> 说明：前端使用 Anthropic 兼容的 Messages / Files 接口，因此上游需兼容该协议；纯 OpenAI-only 端点需要额外适配，不在当前实现范围内。

## 从源码构建前端

```bash
cd src
pnpm install
pnpm build          # 产物在 src/dist
cp -a dist/. ../app/   # 保留 app/brand 品牌资源
```

开发模式：`pnpm dev`（默认 <http://localhost:8090>）。

`src/rspack.config.ts` 默认把 API 前缀指向 `/api/deepseek`，由 Node 后端反代；请勿在构建产物中写死真实 Key。

## 目录结构

```
Deepseek-local-WEB-chat/
├── app/                  # 前端构建产物（含 brand/logo-blue.svg、logo-pink.svg）
├── server/               # 零依赖 Node 后端
│   ├── server.mjs        # 静态资源 / API / SSE / 上游反代
│   ├── auth.mjs          # 密码、Cookie 签名、设备会话
│   ├── config.mjs        # 数据目录、密码哈希、上游 API 配置
│   ├── store.mjs         # 会话持久化与同步
│   └── pages.mjs         # 登录页 / 首次设置页 / 管理后台
├── src/                  # 前端源码（官方 v0.1.4 + 本项目改动）
├── deploy/
│   └── deepseek-local-chat.service
├── LICENSE               # MIT
└── README.md
```

## 数据与安全

- 仓库**不含**任何 API Key、设备凭据或聊天数据；它们只在运行时数据目录生成。
- 上线前请在设置/管理中填入你自己的 API Key，并修改管理员密码。
- 建议启用 HTTPS；Cookie 已设 `HttpOnly` + `SameSite=Lax`。

## 许可证

沿用上游 [MIT](./LICENSE)（Copyright (c) 2026 DeepSeek）。本项目与 DeepSeek 官方无隶属关系，相关商标归其所有者。
