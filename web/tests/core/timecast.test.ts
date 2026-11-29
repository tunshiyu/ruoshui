/* 梅花时间卦的动爻取法：除 6 取余，余 0 作第 6 爻（上爻）。
 * 这是 P0 修正的守门测试——旧实现把余 0 当成了初爻。 */
import { describe, expect, it } from "vitest";
import { buildChart, hourBranchFromSolar } from "../../src/core/bazi";
import { localFuse } from "../../src/core/engine";
import type { Chart } from "../../src/core/types";

const profile = (chart: Chart) => ({ key: "time-test", mbti: "ENTP" as const, chart });
const chart = buildChart({ y: 1990, m: 6, d: 15, hour: 12, minute: 0, hourKnown: true, city: "北京" });

/** 与引擎同源：年支数 + 月 + 日 + 时支数 */
function s2Of(now: Date, c: Chart): number {
  const hn = hourBranchFromSolar(c.solarH) + 1;
  const yn = ((((now.getFullYear() - 4) % 12) + 12) % 12) + 1;
  return yn + (now.getMonth() + 1) + now.getDate() + hn;
}

describe("梅花时间卦 · 动爻", () => {
  it("余数为 0 时取第 6 爻（上爻），不是初爻", () => {
    const hits: number[] = [];
    for (let day = 1; day <= 28 && hits.length < 3; day++) {
      for (let hour = 0; hour < 24 && hits.length < 3; hour++) {
        const now = new Date(2026, 0, day, hour, 0);
        if (s2Of(now, chart) % 6 !== 0) continue;
        const d = localFuse(profile(chart), "要不要换工作", "事业", "time", 1, now);
        expect(d.cast.moving).toEqual([5]);
        expect(d.hasMove).toBe(true);
        hits.push(day * 100 + hour);
      }
    }
    expect(hits.length).toBe(3);
  });

  it("余数即第几爻：余 1 取初爻、余 5 取五爻、余 0 取上爻", () => {
    const seen = new Set<number>();
    for (let day = 1; day <= 28; day++) {
      for (let hour = 0; hour < 24; hour++) {
        const now = new Date(2026, 0, day, hour, 0);
        const r = s2Of(now, chart) % 6;
        const d = localFuse(profile(chart), "要不要换工作", "事业", "time", 1, now);
        /* 传统取法：余数为几就是第几爻；余 0 作第 6 爻 */
        expect(d.cast.moving).toEqual([r === 0 ? 5 : r - 1]);
        expect(d.cast.moving).toHaveLength(1);
        seen.add(r);
      }
    }
    /* 六种余数都必须出现在样本里，否则这条断言等于没测 */
    expect([...seen].sort()).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it("之卦确实是由动爻翻转而来", () => {
    const now = new Date(2026, 0, 7, 10, 0);
    const d = localFuse(profile(chart), "要不要换工作", "事业", "time", 1, now);
    const flipped = d.cast.bits.slice();
    flipped[d.cast.moving[0]] = flipped[d.cast.moving[0]] ? 0 : 1;
    expect(d.guas[2].bits).toEqual(flipped);
  });
});
