import { useCallback, useState } from "react";
import { detectCategory } from "../core/engine";
import { analyzeQuestion, categories, domains, needsTopic, type Step } from "../core/inquiry";
import type { Category, Inquiry, InquiryContext } from "../core/types";
import { useEscape } from "../lib/useEscape";
import { StageIcon } from "./StageIcon";

export function useInquiry() {
  const [question, setQuestion] = useState("");
  const [chosen, setChosen] = useState<Category | null>(null);
  const [mode, setMode] = useState<"ideas" | "guide" | null>(null);
  const category = chosen ?? detectCategory(question);
  const analysis = analyzeQuestion(question, category);
  const guide = !!question.trim() && analysis.steps.length > 0;
  function update(value: string) {
    setQuestion(value);
    if (!value.trim()) setChosen(null);
  }
  function begin(confirm: (q: Inquiry) => void) {
    if (guide) setMode("guide");
    else if (question.trim()) confirm({ question: question.trim(), category });
  }
  return { question, update, category, chosen, setChosen, mode, setMode, guide, analysis, begin };
}

type Model = ReturnType<typeof useInquiry>;
export function IdeasButton({ model }: { model: Model }) {
  return (
    <button className="inq-open" type="button" onClick={() => model.setMode("ideas")}>
      <StageIcon name="spark" />
      看看灵感
    </button>
  );
}

export function InquirySummary({ context }: { context?: InquiryContext }) {
  if (!context) return null;
  return (
    <details className="inq-summary">
      <summary>此问所据 · 查看补充信息</summary>
      {context.situation && (
        <p>
          <b>处境与心意</b>
          {context.situation}
        </p>
      )}
      {!!context.priorities?.length && (
        <p>
          <b>在意的事</b>
          {context.priorities.join("、")}
        </p>
      )}
      {context.background && (
        <p>
          <b>补充说明</b>
          {context.background}
        </p>
      )}
    </details>
  );
}

interface Props {
  model: Model;
  blocked?: boolean;
  needProfile?: boolean;
  onConfirm: (q: Inquiry) => void;
  onPulse?: () => void;
}

export function InquiryPanel({ model, blocked = false, needProfile = false, onConfirm, onPulse }: Props) {
  const { analysis, mode, chosen } = model;
  const ideas = mode === "ideas";

  const [steps, setSteps] = useState<Step[]>(analysis.steps);
  const [index, setIndex] = useState(0);
  const [topic, setTopic] = useState("");
  const [issue, setIssue] = useState("");
  const [question, setQuestion] = useState(analysis.core);
  const [category, setCategory] = useState(model.category);
  const [situation, setSituation] = useState("");
  const [priorities, setPriorities] = useState<string[]>([]);
  const [background, setBackground] = useState(analysis.issues.length ? "" : analysis.background);

  const step = steps[index];
  const domain = domains[category];
  const selectingIssue = analysis.issues.length > 1 && !issue;
  const general = model.category === "决策" && !chosen && !issue && !analysis.background;
  const topics = selectingIssue
    ? [...new Set(analysis.issues.filter((v) => v.length <= 80))]
    : general
      ? categories.map((c) => domains[c].topics[0])
      : domain.topics;
  const reviewCategory = detectCategory(question);
  const changeDomain = !chosen && reviewCategory !== "决策" && reviewCategory !== category;
  const canConfirm =
    !!question.trim() &&
    !needsTopic(question) &&
    question.length <= 80 &&
    analyzeQuestion(question, category).issues.length === 0;
  const close = () => model.setMode(null);
  useEscape(!blocked, close);
  const heading = useCallback((node: HTMLHeadingElement | null) => {
    if (!node) return;
    const scroller = node.closest(".s3-sheet-content");
    if (scroller) scroller.scrollTop = 0;
    node.focus({ preventScroll: true });
  }, []);

  function back() {
    if (index) setIndex(index - 1);
    else if (issue) {
      setIssue("");
      setTopic("");
      setCategory(model.category);
    } else close();
  }
  function clearPicks() {
    setSituation("");
    setPriorities([]);
  }
  function chooseTopic(value: string) {
    const next = value.trim();
    const detected = detectCategory(next);
    const cat = chosen ?? (general || selectingIssue || detected !== "决策" ? detected : category);
    setCategory(cat);
    if (selectingIssue && needsTopic(next)) {
      setIssue(next);
      setTopic("");
      return;
    }
    if (needsTopic(next)) return;
    if (next !== question || cat !== category) {
      clearPicks();
      if (analysis.issues.length) setBackground("");
    }
    setQuestion(next);
    setTopic(next);
    // 只按已选的那件事追问，未选择的问题不进入卦档或 AI。
    const rest = analyzeQuestion(next, cat).steps.filter((s) => s !== "review" && s !== "topic");
    setSteps(["topic", ...rest, "review"]);
    setIndex(1);
  }
  function next() {
    if (blocked) return;
    onPulse?.();
    if (step === "topic") {
      chooseTopic(topic);
      return;
    }
    if (step === "review") {
      if (!canConfirm) return;
      if (changeDomain) {
        clearPicks();
        setCategory(reviewCategory);
        const updated = analyzeQuestion(question, reviewCategory).steps.filter(
          (s) => s !== "topic" && s !== "review",
        );
        setSteps([...updated, "review"]);
        setIndex(0);
        return;
      }
      const context: InquiryContext = {};
      if (situation.trim()) context.situation = situation.trim();
      if (priorities.length) context.priorities = priorities;
      if (background.trim()) context.background = background.trim();
      onConfirm({
        question: question.trim(),
        category,
        context: Object.keys(context).length ? context : undefined,
      });
      return;
    }
    setIndex(index + 1);
  }
  function toggle(label: string) {
    onPulse?.();
    if (step === "situation") setSituation(situation === label ? "" : label);
    else
      setPriorities(
        priorities.includes(label)
          ? priorities.filter((p) => p !== label)
          : [...priorities, label].slice(0, 2),
      );
  }
  const title = ideas
    ? "从一件小事问起"
    : step === "topic"
      ? selectingIssue
        ? "这一次，先问哪件事？"
        : "你想问的具体是哪件事？"
      : step === "situation"
        ? domain.prompt
        : step === "priority"
          ? "做选择时，你最在意什么？"
          : "这一卦，就问这件事";
  const empty = (step === "situation" && !situation.trim()) || (step === "priority" && !priorities.length);
  const hint =
    step === "topic"
      ? selectingIssue
        ? "一卦一事 · 其余问题留待下次"
        : analysis.background
          ? "原文已保留为背景，请提炼一句核心问题"
          : "选一句贴近心意的，或自己写"
      : step === "situation"
        ? "选一项，或用自己的话说"
        : step === "priority"
          ? `至多选两项 · 已选 ${priorities.length}`
          : "请核对所问，可直接修改";
  return (
    <div className="inq">
      <div className="inq-bar">
        <span>
          <StageIcon name={ideas ? "spark" : "mark"} />
          {ideas ? "问事灵感" : "明心定问"}
          {!ideas && !selectingIssue && !(step === "topic" && general) && `  ·  ${category}`}
        </span>
        <button type="button" onClick={close}>
          {ideas ? "返回" : "退出定问"} ×
        </button>
      </div>
      <div key={`${step}-${issue}`} className="inq-page" data-inquiry={step}>
        <h2 ref={heading} tabIndex={-1}>
          {title}
        </h2>
        {ideas ? (
          <div className="inq-ideas">
            {categories.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => {
                  model.update(domains[c].example);
                  model.setChosen(null);
                  onPulse?.();
                  close();
                }}
              >
                <b>{c}</b>
                <span>{domains[c].example}</span>
                <StageIcon name="arrow" />
              </button>
            ))}
            <p className="inq-note">点选带入后可修改，不会自动起卦</p>
          </div>
        ) : (
          <>
            <p className="inq-hint">{hint}</p>
            {step === "topic" && (
              <>
                <div className="inq-grid">
                  {topics.map((label) => (
                    <button
                      type="button"
                      key={label}
                      aria-pressed={topic === label}
                      onClick={() => {
                        onPulse?.();
                        if (selectingIssue && needsTopic(label)) chooseTopic(label);
                        else setTopic(label);
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <input
                  className="inq-input"
                  aria-label="具体想问的事"
                  value={topic}
                  maxLength={80}
                  placeholder="也可以自己写下具体想问的事"
                  onChange={(e) => setTopic(e.target.value)}
                />
              </>
            )}
            {(step === "situation" || step === "priority") && (
              <>
                <p className="inq-echo">「{question}」</p>
                <div className="inq-grid">
                  {Object.keys(step === "situation" ? domain.situations : domain.priorities).map((label) => {
                    const selected = step === "situation" ? situation === label : priorities.includes(label);
                    return (
                      <button
                        type="button"
                        key={label}
                        aria-pressed={selected}
                        disabled={!selected && step === "priority" && priorities.length === 2}
                        onClick={() => toggle(label)}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
                {step === "situation" && (
                  <input
                    className="inq-input"
                    aria-label="补充处境"
                    maxLength={100}
                    placeholder="也可以写一句你的处境或心愿"
                    value={Object.hasOwn(domain.situations, situation) ? "" : situation}
                    onChange={(e) => setSituation(e.target.value)}
                  />
                )}
              </>
            )}
            {step === "review" && (
              <>
                <div className="inq-paper">
                  <label>
                    心中所问 <small>{question.length} / 80</small>
                    <textarea
                      aria-label="确认所问"
                      rows={2}
                      maxLength={80}
                      value={question}
                      onChange={(e) => setQuestion(e.target.value)}
                    />
                  </label>
                  {(situation || priorities.length > 0) && (
                    <p>
                      {[situation.trim(), priorities.length && `在意${priorities.join("、")}`]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  )}
                </div>
                {changeDomain && canConfirm && (
                  <p className="inq-hint" role="status">
                    所问已转为「{reviewCategory}」，继续将清除上个领域的选择。
                  </p>
                )}
                {!canConfirm && (
                  <p className="inq-hint" role="status">
                    请写下一件具体想问的事
                  </p>
                )}
                <textarea
                  className="inq-input"
                  aria-label="补充说明"
                  rows={2}
                  maxLength={200}
                  placeholder="选填 · 时间、顾虑或不能让步的条件"
                  value={background}
                  onChange={(e) => setBackground(e.target.value)}
                />
              </>
            )}
            <div className="inq-foot">
              <button type="button" onClick={back}>
                {index || issue ? "上一步" : "返回修改"}
              </button>
              {!empty && (step === "situation" || step === "priority") && (
                <button
                  type="button"
                  onClick={() => {
                    if (step === "situation") setSituation("");
                    else setPriorities([]);
                    setIndex(index + 1);
                  }}
                >
                  跳过
                </button>
              )}
              <button
                className="inq-next"
                type="button"
                onClick={next}
                disabled={
                  blocked || (step === "topic" && needsTopic(topic)) || (step === "review" && !canConfirm)
                }
              >
                {step === "review"
                  ? changeDomain
                    ? "重新定问"
                    : needProfile
                      ? "确认并立命盘"
                      : "确认起卦"
                  : empty
                    ? "跳过此问"
                    : "下一步"}
                <StageIcon name="arrow" />
              </button>
            </div>
            <p className="inq-note">
              {step === "review" ? "补充信息存于本机卦档，点 AI 解读时才发送。" : "本机定问 · 不消耗 AI 次数"}
            </p>
          </>
        )}
      </div>
    </div>
  );
}
