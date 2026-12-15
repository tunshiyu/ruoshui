# GLM 转发函数

上善若水的 AI 断语代理。浏览器只访问这里，智谱密钥只存在服务端。

```
web/src/lib/ai.ts  ──►  代理地址 /api/glm  ──►  open.bigmodel.cn
```

> **重要限制**：CloudBase 免费体验版的云函数超时固定 **3 秒**、内存 256MB，不能修改。GLM 断语通常需要 4–6 秒以上，免费版会在 3 秒被强制中断。要真正可用，需要升级到 **个人版**（约 ¥39.9/月，活动价约 ¥19.9）并把超时改为 60 秒；不想付费请改用阿里云 FC（免费额度，60 秒）。

## 目录

| 路径 | 用途 |
|---|---|
| `lib/glm-core.cjs` | 平台无关的核心逻辑：CORS、额度、上游调用 |
| `api/glm.js` | Vercel 适配器（旧部署，国内网络不可达，仅保留回退） |
| `cloudbase/index.js` | 腾讯云 CloudBase 适配器（推荐） |
| `fc/index.js` | 阿里云函数计算 FC 适配器（备选） |
| `test/glm-core.test.mjs` | 核心与适配器冒烟测试 |

本地测试：

```bash
cd glm-proxy
npm test
```

## 方案一：腾讯云 CloudBase（推荐，默认域名国内可达）

### 1. 创建环境 / 升级套餐

- 进入腾讯云 CloudBase 控制台，创建一个环境（地域选上海或广州）。
- 记下环境 ID，例如 `ruoshui-1a2b3c`。
- **如果已经是免费体验版，先升级到个人版**；否则云函数超时固定 3 秒，AI 请求会被中断。

### 2. 创建云函数

- 云函数 → 新建函数
- 名称：`glm-proxy`
- 运行时：Node.js 20
- 代码：上传 `glm-proxy/dist/cloudbase-glm-proxy.zip`
- 入口：`index.main`（平台不允许写目录，zip 里已经把 `index.js` 放在根目录）
- 超时：60 秒（免费版不可改）
- 内存：512 MB

### 3. 配置环境变量

| 变量 | 值 |
|---|---|
| `GLM_API_KEY` | 你的智谱 API Key（只在服务端，绝不下发） |
| `GLM_MODEL` | `glm-5.3-flashx`（可选） |
| `FREE_LIMIT` | `3`（每 IP 每天，可选） |
| `GLOBAL_DAILY_CAP` | `300`（全站每天兜底上限，可选） |
| `ALLOW_ORIGINS` | `https://ruoshui.surge.sh,https://ruoshui-preview.surge.sh` |
| `REQUIRE_ORIGIN` | `1`（默认：没有 Origin 头直接拒绝，挡脚本直连） |
| `ALLOW_LOCALHOST` | `0`（本地开发时设 `1`） |
| `IP_SALT` | 长随机串（必填，用于 IP 哈希） |
| `QUOTA_SECRET` | 长随机串（必填，用于额度令牌签名） |
| `RATE_LIMIT` | `2`（每 IP 每 20 秒，可选） |
| `HEALTH_TOKEN` | 长随机串（设置后 `?health=1&token=xxx` 才做真实上游探测） |
| `DISABLE_BUILTIN` | `1` = 停用内置额度，只允许自带 Key |
| `GLM_THINKING` | GLM-5.3 系列自动使用轻量推理，其他 GLM-5 系列沿用原配置（1 请求轻量推理） |
| `KV_REST_URL` / `KV_REST_TOKEN` | 可选：Upstash 兼容 REST 存储，用于额度持久化 |

安全要点（加固版）：
- 真实 IP 只取 `X-Forwarded-For` 的**末段**（网关追加的那段），首段可伪造，不能用来换额度；
- 额度令牌是 HMAC 签名、绑定 IP 哈希与自然日，冷启动不会重置；配了 KV 才会跨实例持久化；
- `?health=1` 默认不再调用上游，避免被刷 token；
- 上游错误原文只进日志，不回前端。

### 4. 配置 HTTP 访问

- HTTP 网关 → 路由管理 → 新建
- 域名：默认域名
- 触发路径：`/api/glm`
- 关联资源：云函数 → `glm-proxy` → 版本 `$LATEST`

访问：

```bash
curl https://<env-id>.<region>.app.tcloudbase.com/api/glm
# {"remaining":3,"limit":3}
```

### 5. 前端指向新地址

```bash
cd web
VITE_AI_PROXY_URL=https://<env-id>.<region>.app.tcloudbase.com/api/glm npm run build
npm run deploy
```

也可以先在页面「引擎」设置里填代理地址，点「测试连接」验证，确认后再写进构建变量。

## 方案二：CloudBase HTTP 云函数（Web 函数，优先试这条）

事件函数在免费体验版被锁死 3 秒；HTTP 云函数按文档支持 1–7200 秒，先试它能不能改超时。

- 云函数 → 新建 → **函数类型选「HTTP 云函数 / Web 函数」**
- 代码上传 `glm-proxy/dist/http-glm-proxy.zip`（包内已带可执行的 `scf_bootstrap`）
- 启动命令留空；运行时 Node.js 16/18/20 均可
- **超时时间：能填 60 秒就填 60 秒**（免费版若仍是灰的，这条路不通，改走方案三）
- 环境变量与方案一完全相同
- HTTP 网关 → 路由 `/api/glm` → 关联这个函数

验证：

```bash
curl -H 'Origin: https://ruoshui.surge.sh' https://<新地址>/api/glm
curl -H 'Origin: https://ruoshui.surge.sh' 'https://<新地址>/api/glm?health=1'   # 返回 mode:"local"
curl -H 'Origin: https://ruoshui.surge.sh' 'https://<新地址>/api/glm?health=1&token=<HEALTH_TOKEN>'  # 真实探测
```

## 方案三：阿里云函数计算 FC（备选）

- 创建事件函数，运行时 Node.js 20，代码上传 `glm-proxy/dist/fc-glm-proxy.zip`
- 入口：`index.handler`
- 配置相同的环境变量
- 创建 HTTP 触发器，认证方式选「无需认证」，方法包含 GET / POST / OPTIONS

注意：FC 的默认域名 `*.fcapp.run` 官方标注为测试用途，且响应会带 `content-disposition: attachment`。长期使用建议绑定已备案的自定义域名。

## 验证清单

```bash
# 1. 额度
curl https://<你的地址>
# 2. 连通性（不耗额度）
curl -X POST https://<你的地址> -H 'Content-Type: application/json' -d '{"ping":true}'
# 3. 上游健康（会真实调用一次 GLM）
curl 'https://<你的地址>?health=1'
```

页面里：「引擎」→ 填代理地址 → 测试连接，应显示“代理已连通 · 剩余体验 3/3 次”。

## 已知限制

- 免费额度存在实例内存 `Map`，冷启动会重置；需要可靠计数时接 CloudBase 数据库或 Redis。
- `ALLOW_ORIGINS` 默认允许 `https://ruoshui.surge.sh`，并自动放行 localhost。
- 前端从不保存内置 Key；用户自带的 Key 只在本次请求头 `X-Glm-Key` 中透传。
