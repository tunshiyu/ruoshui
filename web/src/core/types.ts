/* 领域模型：全站唯一的数据契约。
 * 先有类型再有实现——引擎、视图、存档格式都从这里取值。 */

export type Grade = -2 | -1 | 0 | 1 | 2;
export type Category = "事业" | "感情" | "财富" | "学业" | "决策";
export type Method = "coin" | "time";

export type MbtiCode =
  | "INTJ"
  | "INTP"
  | "ENTJ"
  | "ENTP"
  | "INFJ"
  | "INFP"
  | "ENFJ"
  | "ENFP"
  | "ISTJ"
  | "ISFJ"
  | "ESTJ"
  | "ESFJ"
  | "ISTP"
  | "ISFP"
  | "ESTP"
  | "ESFP";

/** 八经卦 */
export interface Trigram {
  sym: string;
  nature: string;
  lines: [number, number, number];
  attr: string;
  wuxing: string;
  num: number;
}

/** 六十四别卦 */
export interface Hexagram {
  name: string;
  guaci: string;
  /** 一句话卦义 */
  jian: string;
  /** 行动建议 */
  adv: string;
  grade: Grade;
}

export interface BirthInput {
  y: number;
  m: number;
  d: number;
  /** 时辰未知时按 12 点、hourKnown=false */
  hour: number;
  minute: number;
  hourKnown: boolean;
  city: string;
}

export interface Chart {
  city: { name: string; lon: number; tz: number };
  /** 真太阳时小数小时 */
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

/** 起卦结果：lines 为 6/7/8/9，自下而上 */
export interface Cast {
  lines: number[];
  bits: number[];
  moving: number[];
  lower: string;
  upper: string;
  /** 本卦序号 */
  ben: number;
  /** 之卦序号（无动爻时与本卦相同） */
  bian: number;
}

/** 三卦卡：本卦 / 互卦 / 之卦 */
export interface GuaCard {
  key: "ben" | "hu" | "bian";
  label: string;
  pos: string;
  id: number;
  bits: number[];
  moving: number[];
  gua: Hexagram;
  still?: boolean;
}

/** 判词：五个立场之一 */
export interface Stance {
  word: string;
  sub: string;
  line: string;
}

/** 三才定性中的一项（势 / 机 / 己） */
export interface Triad {
  key: string;
  val: string;
  note: string;
  /** 仅「势」有内部编码，用于推导判词 */
  code?: string;
}

export interface ChainStep {
  tag: string;
  text: string;
}

export interface Section {
  id: string;
  title: string;
  paras: string[];
}

export interface ReadingMeta {
  category: Category;
  method: Method;
  attempt: number;
  time: Date;
}

/** 用户确认的补充信息。与参与排卦的问题分开，旧卦档可缺省。 */
export interface InquiryContext {
  situation?: string;
  priorities?: string[];
  background?: string;
}

export interface Inquiry {
  question: string;
  category: Category;
  context?: InquiryContext;
}

/** 一次完整推演的全部产物 */
export interface Reading {
  cast: Cast;
  ben: Hexagram;
  hu: Hexagram;
  bian: Hexagram;
  hasMove: boolean;
  mainYao: { tip: string } | null;
  guas: GuaCard[];
  verdict: Stance;
  tide: Triad;
  moment: Triad;
  self: Triad;
  chain: ChainStep[];
  sections: Section[];
  acts: string[];
  meta: ReadingMeta;
  guidance?: {
    context?: InquiryContext;
    sub: string;
    publicActs: string[];
    line: string;
    favor: string;
    avoid: string;
  };
}

/** 推演入参 */
export interface Profile {
  /** 档案指纹，参与随机种子 */
  key: string;
  mbti: MbtiCode;
  chart: Chart;
}
