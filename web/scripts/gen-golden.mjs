/* 生成重构基准（golden snapshot）。
 *
 * 做法：加载 tarot-iching-oracle/ 下的原生 JS 实现（旧版，线上正在跑的版本），
 * 用固定输入批量推演，把结果投影成规范形并取哈希。
 * 新引擎只要让 tests/core/engine.test.ts 全部命中同样的哈希，就证明"行为未变"。
 *
 * 用法：npm run gen:golden
 */
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { project } from "../src/core/projection.ts";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const LEGACY = path.resolve(HERE, "../../tarot-iching-oracle/assets/js");
const OUT = path.resolve(HERE, "../tests/golden");

/* ---------- 载入旧实现 ---------- */
const sandbox = { console, Math, Date, JSON, String, Number, Array, Object, isNaN, parseInt, parseFloat };
vm.createContext(sandbox);
for (const f of ["data-iching.js", "data-mbti.js", "bazi.js", "engine.js"]) {
  const src = path.join(LEGACY, f);
  vm.runInContext(fs.readFileSync(src, "utf8"), sandbox, { filename: f });
}
const legacy = vm.runInContext(
  "({ buildChart, localFuse, MBTI_ORDER, HEXAGRAMS, cityList: CITY_DB })",
  sandbox,
);

/* ---------- 固定输入 ---------- */
const mulberry32 = (seed) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
const rnd = mulberry32(20251125);
const pick = (arr) => arr[Math.floor(rnd() * arr.length)];

const CATEGORIES = ["事业", "感情", "财富", "学业", "决策"];
const METHODS = ["coin", "time"];
const QUESTIONS = [
  "三个月内我该不该接受那个新项目的机会？",
  "要不要现在就跟他把话说开",
  "今年适合换城市发展吗",
  "这笔钱现在能投吗",
  "该不该继续考研",
  "我和她还能走下去吗",
  "现在提离职是不是太急",
  "要不要把老家的房子卖掉",
];
const CITY_POOL = ["北京", "上海", "广州", "成都", "乌鲁木齐", "哈尔滨", "拉萨", "杭州"];

const profiles = [];
for (let i = 0; i < 8; i++) {
  const birth = {
    y: 1962 + Math.floor(rnd() * 42),
    m: 1 + Math.floor(rnd() * 12),
    d: 1 + Math.floor(rnd() * 28),
    hour: Math.floor(rnd() * 24),
    minute: Math.floor(rnd() * 60),
    hourKnown: i % 4 !== 3, // 覆盖"时辰未知"
    city: pick(CITY_POOL),
  };
  profiles.push({
    key: `p${i}`,
    mbti: legacy.MBTI_ORDER[(i * 2) % 16],
    birth,
  });
}

const cases = [];
for (const prof of profiles) {
  for (const q of QUESTIONS) {
    for (const method of METHODS) {
      for (const attempt of [1, 2, 3]) {
        cases.push({
          key: prof.key,
          mbti: prof.mbti,
          birth: prof.birth,
          question: q,
          category: pick(CATEGORIES),
          method,
          attempt,
          // 时间卦依赖 now；固定时间保证两侧输入一致
          at: new Date(
            Date.UTC(2026, 0, 1 + ((attempt * 7) % 28), attempt % 24, (attempt * 13) % 60),
          ).toISOString(),
        });
      }
    }
  }
}

/* ---------- 跑旧实现并投影 ---------- */
const hashes = [];
const samples = [];
const stat = { hexes: new Set(), verdicts: {}, moves: 0 };

for (const c of cases) {
  const chart = legacy.buildChart(c.birth);
  const reading = legacy.localFuse(
    { key: c.key, mbti: c.mbti, chart },
    c.question,
    c.category,
    c.method,
    c.attempt,
    new Date(c.at),
  );
  const p = project(reading, chart);
  const json = JSON.stringify(p);
  hashes.push(createHash("sha256").update(json).digest("hex").slice(0, 16));
  if (samples.length < 3) samples.push({ input: c, expected: p });
  stat.hexes.add(p.cast.ben);
  stat.hexes.add(p.cast.bian);
  stat.verdicts[p.verdict.word] = (stat.verdicts[p.verdict.word] || 0) + 1;
  if (p.hasMove) stat.moves++;
}

/* ---------- 落盘 ---------- */
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, "cases.json"), JSON.stringify(cases, null, 2) + "\n");
fs.writeFileSync(path.join(OUT, "hashes.json"), JSON.stringify(hashes, null, 2) + "\n");
fs.writeFileSync(path.join(OUT, "samples.json"), JSON.stringify(samples, null, 2) + "\n");

const digest = createHash("sha256").update(hashes.join("")).digest("hex").slice(0, 16);
console.log(`案例 ${cases.length} 条 → ${path.relative(process.cwd(), OUT)}/`);
console.log(`覆盖卦象 ${stat.hexes.size}/64，有动爻 ${stat.moves} 条，判词分布`, stat.verdicts);
console.log(`基准摘要 ${digest}`);
