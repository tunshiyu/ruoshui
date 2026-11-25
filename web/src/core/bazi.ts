/* 命理计算模块 · 星座/生肖/八字四柱(近似节气)/五行/真太阳时
 * 说明: 节气采用固定近似日期(±1日误差), 供民俗娱乐推演使用
 */

import type { BirthInput, Chart } from "./types";

const STEMS = "甲乙丙丁戊己庚辛壬癸";
export const BRANCHES = "子丑寅卯辰巳午未申酉戌亥";
export const ELEMENTS = ["木", "火", "土", "金", "水"];
const SHENG_XIAO = ["鼠", "牛", "虎", "兔", "龙", "蛇", "马", "羊", "猴", "鸡", "狗", "猪"];

/* 城市经度库 [名称, 东经, 时区偏移(小时,默认+8)] */
export const CITY_DB: Array<[string, number, number?]> = [
  ["北京", 116.4],
  ["上海", 121.47],
  ["广州", 113.26],
  ["深圳", 114.06],
  ["杭州", 120.16],
  ["南京", 118.78],
  ["苏州", 120.58],
  ["成都", 104.07],
  ["重庆", 106.55],
  ["武汉", 114.3],
  ["西安", 108.94],
  ["长沙", 112.94],
  ["郑州", 113.63],
  ["天津", 117.2],
  ["合肥", 117.28],
  ["福州", 119.3],
  ["厦门", 118.09],
  ["济南", 117.0],
  ["青岛", 120.38],
  ["大连", 121.62],
  ["沈阳", 123.43],
  ["长春", 125.32],
  ["哈尔滨", 126.53],
  ["石家庄", 114.51],
  ["太原", 112.55],
  ["呼和浩特", 111.75],
  ["南宁", 108.37],
  ["海口", 110.2],
  ["贵阳", 106.63],
  ["昆明", 102.83],
  ["拉萨", 91.11],
  ["兰州", 103.83],
  ["西宁", 101.78],
  ["银川", 106.23],
  ["乌鲁木齐", 87.62],
  ["南昌", 115.89],
  ["温州", 120.7],
  ["宁波", 121.55],
  ["无锡", 120.31],
  ["佛山", 113.12],
  ["东莞", 113.75],
  ["珠海", 113.58],
  ["泉州", 118.59],
  ["烟台", 121.39],
  ["唐山", 118.18],
  ["洛阳", 112.45],
  ["襄阳", 112.12],
  ["岳阳", 113.13],
  ["汕头", 116.68],
  ["徐州", 117.28],
  ["香港", 114.17],
  ["澳门", 113.55],
  ["台北", 121.56],
  ["高雄", 120.31],
  ["新加坡", 103.85, 8],
  ["东京", 139.69, 9],
  ["首尔", 126.98, 9],
  ["曼谷", 100.5, 7],
  ["伦敦", -0.13, 0],
  ["巴黎", 2.35, 1],
  ["柏林", 13.4, 1],
  ["莫斯科", 37.62, 3],
  ["纽约", -74.01, -5],
  ["洛杉矶", -118.24, -8],
  ["旧金山", -122.42, -8],
  ["西雅图", -122.33, -8],
  ["多伦多", -79.38, -5],
  ["温哥华", -123.12, -8],
  ["悉尼", 151.21, 10],
  ["墨尔本", 144.96, 10],
  ["奥克兰", 174.76, 12],
  ["迪拜", 55.27, 4],
  ["吉隆坡", 101.69, 8],
  ["雅加达", 106.85, 7],
  ["马尼拉", 120.98, 8],
  ["胡志明市", 106.63, 7],
  ["孟买", 72.88, 5.5],
  ["苏黎世", 8.54, 1],
];

export function findCity(name: string): Chart["city"] | null {
  const q = String(name || "").trim();
  if (!q) return null;
  for (const c of CITY_DB) {
    if (c[0] === q) return { name: c[0], lon: c[1], tz: c[2] === undefined ? 8 : c[2] };
  }
  for (const c of CITY_DB) {
    if (c[0].includes(q) || q.includes(c[0]))
      return { name: c[0], lon: c[1], tz: c[2] === undefined ? 8 : c[2] };
  }
  return null;
}

/* 儒略日数(当天正午, 自 -4712-01-01 起) */
function jdn(y: number, m: number, d: number): number {
  const a = Math.floor((14 - m) / 12);
  const yy = y + 4800 - a;
  const mm = m + 12 * a - 3;
  return (
    d +
    Math.floor((153 * mm + 2) / 5) +
    365 * yy +
    Math.floor(yy / 4) -
    Math.floor(yy / 100) +
    Math.floor(yy / 400) -
    32045
  );
}

/* 日柱: (JDN + 49) % 60, 甲子=0。锚点验证: 1900-01-01 → 甲戌(10) */
function dayGanzhiIndex(y: number, m: number, d: number): number {
  return (((jdn(y, m, d) + 49) % 60) + 60) % 60;
}

/* 近似节气表 [月, 日, 月支序(寅=2)] */
const SOLAR_TERMS: Array<[number, number, number]> = [
  [2, 4, 2],
  [3, 6, 3],
  [4, 5, 4],
  [5, 6, 5],
  [6, 6, 6],
  [7, 7, 7],
  [8, 8, 8],
  [9, 8, 9],
  [10, 8, 10],
  [11, 7, 11],
  [12, 7, 0],
  [1, 6, 1],
];

function monthBranchIndex(_y: number, m: number, d: number): number {
  /* 返回当前月支 0=子...11=丑; 以近似节气换月 */
  let cur: number | null = null;
  const beforeXiaohan = m === 1 && d < 6;
  if (beforeXiaohan) return 1; /* 小寒前仍在子月 */
  for (let i = SOLAR_TERMS.length - 1; i >= 0; i--) {
    const [tm, td, br] = SOLAR_TERMS[i];
    if (tm === 1) continue;
    if (m > tm || (m === tm && d >= td)) {
      cur = br;
      break;
    }
  }
  if (cur === null) cur = 1; /* 1月小寒之后为丑月 */
  return cur;
}

/* 五虎遁: 年干 → 正月(寅月)天干起点 */
function monthStemIndex(yearStem: number, monthBranch: number): number {
  const base = ({ 0: 2, 5: 2, 1: 4, 6: 4, 2: 6, 7: 6, 3: 8, 8: 8, 4: 0, 9: 0 } as Record<number, number>)[
    yearStem
  ];
  /* 寅=2, 从寅月起顺推 */
  const offset = (monthBranch - 2 + 12) % 12;
  return (base + offset) % 10;
}

/* 五鼠遁: 日干 → 子时天干起点 */
function hourStemIndex(dayStem: number, hourBranch: number): number {
  const base = ({ 0: 0, 5: 0, 1: 2, 6: 2, 2: 4, 7: 4, 3: 6, 8: 6, 4: 8, 9: 8 } as Record<number, number>)[
    dayStem
  ];
  return (base + hourBranch) % 10;
}

/* 真太阳时(小时): 本地钟时 + (经度 - 时区中央经线) * 4分钟 */
function trueSolarHour(hour: number, minute: number, lon: number, tz: number): number {
  const corr = ((lon - tz * 15) * 4) / 60;
  let h = hour + minute / 60 + corr;
  h = ((h % 24) + 24) % 24;
  return h;
}

export function hourBranchFromSolar(h: number): number {
  return Math.floor(((Math.floor(h) + 1) % 24) / 2) % 12;
}

function starSign(m: number, d: number): string {
  const day = m * 100 + d;
  if (day >= 1222 || day < 120) return "摩羯";
  if (day < 219) return "水瓶";
  if (day < 321) return "双鱼";
  if (day < 420) return "白羊";
  if (day < 521) return "金牛";
  if (day < 622) return "双子";
  if (day < 723) return "巨蟹";
  if (day < 823) return "狮子";
  if (day < 923) return "处女";
  if (day < 1024) return "天秤";
  if (day < 1123) return "天蝎";
  return "射手";
}

function stemWuxing(idx: number): string {
  return ELEMENTS[Math.floor(idx / 2)];
}
function branchWuxing(idx: number): string {
  if (idx === 2 || idx === 3) return "木";
  if (idx === 4 || idx === 5) return "火";
  if (idx === 8 || idx === 9) return "金";
  if (idx === 10 || idx === 11) return "水";
  return "土"; /* 辰戌丑未 */
}

/* 八字排盘(近似) */
export function buildChart(birth: BirthInput): Chart {
  /* birth: {y, m, d, hour(0-23|12), minute, hourKnown, city} */
  const city = findCity(birth.city) || { name: "东经120参考点", lon: 120, tz: 8 };
  const hour = birth.hourKnown ? birth.hour : 12;
  const minute = birth.minute || 0;
  const solarH = trueSolarHour(hour, minute, city.lon, city.tz);
  const hBranch = hourBranchFromSolar(solarH);

  /* 年柱(以近似立春2/4为界) */
  let py = birth.y;
  if (birth.m < 2 || (birth.m === 2 && birth.d < 4)) py -= 1;
  const yearGz = (((py - 4) % 60) + 60) % 60;

  const dayGz = dayGanzhiIndex(birth.y, birth.m, birth.d);
  const mBranch = monthBranchIndex(birth.y, birth.m, birth.d);
  const mStem = monthStemIndex(yearGz % 10, mBranch);
  const hStem = hourStemIndex(dayGz % 10, hBranch);

  const pillars = {
    year: { stem: yearGz % 10, branch: yearGz % 12 },
    month: { stem: mStem, branch: mBranch },
    day: { stem: dayGz % 10, branch: dayGz % 12 },
    hour: { stem: hStem, branch: hBranch },
  };

  const counts: Record<string, number> = { 木: 0, 火: 0, 土: 0, 金: 0, 水: 0 };
  for (const k of Object.keys(pillars) as Array<keyof typeof pillars>) {
    counts[stemWuxing(pillars[k].stem)]++;
    counts[branchWuxing(pillars[k].branch)]++;
  }
  const dayMaster = stemWuxing(pillars.day.stem);
  const genTo: Record<string, string> = { 木: "火", 火: "土", 土: "金", 金: "水", 水: "木" }; /* 我生 */
  const genFrom: Record<string, string> = { 木: "水", 水: "金", 金: "土", 土: "火", 火: "木" }; /* 生我 */
  const keTo: Record<string, string> = { 木: "土", 土: "水", 水: "火", 火: "金", 金: "木" }; /* 我克 */
  const keFrom: Record<string, string> = { 木: "金", 金: "火", 火: "水", 水: "土", 土: "木" }; /* 克我 */
  const support = counts[dayMaster] + counts[genFrom[dayMaster]];
  const drain = counts[genTo[dayMaster]] + counts[keFrom[dayMaster]] + counts[keTo[dayMaster]];
  void drain;
  const strength = support / 8;
  let strengthLabel: string, favorable: string[];
  if (strength >= 0.62) {
    strengthLabel = "偏旺";
    favorable = [keFrom[dayMaster], genTo[dayMaster]];
  } else if (strength <= 0.375) {
    strengthLabel = "偏弱";
    favorable = [genFrom[dayMaster], dayMaster];
  } else {
    strengthLabel = "中和";
    favorable = [keTo[dayMaster], genTo[dayMaster]];
  }

  return {
    city,
    solarH,
    pillars,
    counts,
    dayMaster,
    strengthLabel,
    favorable,
    zodiac: SHENG_XIAO[pillars.year.branch],
    starSign: starSign(birth.m, birth.d),
    text: {
      year: STEMS[pillars.year.stem] + BRANCHES[pillars.year.branch],
      month: STEMS[pillars.month.stem] + BRANCHES[pillars.month.branch],
      day: STEMS[pillars.day.stem] + BRANCHES[pillars.day.branch],
      hour: STEMS[pillars.hour.stem] + BRANCHES[pillars.hour.branch],
    },
    hourBranchName: BRANCHES[hBranch] + "时",
    note: birth.hourKnown ? "" : "时辰未知按午时暂拟，仅作参考。",
  };
}
