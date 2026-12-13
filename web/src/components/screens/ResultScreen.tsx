/* 肆 · 断曰：判词、三卦、卦象、推理链、章节、行动清单、AI 面板 */
import { useEffect } from "react";
import { MBTI_PROFILES } from "../../core/data/mbti";
import type { Method, Reading } from "../../core/types";
import type { AiConfig, AiQuota } from "../../lib/ai";
import { aiModelLabel } from "../../lib/ai";
import { sound } from "../../lib/audio";
import type { ResultState } from "../../lib/result";
import { engineTagText, quotaBadgeText } from "../../lib/result";
import { fmtDate } from "../../lib/util";
import { RebuttalSeat } from "../RebuttalSeat";
import { Acts, ChainList, GuaCards, HexFigure, ResultBrief, Sections, TriadBlock } from "../reading";
import type { UiProfile } from "./ProfileScreen";

interface Props {
  result: ResultState;
  question: string;
  profile: UiProfile;
  method: Method;
  attempt: number;
  cfg: AiConfig;
  quota: AiQuota;
  onAgain: () => void;
  onReask: () => void;
  onCopy: () => void;
  onShare: () => void;
  onRetryAI: () => void;
  onUseLocal: () => void;
  onOpenSettings: () => void;
}

const CN_NUM = "一二三四五六七八九十";

function QuotaBadge({ cfg, quota }: { cfg: AiConfig; quota: AiQuota }) {
  return <span className="ai-quota">{quotaBadgeText(cfg, quota).text}</span>;
}

function AIPanel({
  result,
  cfg,
  quota,
  onRetryAI,
  onUseLocal,
  onOpenSettings,
}: Pick<Props, "result" | "cfg" | "quota" | "onRetryAI" | "onUseLocal" | "onOpenSettings">) {
  const r = result;
  if (r.engine === "local") return null;
  const label = aiModelLabel(quota);
  const pending = r.engine === "ai-pending";

  return (
    <div id="res-ai" className={pending ? "pending" : ""}>
      <div id="res-ai-body">
        {pending && (
          <>
            <b>
              AI断语推演中
              <QuotaBadge cfg={cfg} quota={quota} />
            </b>
            <div className="ai-wait">正在请 {label} 融合卦象、命盘与人格，稍候片刻……</div>
          </>
        )}

        {r.engine === "ai" && (
          <>
            <b>
              AI断语 · {label}
              {r.ms ? ` · ${(r.ms / 1000).toFixed(1)}s` : ""}
              <QuotaBadge cfg={cfg} quota={quota} />
            </b>
            {r.aiText
              .split(/\n+/)
              .map((s) => s.trim())
              .filter(Boolean)
              .map((p, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: 段落无 id
                <p key={i}>{p}</p>
              ))}
          </>
        )}

        {r.engine === "quota" && (
          <>
            <b>内置体验额度已用完</b>
            <p>
              内置 AI 断语共 {quota.limit} 次，你已全部用完。可在「引擎」中填写自己的智谱 API Key 继续使用 AI
              联网断语（经代理转发，不会暴露在页面里）；本地规则引擎的完整推演照常可用。
            </p>
            <button className="btn btn-ghost" type="button" onClick={onOpenSettings}>
              填写我的 API Key
            </button>
          </>
        )}

        {r.engine === "noproxy" && (
          <>
            <b>AI 代理尚未配置</b>
            <p>
              本次由本地规则引擎推演。部署转发函数后，在「引擎」中填入代理地址即可启用 {label}
              ；密钥保存在服务端，页面里不会出现。
            </p>
            <button className="btn btn-ghost" type="button" onClick={onOpenSettings}>
              去配置代理
            </button>
          </>
        )}

        {r.engine === "local-fallback" && (
          <>
            <b>AI引擎回落本地</b>
            <p>本次AI断语未能生成：{r.fallbackReason}。本地规则引擎的完整推演未受影响。</p>
            <button className="btn btn-ghost" type="button" onClick={onRetryAI}>
              重试AI断语
            </button>
            <button className="btn btn-ghost" type="button" onClick={onUseLocal}>
              改用本地引擎
            </button>
          </>
        )}
      </div>
    </div>
  );
}

export function ResultScreen(props: Props) {
  const { result: r, question, profile, method, attempt, cfg, quota } = props;
  const d: Reading = r.data;
  const mb = MBTI_PROFILES[profile.mbti] || MBTI_PROFILES.ENTP;

  useEffect(() => {
    sound.play("bell");
  }, []);

  return (
    <section className="screen active" id="screen-result">
      <div className="res-head">
        <div className="seal">若水断曰</div>
        <h2 id="res-question">{question}</h2>
        <div id="res-meta">
          <span>{d.meta.category}</span>
          <span>{fmtDate(new Date())}</span>
          <span>{method === "coin" ? "铜钱摇卦" : "梅花时间卦"}</span>
          <span>第{CN_NUM[Math.min(attempt - 1, 9)] || attempt}课</span>
          <span>
            {profile.mbti} · {mb.title}
          </span>
          <span className="engine-tag">{engineTagText(r, quota)}</span>
        </div>
      </div>

      <ResultBrief d={d} />

      <div className="verdict-box paper-card">
        <div id="res-verdict">
          <TriadBlock d={d} />
        </div>
        <RebuttalSeat d={d} />
      </div>

      <div id="res-guas">
        <GuaCards guas={d.guas} />
      </div>

      <div className="paper-card res-hex-wrap">
        <div id="res-hex">
          <HexFigure d={d} />
        </div>
      </div>

      <div id="res-chain">
        <ChainList chain={d.chain} reveal />
      </div>

      <div id="res-sections">
        <Sections sections={d.sections} reveal prefix="sec" />
      </div>

      <div className="paper-card" id="res-acts-wrap">
        <div id="res-acts">
          <h3>行 动 清 单</h3>
          <ol>
            <Acts acts={d.acts} reveal />
          </ol>
        </div>
      </div>

      <AIPanel
        result={r}
        cfg={cfg}
        quota={quota}
        onRetryAI={props.onRetryAI}
        onUseLocal={props.onUseLocal}
        onOpenSettings={props.onOpenSettings}
      />

      <div className="res-foot">
        <button className="btn" type="button" onClick={props.onAgain}>
          再推一课
        </button>
        <button className="btn" type="button" onClick={props.onReask}>
          新的一问
        </button>
        <button className="btn" type="button" onClick={props.onCopy}>
          复制断曰
        </button>
        <button className="btn" type="button" onClick={props.onShare}>
          生成卦签图
        </button>
      </div>
    </section>
  );
}
