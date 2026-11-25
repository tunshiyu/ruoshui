/* 输出投影：把一次推演压成"可比较的规范形"。
 * 重构的验收标准就是——同一批输入，投影必须逐字段相同。
 * Node 可直接运行本文件（无运行时依赖），因此新引擎与旧实现的对照脚本共用它。 */
import type { Reading } from "./types";

export interface Projected {
  chart: {
    city: string;
    solarH: number;
    pillars: string;
    counts: Record<string, number>;
    dayMaster: string;
    strengthLabel: string;
    favorable: string[];
    zodiac: string;
    starSign: string;
    text: string;
    hourBranchName: string;
    note: string;
  };
  cast: {
    lines: number[];
    bits: number[];
    moving: number[];
    lower: string;
    upper: string;
    ben: number;
    bian: number;
  };
  guas: Array<{
    key: string;
    label: string;
    pos: string;
    id: number;
    bits: number[];
    moving: number[];
    name: string;
    guaci: string;
    grade: number;
    still: boolean;
  }>;
  verdict: { word: string; sub: string; line: string };
  tide: { key: string; val: string; note: string; code: string };
  moment: { key: string; val: string; note: string };
  self: { key: string; val: string; note: string };
  chain: Array<{ tag: string; text: string }>;
  sections: Array<{ id: string; title: string; paras: string[] }>;
  acts: string[];
  hasMove: boolean;
  mainYaoTip: string | null;
}

/* 只取投影需要的命盘字段，避免把 city 对象整个带进来 */
export interface ChartLike {
  city: { name: string };
  solarH: number;
  pillars: {
    year: { stem: number; branch: number };
    month: { stem: number; branch: number };
    day: { stem: number; branch: number };
    hour: { stem: number; branch: number };
  };
  counts: Record<string, number>;
  dayMaster: string;
  strengthLabel: string;
  favorable: string[];
  zodiac: string;
  starSign: string;
  text: { year: string; month: string; day: string; hour: string };
  hourBranchName: string;
  note: string;
}

export function project(r: Reading, chart: ChartLike): Projected {
  const p = chart.pillars;
  return {
    chart: {
      city: chart.city.name,
      solarH: chart.solarH,
      pillars: [p.year, p.month, p.day, p.hour]
        .map((x) => `${x.stem},${x.branch}`)
        .join("|"),
      counts: { ...chart.counts },
      dayMaster: chart.dayMaster,
      strengthLabel: chart.strengthLabel,
      favorable: [...chart.favorable],
      zodiac: chart.zodiac,
      starSign: chart.starSign,
      text: [chart.text.year, chart.text.month, chart.text.day, chart.text.hour].join(" "),
      hourBranchName: chart.hourBranchName,
      note: chart.note,
    },
    cast: {
      lines: [...r.cast.lines],
      bits: [...r.cast.bits],
      moving: [...r.cast.moving],
      lower: r.cast.lower,
      upper: r.cast.upper,
      ben: r.cast.ben,
      bian: r.cast.bian,
    },
    guas: r.guas.map((g) => ({
      key: g.key,
      label: g.label,
      pos: g.pos,
      id: g.id,
      bits: [...g.bits],
      moving: [...g.moving],
      name: g.gua.name,
      guaci: g.gua.guaci,
      grade: g.gua.grade,
      still: !!g.still,
    })),
    verdict: { word: r.verdict.word, sub: r.verdict.sub, line: r.verdict.line },
    tide: { key: r.tide.key, val: r.tide.val, note: r.tide.note, code: r.tide.code ?? "" },
    moment: { key: r.moment.key, val: r.moment.val, note: r.moment.note },
    self: { key: r.self.key, val: r.self.val, note: r.self.note },
    chain: r.chain.map((c) => ({ tag: c.tag, text: c.text })),
    sections: r.sections.map((s) => ({ id: s.id, title: s.title, paras: [...s.paras] })),
    acts: [...r.acts],
    hasMove: r.hasMove,
    mainYaoTip: r.mainYao ? r.mainYao.tip : null,
  };
}
