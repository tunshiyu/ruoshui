/* 断曰展示组件：结果页与档案详情共用，保持与原 HTML 相同的结构与类名 */
import type { CSSProperties, ReactNode } from "react";
import { TRIGRAMS } from "../core/data/hexagrams";
import { trigramNameFromBits } from "../core/engine";
import type { ChainStep, GuaCard, Reading, Section } from "../core/types";
import { briefOfReading } from "../lib/advice";

const REVEAL_STEP = 130;

const revealStyle = (on: boolean, i = 0): CSSProperties | undefined =>
  on ? { animationDelay: `${i * REVEAL_STEP}ms` } : undefined;

export function HexLine({ yang, moving }: { yang: boolean; moving: boolean }) {
  return (
    <div className={`hexline ${yang ? "yang" : "yin"} ${moving ? "moving" : ""}`}>
      <span className="hl-bar" />
      {!yang && <span className="hl-bar" />}
      {moving && <span className="hl-dot">动</span>}
    </div>
  );
}

/** 三卦卡：本卦 · 互卦 · 之卦 */
export function GuaCards({ guas }: { guas: GuaCard[] }) {
  return (
    <>
      {guas.map((g) => (
        <div className={`gcard${g.still ? " still" : ""}`} key={g.key}>
          <div className="gcard-pos">{g.pos}</div>
          <div className="gcard-face">
            <div className="gcard-label">{g.label}</div>
            <div className="gcard-name">{g.gua.name}</div>
            <div className="gcard-sym">
              {TRIGRAMS[trigramNameFromBits(g.bits.slice(3, 6))].sym}
              {TRIGRAMS[trigramNameFromBits(g.bits.slice(0, 3))].sym}
            </div>
            <div className="gcard-lines">
              {g.bits.map((b, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: 爻位本身是有序静态序列
                <HexLine key={i} yang={Boolean(b)} moving={g.moving.indexOf(i) !== -1} />
              ))}
            </div>
            <div className="gcard-guaci">「{g.gua.guaci}」</div>
          </div>
          <div className="gcard-tag">
            {g.still ? "六爻安静" : g.gua.grade > 0 ? "卦气偏吉" : g.gua.grade < 0 ? "卦气偏滞" : "卦气持平"}
          </div>
        </div>
      ))}
    </>
  );
}

/** 卦象：六爻图 + 本卦/之卦 */
export function HexFigure({ d }: { d: Reading }) {
  const c = d.cast;
  return (
    <>
      <div className="hex-figure">
        {c.lines.map((v, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: 爻位由下标决定，顺序固定
          <HexLine key={i} yang={v === 7 || v === 9} moving={c.moving.includes(i)} />
        ))}
      </div>
      <div className="hex-names">
        <div className="hex-name main">
          <b>本卦</b>
          {d.ben.name}
        </div>
        <div className="hex-guaci">「{d.ben.guaci}」</div>
        {c.ben !== c.bian ? (
          <>
            <div className="hex-arrow">→</div>
            <div className="hex-name">
              <b>之卦</b>
              {d.bian.name}
            </div>
          </>
        ) : (
          <>
            <div className="hex-arrow">·</div>
            <div className="hex-name">
              <b>六爻安静</b>
            </div>
          </>
        )}
      </div>
    </>
  );
}

/** 结果首屏摘要：判词、一句话、宜忌、先做三件事 */
export function ResultBrief({ d, children }: { d: Reading; children?: ReactNode }) {
  const b = briefOfReading(d);
  return (
    <div className="result-brief paper-card">
      <div className="rb-head">
        <b>{b.word}</b>
        <span>{b.sub}</span>
      </div>
      <p className="rb-line">{b.line}</p>
      {children}
      <div className="rb-yiji">
        <div className="rb-yi">
          <i>宜</i>
          <span>{b.yi}</span>
        </div>
        <div className="rb-ji">
          <i>忌</i>
          <span>{b.ji}</span>
        </div>
      </div>
      <div className="rb-acts-head">先 做 三 件 事</div>
      <ol className="rb-acts">
        {b.acts.map((a) => (
          <li key={a}>{a}</li>
        ))}
      </ol>
    </div>
  );
}

/** 结果首屏已有摘要时，这里只保留三才，避免判词重复 */
export function TriadBlock({ d }: { d: Reading }) {
  return (
    <div className="tri tri-standalone">
      {[d.tide, d.moment, d.self].map((it) => (
        <div className="tri-item" key={it.key}>
          <span className="tri-k">{it.key}</span>
          <span className="tri-v">{it.val}</span>
          <span className="tri-note">{it.note}</span>
        </div>
      ))}
    </div>
  );
}

/** 首屏判词：左侧「判词」，右侧三才 + 一句话断语 */
export function VerdictBlock({ d }: { d: Reading }) {
  return (
    <>
      <div className="verdict-main">
        <div className="verdict-kicker">判 词</div>
        <div className="verdict-word">{d.verdict.word}</div>
        <div className="verdict-sub">{d.verdict.sub}</div>
      </div>
      <div className="verdict-side">
        <div className="tri">
          {[d.tide, d.moment, d.self].map((it) => (
            <div className="tri-item" key={it.key}>
              <span className="tri-k">{it.key}</span>
              <span className="tri-v">{it.val}</span>
              <span className="tri-note">{it.note}</span>
            </div>
          ))}
        </div>
        <p className="verdict-line">{d.verdict.line}</p>
      </div>
    </>
  );
}

export function ChainList({ chain, reveal }: { chain: ChainStep[]; reveal?: boolean }) {
  return (
    <>
      <h3>推 理 链</h3>
      {chain.map((step, i) => (
        <div
          className={`chain-item${reveal ? " reveal reveal-run" : ""}`}
          style={revealStyle(Boolean(reveal), i)}
          key={step.tag}
        >
          <span className="chain-tag">{step.tag}</span>
          <span className="chain-text">{step.text}</span>
        </div>
      ))}
    </>
  );
}

export function Sections({
  sections,
  reveal,
  prefix,
}: {
  sections: Section[];
  reveal?: boolean;
  prefix: string;
}) {
  return (
    <>
      {sections.map((s, i) => (
        <article
          className={`paper-card${reveal ? " reveal reveal-run" : ""}`}
          style={revealStyle(Boolean(reveal), i)}
          id={`${prefix}-${s.id}`}
          key={s.id}
        >
          <h3>
            <i>{s.title}</i>
          </h3>
          {s.paras.map((p, j) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: 段落无 id，位置即身份
            <p key={j}>{p}</p>
          ))}
        </article>
      ))}
    </>
  );
}

export function Acts({ acts, reveal }: { acts: string[]; reveal?: boolean }) {
  return (
    <>
      {acts.map((a, i) => (
        <li className={reveal ? "reveal reveal-run" : ""} style={revealStyle(Boolean(reveal), i)} key={a}>
          <span className="act-no">{"一二三"[i]}</span>
          {a}
        </li>
      ))}
    </>
  );
}

/** 档案详情里的三卦摘要：抽屉只有 420px 宽，用文字行代替三张卡片 */
export function GuaSummary({ guas }: { guas: GuaCard[] }) {
  return (
    <div className="hd-guas">
      {guas.map((g) => (
        <div className="hd-gua" key={g.key}>
          <span className="hd-gua-pos">{g.pos}</span>
          <b>{g.gua.name}</b>
          <span className="hd-gua-tag">
            {g.still ? "六爻安静" : g.gua.grade > 0 ? "偏吉" : g.gua.grade < 0 ? "偏滞" : "持平"}
          </span>
          <div className="hd-gua-guaci">「{g.gua.guaci}」</div>
        </div>
      ))}
    </div>
  );
}
