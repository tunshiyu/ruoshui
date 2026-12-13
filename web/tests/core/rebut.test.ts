/* 反方席位：三条固定假设只替换「势」或「机」，走同一套判词规则。
 * 这里守三件事：只改一个变量、判词按规则重算、原 Reading 不被修改。 */
import { describe, expect, it } from "vitest";
import { buildChart } from "../../src/core/bazi";
import { localFuse, REBUTTAL_KINDS, rebut } from "../../src/core/engine";
import type { Reading } from "../../src/core/types";

const chart = buildChart({ y: 1990, m: 6, d: 15, hour: 12, minute: 0, hourKnown: true, city: "北京" });

/** 扫一批铜钱卦，拿到覆盖各种势/机组合的样本 */
function collect(n: number): Reading[] {
  const out: Reading[] = [];
  const questions = ["要不要换工作", "这段感情还能继续吗", "该不该投这笔钱", "考研还是就业", "接下来怎么办"];
  for (let i = 0; i < n; i++) {
    out.push(
      localFuse(
        { key: `rebut-${i}`, mbti: "ENTP", chart },
        questions[i % questions.length],
        (["事业", "感情", "财富", "学业", "决策"] as const)[i % 5],
        "coin",
        i + 1,
        new Date(2026, 0, 1 + (i % 27), 9, 0),
      ),
    );
  }
  return out;
}

const samples = collect(600);

function need(pred: (d: Reading) => boolean, what: string): Reading {
  const hit = samples.find(pred);
  if (!hit) throw new Error(`样本里没有找到：${what}`);
  return hit;
}

describe("反方席位 · rebut", () => {
  it("三条假设齐全，且都是可识别的 kind", () => {
    expect(REBUTTAL_KINDS).toEqual(["tide-with", "tide-against", "moment-still"]);
    for (const kind of REBUTTAL_KINDS) {
      const r = rebut(samples[0], kind);
      expect(r.kind).toBe(kind);
      expect(r.label.length).toBeGreaterThan(0);
      expect(r.hint.length).toBeGreaterThan(0);
      expect(["宜进", "宜试", "宜守", "宜缓", "宜改"]).toContain(r.verdict.word);
    }
  });

  it("只替换一个变量，另一个保持原样", () => {
    for (const d of samples.slice(0, 120)) {
      const withTide = rebut(d, "tide-with");
      expect(withTide.tide.val).toBe("顺势");
      expect(withTide.moment).toEqual(d.moment);

      const againstTide = rebut(d, "tide-against");
      expect(againstTide.tide.val).toBe("逆势");
      expect(againstTide.moment).toEqual(d.moment);

      const still = rebut(d, "moment-still");
      expect(still.tide).toEqual(d.tide);
      expect(still.moment.val).toBe("未动");
    }
  });

  it("势全顺：机不动时判宜进，机纷动时判宜试", () => {
    expect(
      rebut(
        need((d) => d.tide.code === "with" && d.moment.val !== "纷动", "顺势且非纷动"),
        "tide-with",
      ).verdict.word,
    ).toBe("宜进");
    expect(
      rebut(
        need((d) => d.tide.code === "with" && d.moment.val === "纷动", "顺势且纷动"),
        "tide-with",
      ).verdict.word,
    ).toBe("宜试");
  });

  it("势全逆：机未动判宜缓，其余判宜改", () => {
    expect(
      rebut(
        need((d) => d.tide.code === "against" && d.moment.val === "未动", "逆势且未动"),
        "tide-against",
      ).verdict.word,
    ).toBe("宜缓");
    expect(
      rebut(
        need((d) => d.tide.code === "against" && d.moment.val !== "未动", "逆势且已动"),
        "tide-against",
      ).verdict.word,
    ).toBe("宜改");
  });

  it("六爻皆静：顺势判宜进、逆势判宜缓、两可判宜守", () => {
    expect(
      rebut(
        need((d) => d.tide.code === "with", "顺势"),
        "moment-still",
      ).verdict.word,
    ).toBe("宜进");
    expect(
      rebut(
        need((d) => d.tide.code === "against", "逆势"),
        "moment-still",
      ).verdict.word,
    ).toBe("宜缓");
    expect(
      rebut(
        need((d) => d.tide.code === "even", "两可"),
        "moment-still",
      ).verdict.word,
    ).toBe("宜守");
  });

  it("unchanged 严格等于判词是否变化，且三种假设都能出现一致/变化", () => {
    const changed = new Set<string>();
    const same = new Set<string>();
    for (const d of samples) {
      for (const kind of REBUTTAL_KINDS) {
        const r = rebut(d, kind);
        expect(r.unchanged).toBe(r.verdict.word === d.verdict.word);
        (r.unchanged ? same : changed).add(kind);
      }
    }
    expect([...changed].sort()).toEqual([...REBUTTAL_KINDS].sort());
    expect([...same].sort()).toEqual([...REBUTTAL_KINDS].sort());
  });

  it("纯函数：不改动传入的 Reading", () => {
    const d = samples.find((x) => x.hasMove) ?? samples[0];
    const before = JSON.stringify(d);
    for (const kind of REBUTTAL_KINDS) rebut(d, kind);
    expect(JSON.stringify(d)).toBe(before);
  });
});
