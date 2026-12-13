/* 反方席位：判词卡内就地展开。
 * 不重新起卦，只用三条固定假设替换「势」或「机」，走同一套判词规则，
 * 让用户看到结论对哪个变量敏感。原判、档案、卦签图都不受影响。 */
import { useId, useState } from "react";
import type { Rebuttal, RebuttalKind } from "../core/engine";
import { REBUTTAL_KINDS, rebut } from "../core/engine";
import type { Reading } from "../core/types";
import { useEscape } from "../lib/useEscape";

function CompareRow({ k, before, after }: { k: string; before: string; after: string }) {
  const same = before === after;
  return (
    <div className="rebuttal-row">
      <span className="rebuttal-k">{k}</span>
      <span className="rebuttal-before">{before}</span>
      <span className={`rebuttal-arrow${same ? " same" : ""}`} aria-hidden="true">
        {same ? "—" : "→"}
      </span>
      <span className={`rebuttal-after${same ? " same" : " changed"}`}>{after}</span>
    </div>
  );
}

function Compare({ d, item }: { d: Reading; item: Rebuttal }) {
  return (
    <div className="rebuttal-compare">
      <CompareRow k="势" before={d.tide.val} after={item.tide.val} />
      <CompareRow k="机" before={d.moment.val} after={item.moment.val} />
      <div className="rebuttal-row">
        <span className="rebuttal-k">判</span>
        <span className="rebuttal-before">{d.verdict.word}</span>
        <span className="rebuttal-arrow" aria-hidden="true">
          {item.unchanged ? "—" : "→"}
        </span>
        <span className={`rebuttal-after${item.unchanged ? " same" : " changed"}`}>
          {item.verdict.word}
          <i>{item.unchanged ? "与原判一致" : item.verdict.sub}</i>
        </span>
      </div>
    </div>
  );
}

export function RebuttalSeat({ d }: { d: Reading }) {
  const [open, setOpen] = useState(false);
  const [pick, setPick] = useState<{ d: Reading; kind: RebuttalKind } | null>(null);
  const panelId = useId();
  useEscape(open, () => setOpen(false));

  const items = REBUTTAL_KINDS.map((k) => rebut(d, k));
  const selected = pick && pick.d === d ? pick.kind : null;
  const active =
    items.find((it) => it.kind === selected && !it.unchanged) ??
    items.find((it) => !it.unchanged) ??
    items[0];

  return (
    <div className={`rebuttal${open ? " open" : ""}`}>
      <button
        className="rebuttal-toggle"
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((v) => !v)}
      >
        <b>反方席位</b>
        <span className="rebuttal-toggle-hint">{open ? "收起" : "若你不同意此判"}</span>
        <span className="rebuttal-caret" aria-hidden="true">
          ›
        </span>
      </button>

      {open && (
        <div className="rebuttal-panel" id={panelId}>
          <p className="rebuttal-lead">判词只由「势」和「机」决定。换个看法，看结论会不会变。</p>
          <div className="rebuttal-chips">
            {items.map((it) => (
              <button
                key={it.kind}
                type="button"
                className={`rebuttal-chip${it.kind === active.kind ? " on" : ""}`}
                aria-pressed={it.kind === active.kind}
                disabled={it.unchanged}
                onClick={() => setPick({ d, kind: it.kind })}
              >
                {it.label}
                {it.unchanged && <em>与原判一致</em>}
              </button>
            ))}
          </div>
          <p className="rebuttal-hint">{active.hint}</p>
          <Compare d={d} item={active} />
          <p className="rebuttal-note">
            同一套规则的敏感性推演，不是新的卦象。原始判词、档案、卦签图均不受影响。
          </p>
        </div>
      )}
    </div>
  );
}
