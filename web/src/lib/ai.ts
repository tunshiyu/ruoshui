/* AI 联网引擎 · 智谱 GLM-5.3-flashX（经自有转发函数）
 *
 * 架构：浏览器 → 自己的代理端点 → 智谱开放平台
 *   · 密钥只存在服务端环境变量里，前端不出现任何 Key
 *   · 内置体验额度由服务端按 IP 计数，前端只负责展示与提示
 *
 * 与原实现的差别：配置与额度不再挂在模块级可变对象上，改为由调用方传入/返回，
 * 这样 React 才能把它们当普通状态渲染。
 */
import { MBTI_PROFILES } from "../core/data/mbti";
import type { Category, MbtiCode, Profile, Reading } from "../core/types";

/** 默认代理地址（腾讯云 CloudBase，国内可直连）。可用 VITE_AI_PROXY_URL 覆盖。 */
const DEFAULT_AI_PROXY_URL = "https://ruoshui-d4gj4nvp306784ecd.service.tcloudbase.com/api/glm";
export const AI_PROXY_URL = (import.meta.env.VITE_AI_PROXY_URL || "").trim() || DEFAULT_AI_PROXY_URL;
export const AI_MODEL_DEFAULT = "GLM-5.3-flashX";

export interface AiConfig {
  enabled: boolean;
  endpoint: string;
  /** 使用者自带的 Key（可选），经代理转发 */
  apiKey: string;
  timeout: number;
}

export interface AiQuota {
  remaining: number | null;
  limit: number;
  model: string;
}

export type AiBlockReason = "off" | "noproxy" | "quota";

export class AiError extends Error {
  code: string;
  status?: number;

  constructor(message: string, code: string, status?: number) {
    super(message);
    this.name = "AiError";
    this.code = code;
    this.status = status;
  }
}

export const defaultAiConfig = (): AiConfig => ({
  /* 国内代理已就绪，默认使用 AI；额度用完会自动回落本地 */
  enabled: true,
  endpoint: AI_PROXY_URL,
  apiKey: "",
  timeout: 30_000,
});

export const defaultQuota = (): AiQuota => ({ remaining: null, limit: 3, model: "" });

const CFG_KEY = "xh_ai_cfg";

export function loadAiConfig(): AiConfig {
  const cfg = defaultAiConfig();
  try {
    const saved = JSON.parse(localStorage.getItem(CFG_KEY) || "{}") as Partial<AiConfig>;
    if (typeof saved.enabled === "boolean") cfg.enabled = saved.enabled;
    for (const k of ["endpoint", "apiKey"] as const) {
      const v = saved[k];
      if (typeof v === "string" && v.trim()) cfg[k] = v.trim();
    }
    if (Number(saved.timeout) > 0) cfg.timeout = Number(saved.timeout);
  } catch {
    /* 配置损坏就用默认值 */
  }
  /* 旧版本可能存过智谱直连地址；浏览器直连必被 CORS 拦截，直接作废 */
  if (/bigmodel\.cn/i.test(cfg.endpoint)) cfg.endpoint = "";
  /* 旧的 Vercel 代理国内不可达：自动迁到当前代理，并恢复默认开启 */
  if (/glm-proxy-beta\.vercel\.app/i.test(cfg.endpoint)) {
    cfg.endpoint = AI_PROXY_URL;
    cfg.enabled = true;
  }
  /* 未配置代理地址时不允许悬空启用 */
  if (!cfg.endpoint) cfg.enabled = false;
  return cfg;
}

export function saveAiConfig(cfg: AiConfig): void {
  localStorage.setItem(
    CFG_KEY,
    JSON.stringify({
      enabled: cfg.enabled,
      endpoint: cfg.endpoint,
      apiKey: cfg.apiKey,
      timeout: cfg.timeout,
    }),
  );
}

export const usingBuiltinKey = (cfg: AiConfig): boolean => !cfg.apiKey;
export const aiModelLabel = (quota: AiQuota): string => quota.model || AI_MODEL_DEFAULT;

/** 可用性：off=未启用，noproxy=未配置代理，quota=内置额度耗尽 */
export function aiReady(cfg: AiConfig, quota: AiQuota): { ok: boolean; reason: AiBlockReason | "" } {
  if (!cfg.enabled) return { ok: false, reason: "off" };
  if (!cfg.endpoint) return { ok: false, reason: "noproxy" };
  if (usingBuiltinKey(cfg) && quota.remaining === 0) return { ok: false, reason: "quota" };
  return { ok: true, reason: "" };
}

/** 由代理签发，与本次解读绑定。旧版代理没有此字段。 */
export interface FollowGrant {
  basis: Record<string, unknown>;
  signature: string;
  id: string;
}

interface ProxyEnvelope {
  followUp?: FollowGrant;
  remaining?: number;
  limit?: number;
  model?: string;
  text?: string;
  message?: string;
  code?: string;
  quotaToken?: string;
}

export interface ProxyResult {
  data: ProxyEnvelope;
  /** 服务端回报的额度，交给调用方合并进状态 */
  quota: Partial<AiQuota>;
}

async function probeReachable(url: string): Promise<boolean> {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), 5000);
  try {
    await fetch(url, { method: "GET", mode: "no-cors", cache: "no-store", signal: c.signal });
    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(t);
  }
}

/* 额度令牌：服务端 HMAC 签名，绑定 IP 与自然日；带上它，冷启动后额度不会被重置 */
const QUOTA_TOKEN_KEY = "xh_quota_token";
function readQuotaToken(): string {
  try {
    return localStorage.getItem(QUOTA_TOKEN_KEY) || "";
  } catch {
    return "";
  }
}
function saveQuotaToken(token?: string): void {
  if (!token) return;
  try {
    localStorage.setItem(QUOTA_TOKEN_KEY, token);
  } catch {
    /* 隐私模式忽略 */
  }
}

/** 请求自己的代理端点（不直连智谱） */
export async function proxyRequest(
  cfg: AiConfig,
  payload: unknown,
  timeoutMs?: number,
): Promise<ProxyResult> {
  if (!cfg.endpoint) throw new AiError("尚未配置 AI 代理地址", "noproxy");
  const limit = timeoutMs || cfg.timeout || 80_000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), limit);
  try {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (cfg.apiKey) headers["X-Glm-Key"] = cfg.apiKey;
    /* 令牌放 body，不加自定义请求头：老版本代理的预检白名单里没有它 */
    const bodyObj: Record<string, unknown> =
      payload && typeof payload === "object" ? { ...(payload as Record<string, unknown>) } : { payload };
    const quotaToken = readQuotaToken();
    if (quotaToken) bodyObj.quotaToken = quotaToken;
    const res = await fetch(cfg.endpoint, {
      method: "POST",
      headers,
      body: JSON.stringify(bodyObj),
      signal: controller.signal,
    });
    const data = (await res.json().catch(() => null)) as ProxyEnvelope | null;
    if (data?.quotaToken) saveQuotaToken(data.quotaToken);
    const quota: Partial<AiQuota> = {};
    if (data && typeof data.remaining === "number") quota.remaining = data.remaining;
    if (data?.limit) quota.limit = data.limit;
    if (data?.model) quota.model = data.model;
    if (!res.ok) {
      throw new AiError(data?.message || `代理返回 ${res.status}`, data?.code || "http", res.status);
    }
    if (!data) throw new AiError("代理返回内容无法解析", "bad_response");
    return { data, quota };
  } catch (err) {
    if (err instanceof AiError) throw err;
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new AiError(`请求超时（${Math.round(limit / 1000)}秒无响应）`, "timeout");
    }
    if (err instanceof TypeError) {
      /* TypeError 可能是「网络不通」也可能是「被 CORS 拦」，用 no-cors 探一次区分 */
      const reachable = await probeReachable(cfg.endpoint);
      throw reachable
        ? new AiError(`代理拒绝了当前来源（CORS）：代理的允许来源里没有 ${location.origin}`, "cors")
        : new AiError("无法连接 AI 代理（网络不可达）：域名被屏蔽或函数未部署", "network");
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

/** 读取当前 IP 在内置额度下的剩余次数（简单请求，不预检、不耗额度） */
export async function refreshQuota(cfg: AiConfig): Promise<Partial<AiQuota> | null> {
  if (!cfg.endpoint) return null;
  try {
    const res = await fetch(cfg.endpoint, { method: "GET", headers: { Accept: "application/json" } });
    const data = (await res.json().catch(() => null)) as ProxyEnvelope | null;
    if (!data) return null;
    const quota: Partial<AiQuota> = {};
    if (typeof data.remaining === "number") quota.remaining = data.remaining;
    if (data.limit) quota.limit = data.limit;
    if (data.model) quota.model = data.model;
    return quota;
  } catch {
    return null; /* 静默：拿不到额度不影响占卜 */
  }
}

/** 提示词在服务端，前端只送结构化结果 */
export function buildBrief(
  d: Reading,
  profile: Profile,
  gender: string,
  question: string,
  category: Category,
): Record<string, unknown> {
  const c = profile.chart;
  const mb = MBTI_PROFILES[profile.mbti] || MBTI_PROFILES.ENTP;
  return {
    所问: question,
    ...(d.guidance?.context
      ? {
          问事背景: {
            处境或心愿: d.guidance.context.situation,
            在意的事: d.guidance.context.priorities,
            补充说明: d.guidance.context.background,
          },
        }
      : {}),
    领域: category,
    提问者: {
      性别: gender,
      星座: `${c.starSign}座`,
      生肖: c.zodiac,
      八字四柱: `${c.text.year} ${c.text.month} ${c.text.day} ${c.text.hour}`,
      日主五行: c.dayMaster,
      身强弱: c.strengthLabel,
      喜用五行: c.favorable.join("、"),
      校正时辰: c.note ? `${c.hourBranchName}（出生时辰未知，暂估）` : c.hourBranchName,
      所在地: c.city.name,
    },
    人格类型: `${mb.code}（${mb.title}）：${mb.desc}；盲点：${mb.blind}`,
    三卦: d.guas.map((g) => ({
      位置: g.pos,
      卦位: g.label,
      卦名: g.gua.name,
      卦辞: g.gua.guaci,
      卦意: g.gua.jian,
      卦气: g.gua.grade > 0 ? "偏吉" : g.gua.grade < 0 ? "偏滞" : "持平",
      ...(g.key === "ben" && d.hasMove
        ? { 动爻: d.cast.moving.map((i) => i + 1), 动爻提示: d.mainYao ? d.mainYao.tip : "" }
        : {}),
    })),
    起卦方式: d.meta.method === "coin" ? "铜钱摇卦（三枚六掷）" : "梅花时间起卦",
    本地算法判定: {
      判词: d.verdict.word,
      判词副题: d.verdict.sub,
      势: d.tide.val,
      机: d.moment.val,
      己: d.self.val,
      断语: d.verdict.line,
    },
  };
}

/** 高层接口：取 AI 断语正文 */
export async function aiInterpret(
  cfg: AiConfig,
  brief: Record<string, unknown>,
): Promise<{ text: string; quota: Partial<AiQuota>; followUp?: FollowGrant }> {
  const { data, quota } = await proxyRequest(cfg, { brief, wantFollowUp: true });
  const text = (data.text || "").trim();
  if (!text) throw new AiError("代理未返回断语正文", "empty");
  return { text, quota, followUp: data.followUp };
}

export async function askFollowUp(cfg: AiConfig, grant: FollowGrant, question: string) {
  const value = question.trim();
  if (!value || value.length > 80) throw new AiError("请在 80 字内写下追问", "bad_follow");
  const { data, quota } = await proxyRequest(cfg, {
    followUp: { id: grant.id, basis: grant.basis, signature: grant.signature, question: value },
  });
  const text = data.text?.trim();
  if (!text) throw new AiError("未收到回答，请稍后重试", "empty");
  return { text, quota };
}

/** 设置面板连通性测试：ping 不消耗额度；用短超时，别让手机上一直转圈 */
export async function aiTestConnection(
  cfg: AiConfig,
  quota: AiQuota,
): Promise<{ text: string; quota: Partial<AiQuota> }> {
  const { quota: next } = await proxyRequest(cfg, { ping: true }, 12_000);
  const remaining = typeof next.remaining === "number" ? next.remaining : quota.remaining;
  const limit = next.limit || quota.limit;
  const text =
    usingBuiltinKey(cfg) && typeof remaining === "number"
      ? `代理已连通 · 剩余体验 ${remaining}/${limit} 次`
      : "代理已连通 · 使用你自己的 API Key";
  return { text, quota: next };
}

/** 用于类型收窄的辅助（mbti 下拉的取值） */
export type { MbtiCode };
