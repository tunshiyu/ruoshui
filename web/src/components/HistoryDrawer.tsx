/* 占卜档案抽屉：列表 → 下钻详情（复用结果页的展示组件） */
import { useEffect, useState } from "react";
import type { Reading, Stance, Triad } from "../core/types";
import { isDue, reviewLabel } from "../lib/reflection";
import type { ArchivedReading } from "../lib/storage";
import { archiveVerdict, deleteHistoryEntry } from "../lib/storage";
import { useEscape } from "../lib/useEscape";
import { InquirySummary } from "./InquiryPanel";
import { FollowUp, ReviewPanel, useNotebook } from "./Notebook";
import { Acts, ChainList, GuaSummary, HexFigure, VerdictBlock } from "./reading";

const ENGINE_LABEL: Record<string, string> = {
  ai: "AI 联网断语",
  "ai-pending": "AI 断语未返回",
  "local-fallback": "本地引擎（AI 失败回落）",
  quota: "额度用完 · 本地引擎",
  noproxy: "本地引擎（未配置代理）",
  local: "本地引擎",
};

/** v2 存档补齐成 Reading 的形状，供展示组件复用 */
function asReading(it: ArchivedReading): Reading {
  return {
    cast: {
      lines: it.cast?.lines ?? [],
      bits: (it.cast?.lines ?? []).map((v) => (v === 7 || v === 9 ? 1 : 0)),
      moving: it.cast?.moving ?? [],
      lower: "",
      upper: "",
      ben: it.cast?.ben ?? 0,
      bian: it.cast?.bian ?? 0,
    },
    ben: { name: it.ben?.name ?? "", guaci: it.ben?.guaci ?? "", jian: "", adv: "", grade: 0 },
    hu: { name: "", guaci: "", jian: "", adv: "", grade: 0 },
    bian: { name: it.bian?.name ?? "", guaci: "", jian: "", adv: "", grade: 0 },
    hasMove: Boolean(it.hasMove),
    mainYao: null,
    guas: it.guas ?? [],
    verdict: it.verdict as Stance,
    tide: it.tide as Triad,
    moment: it.moment as Triad,
    self: it.self as Triad,
    chain: it.chain ?? [],
    sections: it.sections ?? [],
    acts: it.acts ?? [],
    meta: { category: "决策", method: "coin", attempt: 1, time: new Date() },
  };
}

interface Props {
  open: boolean;
  onClose: () => void;
  toast: (msg: string) => void;
}

export function HistoryDrawer({ open, onClose, toast }: Props) {
  const { items: list, today } = useNotebook();
  const [filter, setFilter] = useState<"all" | "due" | "planned" | "done">("all");
  const due = list.filter((it) => isDue(it.review, today));
  const visible =
    filter === "all"
      ? list
      : filter === "due"
        ? due
        : filter === "done"
          ? list.filter((it) => it.review?.reflection)
          : list.filter((it) => it.review && !it.review.reflection && !isDue(it.review, today));
  const [detailId, setDetailId] = useState<number | null>(null);
  useEscape(open, onClose);

  /* 每次打开都回到列表态并重新读取（另一处可能刚写入新记录） */
  useEffect(() => {
    if (!open) return;
    setFilter("all");
    setDetailId(null);
  }, [open]);

  function remove(id: number) {
    const record = list.find((x) => x.id === id);
    if ((record?.review || record?.followAnswer) && !window.confirm("删除这条卦档及关联的追问与回观记录？"))
      return;
    if (!deleteHistoryEntry(id)) {
      toast("未能删除，请检查本机存储");
      return;
    }
    toast("已删除该条记录");
  }

  const detail = detailId === null ? null : list.find((x) => x.id === detailId) || null;

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: 点遮罩只是鼠标补充，键盘走 Esc 与右上角关闭按钮
    <aside
      id="history-drawer"
      inert={!open}
      className={open ? "open" : ""}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="drawer-panel">
        <div className="drawer-head">
          <b>占卜档案</b>
          <button type="button" onClick={onClose}>
            ×
          </button>
        </div>

        {!detail && list.some((x) => x.review) && (
          <div className="nb-filters">
            {(["all", "due", "planned", "done"] as const).map((key) => (
              <button type="button" key={key} aria-pressed={filter === key} onClick={() => setFilter(key)}>
                {{ all: "全部", due: `待回观 ${due.length}`, planned: "已约定", done: "已回观" }[key]}
              </button>
            ))}
          </div>
        )}
        {!detail && (
          <div id="history-list" className={detail ? "hidden" : ""}>
            {list.length === 0 && <div className="hist-empty">案头尚无记录。每一次发问，都会在此留档。</div>}
            {!visible.length && list.length > 0 && <p className="hist-empty">这里暂时没有记录。</p>}
            {visible.map((it) => {
              const v = archiveVerdict(it);
              return (
                // biome-ignore lint/a11y/useSemanticElements: 条目内还嵌着删除按钮，不能嵌套 button
                <div
                  className="hist-item"
                  role="button"
                  tabIndex={0}
                  key={it.id}
                  onClick={(e) => {
                    if ((e.target as HTMLElement).closest(".hist-del")) return;
                    setDetailId(it.id);
                  }}
                  onKeyDown={(e) => {
                    if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
                      e.preventDefault();
                      setDetailId(it.id);
                    }
                  }}
                >
                  {it.review && (
                    <div className="nb-state" data-due={isDue(it.review, today)}>
                      {reviewLabel(it.review, today)}
                    </div>
                  )}
                  <div className="hist-q">{it.question}</div>
                  <div className="hist-meta">
                    <span className="hist-verdict">
                      {v.word}
                      {v.sub ? ` · ${v.sub}` : ""}
                    </span>
                    <span>{it.category}</span>
                    {it.followAnswer && <span>已追问</span>}
                    {it.mbti && <span>{it.mbti}</span>}
                    <span>{it.hex}</span>
                    <span>{it.time}</span>
                  </div>
                  <span className="hist-arrow">›</span>
                  <button
                    className="hist-del"
                    type="button"
                    title="删除"
                    onClick={(e) => {
                      e.stopPropagation();
                      remove(it.id);
                    }}
                  >
                    ×
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {detail && (
          <div id="history-detail">
            <div className="hd-head">
              <button type="button" className="hd-back" onClick={() => setDetailId(null)}>
                ← 返回档案
              </button>
            </div>
            <h3 className="hd-q">{detail.question}</h3>
            <ReviewPanel key={detail.id} id={detail.id} inArchive />
            <InquirySummary context={detail.context} />
            {detail.v && detail.verdict && detail.guas ? (
              <DetailBody it={detail} />
            ) : (
              <div className="hd-empty">
                此条是旧版存档，当时只保留了摘要。
                <br />
                从此条之后的记录都会保存完整断曰。
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}

function DetailBody({ it }: { it: ArchivedReading }) {
  const d = asReading(it);
  const engineLabel = ENGINE_LABEL[it.engine || "local"] || "本地引擎";
  return (
    <>
      <div className="hd-sub">
        {it.time} · {it.category} · {engineLabel}
      </div>
      <div className="verdict-box paper-card">
        <div id="hd-verdict">
          <VerdictBlock d={d} />
        </div>
      </div>
      <section className="hd-sec">
        <h3>卦 象</h3>
        <div className="hd-hex paper-card">
          <HexFigure d={d} />
        </div>
      </section>
      <section className="hd-sec">
        <h3>三 卦</h3>
        <GuaSummary guas={d.guas} />
      </section>
      <section className="hd-sec">
        <ChainList chain={d.chain} />
      </section>
      <section className="hd-sec">
        <h3>行 动 建 议</h3>
        <ol className="hd-acts">
          <Acts acts={d.acts} />
        </ol>
      </section>
      {it.aiText ? (
        <section className="hd-sec">
          <h3>AI 断 语</h3>
          <div className="hd-ai">
            {it.aiText
              .split(/\n+/)
              .filter(Boolean)
              .map((p, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: 段落无 id
                <p key={i}>{p}</p>
              ))}
          </div>
          <FollowUp key={it.id} id={it.id} />
        </section>
      ) : null}
    </>
  );
}
