import { describe, expect, it } from "vitest";
import { coveredHeight, MobileBudget, mobileRatio } from "../src/three/mobile";

const layout = { width: 390, height: 844, panelHeight: 476, panelWidth: 0, stacked: true };

function advance(budget: MobileBudget, fps: number, frames: number) {
  for (let i = 0; i < frames; i++) budget.sample(1 / fps);
}

describe("手机舞台的清晰度和绘制范围", () => {
  it.each([
    [360, 740],
    [390, 844],
    [430, 932],
  ])("%i × %i 视口优先用双倍分辨率，且不超过屏幕像素密度", (w, h) => {
    expect(mobileRatio(0, w, h, 3)).toBe(2);
    expect(mobileRatio(0, w, h, 1)).toBe(1);
  });
  it("大屏限制离屏缓冲的像素数", () => {
    const ratio = mobileRatio(0, 900, 1400, 3);
    expect(ratio * ratio * 900 * 1400).toBeLessThanOrEqual(1_700_001);
  });
  it("首页只跳过不透明面板下方，掷钱、揭卦和桌面保持全画幅", () => {
    expect(coveredHeight(layout, "idle")).toBe(432);
    expect(coveredHeight(layout, "result")).toBe(432);
    expect(coveredHeight({ ...layout, panelHeight: 80 }, "idle")).toBe(36);
    expect(coveredHeight({ ...layout, panelHeight: 0 }, "idle")).toBe(0);
    expect(coveredHeight({ ...layout, stacked: false }, "idle")).toBe(0);
    for (const phase of ["casting", "revealing"] as const) expect(coveredHeight(layout, phase)).toBe(0);
  });
  it("先降倒影开销，仍然慢再降低分辨率，恢复后逐级升档", () => {
    const b = new MobileBudget();
    const initial = b.reflectionInterval(false);
    advance(b, 35, 72);
    expect(b.level).toBe(1);
    expect(b.reflectionInterval(false)).toBeGreaterThan(initial);
    expect(b.reflectionInterval(true)).toBeLessThan(b.reflectionInterval(false));
    expect(mobileRatio(b.level, 390, 844, 3)).toBe(2);
    advance(b, 25, 52);
    expect(b.level).toBe(2);
    expect(mobileRatio(b.level, 390, 844, 3)).toBeLessThan(2);
    advance(b, 60, 250);
    expect(b.level).toBe(2);
    advance(b, 60, 140);
    expect(b.level).toBe(1);
    advance(b, 60, 380);
    expect(b.level).toBe(0);
  });
  it("持续极慢时快速降档，单次长任务和暂停不造成误判", () => {
    const b = new MobileBudget();
    b.sample(1.5);
    advance(b, 60, 130);
    expect(b.level).toBe(0);
    advance(b, 12, 7);
    b.resetWindow();
    advance(b, 12, 8);
    expect(b.level).toBe(0);
    advance(b, 12, 6);
    expect(b.level).toBe(3);
    expect(mobileRatio(b.level, 390, 844, 3)).toBeGreaterThan(1);
    advance(b, 60, 1150);
    expect(b.level).toBe(0);
  });
});
