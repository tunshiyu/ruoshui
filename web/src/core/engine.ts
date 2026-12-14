/* 推理引擎 · 种子随机 / 摇卦 / 梅花时间起卦 / 三卦（本·互·之）× 人格 × 命盘 */

import { ELEMENTS, hourBranchFromSolar } from "./bazi";
import { HEX_MAP, HEXAGRAMS, TRIGRAM_THEME, TRIGRAMS, YAO_POS } from "./data/hexagrams";
import { MBTI_PROFILES } from "./data/mbti";
import type {
  Cast,
  Category,
  ChainStep,
  Chart,
  GuaCard,
  Hexagram,
  Method,
  Profile,
  Reading,
  Section,
  Stance,
  Triad,
} from "./types";

/* ================= 种子随机 ================= */
export function fnv1a(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function makeRng(seedStr: string): () => number {
  return mulberry32(fnv1a(seedStr));
}

/* ================= 起卦 ================= */
function castCoins(rng: () => number): number[] {
  const lines: number[] = [];
  for (let i = 0; i < 6; i++) {
    let s = 0;
    for (let j = 0; j < 3; j++) s += rng() < 0.5 ? 2 : 3; /* 花2 字3 */
    lines.push(s);
  }
  return lines; /* 6老阴 7少阳 8少阴 9老阳, 自下而上 */
}

const NUM_TO_TRIGRAM: Record<number, string> = {
  1: "乾",
  2: "兑",
  3: "离",
  4: "震",
  5: "巽",
  6: "坎",
  7: "艮",
  8: "坤",
};

/* 梅花时间起卦(公历历数简化法): 年支数+月+日 → 上卦, 加时支数 → 下卦, 总和取动爻 */
function timeCastLines(castHour: number, now: Date): number[] {
  const y = now.getFullYear(),
    m = now.getMonth() + 1,
    d = now.getDate();
  const hn = hourBranchFromSolar(castHour) + 1;
  const yn = ((((y - 4) % 12) + 12) % 12) + 1;
  const s1 = yn + m + d;
  const up = NUM_TO_TRIGRAM[s1 % 8 || 8];
  const s2 = s1 + hn;
  const down = NUM_TO_TRIGRAM[s2 % 8 || 8];
  /* 除 6 取余定动爻；余 0 作第 6 爻（上爻），是梅花易数的传统取法 */
  const movingIdx = (s2 % 6 || 6) - 1;
  const bits = TRIGRAMS[down].lines.concat(TRIGRAMS[up].lines);
  const lines = bits.map((b, i) => (i === movingIdx ? (b ? 9 : 6) : b ? 7 : 8));
  return lines;
}

export function trigramNameFromBits(t: number[]): string {
  for (const k of Object.keys(TRIGRAMS)) {
    const L = TRIGRAMS[k].lines;
    if (L[0] === t[0] && L[1] === t[1] && L[2] === t[2]) return k;
  }
  return "乾";
}

function hexFromLines(lines: number[]): Cast {
  const bits = lines.map((v) => (v === 7 || v === 9 ? 1 : 0));
  const moving: number[] = [];
  lines.forEach((v, i) => {
    if (v === 6 || v === 9) moving.push(i);
  });
  const lower = trigramNameFromBits(bits.slice(0, 3));
  const upper = trigramNameFromBits(bits.slice(3, 6));
  const ben = HEX_MAP[lower][upper];
  let bian = ben;
  if (moving.length) {
    const b2 = bits.slice();
    moving.forEach((i) => {
      b2[i] = b2[i] ? 0 : 1;
    });
    bian = HEX_MAP[trigramNameFromBits(b2.slice(0, 3))][trigramNameFromBits(b2.slice(3, 6))];
  }
  return { lines, bits, moving, lower, upper, ben, bian };
}

/* 互卦：二三四爻为下卦，三四五爻为上卦 —— 看事情的内部脉络 */
function nuclearHex(bits: number[]): { lower: string; upper: string; id: number } {
  const lower = trigramNameFromBits(bits.slice(1, 4));
  const upper = trigramNameFromBits(bits.slice(2, 5));
  return { lower, upper, id: HEX_MAP[lower][upper] };
}

/* ================= 问题分类 ================= */
const CATEGORY_RULES: Array<{ key: Category; words: string[] }> = [
  {
    key: "事业",
    words: [
      "工作",
      "事业",
      "跳槽",
      "离职",
      "辞职",
      "裸辞",
      "转岗",
      "岗位",
      "升职",
      "职场",
      "创业",
      "项目",
      "老板",
      "同事",
      "面试",
      "offer",
      "晋升",
      "副业",
      "裁员",
      "转行",
      "加班",
    ],
  },
  {
    key: "感情",
    words: [
      "爱",
      "喜欢",
      "恋爱",
      "分手",
      "前任",
      "我们还有可能",
      "联系对方",
      "这段关系",
      "情感",
      "姻缘",
      "暧昧",
      "挽回",
      "桃花",
      "复合",
      "感情",
      "对象",
      "男朋友",
      "女朋友",
      "结婚",
      "婚姻",
      "相亲",
      "暗恋",
      "脱单",
      "表白",
      "异地恋",
    ],
  },
  {
    key: "财富",
    words: [
      "钱",
      "投资",
      "理财",
      "收入",
      "工资",
      "股票",
      "基金",
      "亏损",
      "赚钱",
      "负债",
      "存款",
      "发财",
      "财运",
      "储蓄",
      "预算",
      "开销",
      "应急金",
      "支出",
      "还款",
      "买房",
      "买车",
      "生意",
      "涨价",
    ],
  },
  {
    key: "学业",
    words: [
      "考试",
      "考上",
      "备考",
      "复习",
      "上岸",
      "考研",
      "学习",
      "学业",
      "考公",
      "申研",
      "论文",
      "成绩",
      "高考",
      "雅思",
      "托福",
      "证书",
      "竞赛",
    ],
  },
];

export function detectCategory(question: string): Category {
  // 「要不要」「怎么办」只表示问法，没有具体领域时才归到决策。
  const q = question.trim().toLowerCase();
  let best: Category = "决策";
  let max = 0;
  for (const { key, words } of CATEGORY_RULES) {
    let score = 0;
    for (const word of words) {
      if (q.includes(word)) score += word.length >= 2 ? 2 : 1;
    }
    if (score > max) {
      best = key;
      max = score;
    }
  }
  return best;
}

/* ================= 人格 × 议题契合（由四维字母推导，-2 ~ +2） ================= */
const DIM_FIT: Record<string, Record<string, number> | undefined> = {
  T: { 事业: 1, 决策: 1, 感情: -1 },
  F: { 感情: 1, 学业: 1 },
  N: { 学业: 1, 决策: 1 },
  S: { 财富: 1, 事业: 1 },
  J: { 决策: 1, 事业: 1, 财富: 1 },
  P: { 感情: 1 },
};

function mbtiFit(mbti: string, category: Category): number {
  let s = 0;
  for (const ch of mbti) {
    const w = DIM_FIT[ch];
    if (w && w[category]) s += w[category];
  }
  return clamp(s, -2, 2);
}

/* ================= 融合解读 ================= */
export function qEcho(question: string): string {
  const q = question.trim().replace(/\s+/g, "");
  return q.length > 16 ? q.slice(0, 16) + "……" : q;
}

function clamp(x: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, x));
}
function gradeWord(g: number): string {
  return g > 0 ? "偏吉" : g < 0 ? "偏滞" : "持平";
}

/* ================= 三才定性（势 · 机 · 己） =================
 * 不再把卦象/命盘/人格折成一个 0-100 的分值。
 * 三类信息本来就不可通约：卦气说的是外部大势，动爻说的是时机，
 * 命盘人格说的是自身条件。强行相加只会让结果永远贴着中位数徘徊，
 * 而且一个"50 分"既像及格线又像不吉利，反而不如直接给出行动立场。
 * 现在分别定性，再由三者共同判出一句「判词」——占卜要回答的是"怎么动"。
 */
const STANCES: Record<string, Stance> = {
  advance: { word: "宜进", sub: "顺势推舟", line: "大势与走向同向，此刻犹豫的成本高于试错的成本。" },
  test: { word: "宜试", sub: "小步验证", line: "局面尚未走实，先用最小代价探出一条路，别一次押满。" },
  hold: { word: "宜守", sub: "守正待时", line: "现有格局并不亏，守住基本盘比换打法更划算。" },
  wait: { word: "宜缓", sub: "按住不动", line: "信息不全、变数偏多；缓不是拖，是把决定留到更清楚的时候。" },
  change: { word: "宜改", sub: "易辙另图", line: "原路已显滞意，换方向比加倍用力更有效。" },
};

/* 势：外力。看本卦卦气与之卦走向是否同向 */
function tideOf(ben: Hexagram, bian: Hexagram, hasMove: boolean): Triad {
  const g = ben.grade;
  const t = hasMove ? bian.grade - ben.grade : 0;
  if (g >= 1 && t >= 0)
    return { code: "with", key: "势", val: "顺势", note: "本卦偏吉，之卦不减势，外力与走向同向。" };
  if (g >= 1 && t < 0)
    return { code: "ebbing", key: "势", val: "先顺后逆", note: "本卦偏吉而之卦转弱，前段顺、后段要收。" };
  if (g === 0 && t > 0)
    return { code: "rise", key: "势", val: "由滞转顺", note: "本卦持平、之卦转佳，局面会中途松动。" };
  if (g === 0 && t < 0)
    return { code: "fall", key: "势", val: "由平转滞", note: "本卦持平、之卦渐弱，越往后越吃力。" };
  if (g <= -1 && t > 0)
    return { code: "recover", key: "势", val: "逆中有转", note: "本卦偏滞、之卦回升，改道有门。" };
  if (g <= -1) return { code: "against", key: "势", val: "逆势", note: "本卦偏滞，之卦亦无起色。" };
  return { code: "even", key: "势", val: "两可", note: "卦气持平，外力不推也不拦。" };
}

/* 机：时机。看动爻有无与多寡 */
function momentOf(hasMove: boolean, n: number): Triad {
  if (!hasMove) return { key: "机", val: "未动", note: "六爻安静，事态按现有格局推进。" };
  if (n === 1) return { key: "机", val: "已动", note: "一爻独动，变量集中在一个明确节点。" };
  if (n === 2) return { key: "机", val: "并动", note: "两爻同动，两条线互相牵扯，先分清主次。" };
  return { key: "机", val: "纷动", note: `${n}爻并发，变量过多，强推会放大误判。` };
}

/* 己：自身。看日主强弱、卦气是否合喜用、人格与议题的契合 */
function selfOf(chart: Chart, wuxHits: number, fit: number): Triad {
  const s =
    (chart.strengthLabel === "偏旺" ? 2 : chart.strengthLabel === "偏弱" ? -2 : 0) +
    (wuxHits >= 2 ? 2 : wuxHits === 1 ? 1 : -1) +
    fit;
  if (s >= 4) return { key: "己", val: "得力", note: "日主有力、卦气合喜用，自身是加分项。" };
  if (s >= 1) return { key: "己", val: "平稳", note: "命盘与人格都不拖后腿，按常理出牌。" };
  if (s >= -1) return { key: "己", val: "中性", note: "自身条件不偏不倚，胜负看外部动作。" };
  return { key: "己", val: "需借力", note: "日主与卦气不咬合，需找外部支点。" };
}

/* 判词：势与机的组合决定"该动还是该等"，己只影响力度不影响方向 */
function stanceOf(tide: Triad, moment: Triad): Stance {
  const m = moment.val;
  switch (tide.code) {
    case "with":
      return m === "纷动" ? STANCES.test : STANCES.advance;
    case "ebbing":
      return STANCES.hold;
    case "rise":
      return m === "纷动" ? STANCES.wait : STANCES.test;
    case "fall":
      return STANCES.wait;
    case "recover":
      return STANCES.change;
    case "against":
      return m === "未动" ? STANCES.wait : STANCES.change;
    default:
      if (m === "未动") return STANCES.hold;
      if (m === "已动") return STANCES.test;
      return STANCES.wait;
  }
}

/* ================= 反方席位 =================
 * 判词只由「势」和「机」决定（己只进文案）。反方席位不重新起卦，
 * 只固定替换其中一个变量，再走同一套 stanceOf，看结论会不会变。
 * 纯函数：不修改入参，不产生新卦象，也不进档案与分享图。
 */
export type RebuttalKind = "tide-with" | "tide-against" | "moment-still";

export interface Rebuttal {
  kind: RebuttalKind;
  label: string;
  hint: string;
  tide: Triad;
  moment: Triad;
  verdict: Stance;
  /** 覆盖后判词与原判一致 */
  unchanged: boolean;
}

export const REBUTTAL_KINDS: RebuttalKind[] = ["tide-with", "tide-against", "moment-still"];

const WITH_TIDE: Triad = { code: "with", key: "势", val: "顺势", note: "假设外部形势完全顺遂。" };
const AGAINST_TIDE: Triad = { code: "against", key: "势", val: "逆势", note: "假设外部形势完全逆着来。" };
const STILL_MOMENT: Triad = { key: "机", val: "未动", note: "假设六爻皆静、没有变数。" };

export function rebut(d: Reading, kind: RebuttalKind): Rebuttal {
  let tide = d.tide;
  let moment = d.moment;
  let label: string;
  let hint: string;
  switch (kind) {
    case "tide-with":
      tide = WITH_TIDE;
      label = "若形势全顺";
      hint = "把外力换成完全顺遂，机不变。";
      break;
    case "tide-against":
      tide = AGAINST_TIDE;
      label = "若形势全逆";
      hint = "把外力换成完全逆着来，机不变。";
      break;
    default:
      moment = STILL_MOMENT;
      label = "若六爻皆静";
      hint = "假设没有动爻、没有变数，势不变。";
      break;
  }
  const verdict = stanceOf(tide, moment);
  return { kind, label, hint, tide, moment, verdict, unchanged: verdict.word === d.verdict.word };
}

export function localFuse(
  profile: Profile,
  question: string,
  category: Category,
  method: Method,
  attempt: number,
  now: Date,
  // 新卦按提交时的本地钟点取时支。复现旧版本时可显式传入旧时数。
  castHour = now.getHours(),
): Reading {
  const chart = profile.chart;
  const mbti = profile.mbti || "ENTP";
  const mb = MBTI_PROFILES[mbti] || MBTI_PROFILES.ENTP;
  // 铜钱沿用逐次种子。时间卦的建议随卦象变化，同一时辰重看不重新抽取。
  const timed = method === "time" ? timeCastLines(castHour, now) : null;
  const seedStr = [profile.key, question.trim(), category, method, timed?.join("") ?? attempt].join("|");
  const rng = makeRng(seedStr);

  /* --- 起课 --- */
  const lines = timed ?? castCoins(rng);
  const cast = hexFromLines(lines);
  const ben = HEXAGRAMS[cast.ben];
  const bian = HEXAGRAMS[cast.bian];
  const hasMove = cast.moving.length > 0;
  const mainYao = hasMove ? YAO_POS[cast.moving[0]] : null;

  /* --- 互卦 / 之卦 --- */
  const nu = nuclearHex(cast.bits);
  const hu = HEXAGRAMS[nu.id];
  const huBits = [cast.bits[1], cast.bits[2], cast.bits[3], cast.bits[2], cast.bits[3], cast.bits[4]];
  const bianBits = hasMove
    ? cast.bits.map((b, i) => (cast.moving.indexOf(i) !== -1 ? (b ? 0 : 1) : b))
    : cast.bits.slice();

  /* --- 三才定性：不再折算成分数 --- */
  const tide = tideOf(ben, bian, hasMove);
  const moment = momentOf(hasMove, cast.moving.length);

  const fav = chart.favorable || [];
  const guaWuxing = [TRIGRAMS[cast.lower].wuxing, TRIGRAMS[cast.upper].wuxing];
  const wuxHits = guaWuxing.filter((w) => fav.indexOf(w) !== -1).length;
  const fitDelta = mbtiFit(mbti, category);
  const self = selfOf(chart, wuxHits, fitDelta);

  const verdict = stanceOf(tide, moment);

  /* --- 推理链（全部用定性叙述，不给分） --- */
  const chain: ChainStep[] = [];
  chain.push({
    tag: "卦",
    text: `本卦「${ben.name}」（${TRIGRAMS[cast.lower].nature}下${TRIGRAMS[cast.upper].nature}上）为全局主体，卦气${gradeWord(ben.grade)}：${ben.jian}`,
  });
  chain.push({
    tag: "互",
    text: `互卦「${hu.name}」是事情的内部脉络与暗线，卦气${gradeWord(hu.grade)}：${hu.jian}`,
  });
  if (hasMove) {
    chain.push({
      tag: "变",
      text: `第${cast.moving.map((i) => i + 1).join("、")}爻动，之卦「${bian.name}」卦气${gradeWord(bian.grade)}——${tide.note}`,
    });
  } else {
    chain.push({ tag: "变", text: `六爻安静，无动爻——${moment.note}` });
  }
  chain.push({
    tag: "命",
    text: `八字日主「${chart.dayMaster}」${chart.strengthLabel}；本卦五行取「${guaWuxing.join("·")}」，${wuxHits >= 2 ? "双卦皆合喜用" : wuxHits === 1 ? "一卦合喜用" : "未落喜用"}；${chart.city.name}真太阳时折为${chart.hourBranchName}。${chart.note}`,
  });
  chain.push({
    tag: "性",
    text: `${mbti}在「${category}」这类议题上的天性${fitDelta >= 2 ? "顺势" : fitDelta === 1 ? "略顺" : fitDelta === 0 ? "中性" : "逆势"}，${self.note}`,
  });
  chain.push({
    tag: "断",
    text: `三才合看——势「${tide.val}」、机「${moment.val}」、己「${self.val}」，判为「${verdict.word} · ${verdict.sub}」。${verdict.line}`,
  });

  /* --- 解读章节 --- */
  const sections: Section[] = [];
  sections.push({
    id: "chart",
    title: "命盘底色",
    paras: [
      `${chart.starSign}座 · 生肖${chart.zodiac} · 八字：${chart.text.year} ${chart.text.month} ${chart.text.day} ${chart.text.hour}。`,
      `日主「${chart.dayMaster}」${chart.strengthLabel}，五行分布：${ELEMENTS.map((e) => `${e}${chart.counts[e]}`).join(" / ")}，喜用偏向「${chart.favorable.join("、")}」。${chart.note ? chart.note : ""}`,
      `此问归入「${category}」之门。你的${mbti}（${mb.title}）底色是：${mb.desc}；盲点是${mb.blind}——下面的卦与象，都要放在这个背景里读。`,
    ],
  });

  const hexParas = [
    `本卦「${ben.name}」（${TRIGRAMS[cast.lower].nature}下${TRIGRAMS[cast.upper].nature}上），卦辞：${ben.guaci}。${ben.jian}`,
  ];
  hexParas.push(`互卦「${hu.name}」是事情的内部脉络与隐藏变量：${hu.jian}${hu.adv}`);
  if (hasMove) {
    hexParas.push(
      `动爻在第${cast.moving.map((i) => i + 1).join("、")}爻——${mainYao!.tip}${cast.moving.length > 1 ? "（多爻并发，变量较多，以最下动爻为主断。）" : ""}`,
    );
    hexParas.push(
      `之卦「${bian.name}」，卦辞：${bian.guaci}。${bian.grade > ben.grade ? "卦势向上走：按此路径演进，局面会优于当下。" : bian.grade < ben.grade ? "卦势向下走：若维持现状思路，会滑向更吃力的局面——变，或者守，要尽早选。" : "卦势持平：结局取决于你在细节上的执行。"}${cast.bian !== cast.ben ? " " + bian.adv : ""}`,
    );
  } else {
    hexParas.push(`六爻安静，无动爻：事态短期按本卦格局走，${ben.adv}互卦「${hu.name}」则提醒：${hu.adv}`);
  }
  sections.push({ id: "iching", title: "易经卦象", paras: hexParas });

  const themes: string[] = [];
  [TRIGRAM_THEME[cast.upper], TRIGRAM_THEME[cast.lower]].forEach((t) => {
    if (t && themes.indexOf(t) === -1) themes.push(t);
  });
  const lensParas = [mb.lensByCategory[category] || mb.lensByCategory["决策"]];
  themes.slice(0, 2).forEach((t) => {
    if (mb.lensByTheme[t]) lensParas.push(`本卦取「${t}」之象，在${mbti}透镜下：${mb.lensByTheme[t]}`);
  });
  lensParas.push(mb.habitFix);
  sections.push({ id: "lens", title: `${mbti}视角`, paras: lensParas });

  /* --- 行动清单 --- */
  const acts: string[] = [];
  acts.push(ben.adv);
  // 静卦中本卦与互卦可能相同，保留三条不同的行动。
  const next = hasMove ? bian.adv : hu.adv;
  acts.push(next === ben.adv ? "给当前做法定一个复盘日期，届时再看哪些条件有了变化。" : next);
  acts.push(mb.extraActs[Math.floor(rng() * mb.extraActs.length)]);

  /* --- 三卦展示数据 --- */
  const guas: GuaCard[] = [
    { key: "ben", label: "本卦", pos: "现状", id: cast.ben, bits: cast.bits, moving: cast.moving, gua: ben },
    { key: "hu", label: "互卦", pos: "过程 · 隐情", id: nu.id, bits: huBits, moving: [], gua: hu },
    {
      key: "bian",
      label: "之卦",
      pos: "走向",
      id: cast.bian,
      bits: bianBits,
      moving: [],
      gua: bian,
      still: !hasMove,
    },
  ];

  return {
    cast,
    ben,
    hu,
    bian,
    hasMove,
    mainYao,
    guas,
    verdict,
    tide,
    moment,
    self,
    chain,
    sections,
    acts,
    meta: { category, method, attempt, time: now },
  };
}
