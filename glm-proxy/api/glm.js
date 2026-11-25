/* 上善若水 · GLM 转发函数（Vercel Node Function）
 *
 * 路由：POST /api/glm   body: { brief } | { ping: true }  → { text, remaining, limit, model }
 *       GET  /api/glm                                   → { remaining, limit }
 *       OPTIONS /api/glm                                → CORS 预检
 *
 * 设计要点：
 *   1. GLM_API_KEY 只存在服务端环境变量，浏览器永远拿不到；
 *   2. 浏览器只与本函数通信，跨域由本函数的 CORS 头解决，不受智谱预检缺失影响；
 *   3. 内置体验额度按 IP 计数（默认 3 次），用尽返回 429；用户自带 Key 走 x-glm-key，不占额度。
 *
 * 环境变量（在 Vercel 项目设置或 vercel env add 中配置）：
 *   GLM_API_KEY     必填 · 智谱开放平台密钥
 *   GLM_MODEL       选填 · 默认 glm-5.3-flashx
 *   FREE_LIMIT      选填 · 默认 3
 *   ALLOW_ORIGINS   选填 · 逗号分隔，默认 https://ruoshui.surge.sh,http://localhost:3000
 *   IP_SALT         选填 · IP 哈希盐
 */

const UPSTREAM = "https://open.bigmodel.cn/api/paas/v4/chat/completions";
const MODEL = process.env.GLM_MODEL || "glm-5.3-flashx";
const FREE_LIMIT = Number(process.env.FREE_LIMIT || 3);
const IP_SALT = process.env.IP_SALT || "ruoshui-glm";
const TIMEOUT_MS = 55000;
const MAX_BRIEF = 12 * 1024;

const ALLOW_ORIGINS = (process.env.ALLOW_ORIGINS || "https://ruoshui.surge.sh,http://localhost:3000")
  .split(",").map(s => s.trim()).filter(Boolean);

const SYSTEM_PROMPT = [
  "你是「上善若水·象数推理台」的AI解读引擎，融合易经卦象、命盘与MBTI人格视角撰写占卜断语。",
  "用户已完成起卦，全部既定结果见用户消息中的JSON；你不得更换或推翻其中的卦与爻，只做解读。",
  "输出要求：",
  "1. 简体中文，纯文本，恰好四段，每段依次以【总断】【卦象】【人格】【行动】开头；",
  "2. 全文520至760字，语气克制、具体、有洞察力，不堆砌玄学套话；",
  "3. 【总断】回应所问并给出整体趋势判断；【卦象】依次解读本卦、互卦与之卦，点明动爻含义（若无动爻则论静守）；【人格】结合人格类型、盲点与该议题的透镜，分析提问者的行为倾向；【行动】给出至多3条可执行建议，以句号分隔；",
  "4. 解读需自然融入提问者的人格画像与盲点、星座、生肖、八字日主强弱与所在城市等命盘背景信息；",
  "5. 本内容属民俗文化娱乐演绎：不做宿命论式绝对断言，不输出医疗、法律、投资收益类承诺；",
  "6. 不要使用任何markdown符号、星号、井号或代码块。"
].join("\n");

/* ================= CORS ================= */
function setCors(res, origin) {
  if (origin) res.setHeader("Access-Control-Allow-Origin", origin);
  else if (ALLOW_ORIGINS[0] && ALLOW_ORIGINS[0] !== "*") res.setHeader("Access-Control-Allow-Origin", ALLOW_ORIGINS[0]);
  res.setHeader("Vary", "Origin");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-Glm-Key");
  res.setHeader("Access-Control-Max-Age", "86400");
  res.setHeader("Cache-Control", "no-store");
}
function isAllowed(origin) {
  if (!origin) return true;
  if (ALLOW_ORIGINS.includes("*") || ALLOW_ORIGINS.includes(origin)) return true;
  /* 本地调试：file:// 直接打开时浏览器给的 Origin 是字面量 "null" */
  if (origin === "null") return true;
  if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return true;
  return false;
}
function send(res, status, data) {
  res.status(status).setHeader("Content-Type", "application/json; charset=utf-8");
  res.send(JSON.stringify(data));
}

/* ================= 额度（实例内存，冷启动重置） ================= */
const mem = new Map();
function clientIp(req) {
  const fwd = req.headers["x-forwarded-for"] || "";
  const ip = (String(fwd).split(",")[0] || req.headers["x-real-ip"] || "anonymous").trim();
  return ip;
}
async function ipId(req) {
  const data = new TextEncoder().encode(IP_SALT + "|" + clientIp(req));
  const buf = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(buf)).slice(0, 12).map(b => b.toString(16).padStart(2, "0")).join("");
}
function readUsed(id) { return mem.get(id) || 0; }
function bumpUsed(id, n) { mem.set(id, n + 1); }

/* ================= 上游 ================= */
function aiPayload(messages) {
  const body = { model: MODEL, messages, max_tokens: 4000 };
  if (/^glm-5(\.|$)/i.test(MODEL)) {
    body.thinking = { type: "enabled" };
    body.reasoning_effort = "low";
  }
  return body;
}
function extractContent(data) {
  const msg = data && data.choices && data.choices[0] && data.choices[0].message;
  const text = (msg && msg.content) || "";
  return typeof text === "string" ? text.replace(/<think>[\s\S]*?<\/think>/gi, "").trim() : "";
}
function extractError(data) {
  if (data && data.error) return [data.error.code, data.error.message].filter(Boolean).join("：");
  return (data && (data.msg || data.message)) || "";
}

/* ================= 健康检查（GET /api/glm?health=1） ================= */
async function health(res) {
  if (!process.env.GLM_API_KEY) {
    return send(res, 200, { ok: false, code: "nokey", message: "服务端未配置 GLM_API_KEY" });
  }
  const t0 = Date.now();
  try {
    const r = await fetch(UPSTREAM, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": "Bearer " + process.env.GLM_API_KEY },
      body: JSON.stringify(aiPayload([{ role: "user", content: "ping" }])),
      signal: AbortSignal.timeout(25000)
    });
    const d = await r.json().catch(() => null);
    const out = {
      ok: r.ok, status: r.status, ms: Date.now() - t0, model: MODEL,
      usage: (d && d.usage) || null,
      error: r.ok ? null : (extractError(d) || "HTTP " + r.status)
    };
    console.log("[health]", JSON.stringify(out));
    return send(res, 200, out);
  } catch (e) {
    const out = { ok: false, ms: Date.now() - t0, model: MODEL, error: String((e && e.name) || e) };
    console.log("[health]", JSON.stringify(out));
    return send(res, 200, out);
  }
}

/* ================= 入口 ================= */
export default async function handler(req, res) {
  const origin = req.headers.origin;
  if (!isAllowed(origin)) return send(res, 403, { code: "forbidden", message: "来源不被允许" });
  setCors(res, origin);

  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST" && req.method !== "GET") {
    res.setHeader("Allow", "GET, POST, OPTIONS");
    return send(res, 405, { code: "method_not_allowed", message: "仅支持 POST 与 GET" });
  }

  const id = await ipId(req);
  const used = readUsed(id);

  if (req.method === "GET") {
    const q = new URL(req.url || "/", "http://localhost").searchParams;
    if (q.get("health") === "1") return health(res);
    return send(res, 200, { remaining: Math.max(0, FREE_LIMIT - used), limit: FREE_LIMIT });
  }

  let body = req.body;
  if (typeof body === "string") {
    try { body = JSON.parse(body); } catch (e) { body = null; }
  }
  if (!body || typeof body !== "object") return send(res, 400, { code: "bad_json", message: "请求体不是合法 JSON" });

  const userKey = String(req.headers["x-glm-key"] || "").trim();
  const key = userKey || process.env.GLM_API_KEY;
  if (!key) return send(res, 500, { code: "nokey", message: "服务端未配置 GLM_API_KEY" });

  if (body.ping) {
    return send(res, 200, { ok: true, remaining: Math.max(0, FREE_LIMIT - used), limit: FREE_LIMIT });
  }

  const brief = body.brief;
  if (!brief || typeof brief !== "object") return send(res, 400, { code: "bad_request", message: "缺少 brief" });
  const briefText = JSON.stringify(brief, null, 1);
  if (briefText.length > MAX_BRIEF) return send(res, 413, { code: "too_large", message: "brief 过大" });

  if (!userKey && used >= FREE_LIMIT) {
    return send(res, 429, { code: "quota", message: "内置体验额度已用完，请使用自己的 API Key", remaining: 0, limit: FREE_LIMIT });
  }

  let upstream;
  try {
    upstream = await fetch(UPSTREAM, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": "Bearer " + key },
      body: JSON.stringify(aiPayload([
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: briefText }
      ])),
      signal: AbortSignal.timeout(TIMEOUT_MS)
    });
  } catch (e) {
    const timedOut = e && (e.name === "TimeoutError" || e.name === "AbortError");
    return send(res, 502, { code: "upstream", message: timedOut ? "上游超时，请重试" : "上游网络不可达" });
  }

  const data = await upstream.json().catch(() => null);
  if (!upstream.ok) {
    return send(res, 502, { code: "upstream", message: extractError(data) || ("HTTP " + upstream.status) });
  }
  const text = extractContent(data);
  if (!text) return send(res, 502, { code: "empty", message: "上游未返回正文（可能被截断），请重试" });

  if (!userKey) bumpUsed(id, used);
  const remaining = userKey ? null : Math.max(0, FREE_LIMIT - (used + 1));
  return send(res, 200, { text, remaining, limit: FREE_LIMIT, model: MODEL });
}
