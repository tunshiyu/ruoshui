import { describe, expect, it } from "vitest";
import { buildChart } from "../../src/core/bazi";
import { detectCategory, localFuse } from "../../src/core/engine";
import { archiveOf } from "../../src/lib/storage";
import { fmtDate } from "../../src/lib/util";

const birth = { y: 1990, m: 6, d: 15, hour: 12, minute: 0, hourKnown: true, city: "杭州" };
const p = { key: "check", mbti: "INFJ" as const, chart: buildChart(birth) };
const question = "要不要换工作，该往哪个方向走？";

describe("设问与命盘", () => {
  it.each([
    [question, "事业"],
    ["我该不该接受这份 OFFER？", "事业"],
    ["我该不该复合，怎么办？", "感情"],
    ["要不要投资，应该怎么选择？", "财富"],
    ["要不要考研，接下来是什么方向？", "学业"],
    ["接下来我该怎么办？", "决策"],
  ])("领域识别优先于通用问法 %s", (q, expected) => {
    expect(detectCategory(q)).toBe(expected);
  });

  it("十二地支逐一对应五行，四柱合计为八", () => {
    const elements = { 木: "甲乙寅卯", 火: "丙丁巳午", 土: "戊己辰戌丑未", 金: "庚辛申酉", 水: "壬癸亥子" };
    const seen = new Set<string>();
    for (let hour = 0; hour < 24; hour += 2) {
      const chart = buildChart({ ...birth, hour });
      seen.add(chart.text.hour[1]);
      const eight = Object.values(chart.text).join("");
      for (const [name, chars] of Object.entries(elements)) {
        expect(chart.counts[name]).toBe([...eight].filter((char) => chars.includes(char)).length);
      }
      expect(Object.values(chart.counts).reduce((a, b) => a + b, 0)).toBe(8);
    }
    expect(seen.size).toBe(12);
  });

  it("沿用固定节气近似，跨年仍属子月，小寒起丑月，立春起寅月", () => {
    const month = (y: number, m: number, d: number) => buildChart({ ...birth, y, m, d }).text.month;
    expect(month(2026, 1, 5)).toBe(month(2025, 12, 31));
    expect(month(2026, 1, 5)[1]).toBe("子");
    expect(month(2026, 1, 6)[1]).toBe("丑");
    expect(month(2026, 2, 3)[1]).toBe("丑");
    expect(month(2026, 2, 4)[1]).toBe("寅");
  });

  it("未知时辰不使用残留的小时或分钟，推理链标明估算", () => {
    const b = { ...birth, city: "乌鲁木齐", hourKnown: false };
    const chart = buildChart({ ...b, hour: 3, minute: 57 });
    expect(chart).toEqual(buildChart(b));
    const r = localFuse({ ...p, chart }, question, "事业", "coin", 1, new Date());
    expect(r.chain.find((step) => step.tag === "命")?.text).toContain("出生时辰未知");
  });
});

describe("从推演到落档", () => {
  it("同一时辰重看同一问题，行动建议不因次数变化而漂移", () => {
    const at = (hour: number, n: number) =>
      localFuse(p, question, "事业", "time", n, new Date(2026, 0, 10, hour, 20));
    const initial = at(9, 1);
    for (let n = 2; n <= 12; n++) {
      const again = at(10, n);
      expect(again.cast).toEqual(initial.cast);
      expect(again.acts).toEqual(initial.acts);
      expect(again.meta.attempt).toBe(n);
    }
    expect(
      archiveOf({ data: initial, engine: "local", aiText: "", fallbackReason: "" }, question, p.mbti).time,
    ).toBe(fmtDate(initial.meta.time));
  });

  it("静卦本互相同也能得到三条不同的建议", () => {
    const now = new Date(2026, 0, 10, 10);
    let matched = false;
    for (let n = 1; n <= 1200; n++) {
      const r = localFuse(p, question, "事业", "coin", n, now);
      if (!r.hasMove && r.ben.name === r.hu.name) matched = true;
      expect(new Set(r.acts).size).toBe(3);
    }
    expect(matched).toBe(true);
  });
});
