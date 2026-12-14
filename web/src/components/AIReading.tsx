import { type AiConfig, type AiQuota, aiModelLabel, aiReady } from "../lib/ai";
import { quotaBadgeText } from "../lib/result";
import { StageIcon } from "./StageIcon";

interface Props {
  cfg: AiConfig;
  quota: AiQuota;
  pending: boolean;
  text: string;
  error: string;
  onGenerate: () => void;
  onSettings: () => void;
  onUseLocal?: () => void;
  ms?: number;
}

// 两种舞台均先给出本地结果。展开已有断语不再次发起请求。
export function AIReading({
  cfg,
  quota,
  pending,
  text,
  error,
  onGenerate,
  onSettings,
  onUseLocal,
  ms,
}: Props) {
  const ready = aiReady(cfg, quota);
  const badge = quotaBadgeText(cfg, quota).text;
  const hint = ready.ok
    ? badge
    : ready.reason === "quota"
      ? "额度已用完 · 设置"
      : ready.reason === "off"
        ? "去开启"
        : "去配置";
  return (
    <div className="ai-reading" aria-live="polite" aria-busy={pending}>
      {text ? (
        <details open>
          <summary>
            <StageIcon name="spark" />
            AI 深度解读{" "}
            <small>
              {aiModelLabel(quota)}
              {ms ? ` · ${(ms / 1000).toFixed(1)}s` : ""}
            </small>
          </summary>
          <p className="ai-content">{text}</p>
        </details>
      ) : (
        <>
          <button
            className="ai-trigger"
            type="button"
            onClick={ready.ok ? onGenerate : onSettings}
            disabled={pending}
          >
            <StageIcon name="spark" />
            <strong>{pending ? "AI 推演中…" : error && ready.ok ? "重试 AI 解读" : "AI 深度解读"}</strong>
            <small>{pending ? "正在解读卦象与命盘" : hint}</small>
            {!pending && <StageIcon name="arrow" />}
          </button>
          {error && !pending && (
            <div className="ai-reason">
              {error}。本地解读仍可查看。
              {onUseLocal && (
                <button type="button" onClick={onUseLocal}>
                  改用本地引擎
                </button>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
