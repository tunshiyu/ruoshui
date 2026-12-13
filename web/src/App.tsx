/* 四步流程编排：档案 → 设问 → 起课 → 断曰，以及档案/设置/卦签三个弹层 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Masthead, SiteFoot, SiteHead, Steps, Toast } from "./components/Chrome";
import { HistoryDrawer } from "./components/HistoryDrawer";
import { ProfileModal } from "./components/ProfileModal";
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
import type { BirthInput, Category, Method, Reading } from "./core/types";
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
import { parseShareHash, type SharePayload, shareLinkFor } from "./lib/shareLink";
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

/** 试玩用档案：地址带 #3d,demo 且本地没有档案时自动套用 */
function demoProfile(): UiProfile {
  const birth: BirthInput = { y: 1996, m: 5, d: 20, hour: 10, minute: 0, hourKnown: true, city: "上海" };
  const chart = buildChart(birth);
  const key = fnv1a(`${birth.y}-05-20|10|不愿透露|上海|ENTP`).toString(36);
  return { birth, gender: "不愿透露", city: "上海", mbti: "ENTP", chart, key };
}

export default function App() {
  const [screen, setScreen] = useState<Screen>("profile");
  const [profile, setProfile] = useState<UiProfile | null>(initialProfile);
  const [brief, setBrief] = useState(() => {
    const p = initialProfile();
    return p ? briefOf(p) : "";
  });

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
  const [profileOpen, setProfileOpen] = useState(false);

  /* 没有本地档案时先用试玩档案入局，档案在三维台里随时可立 */
  const effectiveProfile = useMemo(() => profile ?? demoProfile(), [profile]);
  const isDemo = !profile;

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
        const { text, quota: q } = await aiInterpret(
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
        if (token !== tokenRef.current) return;
        const next: ResultState = { ...res, engine: "ai", aiText: text, ms: Date.now() - t0 };
        setResult(next);
        patchHistoryEngine(next.histId, next);
      } catch (err) {
        if (token !== tokenRef.current) return;
        const e = err as Error & { code?: string };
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
    [cfg, quota, profile, question, category, mergeQuota],
  );

  /* ---------------- 流程 ---------------- */
  function onConfirmProfile(p: UiProfile) {
    setProfile(p);
    setBrief(briefOf(p));
    saveStoredProfile({ birth: p.birth, gender: p.gender, city: p.city, mbti: p.mbti });
    setScreen("ask");
  }

  function castRitual(attemptNo: number) {
    if (!profile) {
      setScreen("profile");
      return;
    }
    const token = ++tokenRef.current;
    const data = localFuse(profile, question, category, method, attemptNo, new Date());
    setAttempt(attemptNo);
    setRitual({ data, token });
    setScreen("ritual");
  }

  function onCast(q: { question: string; category: Category; method: Method }) {
    if (!profile) return;
    setQuestion(q.question);
    setCategory(q.category);
    setMethod(q.method);
    const hkey = fnv1a(`${profile.key}|${q.question}|${q.category}`).toString(36);
    castRitual(nextAttempt(hkey));
  }

  function onRitualDone() {
    if (!ritual || !profile) return;
    const ready = aiReady(cfg, quota);
    const engine: ResultState["engine"] = ready.ok
      ? "ai-pending"
      : ready.reason === "quota"
        ? "quota"
        : ready.reason === "noproxy"
          ? "noproxy"
          : "local";
    const base: ResultState = { data: ritual.data, engine, aiText: "", fallbackReason: "", ms: 0 };

    /* 先落档，AI 断语回来后再补写 */
    const item: ArchivedReading = archiveOf(base, question, profile.mbti);
    saveHistoryEntry(item);
    const withId: ResultState = { ...base, histId: item.id };

    setRitual(null);
    setResult(withId);
    setScreen("result");
    if (withId.engine === "ai-pending") void fireAI(withId, ritual.token);
  }

  function onAgain() {
    if (!profile) return;
    const hkey = fnv1a(`${profile.key}|${question}|${category}`).toString(36);
    castRitual(nextAttempt(hkey));
  }

  async function onCopy() {
    if (!result) return;
    const text = buildReportText({
      data: result.data,
      question,
      mbti: profile?.mbti ?? "ENTP",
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
    if (!result) return;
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

  function onSaveProfile(p: UiProfile) {
    setProfile(p);
    setBrief(briefOf(p));
    saveStoredProfile({ birth: p.birth, gender: p.gender, city: p.city, mbti: p.mbti });
    setProfileOpen(false);
    toast("命盘已立，按你的生辰推演");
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

  if (stage3d) {
    return (
      <>
        <Stage3DView
          blocked={settingsOpen || profileOpen || historyOpen || !!share3d}
          profile={effectiveProfile}
          isDemo={isDemo}
          cfg={cfg}
          quota={quota}
          onQuota={mergeQuota}
          onOpenSettings={() => setSettingsOpen(true)}
          onOpenProfile={() => setProfileOpen(true)}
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
        <ProfileModal
          open={profileOpen}
          brief={brief}
          onClose={() => setProfileOpen(false)}
          onConfirm={onSaveProfile}
          toast={toast}
        />
        <ShareModal
          open={!!share3d}
          data={share3d?.data ?? null}
          question={share3d?.question ?? ""}
          url={share3d ? shareLinkFor(share3d.data, share3d.question) : undefined}
          onClose={() => setShare3d(null)}
          toast={toast}
        />
        <Toast message={toastMsg} />
      </>
    );
  }

  return (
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
          initial={loadStoredProfile()}
          brief={brief}
          onConfirm={onConfirmProfile}
          toast={toast}
        />
        <AskScreen
          active={screen === "ask"}
          brief={brief}
          onEditProfile={() => setScreen("profile")}
          onCast={onCast}
          toast={toast}
        />
        {screen === "ritual" && ritual && profile && (
          <RitualScreen
            key={ritual.token}
            data={ritual.data}
            method={method}
            solarH={profile.chart.solarH}
            onDone={onRitualDone}
          />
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
        url={result ? shareLinkFor(result.data, question) : undefined}
        onClose={() => setShareOpen(false)}
        toast={toast}
      />

      <Toast message={toastMsg} />
      <SiteFoot />
    </div>
  );
}
