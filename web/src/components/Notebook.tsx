import { createContext, type ReactNode, useContext, useEffect, useRef, useState } from "react";
import { type AiConfig, AiError, type AiQuota, aiReady, askFollowUp, usingBuiltinKey } from "../lib/ai";
import { dateText, followPrompts, isDue, localDate, reviewLabel, validDate } from "../lib/reflection";
import {
  type ArchivedReading,
  HISTORY_CHANGED,
  patchArchive,
  type Reflection,
  type Review,
  readHistory,
} from "../lib/storage";
import { StageIcon } from "./StageIcon";

type Props = {
  cfg: AiConfig;
  quota: AiQuota;
  onQuota: (q: Partial<AiQuota>) => void;
  toast: (message: string) => void;
  onSettings: () => void;
  children: ReactNode;
};
type Answer = NonNullable<ArchivedReading["followAnswer"]>;
type NotebookState = Omit<Props, "children"> & {
  items: ArchivedReading[];
  today: string;
  pending: number | null;
  unsaved: Record<number, Answer>;
  send: (id: number, question: string) => Promise<string>;
};
const NotebookContext = createContext<NotebookState | null>(null);
export function useNotebook() {
  const value = useContext(NotebookContext);
  if (!value) throw new Error("缺少卦档上下文");
  return value;
}
export function Notebook({ children, ...props }: Props) {
  const [items, setItems] = useState(readHistory);
  const [today, setToday] = useState(() => localDate());
  const [pending, setPending] = useState<number | null>(null);
  const [unsaved, setUnsaved] = useState<Record<number, Answer>>({});
  const busy = useRef(false);
  useEffect(() => {
    const reload = () => setItems(readHistory());
    let timer: number;
    const update = () => {
      const now = new Date();
      setToday(localDate(now));
      window.clearTimeout(timer);
      const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
      timer = window.setTimeout(update, midnight.getTime() - now.getTime() + 100);
    };
    update();
    const resume = () => {
      update();
      reload();
    };
    window.addEventListener(HISTORY_CHANGED, reload);
    window.addEventListener("storage", reload);
    window.addEventListener("pageshow", resume);
    document.addEventListener("visibilitychange", resume);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener(HISTORY_CHANGED, reload);
      window.removeEventListener("storage", reload);
      window.removeEventListener("pageshow", resume);
      document.removeEventListener("visibilitychange", resume);
    };
  }, []);

  async function send(id: number, question: string) {
    if (busy.current) return "正在解读，请稍候";
    if (!aiReady(props.cfg, props.quota).ok) return "请先检查引擎设置与可用次数";
    async function execute() {
      const saved = readHistory().find((x) => x.id === id);
      if (!saved?.followGrant || saved.followAnswer || unsaved[id]) return "该卦已追问或卦档已移除";
      const { text, quota } = await askFollowUp(props.cfg, saved.followGrant, question);
      props.onQuota(quota);
      const answer = { question, answer: text };
      if (!patchArchive(id, { followGrant: undefined, followAnswer: answer })) {
        if (readHistory().some((x) => x.id === id)) {
          setUnsaved((prev) => ({ ...prev, [id]: answer }));
          props.toast("回答仅在本页可见，本机存储空间不足");
        }
      }
      return "";
    }
    busy.current = true;
    setPending(id);
    try {
      return navigator.locks
        ? await navigator.locks.request(`ruoshui-follow-${id}`, { ifAvailable: true }, (lock) =>
            lock ? execute() : "另一页面正在追问这件事",
          )
        : await execute();
    } catch (err) {
      if (err instanceof AiError && err.code === "quota") props.onQuota({ remaining: 0 });
      return err instanceof Error ? err.message : "未收到回答，请稍后重试";
    } finally {
      busy.current = false;
      setPending(null);
    }
  }
  return (
    <NotebookContext.Provider value={{ ...props, items, today, pending, send, unsaved }}>
      {children}
    </NotebookContext.Provider>
  );
}

export function DueBadge() {
  const { items, today } = useNotebook();
  const count = items.filter((x) => isDue(x.review, today)).length;
  return count ? (
    <sup className="review-count" title={`有 ${count} 件事待回观`}>
      {count}
    </sup>
  ) : null;
}

interface PanelProps {
  id?: number;
  expand?: () => void;
}
function openPanel(el: HTMLElement, expand?: () => void) {
  expand?.();
  window.requestAnimationFrame(() => {
    if (!el.isConnected) return;
    el.scrollIntoView({
      block: "start",
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    });
  });
}
export function FollowUp({ id, expand }: PanelProps) {
  const { items, cfg, quota, pending, send, unsaved, onSettings } = useNotebook();
  const item = items.find((it) => it.id === id);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [open, setOpen] = useState(false);
  if (!item) return null;
  const reply = item.followAnswer ?? unsaved[item.id];
  if (!reply && !item.followGrant) return null;
  const ready = aiReady(cfg, quota);
  const asking = pending === id;
  const builtin = usingBuiltinKey(cfg);
  return (
    <section className="nb nb-follow">
      <button
        className="nb-toggle"
        type="button"
        aria-expanded={open}
        onClick={(event) => {
          if (!open) openPanel(event.currentTarget, expand);
          setOpen(!open);
        }}
      >
        <StageIcon name="spark" />
        <b>再问一言</b>
        <small>{reply ? "已答 · 查看" : asking ? "推演中" : "沿用此卦 · 可追问一次"}</small>
        <i aria-hidden="true" />
      </button>
      {open && (
        <div className="nb-inner">
          {reply ? (
            <div className="nb-reply">
              <h4>「{reply.question}」</h4>
              <p>{reply.answer}</p>
              {unsaved[item.id] && <small>本机存储不足，请在关闭前自行保存。</small>}
            </div>
          ) : (
            <>
              <p className="nb-caption">这一卦，还有哪一点没想明白？</p>
              <div className="nb-prompts">
                {followPrompts(item).map((q) => (
                  <button
                    key={q}
                    type="button"
                    disabled={asking}
                    aria-pressed={q === draft}
                    onClick={() => {
                      setDraft(q);
                      setError("");
                    }}
                  >
                    {q}
                  </button>
                ))}
              </div>
              <label className="nb-field">
                <span>
                  写下追问 <small>{draft.length} / 80</small>
                </span>
                <textarea
                  rows={2}
                  value={draft}
                  maxLength={80}
                  disabled={asking}
                  placeholder="选一句修改，或写下你的问题"
                  onChange={(e) => {
                    setDraft(e.target.value);
                    setError("");
                  }}
                />
              </label>
              <p className="nb-small">
                发送原问、背景、卦象、命盘摘要和原解读摘录。
                {builtin
                  ? `成功后用 1 次体验额度${quota.remaining === null ? "" : `，当前剩 ${quota.remaining} 次`}。`
                  : "使用自带密钥，按模型调用计费。"}
              </p>
              {error && (
                <p className="nb-error" role="alert">
                  {error}
                </p>
              )}
              {ready.ok || asking ? (
                <button
                  className="nb-primary"
                  type="button"
                  disabled={pending !== null || !draft.trim()}
                  onClick={async () => {
                    setError("");
                    const msg = await send(item.id, draft.trim());
                    setError(msg);
                  }}
                >
                  {asking ? "正在解读…" : "发送追问"}
                </button>
              ) : (
                <button type="button" className="nb-primary" onClick={onSettings}>
                  {ready.reason === "quota" ? "额度已用完 · 引擎设置" : "前往引擎设置"}
                </button>
              )}
            </>
          )}
        </div>
      )}
    </section>
  );
}

const fields = [
  ["choice", "当时做了什么选择？", "也可以写下仍在观望的原因"],
  ["outcome", "后来发生了什么？", "记一件实际发生的事"],
  ["helpful", "哪条建议有帮助？", "也可以写下没有帮助的地方"],
  ["insight", "这次有什么新发现？", "给下一次选择留一句话"],
] as const;
const blank: Reflection = { choice: "", outcome: "", helpful: "", insight: "", date: "" };
export function ReviewPanel({ id, inArchive = false, expand }: PanelProps & { inArchive?: boolean }) {
  const { items, today } = useNotebook();
  const item = items.find((it) => it.id === id);
  const [open, setOpen] = useState(() => inArchive && isDue(item?.review, today));
  if (!item) return null;
  const review = item.review;
  const due = isDue(review, today);
  return (
    <section className="nb nb-review" data-due={due}>
      <button
        type="button"
        className="nb-toggle"
        aria-expanded={open}
        onClick={(event) => {
          if (!open) openPanel(event.currentTarget, expand);
          setOpen(!open);
        }}
      >
        <StageIcon name="daily" />
        <b>{review ? reviewLabel(review, today) : "留待回观"}</b>
        <small>
          {due ? "记下近况" : review?.reflection ? "查看手记" : review ? "调整约定" : "约个日子，再看此问"}
        </small>
        <i aria-hidden="true" />
      </button>
      {open && <ReviewEditor key={JSON.stringify(review)} item={item} close={() => setOpen(false)} />}
    </section>
  );
}
function ReviewEditor({ item, close }: { item: ArchivedReading; close: () => void }) {
  const { toast, today } = useNotebook();
  const review = item.review;
  const done = review?.reflection;
  const [mode, setMode] = useState<"plan" | "write" | "read">(
    done ? "read" : isDue(review, today) ? "write" : "plan",
  );
  const [date, setDate] = useState(review?.due ?? localDate(new Date(), 7));
  const [draft, setDraft] = useState(done ?? blank);
  const [error, setError] = useState("");
  const tomorrow = localDate(new Date(), 1);
  const valid = validDate(date) && date >= tomorrow;
  const save = (next: Review | undefined, message: string) => {
    if (!patchArchive(item.id, { review: next })) {
      setError("未能保存，请检查本机存储空间和卦档。");
      return;
    }
    toast(message);
    close();
  };
  const change = (next: typeof mode) => {
    setMode(next);
    setError("");
  };
  return (
    <div className="nb-inner">
      {mode === "plan" && (
        <>
          <p className="nb-caption">何时再来看这件事？</p>
          <div className="nb-dates">
            {[7, 30].map((n) => {
              const day = localDate(new Date(), n);
              return (
                <button key={n} type="button" aria-pressed={date === day} onClick={() => setDate(day)}>
                  {n === 7 ? "七日后" : "三十日后"}
                  <small>{dateText(day, today)}</small>
                </button>
              );
            })}
          </div>
          <label className="nb-field">
            <span>自选日期</span>
            <input
              type="date"
              value={date}
              min={tomorrow}
              max="9999-12-31"
              onChange={(e) => setDate(e.target.value)}
            />
          </label>
          {!valid && <p className="nb-error">请选明天或之后的日期</p>}
          <p className="nb-small">到期后，在本机浏览器打开若水时，卦档会显示提醒。不会发送站外通知。</p>
          <button
            className="nb-primary"
            type="button"
            disabled={!valid || date === review?.due}
            onClick={() => save({ due: date }, `已约定 ${dateText(date, today)} 回观`)}
          >
            {review ? "更新日期" : "记入卦档"}
          </button>
          <div className="nb-links">
            <button type="button" onClick={() => change("write")}>
              现在就写
            </button>
            {review && (
              <button type="button" onClick={() => save(undefined, "已取消提醒")}>
                取消提醒
              </button>
            )}
          </div>
        </>
      )}
      {mode === "write" && (
        <>
          <p className="nb-caption">再看当初这一问</p>
          {item.acts?.[0] && <blockquote>当时的第一步 · {item.acts[0]}</blockquote>}
          {fields.map(([key, label, hint]) => (
            <label key={key} className="nb-field">
              <span>{label}</span>
              <textarea
                rows={2}
                value={draft[key]}
                placeholder={hint}
                maxLength={300}
                onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}
              />
            </label>
          ))}
          <p className="nb-small">任写一项即可。手记只留在本机，不会发给 AI 或出现在卦签中。</p>
          <button
            type="button"
            className="nb-primary"
            disabled={!fields.some(([key]) => draft[key].trim())}
            onClick={() =>
              save({ due: review?.due ?? today, reflection: { ...draft, date: today } }, "回观已记入卦档")
            }
          >
            保存回观
          </button>
          <div className="nb-links">
            <button type="button" onClick={() => change(done ? "read" : "plan")}>
              {done ? "返回手记" : "另约日期"}
            </button>
            {!done && review && (
              <button type="button" onClick={() => save(undefined, "已取消提醒")}>
                取消提醒
              </button>
            )}
          </div>
        </>
      )}
      {mode === "read" && done && (
        <>
          {fields.map(([key, label]) =>
            done[key]?.trim() ? (
              <div className="nb-reply" key={key}>
                <h4>{label}</h4>
                <p>{done[key]}</p>
              </div>
            ) : null,
          )}
          <div className="nb-links">
            <button type="button" onClick={() => change("write")}>
              编辑手记
            </button>
            <button
              type="button"
              onClick={() => {
                if (window.confirm("删除这篇回观手记？原卦档会保留。")) save(undefined, "手记已删除");
              }}
            >
              删除手记
            </button>
          </div>
        </>
      )}
      {error && (
        <p className="nb-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
