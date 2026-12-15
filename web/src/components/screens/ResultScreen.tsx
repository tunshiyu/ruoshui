/* 肆 · 断曰：判词、三卦、卦象、推理链、章节、行动清单、AI 面板 */
import { useEffect } from "react";
import { MBTI_PROFILES } from "../../core/data/mbti";
import type { Method, Reading } from "../../core/types";
import type { AiConfig, AiQuota } from "../../lib/ai";
import { sound } from "../../lib/audio";
import type { ResultState } from "../../lib/result";
import { engineTagText } from "../../lib/result";
import { fmtDate } from "../../lib/util";
import { AIReading } from "../AIReading";
import { InquirySummary } from "../InquiryPanel";
import { FollowUp, ReviewPanel } from "../Notebook";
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
          <span>{fmtDate(d.meta.time)}</span>
          <span>{method === "coin" ? "铜钱摇卦" : "梅花时间卦"}</span>
          <span>第{CN_NUM[attempt - 1] || attempt}课</span>
          <span>
            {profile.mbti} · {mb.title}
          </span>
          <span className="engine-tag">{engineTagText(r, quota)}</span>
        </div>
      </div>

      <ResultBrief d={d}>
        <AIReading
          cfg={cfg}
          quota={quota}
          pending={r.engine === "ai-pending"}
          text={r.aiText}
          error={r.fallbackReason}
          ms={r.ms}
          onGenerate={props.onRetryAI}
          onSettings={props.onOpenSettings}
          onUseLocal={props.onUseLocal}
        />
        <FollowUp id={r.histId} />
        <InquirySummary context={d.guidance?.context} />
      </ResultBrief>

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

      <ReviewPanel id={r.histId} />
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
