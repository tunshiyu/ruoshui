/* 页面骨架：侧栏题字、顶栏、步骤条、页脚 —— 纯静态，结构与原 HTML 一致 */
import { Fragment } from "react";
import { MusicPlayer } from "./MusicPlayer";
import { DueBadge } from "./Notebook";
import { SoundToggle } from "./SoundToggle";

export function Masthead() {
  return (
    <aside className="masthead" aria-hidden="true">
      <div className="mh-title">上善若水</div>
      <div className="mh-sub">象数推理台</div>
      <div className="mh-note">观象 · 推理 · 断曰</div>
      <div className="mh-note">水善利万物而不争</div>
      <div className="mh-seal">{"若\n水"}</div>
    </aside>
  );
}

export function SiteHead({
  engineLabel,
  onOpenEngine,
  onOpenHistory,
  onOpen3D,
  onHome,
}: {
  engineLabel: string;
  onOpenEngine: () => void;
  onOpenHistory: () => void;
  onOpen3D?: () => void;
  onHome?: () => void;
}) {
  return (
    <header className="site-head">
      <div className="brand">
        <svg
          className="brand-ring"
          viewBox="0 0 48 48"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.1"
          role="img"
        >
          <title>上善若水</title>
          <circle cx="24" cy="24" r="21" opacity=".55" />
          <circle cx="24" cy="24" r="10.5" />
          <path
            d="M24 13.5 a10.5 10.5 0 0 1 0 21 a5.25 5.25 0 0 1 0 -10.5 a5.25 5.25 0 0 0 0 -10.5z"
            fill="currentColor"
            stroke="none"
            opacity=".9"
          />
          <circle cx="24" cy="18.75" r="1.6" fill="#16130e" stroke="none" />
          <circle cx="24" cy="29.25" r="1.6" fill="currentColor" stroke="none" />
          <path d="M10 36.5 q3 -2.6 6 0 t6 0 t6 0 t6 0" opacity=".55" />
          <g opacity=".8">
            <line x1="24" y1="1" x2="24" y2="6" />
            <line x1="24" y1="42" x2="24" y2="47" />
            <line x1="1" y1="24" x2="6" y2="24" />
            <line x1="42" y1="24" x2="47" y2="24" />
          </g>
        </svg>
        <div>
          <div className="brand-title">上善若水</div>
          <div className="brand-sub">象数推理台</div>
        </div>
      </div>
      <div className="head-actions">
        {onHome && (
          <button className="btn btn-home" type="button" title="返回入口" onClick={onHome}>
            <span className="lbl-full">返回入口</span>
            <span className="lbl-short">返回</span>
          </button>
        )}
        <MusicPlayer className="mp mp-head" />
        <SoundToggle />
        {onOpen3D && (
          <button className="btn btn-3d" type="button" title="三维象数台" onClick={onOpen3D}>
            <span className="lbl-full">三维象数台</span>
            <span className="lbl-short">三维</span>
          </button>
        )}
        <button className="btn" type="button" title={engineLabel} onClick={onOpenEngine}>
          <span className="lbl-full">{engineLabel}</span>
          <span className="lbl-short">引擎</span>
        </button>
        <button className="btn" type="button" title="占卜档案" onClick={onOpenHistory}>
          <span className="lbl-full">占卜档案</span>
          <span className="lbl-short">档案</span>
          <DueBadge />
        </button>
      </div>
    </header>
  );
}

const STEP_NAMES = ["档案", "设问", "起课", "断曰"] as const;
const STEP_NUMS = ["壹", "贰", "叁", "肆"] as const;

export function Steps({ active }: { active: number }) {
  return (
    <nav className="steps" aria-label="流程">
      {STEP_NUMS.map((n, i) => (
        <Fragment key={n}>
          <div className={`step${i <= active ? " on" : ""}`}>
            <i>{n}</i>
            <span>{STEP_NAMES[i]}</span>
          </div>
          {i < 3 && <div className="step-line" />}
        </Fragment>
      ))}
    </nav>
  );
}

export function SiteFoot() {
  return (
    <footer className="site-foot">
      上善若水 · 象数推理台 —— 易经 × 十六型人格 融合演绎
      <br />
      所有命理与占卜内容均为民俗文化娱乐演绎，不构成任何现实决策依据 · 档案与记录仅存于本地浏览器
      <br />
      原创设计 · 作者：盆鱼宴杭州分宴
    </footer>
  );
}

export function Toast({ message }: { message: string }) {
  return (
    <div id="toast" className={message ? "show" : ""}>
      {message}
    </div>
  );
}
