/* 三维象数台：Three.js 舞台 + 国风 HUD。算法与文案全部复用现有引擎。 */
import { useEffect, useMemo, useRef, useState } from "react";
import { BRANCHES, hourBranchFromSolar } from "../core/bazi";
import { fnv1a, localFuse } from "../core/engine";
import { categories as CATEGORIES, withInquiry } from "../core/inquiry";
import type { Category, Inquiry, InquiryContext, Method, Reading } from "../core/types";
import { avoidText, favorText } from "../lib/advice";
import { type AiConfig, AiError, type AiQuota, aiInterpret, aiReady, buildBrief } from "../lib/ai";
import { sound } from "../lib/audio";
import { player } from "../lib/player";
import { buildReportText } from "../lib/report";
import { engineButtonLabel } from "../lib/result";
import {
  type ArchivedReading,
  archiveOf,
  nextAttempt,
  patchHistoryEngine,
  saveHistoryEntry,
} from "../lib/storage";
import { copyText } from "../lib/util";
import { StageClient } from "../three/client";
import type { GuaKey, Pick } from "../three/divination";
import { acceptSpace, delays, lineKind, lineName, type Sheet, sheetAfterDrag } from "../three/ritual";
import type { Phase } from "../three/stage";
import { AIReading } from "./AIReading";
import { IdeasButton, InquiryPanel, InquirySummary, useInquiry } from "./InquiryPanel";
import { MusicPlayer } from "./MusicPlayer";
import { DueBadge, FollowUp, ReviewPanel } from "./Notebook";
import { ProfileModal } from "./ProfileModal";
import { SoundToggle } from "./SoundToggle";
import { StageIcon } from "./StageIcon";
import type { UiProfile } from "./screens/ProfileScreen";

interface Props {
  blocked: boolean;
  profile: UiProfile | null;
  cfg: AiConfig;
  quota: AiQuota;
  onQuota: (patch: Partial<AiQuota>) => void;
  onOpenSettings: () => void;
  onSaveProfile: (profile: UiProfile) => void;
  onOpenHistory: () => void;
  /** WebGL 不可用时改走二维推理台 */
  onFallback: () => void;
  onShare: (data: Reading, question: string) => void;
  toast: (msg: string) => void;
}

const DAILY_QUESTION = "今日一卦：今天最需要注意什么？";

function dayKey(d = new Date()) {
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
}

function lastDaily() {
  try {
    return localStorage.getItem("xh_daily");
  } catch {
    return null;
  }
}

export function Stage3DView({
  blocked: overlayOpen,
  profile,
  cfg,
  quota,
  onQuota,
  onOpenSettings,
  onSaveProfile,
  onOpenHistory,
  onFallback,
  onShare,
  toast,
}: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<StageClient | null>(null);

  const [profileDialog, setProfileDialog] = useState<"edit" | "cast" | "daily" | null>(null);
  const blocked = overlayOpen || profileDialog !== null;
  const inquiry = useInquiry();
  const { question, update: setQuestion, category, setChosen, mode } = inquiry;
  const pendingQuestion = useRef<Inquiry | null>(null);
  const [method, setMethod] = useState<Method>("coin");
  const [reading, setReading] = useState<Reading | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [faceIndex, setFaceIndex] = useState(-1);
  const [lineIndex, setLineIndex] = useState(-1);
  const [hover, setHover] = useState<Pick | null>(null);
  const [selected, setSelected] = useState<GuaKey | null>(null);
  const [auto, setAuto] = useState(false);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sheet, setSheet] = useState<Sheet>("half");
  const [focused, setFocused] = useState(false);
  const panelRef = useRef<HTMLElement>(null);
  const drag = useRef<number | null>(null);
  const pending = useRef<ArchivedReading | null>(null);
  const [today, setToday] = useState(dayKey);
  const [dailyDate, setDailyDate] = useState(lastDaily);
  const dailyDone = dailyDate === today;
  const activeReading = useRef<Reading | null>(null);
  const handle = (
    <button
      type="button"
      className="s3-handle"
      aria-label={sheet === "peek" ? "展开面板" : sheet === "full" ? "恢复面板" : "收起面板"}
      aria-expanded={sheet !== "peek"}
      onClick={(e) => {
        if (e.detail === 0) setSheet((current) => sheetAfterDrag(current, 0));
      }}
      onPointerDown={(e) => {
        drag.current = e.clientY;
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerCancel={() => {
        drag.current = null;
      }}
      onPointerUp={(e) => {
        const y = drag.current;
        if (y === null) return;
        drag.current = null;
        setSheet((current) => sheetAfterDrag(current, e.clientY - y));
      }}
    >
      <span />
      {sheet === "peek" && (phase === "result" ? "展开断曰" : "写下心中所问")}
    </button>
  );
  const [histId, setHistId] = useState<number | undefined>(undefined);
  const [ai, setAi] = useState<{ state: "idle" | "pending" | "done" | "fail"; text: string; reason: string }>(
    {
      state: "idle",
      text: "",
      reason: "",
    },
  );

  const [glError, setGlError] = useState(false);
  useEffect(() => {
    player.setLoadDuck(ai.state === "pending");
  }, [ai.state]);

  const coarse = useMemo(() => window.matchMedia?.("(pointer: coarse)").matches ?? false, []);

  const brief = useMemo(() => {
    if (!profile) return "起卦前请先填写个人信息，建立命盘";
    const c = profile.chart;
    return `${c.starSign}座 · 生肖${c.zodiac} · 日主「${c.dayMaster}」${c.strengthLabel} · ${profile.mbti} · ${c.city.name}${c.hourBranchName}`;
  }, [profile]);

  // 跨午夜和其他标签页完成今日一卦时同步入口。
  useEffect(() => {
    const refresh = () => {
      const date = dayKey();
      if (today !== date) setToday(date);
    };
    const sync = (e: StorageEvent) => {
      if (e.key === "xh_daily" || e.key === null) setDailyDate(lastDaily());
    };
    const now = new Date();
    const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const timer = window.setTimeout(refresh, next.getTime() - now.getTime() + 50);
    window.addEventListener("focus", refresh);
    window.addEventListener("storage", sync);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("storage", sync);
    };
  }, [today]);

  /* 挂载舞台 */
  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const unavailable = () => {
      stageRef.current?.dispose();
      stageRef.current = null;
      stage = null;
      setGlError(true);
      setReady(false);
    };

    const coarse = window.matchMedia?.("(pointer: coarse)").matches ?? false;
    const hash = window.location.hash;
    const forced = hash.includes("low") ? "low" : hash.includes("high") ? "high" : null;
    let stage: StageClient | null = null;
    let chime = 0;
    /* 先让首帧 UI 画出来，再初始化 WebGL：shader 编译很重，不能抢在首屏前面 */
    const init = () => {
      try {
        const panel = panelRef.current;
        const layout = {
          width: wrap.clientWidth,
          height: wrap.clientHeight,
          panelWidth: panel?.getBoundingClientRect().right ?? 0,
          panelHeight: (panel?.offsetHeight ?? 0) + 12,
          stacked: wrap.clientWidth <= 900,
        };
        stage = new StageClient(canvas, layout, forced ?? (coarse ? "low" : "high"), {
          onError: unavailable,
          onReady: () => setReady(true),
          onPhase: (p) => {
            setPhase(p);
            setSheet("half");
            setFocused(false);
            window.clearTimeout(chime);
            player.setScene(p === "idle" ? "idle" : p === "result" ? "result" : "casting");
            if (p === "casting") sound.play("bell");
            if (p === "revealing") sound.play("paper");
            if (p === "result") {
              // 落印后才留档，避免提前揭晓和未完成就占用今日次数。
              const item = pending.current;
              pending.current = null;
              if (item) {
                if (item.question === DAILY_QUESTION) {
                  const date = dayKey(new Date(item.id));
                  setDailyDate(date);
                  try {
                    localStorage.setItem("xh_daily", date);
                  } catch {
                    // 存储受限时由页面状态记录。
                  }
                }
                if (!saveHistoryEntry(item)) toast("未能保存卦档，请检查本机存储。");
              }
              chime = window.setTimeout(() => sound.play("bell"), 180);
            }
          },
          onBusy: setBusy,
          onCue: (event) => {
            sound.play(event === "land" ? "water" : event);
            player.duckPulse();
          },
          onFaces: setFaceIndex,
          onLine: (i) => {
            setFaceIndex(-1);
            setLineIndex(i);
          },
          onHover: (p) => setHover(p),
          onSelect: (k) => {
            setSelected(k);
            if (k) setSheet((current) => (current === "full" ? "half" : current));
          },
        });
      } catch (err) {
        console.error("[stage3d] WebGL 初始化失败", err);
        setGlError(true);
        return;
      }
      stageRef.current = stage;
    };
    const timer = window.requestAnimationFrame(init);
    return () => {
      player.setLoadDuck(false);

      window.cancelAnimationFrame(timer);
      window.clearTimeout(chime);
      stage?.dispose();
      stageRef.current = null;
    };
  }, [toast]);

  useEffect(() => {
    const stage = stageRef.current,
      wrap = wrapRef.current,
      panel = panelRef.current;
    if (!ready || !stage || !wrap || !panel) return;
    const resize = () => {
      const rect = panel.getBoundingClientRect();
      const w = wrap.clientWidth;
      const stacked = w <= 900;
      const panelWidth = phase === "idle" ? rect.right : panel.offsetHeight < 72 ? 0 : w - rect.left;
      stage.resize({
        width: w,
        height: wrap.clientHeight,
        panelWidth,
        panelHeight: panel.offsetHeight + 12,
        stacked,
      });
      wrap.style.setProperty("--panel-h", `${panel.offsetHeight}px`);
    };
    const viewport = window.visualViewport;
    let keyboard = false;
    const fitViewport = () => {
      if (
        viewport &&
        viewport.height < window.innerHeight * 0.78 &&
        wrap.querySelector("textarea:focus, .inq input:focus")
      ) {
        keyboard = true;
        setSheet("full");
      } else if (keyboard && viewport && viewport.height >= window.innerHeight * 0.9) {
        keyboard = false;
        setSheet("half");
      }
      wrap.style.height = viewport ? `${viewport.height}px` : "100dvh";
      wrap.style.top = viewport ? `${viewport.offsetTop}px` : "0";
      resize();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(panel);
    observer.observe(wrap);
    viewport?.addEventListener("resize", fitViewport);
    viewport?.addEventListener("scroll", fitViewport);
    fitViewport();
    return () => {
      observer.disconnect();
      viewport?.removeEventListener("resize", fitViewport);
      viewport?.removeEventListener("scroll", fitViewport);
    };
  }, [ready, phase]);

  useEffect(() => {
    if (ready) stageRef.current?.preview(method === "time", (focused || !!mode) && phase === "idle", blocked);
  }, [method, focused, ready, phase, blocked, mode]);

  const timeMethod = reading?.meta.method === "time";
  useEffect(() => {
    if (!selected || sheet === "peek") return;
    panelRef.current?.querySelector(".s3-gua-detail")?.scrollIntoView({ block: "nearest" });
  }, [selected, sheet]);
  useEffect(() => {
    if (!(auto || timeMethod) || busy || blocked || phase !== "casting" || lineIndex >= 5) return;
    const id = window.setTimeout(() => void stageRef.current?.toss(), timeMethod ? delays.time : delays.coin);
    return () => window.clearTimeout(id);
  }, [auto, timeMethod, busy, phase, lineIndex, blocked]);

  useEffect(() => {
    if (phase !== "casting" || timeMethod) return;
    const onKey = (e: KeyboardEvent) => {
      if (!acceptSpace(e, blocked || !!wrapRef.current?.querySelector(".mp.open"))) return;
      e.preventDefault();
      void stageRef.current?.toss();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phase, timeMethod, blocked]);

  // 所有入口都必须携带本人已确认的命盘，确认前不消耗次数、不生成卦象。
  function cast(person: UiProfile | null, q: string, cat: Category, m: Method, context?: InquiryContext) {
    const stage = stageRef.current;
    if (!stage || stage.currentPhase === "casting" || stage.currentPhase === "revealing") return;
    if (!person) {
      pendingQuestion.current = { question: q, category: cat, context };
      setProfileDialog(q === DAILY_QUESTION ? "daily" : "cast");
      return;
    }
    const hkey = fnv1a(`${person.key}|${q}|${cat}`).toString(36);
    const attempt = nextAttempt(hkey);
    const data = withInquiry(
      localFuse(person, q, cat, m, attempt, new Date()),
      context,
      q === DAILY_QUESTION ? "" : q,
    );
    inquiry.setMode(null);
    pendingQuestion.current = null;
    const item = archiveOf({ data, engine: "local", aiText: "", fallbackReason: "" }, q, person.mbti);
    pending.current = item;
    setQuestion(q);
    setHistId(item.id);
    setReading(data);
    setLineIndex(-1);
    setAi({ state: "idle", text: "", reason: "" });
    activeReading.current = data;
    stage.setReading(data, q);
  }

  function confirmInquiry(q: Inquiry) {
    if (q.question === DAILY_QUESTION) return onDaily(profile);
    cast(profile, q.question, q.category, method, q.context);
  }

  function onCast() {
    if (blocked) return;
    if (!question.trim()) {
      if (!profile) setProfileDialog("edit");
      else toast("先写下心中所问，或点「看看灵感」");
      return;
    }
    if (question.trim() === DAILY_QUESTION) return onDaily(profile);
    inquiry.begin(confirmInquiry);
  }

  function onDaily(person: UiProfile | null) {
    if (!ready) return;
    const date = dayKey();
    setToday(date);
    if (dailyDate === date || lastDaily() === date) {
      setDailyDate(date);
      toast("今日已起过卦，明日再来");
      return;
    }
    cast(person, DAILY_QUESTION, "决策", "coin");
  }

  function confirmProfile(person: UiProfile) {
    onSaveProfile(person);
    setProfileDialog(null);
    // 直接使用表单返回的命盘，避免读取上一帧的空档案。
    if (profileDialog === "daily") onDaily(person);
    const q = pendingQuestion.current;
    if (profileDialog === "cast" && q) cast(person, q.question, q.category, method, q.context);
  }

  function onAgain() {
    if (!reading || question === DAILY_QUESTION) return;
    cast(profile, question.trim(), reading.meta.category, reading.meta.method, reading.guidance?.context);
  }

  function onReask() {
    setQuestion("");
    inquiry.setMode(null);
    setChosen(null);
    activeReading.current = null;
    stageRef.current?.reset();
    setReading(null);
    setLineIndex(-1);
    setSelected(null);
    setAi({ state: "idle", text: "", reason: "" });
  }

  async function onCopy() {
    if (!reading || !profile) return;
    const text = buildReportText({
      data: reading,
      question,
      mbti: profile.mbti,
      engine: ai.state === "done" ? "ai" : "local",
      aiText: ai.text,
      fallbackReason: "",
      modelLabel: quota.model,
    });
    toast((await copyText(text)) ? "断曰已复制到剪贴板" : "复制失败，请手动选择文本");
  }

  async function askAI() {
    if (!reading || !profile || ai.state === "pending" || ai.state === "done") return;
    if (!aiReady(cfg, quota).ok) return onOpenSettings();
    setAi({ state: "pending", text: "", reason: "" });
    try {
      const {
        text,
        quota: patch,
        followUp,
      } = await aiInterpret(
        cfg,
        buildBrief(
          reading,
          { key: profile.key, mbti: profile.mbti, chart: profile.chart },
          profile.gender,
          question,
          reading.meta.category,
        ),
      );
      if (patch) onQuota(patch);
      if (activeReading.current === reading) setAi({ state: "done", text, reason: "" });
      if (
        !patchHistoryEngine(
          histId,
          { data: reading, engine: "ai", aiText: text, fallbackReason: "", histId },
          followUp,
        )
      )
        toast("未能更新卦档，请检查本机存储。");
    } catch (err) {
      if (err instanceof AiError && err.code === "quota") onQuota({ remaining: 0 });
      if (activeReading.current === reading)
        setAi({ state: "fail", text: "", reason: err instanceof Error ? err.message : String(err) });
    }
  }

  function expandNotebook() {
    if (window.matchMedia("(max-width: 900px)").matches) setSheet("full");
  }
  const hoverText = useMemo(() => {
    if (!reading || !hover) return "";
    if (hover.kind === "line") {
      const v = reading.cast.lines[hover.index];
      const moving = reading.cast.moving.indexOf(hover.index) !== -1;
      const tip =
        moving && reading.mainYao && reading.cast.moving[0] === hover.index
          ? ` · ${reading.mainYao.tip}`
          : "";
      return `${lineName(v, hover.index)} · ${lineKind(v)}${tip}`;
    }
    const card = reading.guas.find((g) => g.key === hover.key);
    return card ? `${card.label}「${card.gua.name}」· ${card.gua.jian}` : "";
  }, [reading, hover]);

  const selCard = reading?.guas.find((g) => g.key === selected) ?? null;
  const faceValue = reading?.cast.lines[faceIndex];
  const linesDone = lineIndex + 1;

  if (glError) {
    return (
      <div className="stage3d">
        <div className="s3-gl-error">
          <b>当前环境无法启用 WebGL</b>
          <p>
            三维象数台需要 WebGL。请换用较新的 Chrome / Safari / Edge，或在浏览器设置里打开硬件加速后重试。
          </p>
          <button className="s3-primary" type="button" onClick={onFallback}>
            改用二维推理台
          </button>
        </div>
      </div>
    );
  }

  const scene = (
    <div
      className="stage3d"
      ref={wrapRef}
      data-phase={phase}
      data-sheet={sheet}
      data-ready={ready}
      inert={blocked}
    >
      <div className="s3-surface" ref={canvasRef} />
      <header className="s3-top">
        <div className="s3-brand">
          <StageIcon name="mark" />
          <b>上善若水</b>
          <span>象数推理台</span>
        </div>
        <div className="s3-top-right">
          <MusicPlayer className="mp compact" />
          <SoundToggle className="s3-tool" />
          <button
            className="s3-tool"
            type="button"
            aria-label="引擎设置"
            title={engineButtonLabel(cfg, quota)}
            onClick={onOpenSettings}
          >
            <StageIcon name="settings" />
            <span>引擎</span>
          </button>
          <button className="s3-tool" type="button" aria-label="卦档" onClick={onOpenHistory}>
            <StageIcon name="book" />
            <span>卦档</span>
            <DueBadge />
          </button>
        </div>
      </header>
      <button
        type="button"
        className="s3-home"
        aria-label="恢复默认视角"
        title="恢复默认视角"
        onClick={() => stageRef.current?.restore()}
      >
        <StageIcon name="view" />
      </button>
      {phase === "idle" && (
        <section key="ask" ref={panelRef} className="s3-panel s3-ask">
          {handle}
          <div className="s3-sheet-content">
            {mode ? (
              <InquiryPanel
                model={inquiry}
                blocked={blocked}
                needProfile={!profile}
                onConfirm={confirmInquiry}
                onPulse={() => stageRef.current?.answerRipple()}
              />
            ) : (
              <>
                <div className="s3-ask-head">
                  <div className="s3-kicker">月映万象 · 水静心明</div>
                  <h1>
                    观其象而玩其辞
                    <span className="s3-stamp" aria-hidden="true">
                      若水
                    </span>
                  </h1>
                  <p>
                    一事一问，{method === "coin" ? "铜钱落水，六爻成象" : "按本地时辰取数，时辰内卦象相同"}
                  </p>
                </div>
                <div className="s3-prompt">
                  <div className="s3-labels">
                    <label htmlFor="s3-question">心中所问</label>
                    <button
                      className="s3-birth"
                      type="button"
                      onClick={() => setProfileDialog("edit")}
                      title={brief}
                    >
                      <StageIcon name="profile" />
                      {profile ? "我的命盘 · 修改" : "填写个人命盘"}
                      <span aria-hidden="true">›</span>
                    </button>
                  </div>
                  <textarea
                    id="s3-question"
                    value={question}
                    maxLength={200}
                    placeholder="例如，我该接受新的工作机会吗？"
                    onFocus={() => {
                      setFocused(true);
                    }}
                    onBlur={() => {
                      setFocused(false);
                    }}
                    onChange={(e) => setQuestion(e.target.value)}
                  />
                  <div className="s3-under">
                    <label className="s3-field">
                      领域
                      <select value={category} onChange={(e) => setChosen(e.target.value as Category)}>
                        {CATEGORIES.map((c) => (
                          <option value={c} key={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </label>
                    <IdeasButton model={inquiry} />
                    <span>{question.length} / 200</span>
                  </div>
                </div>
                <div className="s3-methods">
                  <button type="button" aria-pressed={method === "coin"} onClick={() => setMethod("coin")}>
                    <StageIcon name="coin" />
                    铜钱摇卦
                  </button>
                  <button type="button" aria-pressed={method === "time"} onClick={() => setMethod("time")}>
                    <StageIcon name="time" />
                    梅花时间卦
                  </button>
                </div>
                <button className="s3-primary s3-cta" type="button" disabled={!ready} onClick={onCast}>
                  {!ready
                    ? "水镜初启…"
                    : inquiry.guide && question.trim() !== DAILY_QUESTION
                      ? "明心定问"
                      : profile
                        ? "入局起卦"
                        : question.trim().length > 0
                          ? "立命盘后起卦"
                          : "先立命盘"}
                  <StageIcon name="arrow" />
                </button>
                <button
                  className="s3-daily"
                  type="button"
                  onClick={() => onDaily(profile)}
                  disabled={!ready || dailyDone}
                >
                  <StageIcon name="daily" />
                  {dailyDone ? "今日已起卦 · 明日再来" : "今日一卦"}
                </button>
                <p className="s3-note">
                  仅供娱乐。主动使用 AI 时发送所问、补充信息与命盘摘要。
                  <span>原创设计 · 盆鱼宴杭州分宴</span>
                </p>
              </>
            )}
          </div>
        </section>
      )}
      {(phase === "casting" || phase === "revealing") && reading && (
        <section ref={panelRef} className="s3-panel s3-cast">
          <h1 className="s3-q">「{question}」</h1>
          <div className="s3-lines" role="img" aria-label={`已成 ${linesDone} 爻`}>
            {reading.cast.lines.map((v, i) => (
              <i
                key={lineName(v, i)}
                className={
                  i < linesDone ? `on ${v % 2 ? "yang" : "yin"} ${v === 6 || v === 9 ? "moving" : ""}` : ""
                }
              />
            ))}
          </div>
          <div className="s3-tip" data-settled={!!faceValue} aria-live="polite">
            {phase === "revealing"
              ? "六爻已成 · 静观其象"
              : faceValue
                ? `第 ${faceIndex + 1} 爻 · ${["三花", "一字两花", "两字一花", "三字"][faceValue - 6]} · ${lineKind(faceValue)}`
                : timeMethod
                  ? `梅花时间卦 · ${BRANCHES[hourBranchFromSolar(reading.meta.time.getHours())]}时成象`
                  : `第 ${Math.min(linesDone + 1, 6)} 爻 · ${busy ? "铜钱落水，静候成爻" : auto ? "自动连掷中" : coarse ? "轻触水面掷钱" : "点击水面或按空格掷钱"}`}
          </div>
          {!timeMethod && phase === "casting" && (
            <div className="s3-row">
              <button
                className="s3-primary"
                type="button"
                disabled={busy}
                onClick={() => void stageRef.current?.toss()}
              >
                掷钱
              </button>
              <label className="s3-check">
                <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} />
                自动连掷
              </label>
            </div>
          )}
        </section>
      )}
      {phase === "result" && reading && (
        <section key="result" ref={panelRef} className="s3-panel s3-result">
          {handle}
          <button
            className="s3-fold-toggle"
            type="button"
            aria-expanded={sheet !== "peek"}
            onClick={() => setSheet(sheet === "peek" ? "half" : "peek")}
          >
            {sheet === "peek" ? "展开断曰" : "收起"}
          </button>
          <div className="s3-sheet-content">
            <div className="s3-kicker">断曰 · {reading.ben.name}</div>
            <h1 className="s3-q s3-q-result">「{question}」</h1>
            <div className="s3-verdict">
              <b>{reading.verdict.word}</b>
              <span>{reading.guidance?.sub ?? reading.verdict.sub}</span>
            </div>
            <p className="s3-line">{reading.guidance?.line ?? reading.verdict.line}</p>
            <AIReading
              cfg={cfg}
              quota={quota}
              pending={ai.state === "pending"}
              text={ai.text}
              error={ai.reason}
              onGenerate={askAI}
              onSettings={onOpenSettings}
            />
            <FollowUp key={histId} id={histId} expand={expandNotebook} />
            <InquirySummary context={reading.guidance?.context} />
            <div className="s3-triad">
              <span>势 · {reading.tide.val}</span>
              <span>机 · {reading.moment.val}</span>
              <span>己 · {reading.self.val}</span>
            </div>
            <div className="s3-yiji">
              <div>
                <i>宜</i>
                <span>{reading.guidance?.favor ?? favorText(reading.meta.category)}</span>
              </div>
              <div>
                <i>忌</i>
                <span>{reading.guidance?.avoid ?? avoidText(reading.meta.category)}</span>
              </div>
            </div>
            <div className="s3-acts-head">先 做 三 件 事</div>
            <ol className="s3-acts">
              {reading.acts.slice(0, 3).map((a) => (
                <li key={a}>{a}</li>
              ))}
            </ol>
            <ReviewPanel key={`review-${histId}`} id={histId} expand={expandNotebook} />
            <h2 className="s3-acts-head">观 象 释 卦</h2>
            <div className="s3-guas">
              {reading.guas.map((g) => (
                <button
                  key={g.key}
                  aria-pressed={selected === g.key}
                  type="button"
                  className={selected === g.key ? "on" : ""}
                  onClick={() => stageRef.current?.selectGua(selected === g.key ? null : g.key)}
                >
                  <i>{g.label}</i>
                  <b>{g.gua.name}</b>
                  <span>{g.still ? "六爻安静" : g.pos}</span>
                </button>
              ))}
            </div>
            {selCard && (
              <div className="s3-gua-detail">
                <b>
                  {selCard.label}「{selCard.gua.name}」
                </b>
                <p>卦辞：{selCard.gua.guaci}</p>
                <p>{selCard.gua.jian}</p>
                <p className="s3-adv">{selCard.gua.adv}</p>
              </div>
            )}
            <details className="s3-fold">
              <summary>推理链</summary>
              <ol>
                {reading.chain.map((s) => (
                  <li key={s.tag}>
                    <i>{s.tag}</i>
                    {s.text}
                  </li>
                ))}
              </ol>
            </details>
            <details className="s3-fold">
              <summary>卦象详解</summary>
              {reading.sections
                .find((section) => section.id === "iching")
                ?.paras.map((text) => (
                  <p key={text}>{text}</p>
                ))}
            </details>
            <div className="s3-row s3-actions">
              <button
                className="s3-btn"
                type="button"
                onClick={onAgain}
                disabled={question === DAILY_QUESTION}
              >
                {question === DAILY_QUESTION ? "今日已起卦" : "再起一卦"}
              </button>
              <button className="s3-btn" type="button" onClick={onReask}>
                换一问
              </button>
              <button className="s3-btn" type="button" onClick={() => void onCopy()}>
                复制断曰
              </button>
              <button className="s3-btn" type="button" onClick={() => onShare(reading, question)}>
                分享卦签
              </button>
            </div>
          </div>
        </section>
      )}

      {hoverText && <div className="s3-hover">{hoverText}</div>}
      {phase === "idle" && (
        <div className="s3-hint">{coarse ? "轻触水面 · 双指缩放" : "拖动旋转　·　滚轮缩放　·　轻触水面"}</div>
      )}
    </div>
  );

  return (
    <>
      {scene}
      {profileDialog && (
        <ProfileModal
          initial={profile}
          confirmLabel={
            profileDialog === "daily"
              ? "确认命盘 · 今日一卦"
              : profileDialog === "cast"
                ? "确认命盘并起卦"
                : "保存命盘"
          }
          onClose={() => setProfileDialog(null)}
          onConfirm={confirmProfile}
          toast={toast}
        />
      )}
    </>
  );
}
