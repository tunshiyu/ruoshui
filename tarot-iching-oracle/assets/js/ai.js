/* AI 联网引擎 · 智谱 GLM-5.3-flashX（经自有转发函数）
 * 架构: 浏览器 → 自己的代理端点 /api/glm → 智谱开放平台
 *   · 密钥只存在函数的环境变量里, 前端不再出现任何 Key
 *   · 跨域由代理的 CORS 响应头解决, 不再受智谱接口预检缺失的限制
 *   · 内置体验额度由服务端按 IP 计数, 前端仅负责展示与提示
 */
"use strict";

/* 代理函数地址（Vercel） */
const AI_PROXY_URL = "https://glm-proxy-beta.vercel.app/api/glm";

const AI_CONFIG = {
  enabled: !!AI_PROXY_URL,
  endpoint: AI_PROXY_URL,
  apiKey: "",          /* 使用者自带的 Key(可选), 经代理转发, 不写入任何第三方 */
  timeout: 80000
};

/* 服务端返回的额度与模型信息 */
const AI_STATE = { remaining: null, limit: 3, model: "" };
const AI_MODEL_LABEL = "GLM-5.3-flashX";

function aiModelLabel() { return AI_STATE.model || AI_MODEL_LABEL; }
function usingBuiltinKey() { return !AI_CONFIG.apiKey; }

function loadAIConfig() {
  try {
    const saved = JSON.parse(localStorage.getItem("xh_ai_cfg") || "{}");
    if (typeof saved.enabled === "boolean") AI_CONFIG.enabled = saved.enabled;
    for (const k of ["endpoint", "apiKey"]) {
      if (typeof saved[k] === "string" && saved[k].trim()) AI_CONFIG[k] = saved[k].trim();
    }
    if (Number(saved.timeout) > 0) AI_CONFIG.timeout = Number(saved.timeout);
    /* 旧版本可能存过智谱直连地址; 浏览器直连必被 CORS 拦截, 这里直接作废 */
    if (/bigmodel\.cn/i.test(AI_CONFIG.endpoint)) AI_CONFIG.endpoint = "";
    /* 未配置代理地址时不允许悬空启用 */
    if (!AI_CONFIG.endpoint) AI_CONFIG.enabled = false;
  } catch (e) { /* 忽略损坏配置 */ }
}
function saveAIConfig() {
  localStorage.setItem("xh_ai_cfg", JSON.stringify({
    enabled: AI_CONFIG.enabled,
    endpoint: AI_CONFIG.endpoint,
    apiKey: AI_CONFIG.apiKey,
    timeout: AI_CONFIG.timeout
  }));
}

/* ================= 可用性 ================= */
/* off=未启用, noproxy=未配置代理, quota=内置额度耗尽 */
function aiReady() {
  if (!AI_CONFIG.enabled) return { ok: false, reason: "off" };
  if (!AI_CONFIG.endpoint) return { ok: false, reason: "noproxy" };
  if (usingBuiltinKey() && AI_STATE.remaining === 0) return { ok: false, reason: "quota" };
  return { ok: true, reason: "" };
}

/* ================= 请求(只与自己的代理通信) ================= */
async function proxyRequest(payload, timeoutMs) {
  if (!AI_CONFIG.endpoint) {
    const e = new Error("尚未配置 AI 代理地址");
    e.code = "noproxy";
    throw e;
  }
  const limit = timeoutMs || AI_CONFIG.timeout || 80000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), limit);
  try {
    const headers = { "Content-Type": "application/json" };
    if (AI_CONFIG.apiKey) headers["X-Glm-Key"] = AI_CONFIG.apiKey;
    const res = await fetch(AI_CONFIG.endpoint, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
      signal: controller.signal
    });
    const data = await res.json().catch(() => null);
    if (data && typeof data.remaining === "number") {
      AI_STATE.remaining = data.remaining;
      if (data.limit) AI_STATE.limit = data.limit;
    }
    if (data && data.model) AI_STATE.model = data.model;
    if (!res.ok) {
      const e = new Error((data && data.message) || ("代理返回 " + res.status));
      e.code = (data && data.code) || "http";
      e.status = res.status;
      throw e;
    }
    if (!data) {
      const e = new Error("代理返回内容无法解析");
      e.code = "bad_response";
      throw e;
    }
    return data;
  } catch (err) {
    if (err && err.name === "AbortError") {
      const e = new Error("请求超时（" + Math.round(limit / 1000) + "秒无响应）");
      e.code = "timeout";
      throw e;
    }
    if (err instanceof TypeError) {
      /* TypeError 可能是「网络不通」也可能是「被 CORS 拦」，用 no-cors 探一次区分 */
      const reachable = await probeReachable(AI_CONFIG.endpoint);
      const e = reachable
        ? new Error("代理拒绝了当前来源（CORS）：代理的允许来源里没有 " + location.origin)
        : new Error("无法连接 AI 代理（网络不可达）：域名被屏蔽或函数未部署");
      e.code = reachable ? "cors" : "network";
      throw e;
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

/* no-cors 探测: 只关心"连不连得上", 拿不到响应内容也没关系; 5 秒内连不上就判为不可达 */
async function probeReachable(url) {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), 5000);
  try {
    await fetch(url, { method: "GET", mode: "no-cors", cache: "no-store", signal: c.signal });
    return true;
  } catch (e) {
    return false;
  } finally {
    clearTimeout(t);
  }
}

/* 读取当前 IP 在内置额度下的剩余次数(简单请求, 不预检、不耗额度) */
async function refreshQuota() {
  if (!AI_CONFIG.endpoint) return;
  try {
    const res = await fetch(AI_CONFIG.endpoint, { method: "GET", headers: { "Accept": "application/json" } });
    const data = await res.json().catch(() => null);
    if (data && typeof data.remaining === "number") {
      AI_STATE.remaining = data.remaining;
      if (data.limit) AI_STATE.limit = data.limit;
    }
  } catch (e) { /* 静默: 拿不到额度不影响占卜 */ }
}

/* ================= 提示词在服务端, 前端只送结构化结果 ================= */
function buildBrief(d, profile, question, category) {
  const c = profile.chart;
  const mb = MBTI_PROFILES[profile.mbti] || MBTI_PROFILES.ENTP;
  return {
    所问: question,
    领域: category,
    提问者: {
      性别: profile.gender,
      星座: c.starSign + "座",
      生肖: c.zodiac,
      八字四柱: c.text.year + " " + c.text.month + " " + c.text.day + " " + c.text.hour,
      日主五行: c.dayMaster,
      身强弱: c.strengthLabel,
      喜用五行: c.favorable.join("、"),
      校正时辰: c.hourBranchName,
      所在地: c.city.name
    },
    人格类型: mb.code + "（" + mb.title + "）：" + mb.desc + "；盲点：" + mb.blind,
    三卦: d.guas.map(g => ({
      位置: g.pos,
      卦位: g.label,
      卦名: g.gua.name,
      卦辞: g.gua.guaci,
      卦意: g.gua.jian,
      卦气: g.gua.grade > 0 ? "偏吉" : g.gua.grade < 0 ? "偏滞" : "持平",
      ...(g.key === "ben" && d.hasMove
        ? { 动爻: d.cast.moving.map(i => i + 1), 动爻提示: d.mainYao ? d.mainYao.tip : "" }
        : {})
    })),
    起卦方式: d.meta.method === "coin" ? "铜钱摇卦（三枚六掷）" : "梅花时间起卦",
    本地算法判定: {
      判词: d.verdict.word,
      判词副题: d.verdict.sub,
      势: d.tide.val, 机: d.moment.val, 己: d.self.val,
      断语: d.verdict.line
    }
  };
}

/* ================= 高层接口 ================= */
async function aiInterpret(brief) {
  const data = await proxyRequest({ brief });
  const text = (data.text || "").trim();
  if (!text) {
    const e = new Error("代理未返回断语正文");
    e.code = "empty";
    throw e;
  }
  return text;
}

/* 设置面板连通性测试: ping 不消耗额度; 用短超时, 别让手机上一直转圈 */
async function aiTestConnection() {
  const d = await proxyRequest({ ping: true }, 12000);
  if (typeof d.remaining === "number" && usingBuiltinKey()) {
    return "代理已连通 · 剩余体验 " + d.remaining + "/" + (d.limit || AI_STATE.limit) + " 次";
  }
  return "代理已连通 · 使用你自己的 API Key";
}

/* 兼容保留: 阻塞式统一入口(测试与脚本用); 页面主流程走非阻塞的 aiInterpret + 回调 */
async function generateReading(profile, question, category, method, attempt, now) {
  const data = localFuse(profile, question, category, method, attempt, now);
  if (!AI_CONFIG.enabled) return { engine: "local", data, aiText: "", fallbackReason: "" };
  try {
    const aiText = await aiInterpret(buildBrief(data, profile, question, category));
    return { engine: "ai", data, aiText, fallbackReason: "" };
  } catch (err) {
    return { engine: "local-fallback", data, aiText: "", fallbackReason: err.message };
  }
}
