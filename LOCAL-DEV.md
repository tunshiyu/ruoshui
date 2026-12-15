# 本地开发与部署

给新机器 / 其他 AI 编码工具（Codex 等）的上手说明。仓库：GitHub `tunshiyu/ruoshui`。

## 仓库结构

```
web/                    前端（Vite + React + three.js）
  src/lib/ai.ts         AI 代理地址与请求逻辑
  src/core/             起卦引擎、梅花/六爻算法
  public/music/         背景音乐（约 10MB）
  scripts/deploy.sh     surge.sh 发布脚本
glm-proxy/              Node 代理（零依赖）
  lib/glm-core.cjs      核心逻辑：鉴权、额度、限流、上游调用
  http/                 HTTP 云函数适配器（server.js + scf_bootstrap，监听 9000）
  cloudbase/  fc/       事件函数适配器
  scripts/build-functions.mjs   打包三种平台的 zip
  test/                 安全回归测试
tarot-iching-oracle/    旧版静态站（deploy.sh 支持回滚到它）
```

## 首次拉取

```bash
git clone https://github.com/tunshiyu/ruoshui.git && cd ruoshui
cd web && npm install && cd ..        # 前端依赖（three、vite、vitest 等）
# glm-proxy 零依赖，不需要 install
```

## 密钥清单（仓库里没有，必须单独带过来）

| 名称 | 位置 | 用途 |
|---|---|---|
| `GLM_API_KEY` | CloudBase 云函数环境变量 | 智谱 API Key，**只放服务端，绝不下发前端** |
| `IP_SALT` / `QUOTA_SECRET` | CloudBase 云函数环境变量 | IP 哈希、额度令牌签名。线上必须显式设置，否则退化成代码里的弱默认值 |
| 其余代理变量 | CloudBase 云函数环境变量 | 见 `glm-proxy/.env.example` |
| `.surge-token` | 仓库根目录本地文件（已 gitignore） | surge.sh 发布凭据。换机器时重新放一份 |

把云函数控制台里的变量抄到 `glm-proxy/.env`（已 gitignore），模板见 `glm-proxy/.env.example`。
`.env`、`.env.local`、`.surge-token` 都不允许提交。

## 本地开发

前端：

```bash
cd web && npm run dev        # http://localhost:5173
```

代理（另开一个终端）：

```bash
cd glm-proxy
GLM_API_KEY=<智谱Key> \
IP_SALT=dev-salt QUOTA_SECRET=dev-secret \
ALLOW_ORIGINS=http://localhost:5173 ALLOW_LOCALHOST=1 \
node http/server.js          # 监听 9000，任意路径都可用，例如 /api/glm
```

联调时让前端指向本地代理：`web/.env.local` 写 `VITE_AI_PROXY_URL=http://127.0.0.1:9000/api/glm`。
不写则使用 `src/lib/ai.ts` 里的 CloudBase 默认地址。

## 检查

```bash
cd web && npm run typecheck && npm run lint && npm test && npm run build
cd glm-proxy && npm test      # 代理回归测试（伪造 XFF、令牌绑定 IP、限流、brief 校验等）
```

## 部署

前端（surge.sh）：

```bash
cd web
SURGE_TOKEN="$(cat ../.surge-token)" npm run release                              # 生产 ruoshui.surge.sh
SURGE_TOKEN="$(cat ../.surge-token)" SURGE_DOMAIN=ruoshui-preview.surge.sh npm run release   # 预览
```

`deploy.sh` 会校验 `dist` 是否比源码旧，过期会拒绝发布；`DRY_RUN=1` 可只打包不上传。

代理（CloudBase HTTP 云函数）：

```bash
cd glm-proxy && npm run build:functions     # 产出 dist/http-glm-proxy.zip
```

更新现有 CloudBase 函数时，先确认 `/api/glm` 绑定的函数及版本，保留原函数类型、访问路径和环境变量。直接上传 `http-glm-proxy.zip`，不要再套一层目录。包根目录包含可执行的 `scf_bootstrap`（HTTP 模式启动 `server.js`，监听 9000）和 `index.js`（兼容 `index.main` 事件入口）。如果控制台提示 `filename not matched: index.js`，请核对上传包根目录和原有入口配置。
也可改用 CloudBase CLI（`npm i -g @cloudbase/cli`，`tcb login`）；手动上传是已验证的路径。

## 注意事项

- 代理改动**必须重新上传 zip 才生效**，只发布前端不会带上代理的改动。
- 云函数上跑的是上传时的版本，仓库里的源码可能更新但尚未上传——不一致时以仓库为准重新上传。
- 前端默认代理地址硬编码在 `web/src/lib/ai.ts` 的 `DEFAULT_AI_PROXY_URL`，换地址要改它或设 `VITE_AI_PROXY_URL`。
- `web/public/music/` 约 10MB，仓库体积主要来自这里。
- 用户数据（档案、卦档）存在浏览器 localStorage，不在仓库也不在云端，换机器不会同步。

## 再问一言与回观

1. 先升级 CloudBase HTTP 云函数，沿用原环境变量和入口。旧前端仍可正常解读。新前端连旧代理时，能正常解读和回观，但不会显示追问入口。
2. 用新版前端生成一条新的 AI 解读，验证原卦追问、刷新后回读和卦档，再发布前端。旧卦档没有追问凭证，可以直接写回观。
3. 每份新解读附带一次追问凭证。内置额度下成功追问另计 1 次，自带 Key 沿用原规则。追问最多 80 字，提交已签名的原卦摘要、原解读摘录和追问，沿用原卦的命盘摘要。回观手记不发给 AI，也不写入分享链接。
4. 客户端保存已完成的追问。代理默认只在同一运行实例内防重复，实例重启会丢失记录。配置 `KV_REST_URL` 与 `KV_REST_TOKEN` 后可跨实例锁定同一凭证，处理中锁定 120 秒，成功后记录保留 90 天，失败后释放。此期限是防重记录的保留时间。
5. 回观按本地日期在卦档提醒，站外无推送。普通卦档保留最近 30 条，已约定或已写回观的记录额外保留。卦档与手记只保存在当前浏览器，清除站点数据会一并删除。
