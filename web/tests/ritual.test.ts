import { describe, expect, it, vi } from "vitest";
import {
  acceptSpace,
  closeup,
  coinFaces,
  composition,
  flight,
  sheetAfterDrag,
  TossGate,
  tossTiming,
} from "../src/three/ritual";
import { rng, Tweens } from "../src/three/util";

describe("月夜水镜的镜头与动作", () => {
  it.each([6, 7, 8, 9])("爻值 %i 的字面数与最终朝向由原卦决定", (value) => {
    const random = rng(250);
    for (let i = 0; i < 12; i++) {
      const faces = coinFaces(value, random);
      expect(faces.filter(Boolean)).toHaveLength(value - 6);
      faces.forEach((face, j) => {
        const pose = flight(1, j, face, 2 + (i % 3));
        expect(Math.cos(pose.spin)).toBeCloseTo(face ? 1 : -1);
        expect(pose.tilt).toBeCloseTo(0);
        expect(pose.y).toBeCloseTo(0.14);
        expect(flight(0.39, j, face, 3).y).toBeGreaterThan(3);
        expect(flight(0.89, j, face, 3).y).toBeGreaterThan(pose.y);
      });
    }
  });
  it.each([360, 390, 430, 1366, 1920])("%i 像素下特写先亮面再收拢，字花与爻值不变", (width) => {
    const height = width < 500 ? 844 : 768;
    const { closeupScale, fov } = composition(
      { width, height, panelHeight: 175, panelWidth: 0, stacked: width < 500 },
      "casting",
    );
    const span = (2 * Math.tan((fov * Math.PI) / 360) * 10.5 * width) / height;
    expect(closeupScale).toBeGreaterThan(1);
    expect(tossTiming.finale).toBeGreaterThan(tossTiming.show);
    for (const dur of [tossTiming.show, tossTiming.finale]) {
      for (const value of [6, 7, 8, 9]) {
        const faces = coinFaces(value, rng(67));
        let sum = 0;
        faces.forEach((face, i) => {
          const at = (s: number) => closeup(i, face, s, dur, closeupScale);
          expect(at(0).x).toBeCloseTo(flight(1, i, face, 3).x);
          const pose = at(0.33);
          expect(pose.scale).toBeCloseTo(closeupScale);
          expect(Math.abs(pose.x) + 0.71 * pose.scale).toBeLessThan(span / 2);
          sum += Math.sin(pose.spin) > 0 ? 3 : 2;
          expect(at(dur).scale).toBeCloseTo(0);
        });
        expect(sum).toBe(value);
      }
    }
  });
  it("快速连点与自动掷钱重合时只推进一次，揭卦结束后解锁", async () => {
    const gate = new TossGate();
    const tweens = new Tweens();
    const cue = vi.fn(() => tweens.wait(1));
    const first = gate.run(cue);
    tweens.update(0.51);
    await gate.run(cue);
    expect(cue).toHaveBeenCalledTimes(1);
    expect(gate.busy).toBe(true);
    tweens.update(0.5);
    await first;
    expect(gate.busy).toBe(false);
    const next = gate.run(cue);
    tweens.update(1);
    await next;
    expect(cue).toHaveBeenCalledTimes(2);
  });
  it("动作中断后允许重试", async () => {
    const gate = new TossGate();
    await expect(
      gate.run(async () => {
        throw Error("中断");
      }),
    ).rejects.toThrow("中断");
    expect(gate.busy).toBe(false);
  });
  it("弹窗开启、输入法组合与重复按键均不触发掷钱", () => {
    const key = { code: "Space" } as KeyboardEvent;
    expect(acceptSpace(key, false)).toBe(true);
    expect(acceptSpace(key, true)).toBe(false);
    for (const k of ["repeat", "isComposing", "defaultPrevented", "ctrlKey", "metaKey"]) {
      expect(acceptSpace({ ...key, [k]: true } as KeyboardEvent, false)).toBe(false);
    }
  });
  it("移除面板占据的区域后，主体始终位于可用空间中心", () => {
    const desk = { width: 1366, height: 768, panelWidth: 460, panelHeight: 620, stacked: false };
    expect(composition(desk, "idle").x).toBe(230);
    expect(composition(desk, "result").x).toBe(-230);
    for (const width of [360, 390, 430]) {
      const mobile = { ...desk, width, height: 844, stacked: true, panelHeight: 464 };
      const v = composition(mobile, "idle");
      expect(v.x).toBe(0);
      expect(mobile.height / 2 + v.y).toBeLessThan(380);
      expect(v.fov).toBeLessThan(150);
      expect(composition({ ...mobile, panelHeight: 70 }, "idle").y).toBeGreaterThan(v.y);
    }
  });
  it("底部面板支持三档，点击与上下拖动均有边界", () => {
    expect(sheetAfterDrag("half", -100)).toBe("full");
    expect(sheetAfterDrag("full", -100)).toBe("full");
    expect(sheetAfterDrag("full", 0)).toBe("half");
    expect(sheetAfterDrag("half", 60)).toBe("peek");
    expect(sheetAfterDrag("peek", 5)).toBe("half");
  });
});
