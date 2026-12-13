/* 重构守门测试：新引擎必须与旧版（线上正在跑的 324 行原版）输出逐字段一致。
 * 基准由 `npm run gen:golden` 从旧实现生成，见 scripts/gen-golden.mjs。 */
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { buildChart } from "../../src/core/bazi";
import { localFuse } from "../../src/core/engine";
import { project } from "../../src/core/projection";
import type { Category, MbtiCode, Method } from "../../src/core/types";
import casesJson from "../golden/cases.json";
import hashesJson from "../golden/hashes.json";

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

  it("384 条固定输入，逐字段一致", () => {
    const mismatches: string[] = [];
    cases.forEach((c, i) => {
      const chart = buildChart(c.birth);
      const reading = localFuse(
        { key: c.key, mbti: c.mbti as MbtiCode, chart },
        c.question,
        c.category as Category,
        c.method as Method,
        c.attempt,
        new Date(c.at),
        // 旧版时间卦按档案时辰取数。显式还原当时的输入，保留 384 条原始哈希。
        chart.solarH,
      );
      const got = sha(JSON.stringify(project(reading, chart)));
      if (got !== hashes[i]) {
        mismatches.push(
          `#${i} ${c.method}/${c.category} ${c.question.slice(0, 12)}… 期望 ${hashes[i]} 实得 ${got}`,
        );
      }
    });
    expect(mismatches.slice(0, 5).join("\n")).toBe("");
    expect(mismatches).toHaveLength(0);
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
