/* 本地存储：档案、起课次数、占卜档案（v2 完整存档） */
import { MBTI_ORDER } from "../core/data/mbti";
import type { BirthInput, InquiryContext, MbtiCode, Reading, Stance, Triad } from "../core/types";
import { fmtDate } from "./util";

const PROFILE_KEY = "xh_profile";
const ATTEMPTS_KEY = "xh_attempts";
const HIST_KEY = "xh_history";
const HIST_MAX = 30;

/** 存起来的档案只保留可重建的字段，chart 每次按生辰重算 */
export interface StoredProfile {
  birth: BirthInput;
  gender: string;
  city: string;
  mbti: MbtiCode;
}

export function loadStoredProfile(): StoredProfile | null {
  try {
    const saved = JSON.parse(localStorage.getItem(PROFILE_KEY) || "null") as StoredProfile | null;
    // 本地数据可能来自旧版本或上次未完成的填写。不能用残缺档案代起卦。
    const b = saved?.birth;
    if (!saved || !b || !MBTI_ORDER.includes(saved.mbti)) return null;
    if (typeof saved.city !== "string" || !saved.city.trim() || typeof saved.gender !== "string") return null;
    if (typeof b.city !== "string" || !b.city.trim() || typeof b.hourKnown !== "boolean") return null;
    const { y, m, d, hour, minute } = b;
    if (![y, m, d, hour, minute].every(Number.isInteger)) return null;
    if (y < 1900 || y > 2100 || m < 1 || m > 12 || d < 1 || d > new Date(y, m, 0).getDate()) return null;
    if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
    return saved;
  } catch {
    return null;
  }
}

export function saveStoredProfile(p: StoredProfile): void {
  localStorage.setItem(PROFILE_KEY, JSON.stringify(p));
}

/* ---------------- 起课次数 ---------------- */
// 隐私模式或配额耗尽时，至少在当前页面继续计数。
const attemptsInMemory = new Map<string, number>();

export function nextAttempt(key: string): number {
  let map: Record<string, number> = {};
  try {
    const saved = JSON.parse(localStorage.getItem(ATTEMPTS_KEY) || "{}");
    if (saved && typeof saved === "object" && !Array.isArray(saved)) map = saved;
  } catch {
    map = {};
  }
  const n = Math.max(Number.isSafeInteger(map[key]) ? map[key] : 0, attemptsInMemory.get(key) ?? 0) + 1;
  map[key] = n;
  try {
    localStorage.setItem(ATTEMPTS_KEY, JSON.stringify(map));
    attemptsInMemory.delete(key);
  } catch {
    attemptsInMemory.set(key, n);
  }
  return n;
}

/* ---------------- 占卜档案 ---------------- */
/** v2 完整存档；v1 只有摘要（旧版本留下，字段缺失） */
export interface ArchivedReading {
  v?: number;
  id: number;
  time: string;
  question: string;
  context?: InquiryContext;
  category: string;
  mbti?: string;
  method?: string;
  attempt?: number;
  hex: string;
  engine?: string;
  aiText?: string;
  reason?: string;
  verdict?: Stance | string;
  stance?: string;
  tide?: Triad;
  moment?: Triad;
  self?: Triad;
  cast?: { lines: number[]; moving: number[]; ben: number; bian: number };
  ben?: { name: string; guaci: string };
  bian?: { name: string };
  hasMove?: boolean;
  guas?: Reading["guas"];
  chain?: Reading["chain"];
  sections?: Reading["sections"];
  acts?: string[];
}

export function readHistory(): ArchivedReading[] {
  try {
    const list = JSON.parse(localStorage.getItem(HIST_KEY) || "[]");
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

/** 写满则逐条丢弃最旧的；只剩一条还写不进时，剥掉体积最大的 aiText 再试 */
export function writeHistory(list: ArchivedReading[]): void {
  const arr = list.slice(0, HIST_MAX);
  while (true) {
    try {
      localStorage.setItem(HIST_KEY, JSON.stringify(arr));
      return;
    } catch {
      /* 继续瘦身 */
    }
    if (!arr.length) return;
    if (arr.length === 1) {
      const slim = [{ ...arr[0], aiText: "" }];
      try {
        localStorage.setItem(HIST_KEY, JSON.stringify(slim));
      } catch {
        /* 实在写不进就放弃，不打断占卜 */
      }
      return;
    }
    arr.pop();
  }
}

export interface PersistableResult {
  data: Reading;
  engine: string;
  aiText: string;
  fallbackReason: string;
  histId?: number;
}

/** 只挑可序列化、详情页要用的字段 */
export function archiveOf(r: PersistableResult, question: string, mbti: MbtiCode): ArchivedReading {
  const d = r.data;
  return {
    v: 2,
    id: Date.now(),
    time: fmtDate(d.meta.time),
    question,
    context: d.guidance?.context,
    category: d.meta.category,
    mbti,
    method: d.meta.method,
    attempt: d.meta.attempt,
    hex: `${d.ben.name}${d.cast.ben !== d.cast.bian ? `之${d.bian.name}` : ""}`,
    engine: r.engine,
    aiText: r.aiText || "",
    reason: r.fallbackReason || "",
    verdict: d.verdict,
    tide: d.tide,
    moment: d.moment,
    self: d.self,
    cast: {
      lines: [...d.cast.lines],
      moving: [...d.cast.moving],
      ben: d.cast.ben,
      bian: d.cast.bian,
    },
    ben: { name: d.ben.name, guaci: d.ben.guaci },
    bian: { name: d.bian.name },
    hasMove: d.hasMove,
    guas: d.guas,
    chain: d.chain,
    sections: d.sections,
    acts: d.acts,
  };
}

export function saveHistoryEntry(item: ArchivedReading): void {
  const list = readHistory();
  list.unshift(item);
  writeHistory(list);
}

/** AI 断语是异步的：回来后补写进同一条档案 */
export function patchHistoryEngine(histId: number | undefined, r: PersistableResult): void {
  if (!histId) return;
  const list = readHistory();
  const hit = list.find((x) => x.id === histId);
  if (!hit) return;
  hit.engine = r.engine;
  hit.aiText = r.aiText || "";
  hit.reason = r.fallbackReason || "";
  writeHistory(list);
}

export function deleteHistoryEntry(id: number): void {
  writeHistory(readHistory().filter((x) => x.id !== id));
}

/** v1/v2 两种格式统一取出可展示的判词 */
export function archiveVerdict(it: ArchivedReading): { word: string; sub: string } {
  if (it.verdict && typeof it.verdict === "object") {
    return { word: it.verdict.word, sub: it.verdict.sub };
  }
  return { word: (it.verdict as string) || "—", sub: it.stance || "" };
}
