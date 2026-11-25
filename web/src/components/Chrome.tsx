/* 页面骨架：侧栏题字、顶栏、步骤条、页脚 —— 纯静态，结构与原 HTML 一致 */
import { Fragment } from "react";

export function Masthead() {
  return (
    <aside className="masthead" aria-hidden="true">
      <div className="mh-title">上善若水</div>
      <div className="mh-sub">象数推理台</div>
      <div className="mh-note">观象 · 推理 · 断曰</div>
      <div className="mh-note">水善利万物而不争</div>
      <div className="mh-seal">若水</div>
    </aside>
  );
}

export function SiteHead({
  engineLabel,
  onOpenEngine,
  onOpenHistory,
}: {
  engineLabel: string;
  onOpenEngine: () => void;
  onOpenHistory: () => void;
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
        <button className="btn" type="button" onClick={onOpenEngine}>
          {engineLabel}
        </button>
        <button className="btn" type="button" onClick={onOpenHistory}>
          占卜档案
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
