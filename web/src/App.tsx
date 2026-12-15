/* 四步流程编排：档案 → 设问 → 起课 → 断曰，以及档案/设置/卦签三个弹层 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Masthead, SiteFoot, SiteHead, Steps, Toast } from "./components/Chrome";
import { HistoryDrawer } from "./components/HistoryDrawer";
import { Notebook } from "./components/Notebook";
import { SettingsModal } from "./components/SettingsModal";
import { SharedScreen } from "./components/SharedScreen";
import { ShareModal } from "./components/ShareModal";
import { Stage3DView } from "./components/Stage3D";
import { AskScreen } from "./components/screens/AskScreen";
import type { UiProfile } from "./components/screens/ProfileScreen";
import { ProfileScreen } from "./components/screens/ProfileScreen";
import { ResultScreen } from "./components/screens/ResultScreen";
import { RitualScreen } from "./components/screens/RitualScreen";
import { buildChart } from "./core/bazi";
import { MBTI_PROFILES } from "./core/data/mbti";
import { fnv1a, localFuse } from "./core/engine";
import { withInquiry } from "./core/inquiry";
import type { Category, Inquiry, Method, Reading } from "./core/types";
import type { AiConfig, AiQuota } from "./lib/ai";
import {
  aiInterpret,
  aiReady,
  buildBrief,
  defaultAiConfig,
  defaultQuota,
  loadAiConfig,
  refreshQuota,
  saveAiConfig,
} from "./lib/ai";
import { installPlayerAutostart, player } from "./lib/player";
import { buildReportText } from "./lib/report";
import type { ResultState } from "./lib/result";
import { engineButtonLabel } from "./lib/result";
import { parseShareHash, type SharePayload } from "./lib/shareLink";
import type { ArchivedReading } from "./lib/storage";
import {
  archiveOf,
  loadStoredProfile,
  nextAttempt,
  patchHistoryEngine,
  saveHistoryEntry,
  saveStoredProfile,
} from "./lib/storage";
import { copyText } from "./lib/util";

/* 三维舞台是主页：静态导入，让 three.js 与主包并行下载，不多一级瀑布 */

type Screen = "profile" | "ask" | "ritual" | "result";

const SCREEN_INDEX: Record<Screen, number> = { profile: 0, ask: 1, ritual: 2, result: 3 };

/** 用本地存的档案重建命盘（命盘不落盘，每次按生辰重算） */
function initialProfile(): UiProfile | null {
  const saved = loadStoredProfile();
  if (!saved?.birth) return null;
  const b = saved.birth;
  const chart = buildChart(b);
  const key = fnv1a(
    `${b.y}-${String(b.m).padStart(2, "0")}-${String(b.d).padStart(2, "0")}|${
      b.hourKnown ? b.hour : "?"
    }|${saved.gender}|${saved.city.toLowerCase()}|${saved.mbti}`,
  ).toString(36);
  return { birth: b, gender: saved.gender, city: saved.city, mbti: saved.mbti, chart, key };
}

function briefOf(p: UiProfile): string {
  const c = p.chart;
  const m = MBTI_PROFILES[p.mbti];
  return `${c.starSign}座 · 生肖${c.zodiac} · 日主「${c.dayMaster}」${c.strengthLabel} · ${p.mbti}${m.title} · ${c.city.name}${c.hourBranchName}`;
}

export default function App() {
  const [screen, setScreen] = useState<Screen>("profile");
  const [profile, setProfile] = useState<UiProfile | null>(initialProfile);
  const brief = profile ? briefOf(profile) : "";

  const [question, setQuestion] = useState("");
  const [category, setCategory] = useState<Category>("决策");
  const [method, setMethod] = useState<Method>("coin");
  const [attempt, setAttempt] = useState(1);

  const [ritual, setRitual] = useState<{ data: ReturnType<typeof localFuse>; token: number } | null>(null);
  const [result, setResult] = useState<ResultState | null>(null);

  const [cfg, setCfg] = useState<AiConfig>(defaultAiConfig);
  const [quota, setQuota] = useState<AiQuota>(defaultQuota);

  const [historyOpen, setHistoryOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [share3d, setShare3d] = useState<{ data: Reading; question: string } | null>(null);
  /* 三维台是唯一入口；#2d 仅作为 WebGL 不可用时的降级路由 */
  const [stage3d, setStage3d] = useState(() => {
    if (typeof window === "undefined") return true;
    const h = window.location.hash;
    return !h.startsWith("#2d") && !parseShareHash(h);
  });
  const [shared, setShared] = useState<SharePayload | null>(() =>
    typeof window === "undefined" ? null : parseShareHash(window.location.hash),
  );
  const [toastMsg, setToastMsg] = useState("");
  const toastTimer = useRef<number | null>(null);

  const toast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToastMsg(""), 2600);
  }, []);

  const tokenRef = useRef(0);

  /* 首屏：读取引擎配置与额度 */
  useEffect(() => {
    setCfg(loadAiConfig());
  }, []);
  /* 背景音乐：首次用户手势后自动开播 */
  useEffect(() => installPlayerAutostart(), []);
  /* 二维流程同样按界面状态切池 */
  useEffect(() => {
    player.setScene(screen === "ritual" ? "casting" : screen === "result" ? "result" : "idle");
  }, [screen]);
  /* 打开卦签卡时临时切到「回访」池 */
  useEffect(() => {
    player.flashScene(shareOpen || share3d ? "share" : null);
  }, [shareOpen, share3d]);
  useEffect(() => {
    let alive = true;
    void refreshQuota(cfg).then((patch) => {
      if (alive && patch) setQuota((q) => ({ ...q, ...patch }));
    });
    return () => {
      alive = false;
    };
  }, [cfg]);

  useEffect(() => {
    void screen; /* 切换屏幕时回到顶部 */
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [screen]);

  const mergeQuota = useCallback((patch: Partial<AiQuota>) => {
    setQuota((q) => ({ ...q, ...patch }));
  }, []);

  /* ---------------- AI 断语 ---------------- */
  const fireAI = useCallback(
    async (res: ResultState, token: number) => {
      if (!profile) return;
      const ready = aiReady(cfg, quota);
      if (!ready.ok) {
        setResult((r) => (r ? { ...r, engine: ready.reason === "quota" ? "quota" : "noproxy" } : r));
        return;
      }
      const t0 = Date.now();
      try {
        const {
          text,
          quota: q,
          followUp,
        } = await aiInterpret(
          cfg,
          buildBrief(
            res.data,
            { key: profile.key, mbti: profile.mbti, chart: profile.chart },
            profile.gender,
            question,
            category,
          ),
        );
        if (q) mergeQuota(q);
        const next: ResultState = { ...res, engine: "ai", aiText: text, ms: Date.now() - t0 };
        if (token === tokenRef.current) setResult(next);
        if (!patchHistoryEngine(next.histId, next, followUp)) toast("未能更新卦档，请检查本机存储。");
      } catch (err) {
        if (token !== tokenRef.current) return;
        const e = err as Error & { code?: string };
        if (e.code === "quota") mergeQuota({ remaining: 0 });
        const next: ResultState = {
          ...res,
          engine: e.code === "quota" ? "quota" : "local-fallback",
          fallbackReason: e.message,
          ms: Date.now() - t0,
        };
        setResult(next);
        patchHistoryEngine(next.histId, next);
      }
    },
    [cfg, quota, profile, question, category, mergeQuota, toast],
  );

  /* ---------------- 流程 ---------------- */
  function onSaveProfile(p: UiProfile) {
    setProfile(p);
    try {
      saveStoredProfile({ birth: p.birth, gender: p.gender, city: p.city, mbti: p.mbti });
    } catch {
      toast("浏览器无法保存，命盘仅在本次打开期间有效");
    }
  }

  function onConfirmProfile(p: UiProfile) {
    onSaveProfile(p);
    setScreen("ask");
  }

  function onCast(q: Inquiry & { method: Method }) {
    if (!profile) {
      setScreen("profile");
      return;
    }
    // 同一次提交直接使用表单快照，避免读到 React 上次渲染的设问和起卦方式。
    const hkey = fnv1a(`${profile.key}|${q.question}|${q.category}`).toString(36);
    const attemptNo = nextAttempt(hkey);
    const data = withInquiry(
      localFuse(profile, q.question, q.category, q.method, attemptNo, new Date()),
      q.context,
      q.question,
    );
    setQuestion(q.question);
    setCategory(q.category);
    setMethod(q.method);
    setAttempt(attemptNo);
    setRitual({ data, token: ++tokenRef.current });
    setScreen("ritual");
  }

  function onRitualDone() {
    if (!ritual || !profile) return;
    const base: ResultState = { data: ritual.data, engine: "local", aiText: "", fallbackReason: "", ms: 0 };

    /* 先落档，AI 断语回来后再补写 */
    const item: ArchivedReading = archiveOf(base, question, profile.mbti);
    if (!saveHistoryEntry(item)) toast("未能保存卦档，请检查本机存储。");
    const withId: ResultState = { ...base, histId: item.id };

    setRitual(null);
    setResult(withId);
    setScreen("result");
  }

  function onAgain() {
    onCast({ question, category, method, context: result?.data.guidance?.context });
  }

  async function onCopy() {
    if (!result || !profile) return;
    const text = buildReportText({
      data: result.data,
      question,
      mbti: profile.mbti,
      engine: result.engine,
      aiText: result.aiText,
      fallbackReason: result.fallbackReason,
      modelLabel: quota.model,
    });
    const ok = await copyText(text);
    toast(ok ? "断曰已复制到剪贴板" : "复制失败，请手动选择文本");
  }

  function onSaveSettings(next: AiConfig) {
    setCfg(next);
    saveAiConfig(next);
    setSettingsOpen(false);
    if (next.enabled) {
      void refreshQuota(next).then((p) => {
        if (p) mergeQuota(p);
      });
    }
    toast(
      next.enabled
        ? next.apiKey
          ? "已切换至AI联网引擎（使用你的 API Key）"
          : "已切换至AI联网引擎（内置体验额度）"
        : "已切换至本地规则引擎",
    );
  }

  function onUseLocal() {
    const next: AiConfig = { ...cfg, enabled: false };
    setCfg(next);
    saveAiConfig(next);
    setResult((r) => (r ? { ...r, engine: "local" } : r));
    toast("已改用本地规则引擎");
  }

  function onRetryAI() {
    if (!result || result.engine === "ai-pending" || result.engine === "ai") return;
    const next: ResultState = { ...result, engine: "ai-pending", fallbackReason: "" };
    setResult(next);
    void fireAI(next, tokenRef.current);
  }

  /* 分享深链 / #2d 降级路由变化 */
  useEffect(() => {
    const onHash = () => {
      const s = parseShareHash(window.location.hash);
      setShared(s);
      setStage3d(!s && !window.location.hash.startsWith("#2d"));
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  function enter3D() {
    setStage3d(true);
  }

  function enter2D() {
    setStage3d(false);
    setScreen(profile ? "ask" : "profile");
  }

  if (shared) {
    return (
      <SharedScreen
        payload={shared}
        onStart={() => {
          window.history.replaceState(null, "", window.location.pathname + window.location.search);
          setShared(null);
          setStage3d(true);
        }}
      />
    );
  }

  const notebookProps = {
    cfg,
    quota,
    onQuota: mergeQuota,
    toast,
    onSettings: () => {
      setHistoryOpen(false);
      setSettingsOpen(true);
    },
  };
  if (stage3d) {
    return (
      <Notebook {...notebookProps}>
        <Stage3DView
          blocked={settingsOpen || historyOpen || !!share3d}
          profile={profile}
          cfg={cfg}
          quota={quota}
          onQuota={mergeQuota}
          onOpenSettings={() => setSettingsOpen(true)}
          onSaveProfile={onSaveProfile}
          onOpenHistory={() => setHistoryOpen(true)}
          onFallback={enter2D}
          onShare={(data, q) => setShare3d({ data, question: q })}
          toast={toast}
        />
        <SettingsModal
          open={settingsOpen}
          cfg={cfg}
          quota={quota}
          onClose={() => setSettingsOpen(false)}
          onSave={onSaveSettings}
          onQuota={mergeQuota}
          toast={toast}
        />
        <HistoryDrawer open={historyOpen} onClose={() => setHistoryOpen(false)} toast={toast} />
        <ShareModal
          open={!!share3d}
          data={share3d?.data ?? null}
          question={share3d?.question ?? ""}
          onClose={() => setShare3d(null)}
          toast={toast}
        />
        <Toast message={toastMsg} />
      </Notebook>
    );
  }

  return (
    <Notebook {...notebookProps}>
      <div className="app">
        <svg className="svg-defs" width="0" height="0" aria-hidden="true" focusable="false">
          <filter id="deckle" x="-15%" y="-15%" width="130%" height="130%">
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.014 0.085"
              numOctaves="3"
              seed="11"
              result="noise"
            />
            <feDisplacementMap
              in="SourceGraphic"
              in2="noise"
              scale="7"
              xChannelSelector="R"
              yChannelSelector="G"
            />
          </filter>
        </svg>

        <h1 className="sr-only">上善若水 · 象数推理台</h1>
        <Masthead />
        <SiteHead
          engineLabel={engineButtonLabel(cfg, quota)}
          onOpenEngine={() => setSettingsOpen(true)}
          onOpenHistory={() => setHistoryOpen(true)}
          onOpen3D={enter3D}
        />
        <Steps active={SCREEN_INDEX[screen]} />

        <main>
          <ProfileScreen
            active={screen === "profile"}
            initial={profile}
            brief={brief}
            onConfirm={onConfirmProfile}
            toast={toast}
          />
          <AskScreen
            active={screen === "ask"}
            blocked={historyOpen || settingsOpen || shareOpen}
            brief={brief}
            onEditProfile={() => setScreen("profile")}
            onCast={onCast}
            toast={toast}
          />
          {screen === "ritual" && ritual && profile && (
            <RitualScreen key={ritual.token} data={ritual.data} method={method} onDone={onRitualDone} />
          )}
          {screen === "result" && result && profile && (
            <ResultScreen
              result={result}
              question={question}
              profile={profile}
              method={method}
              attempt={attempt}
              cfg={cfg}
              quota={quota}
              onAgain={onAgain}
              onReask={() => setScreen("ask")}
              onCopy={onCopy}
              onShare={() => setShareOpen(true)}
              onRetryAI={onRetryAI}
              onUseLocal={onUseLocal}
              onOpenSettings={() => setSettingsOpen(true)}
            />
          )}
        </main>

        <HistoryDrawer open={historyOpen} onClose={() => setHistoryOpen(false)} toast={toast} />

        <SettingsModal
          open={settingsOpen}
          cfg={cfg}
          quota={quota}
          onClose={() => setSettingsOpen(false)}
          onSave={onSaveSettings}
          onQuota={mergeQuota}
          toast={toast}
        />

        <ShareModal
          open={shareOpen}
          data={result?.data ?? null}
          question={question}
          onClose={() => setShareOpen(false)}
          toast={toast}
        />

        <Toast message={toastMsg} />
        <SiteFoot />
      </div>
    </Notebook>
  );
}
