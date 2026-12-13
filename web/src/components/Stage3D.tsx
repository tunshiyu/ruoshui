/* 三维象数台：Three.js 舞台 + 国风 HUD。算法与文案全部复用现有引擎。 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { detectCategory, fnv1a, localFuse } from "../core/engine";
import type { Category, Method, Reading } from "../core/types";
import { avoidText, favorText } from "../lib/advice";
import { type AiConfig, type AiQuota, aiInterpret, aiReady, buildBrief } from "../lib/ai";
import { sound } from "../lib/audio";
import { player } from "../lib/player";
import { buildReportText } from "../lib/report";
import { engineButtonLabel } from "../lib/result";
import { archiveOf, nextAttempt, patchHistoryEngine, saveHistoryEntry } from "../lib/storage";
import { copyText } from "../lib/util";
import { type GuaKey, lineKind, lineName, type Pick } from "../three/divination";
import { type Phase, Stage3D } from "../three/stage";
import { Masthead } from "./Chrome";
import { MusicPlayer } from "./MusicPlayer";
import { SoundToggle } from "./SoundToggle";
import type { UiProfile } from "./screens/ProfileScreen";

interface Props {
  profile: UiProfile;
  /** 没有本地档案时套用试玩档案 */
  isDemo: boolean;
  cfg: AiConfig;
  quota: AiQuota;
  onQuota: (patch: Partial<AiQuota>) => void;
  onOpenSettings: () => void;
  onOpenProfile: () => void;
  onOpenHistory: () => void;
  /** WebGL 不可用时改走二维推理台 */
  onFallback: () => void;
  onShare: (data: Reading, question: string) => void;
  toast: (msg: string) => void;
}

const CATEGORIES: Category[] = ["事业", "感情", "财富", "学业", "决策"];

export function Stage3DView({
  profile,
  isDemo,
  cfg,
  quota,
  onQuota,
  onOpenSettings,
  onOpenProfile,
  onOpenHistory,
  onFallback,
  onShare,
  toast,
}: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<Stage3D | null>(null);

  const [question, setQuestion] = useState("");
  const [category, setCategory] = useState<Category>("决策");
  const [method, setMethod] = useState<Method>("coin");
  const [reading, setReading] = useState<Reading | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [lineIndex, setLineIndex] = useState(-1);
  const [hover, setHover] = useState<Pick | null>(null);
  const [selected, setSelected] = useState<GuaKey | null>(null);
  const [auto, setAuto] = useState(false);
  const [folded, setFolded] = useState(false);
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
    const c = profile.chart;
    return `${c.starSign}座 · 生肖${c.zodiac} · 日主「${c.dayMaster}」${c.strengthLabel} · ${profile.mbti} · ${c.city.name}${c.hourBranchName}`;
  }, [profile]);

  /* 挂载舞台 */
  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const coarse = window.matchMedia?.("(pointer: coarse)").matches ?? false;
    const hash = window.location.hash;
    const forced = hash.includes("low") ? "low" : hash.includes("high") ? "high" : null;
    let stage: Stage3D | null = null;
    let ro: ResizeObserver | null = null;
    /* 先让首帧 UI 画出来，再初始化 WebGL：shader 编译很重，不能抢在首屏前面 */
    const init = () => {
      try {
        stage = new Stage3D(canvas, {
          quality: forced ?? (coarse ? "low" : "high"),
          events: {
            onPhase: (p) => {
              setPhase(p);
              player.setScene(p === "idle" ? "idle" : p === "result" ? "result" : "casting");
              if (p === "casting") sound.play("bell");
              if (p === "revealing") sound.play("paper");
              if (p === "result") {
                sound.play("seal");
                player.duckPulse();
                window.setTimeout(() => sound.play("bell"), 180);
              }
            },
            onLine: (i) => {
              setLineIndex(i);
              sound.play("water");
              player.duckPulse();
            },
            onHover: (p) => setHover(p),
            onSelect: (k) => setSelected(k),
          },
        });
      } catch (err) {
        console.error("[stage3d] WebGL 初始化失败", err);
        setGlError(true);
        return;
      }
      stageRef.current = stage;
      ro = new ResizeObserver(() => stage?.resize(wrap.clientWidth, wrap.clientHeight));
      ro.observe(wrap);
    };
    const timer = window.setTimeout(init, 60);
    return () => {
      window.clearTimeout(timer);
      ro?.disconnect();
      stage?.dispose();
      stageRef.current = null;
    };
  }, []);

  /* 自动连掷 */
  /* 梅花时间卦不需要掷钱：六爻按时间自动成卦 */
  const timeMethod = reading?.meta.method === "time";
  const autoToss = auto || timeMethod;

  useEffect(() => {
    if (!autoToss || phase !== "casting" || lineIndex >= 5) return;
    const id = window.setTimeout(
      () => {
        if (!timeMethod) {
          sound.play("coin");
          player.duckPulse();
        }
        void stageRef.current?.toss();
      },
      timeMethod ? 420 : 650,
    );
    return () => window.clearTimeout(id);
  }, [autoToss, timeMethod, phase, lineIndex]);

  /* 空格掷钱 */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = document.activeElement?.tagName;
      if (e.code !== "Space" || tag === "TEXTAREA" || tag === "INPUT" || tag === "SELECT") return;
      e.preventDefault();
      if (phase === "casting" && !timeMethod) {
        sound.play("coin");
        player.duckPulse();
        void stageRef.current?.toss();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phase, timeMethod]);

  const cast = useCallback(
    (q: string, cat: Category, m: Method) => {
      const hkey = fnv1a(`${profile.key}|${q}|${cat}`).toString(36);
      const attempt = nextAttempt(hkey);
      const data = localFuse(profile, q, cat, m, attempt, new Date());
      const item = archiveOf({ data, engine: "local", aiText: "", fallbackReason: "" }, q, profile.mbti);
      saveHistoryEntry(item);
      setHistId(item.id);
      setReading(data);
      setLineIndex(-1);
      setAi({ state: "idle", text: "", reason: "" });
      setFolded(false);
      stageRef.current?.setReading(data, q);
    },
    [profile],
  );

  function onCast() {
    const q = question.trim();
    if (q.length < 4) {
      toast("问题太短了，具体一点，命运才好作答");
      return;
    }
    if (q.length > 60) {
      toast("问题请控制在 60 字以内");
      return;
    }
    sound.play("bell");
    cast(q, category, method);
  }

  /* 今日一卦：每天一次，给回访一个固定理由 */
  const dayKey = (() => {
    const d = new Date();
    return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
  })();
  const [dailyDone, setDailyDone] = useState(() => {
    try {
      return localStorage.getItem("xh_daily") === dayKey;
    } catch {
      return false;
    }
  });

  function onDaily() {
    if (dailyDone) {
      toast("今日已起过卦，明日再来");
      return;
    }
    try {
      localStorage.setItem("xh_daily", dayKey);
    } catch {
      /* 隐私模式忽略 */
    }
    setDailyDone(true);
    const q = "今日一卦：今天最需要注意什么？";
    setQuestion(q);
    sound.play("bell");
    cast(q, "决策", "coin");
  }

  function onAgain() {
    if (!reading) return;
    cast(question.trim() || "此问", reading.meta.category, reading.meta.method);
  }

  function onReask() {
    stageRef.current?.reset();
    setReading(null);
    setLineIndex(-1);
    setSelected(null);
    setAi({ state: "idle", text: "", reason: "" });
  }

  async function onCopy() {
    if (!reading) return;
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
    if (!reading) return;
    const ready = aiReady(cfg, quota);
    if (!ready.ok) {
      const reason =
        ready.reason === "off"
          ? "AI 引擎未开启"
          : ready.reason === "quota"
            ? "内置体验额度已用完"
            : "未配置代理地址";
      setAi({ state: "fail", text: "", reason });
      return;
    }
    setAi({ state: "pending", text: "", reason: "" });
    try {
      const { text, quota: patch } = await aiInterpret(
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
      setAi({ state: "done", text, reason: "" });
      patchHistoryEngine(histId, { data: reading, engine: "ai", aiText: text, fallbackReason: "", histId });
    } catch (err) {
      setAi({ state: "fail", text: "", reason: err instanceof Error ? err.message : String(err) });
    }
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

  return (
    <div className="stage3d" ref={wrapRef}>
      <canvas className="stage3d-canvas" ref={canvasRef} />
      <Masthead />

      <header className="s3-top">
        <div className="s3-brand">
          <b>上善若水</b>
          <span>三维象数台</span>
        </div>
        <div className="s3-top-right">
          <MusicPlayer />
          <SoundToggle className="s3-btn" />
          <button
            className="s3-btn"
            type="button"
            title={engineButtonLabel(cfg, quota)}
            onClick={onOpenSettings}
          >
            <span className="lbl-full">{engineButtonLabel(cfg, quota)}</span>
            <span className="lbl-short">引擎</span>
          </button>
          <button className="s3-btn" type="button" onClick={onOpenHistory}>
            卦档
          </button>
        </div>
      </header>

      {phase === "idle" && (
        <section className="s3-panel s3-ask">
          <span className="s3-seal" aria-hidden="true">
            {"若\n水"}
          </span>
          <div className="s3-ask-head">
            <span className="s3-tag">观象 · 玩辞 · 断曰</span>
            <h1>观其象而玩其辞</h1>
            <p>
              一事一问，铜钱落水，六爻成象
              <span className="s3-sub2">易经 × 八字 × 人格，同一套算法</span>
            </p>
          </div>
          <div className="s3-profile-row">
            <span className={`s3-profile-tag${isDemo ? " demo" : ""}`}>{isDemo ? "试玩档案" : "命盘"}</span>
            <span className="s3-profile-brief">{brief}</span>
            <button className="s3-link" type="button" onClick={onOpenProfile}>
              {isDemo ? "立命盘" : "修改"}
            </button>
          </div>
          <textarea
            value={question}
            maxLength={60}
            placeholder="例如：三个月内我该不该接受那个新项目的机会？"
            onChange={(e) => {
              const v = e.target.value;
              setQuestion(v);
              if (v.trim()) setCategory(detectCategory(v));
            }}
          />
          <div className="s3-row">
            <label className="s3-field">
              <span>领域</span>
              <select value={category} onChange={(e) => setCategory(e.target.value as Category)}>
                {CATEGORIES.map((c) => (
                  <option value={c} key={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
            <div className="s3-methods">
              <button
                type="button"
                className={method === "coin" ? "on" : ""}
                onClick={() => setMethod("coin")}
              >
                铜钱摇卦
              </button>
              <button
                type="button"
                className={method === "time" ? "on" : ""}
                onClick={() => setMethod("time")}
              >
                梅花时间卦
              </button>
            </div>
          </div>
          <ol className="s3-steps">
            <li>
              <i>一</i>书问
            </li>
            <li>
              <i>二</i>掷钱
            </li>
            <li>
              <i>三</i>观象
            </li>
          </ol>
          <button className="s3-primary s3-cta" type="button" onClick={onCast}>
            入局起卦
          </button>
          <button className="s3-ghost" type="button" onClick={onDaily} disabled={dailyDone}>
            {dailyDone ? "今日已起卦 · 明日再来" : "今日一卦 · 每日一次"}
          </button>
          <p className="s3-note">
            民俗娱乐演绎，不构成决策依据；档案仅存本地，启用 AI 时问题与命盘摘要经代理转发。
            <span className="s3-credit">原创设计 · 作者：盆鱼宴杭州分宴</span>
          </p>
        </section>
      )}

      {phase === "casting" && reading && (
        <section className="s3-panel s3-cast">
          <h1 className="s3-q">「{question}」</h1>
          <div className="s3-lines">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <i key={i} className={i < linesDone ? "on" : ""} />
            ))}
          </div>
          <div className="s3-tip">
            {timeMethod
              ? "梅花时间卦 · 依时成卦中……"
              : `第 ${Math.min(linesDone + 1, 6)} 爻 · 点击水面或按钮掷钱（空格亦可）`}
          </div>
          {!timeMethod && (
            <div className="s3-row">
              <button
                className="s3-primary"
                type="button"
                onClick={() => {
                  sound.play("coin");
                  player.duckPulse();
                  void stageRef.current?.toss();
                }}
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

      {phase === "revealing" && (
        <section className="s3-panel s3-cast">
          <h1 className="s3-q">「{question}」</h1>
          <div className="s3-tip">六爻已成 · 观象推演中……</div>
        </section>
      )}

      {phase === "result" && reading && (
        <section className={`s3-panel s3-result${folded ? " folded" : ""}`}>
          <button className="s3-fold-toggle" type="button" onClick={() => setFolded((f) => !f)}>
            {folded ? "展开断曰" : "收起"}
          </button>
          <h1 className="s3-q s3-q-result">「{question}」</h1>
          <div className="s3-verdict">
            <b>{reading.verdict.word}</b>
            <span>{reading.verdict.sub}</span>
          </div>
          <p className="s3-line">{reading.verdict.line}</p>
          <div className="s3-triad">
            <span>势 · {reading.tide.val}</span>
            <span>机 · {reading.moment.val}</span>
            <span>己 · {reading.self.val}</span>
          </div>
          <div className="s3-yiji">
            <div>
              <i>宜</i>
              <span>{favorText(reading.meta.category)}</span>
            </div>
            <div>
              <i>忌</i>
              <span>{avoidText(reading.meta.category)}</span>
            </div>
          </div>
          <div className="s3-acts-head">先 做 三 件 事</div>
          <ol className="s3-acts">
            {reading.acts.slice(0, 3).map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ol>
          <div className="s3-guas">
            {reading.guas.map((g) => (
              <button
                key={g.key}
                type="button"
                className={selected === g.key ? "on" : ""}
                onClick={() => stageRef.current?.selectGua(selected === g.key ? null : g.key)}
              >
                <i>{g.label}</i>
                <b>{g.gua.name}</b>
                <span>{g.pos}</span>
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
            <summary>行动清单</summary>
            <ol>
              {reading.acts.map((a) => (
                <li key={a}>{a}</li>
              ))}
            </ol>
          </details>
          <div className="s3-ai">
            {ai.state === "done" && <p className="s3-ai-text">{ai.text}</p>}
            {ai.state === "pending" && <p className="s3-ai-pending">AI 断语推演中，约需数秒……</p>}
            {ai.state === "fail" && (
              <p className="s3-ai-fail">AI 断语未生成：{ai.reason}。本地推演不受影响。</p>
            )}
            <button
              className="s3-btn"
              type="button"
              onClick={() => void askAI()}
              disabled={ai.state === "pending"}
            >
              {ai.state === "pending" ? "AI 推演中……" : "AI 断语"}
            </button>
          </div>
          <div className="s3-row">
            <button className="s3-primary" type="button" onClick={onAgain}>
              再起一卦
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
        </section>
      )}

      {hoverText && <div className="s3-hover">{hoverText}</div>}
      <div className="s3-hint">
        {coarse ? "拖拽旋转 · 双指缩放 · 点击水面起涟漪" : "拖拽旋转 · 滚轮缩放 · 点击水面起涟漪"}
      </div>
    </div>
  );
}
