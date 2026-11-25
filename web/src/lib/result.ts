/* 一次起课的结果包装 + 引擎文案 */
import type { Reading } from "../core/types";
import { type AiConfig, type AiQuota, aiModelLabel, usingBuiltinKey } from "./ai";

export type EngineKind = "ai" | "ai-pending" | "quota" | "noproxy" | "local-fallback" | "local";

export interface ResultState {
  data: Reading;
  engine: EngineKind;
  aiText: string;
  fallbackReason: string;
  ms: number;
  histId?: number;
}

export function engineTagText(r: ResultState, quota: AiQuota): string {
  switch (r.engine) {
    case "ai":
      return `AI联网 · ${aiModelLabel(quota)}${r.ms ? ` · ${(r.ms / 1000).toFixed(1)}s` : ""}`;
    case "ai-pending":
      return "AI联网 · 推演中";
    case "quota":
      return "本地规则引擎 · AI额度已用完";
    case "noproxy":
      return "本地规则引擎 · AI未配置";
    case "local-fallback":
      return "本地引擎（AI回落）";
    default:
      return "本地规则引擎";
  }
}

export interface QuotaBadge {
  text: string;
}

export function quotaBadgeText(cfg: AiConfig, quota: AiQuota): QuotaBadge {
  if (!usingBuiltinKey(cfg)) return { text: "自有 Key" };
  if (quota.remaining === null) return { text: "内置体验" };
  return { text: `体验额度 ${quota.remaining}/${quota.limit}` };
}

/** 顶栏「引擎」按钮文案 */
export function engineButtonLabel(cfg: AiConfig, quota: AiQuota): string {
  if (!cfg.enabled) return "引擎 · 本地算法";
  if (!cfg.endpoint) return "引擎 · AI未配置";
  if (usingBuiltinKey(cfg) && quota.remaining === 0) return "引擎 · AI额度已用完";
  return `引擎 · AI联网 ${aiModelLabel(quota)}`;
}
