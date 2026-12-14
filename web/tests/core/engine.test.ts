/* 旧站与新站分别验证。原始哈希不重录，当前推演用相同命盘、同一取数时刻逐字段对照。 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { buildChart } from "../../src/core/bazi";
import { localFuse } from "../../src/core/engine";
import { project } from "../../src/core/projection";
import type { Category, MbtiCode, Method, Profile, Reading } from "../../src/core/types";
import casesJson from "../golden/cases.json";
import hashesJson from "../golden/hashes.json";

// 只在测试中加载仓库内的旧站脚本，与 scripts/gen-golden.mjs 使用相同的数据源。
const source = ["data-iching", "data-mbti", "bazi", "engine"].map((name) =>
  readFileSync(new URL(`../../../tarot-iching-oracle/assets/js/${name}.js`, import.meta.url), "utf8"),
);
const legacy = runInNewContext(`${source.join("\n")}\n;({buildChart,localFuse})`, { Date }) as {
  buildChart: typeof buildChart;
  localFuse: (
    profile: Profile,
    question: string,
    category: Category,
    method: Method,
    attempt: number,
    now: Date,
  ) => Reading;
};

interface GoldenCase {
  key: string;
  mbti: string;
  birth: { y: number; m: number; d: number; hour: number; minute: number; hourKnown: boolean; city: string };
  question: string;
  category: string;
  method: string;
  attempt: number;
  at: string;
}

const cases = casesJson as unknown as GoldenCase[];
const hashes = hashesJson as unknown as string[];
const sha = (s: string) => createHash("sha256").update(s).digest("hex").slice(0, 16);

describe("引擎 ⇄ 旧实现一致性", () => {
  it("基准文件完整", () => {
    expect(cases.length).toBeGreaterThan(300);
    expect(hashes.length).toBe(cases.length);
  });

  it("384 条原始快照仍可按旧口径复现", () => {
    cases.forEach((c, i) => {
      const chart = legacy.buildChart(c.birth);
      const reading = legacy.localFuse(
        { key: c.key, mbti: c.mbti as MbtiCode, chart },
        c.question,
        c.category as Category,
        c.method as Method,
        c.attempt,
        new Date(c.at),
      );
      expect(sha(JSON.stringify(project(reading, chart))), `旧基准 #${i}`).toBe(hashes[i]);
    });
  });

  it("384 条同输入对照，排卦、判词与推理沿用旧规则", () => {
    cases.forEach((c, i) => {
      const chart = buildChart(c.birth);
      // 这些基准日期均不在小寒前，已知出生时间的四柱与旧版保持一致。
      const prior = legacy.buildChart(c.birth);
      if (c.birth.hourKnown) {
        expect(chart.text).toEqual(prior.text);
        expect(chart.solarH).toBe(prior.solarH);
      }
      expect(chart.dayMaster).toBe(prior.dayMaster);
      expect(chart.starSign).toBe(prior.starSign);
      expect(chart.zodiac).toBe(prior.zodiac);
      const p = { key: c.key, mbti: c.mbti as MbtiCode, chart };
      const now = new Date(c.at);
      const args = [c.question, c.category as Category, c.method as Method, c.attempt, now] as const;
      const actual = project(localFuse(p, ...args), chart);
      // 旧引擎从命盘字段读取起卦时刻，对照时单独对齐这一项。
      const aligned = { ...p, chart: { ...chart, solarH: now.getHours() } };
      const reference = legacy.localFuse(aligned, ...args);
      const expected = project(reference, chart);
      if (chart.note) expected.chain[3].text += chart.note;
      if (expected.acts[0] === expected.acts[1]) {
        expected.acts[1] = "给当前做法定一个复盘日期，届时再看哪些条件有了变化。";
      }
      if (c.method === "time") {
        // 时间卦用六个爻值代替次数参与建议抽取。用旧引擎独立计算这一条。
        const seed = Number(reference.cast.lines.join(""));
        expected.acts[2] = legacy.localFuse(
          aligned,
          c.question,
          c.category as Category,
          "time",
          seed,
          now,
        ).acts[2];
      }
      expect(actual, `当前推演 #${i}`).toEqual(expected);
    });
  });

  it("产物形状稳定", () => {
    const chart = buildChart(cases[0].birth);
    const r = localFuse(
      { key: "shape", mbti: "ENTP", chart },
      "要不要换工作",
      "事业",
      "coin",
      1,
      new Date("2026-01-01T00:00:00Z"),
    );
    expect(["宜进", "宜试", "宜守", "宜缓", "宜改"]).toContain(r.verdict.word);
    expect(r.guas).toHaveLength(3);
    expect(r.guas.map((g) => g.key)).toEqual(["ben", "hu", "bian"]);
    expect(r.chain).toHaveLength(6);
    expect(r.acts).toHaveLength(3);
    expect(r.sections.map((s) => s.id)).toEqual(["chart", "iching", "lens"]);
    expect(r.cast.lines).toHaveLength(6);
    expect([r.tide.key, r.moment.key, r.self.key]).toEqual(["势", "机", "己"]);
  });
});
